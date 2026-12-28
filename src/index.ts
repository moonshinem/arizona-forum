import type { Thread, ThreadSummary, Section, Post, Member } from './parser.js';
import {
  FORUM_URL,
  parseMember,
  parsePost,
  parseSection,
  parseThread,
} from './parser.js';
import { ForumError } from './error.js';
import { createHash } from 'node:crypto';

export * from './parser.js';
export { ForumError };

export interface ForumCookies {
  '__Host-l7_clearance'?: string;
  xf_session?: string;
  xf_user?: string;
  xf_csrf?: string;
  xf_tfa_trust?: string;
}

export interface ForumOptions {
  timeout?: number;
  fetch?: typeof fetch;
  cookies?: ForumCookies;
}

const COOKIE_NAMES = new Set([
  '__Host-l7_clearance',
  'xf_session',
  'xf_user',
  'xf_csrf',
  'xf_tfa_trust',
]);

const USER_AGENT =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/151.0.0.0 Safari/537.36 Edg/151.0.0.0';

export class ArizonaForum {
  private readonly request: typeof fetch;
  private readonly timeout: number;
  readonly #cookies = new Map<string, string>();
  #clearanceRequest: Promise<void> | null = null;

  constructor(options: ForumOptions = {}) {
    this.request = options.fetch ?? globalThis.fetch;
    this.timeout = options.timeout ?? 30000;

    if (
        !Number.isInteger(this.timeout) ||
        this.timeout < 1 ||
        this.timeout > 2147483647
    )
      throw new RangeError('Некорректный таймаут в миллисекундах');

    for (const [name, value] of Object.entries(options.cookies ?? {})) {
      if (!COOKIE_NAMES.has(name)) continue;
      if (value === undefined) continue;

      if (
          typeof value !== 'string' ||
          /[\r\n]/.test(value) ||
          /[^\x21\x23-\x2b\x2d-\x3a\x3c-\x5b\x5d-\x7e]/.test(value) ||
          !value ||
          value === 'deleted'
      )
        throw new TypeError(`Некорректное значение cookie ${name}`);

      this.#cookies.set(name, value);
    }
  }

  private cookieHeader(): string {
    return [...this.#cookies]
        .map(([key, value]) => `${key}=${value}`)
        .join('; ');
  }

  private storeCookies(response: Response): void {
    const setCookies =
        typeof response.headers.getSetCookie === 'function'
            ? response.headers.getSetCookie()
            : [];

    for (const cookie of setCookies) {
      const [pair] = cookie.split(';');
      const index = pair.indexOf('=');
      if (index < 0) continue;

      const name = pair.slice(0, index).trim();
      const value = pair.slice(index + 1).trim();

      if (!COOKIE_NAMES.has(name)) continue;

      if (!value || value === 'deleted' || /max-age=0(?:;|$)/i.test(cookie))
        this.#cookies.delete(name);
      else this.#cookies.set(name, value);
    }
  }

  private async requestPage(
      path: string,
      signal: AbortSignal,
      data?: URLSearchParams | string,
      headers: Record<string, string> = {},
  ): Promise<Response> {
    let url = this.url(path);

    for (let redirects = 0; redirects < 10; redirects++) {
      const isForm = data instanceof URLSearchParams;
      const response = await this.request(url, {
        signal,
        method: data ? 'POST' : 'GET',
        redirect: 'manual',
        body: data,
        headers: {
          'User-Agent': USER_AGENT,
          Accept:
              'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'ru-RU,ru;q=0.9,en;q=0.8',
          'Cache-Control': 'no-cache',
          Referer: FORUM_URL,
          ...(isForm
              ? { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' }
              : data
                  ? { 'Content-Type': 'application/json' }
                  : {}),
          ...(this.#cookies.size ? { Cookie: this.cookieHeader() } : {}),
          ...headers,
        },
      });

      this.storeCookies(response);

      if (
          response.status >= 300 &&
          response.status < 400 &&
          response.headers.get('location')
      ) {
        if (data)
          throw new ForumError('Форум перенаправил запрос при сохранении.');

        const location = response.headers.get('location')!;
        await response.body?.cancel();
        url = this.url(new URL(location, url).href);
        continue;
      }

      return response;
    }

    throw new ForumError('Слишком много редиректов форума');
  }

  private url(path: string): string {
    const url = new URL(path, FORUM_URL);
    if (url.origin !== FORUM_URL)
      throw new ForumError('Форум дал редирект на другой сайт');
    return url.href;
  }

  private async refreshClearance(html: string): Promise<void> {
    const { load } = await import('cheerio');
    const $ = load(html);
    const config = $('#l7-config');
    const init = config.attr('data-init');
    const verify = config.attr('data-verify');
    const confirm = config.attr('data-confirm');

    if (!init || !verify || !confirm)
      throw new ForumError('DDoS мешает работе парсера, обнови куки');

    const signal = AbortSignal.timeout(this.timeout);

    const initial = await this.requestPage(
        init,
        signal,
        JSON.stringify({
          webdriver: false,
          flow: config.attr('data-flow') ?? '',
        }),
        { 'X-Requested-With': 'XMLHttpRequest' },
    );

    if (initial.status !== 200)
      throw new ForumError(
          `Форум вернул HTTP ${initial.status} при L7 тесте`,
          initial.status,
      );

    const challenge = (await initial.json()) as {
      difficulty?: number;
      nonce?: string;
      token?: string;
      flow?: string;
    };

    const difficulty = Number(challenge.difficulty);
    const nonceHex = challenge.nonce;

    if (
        typeof nonceHex !== 'string' ||
        !/^[a-f\d]+$/i.test(nonceHex) ||
        nonceHex.length % 2 !== 0 ||
        !Number.isInteger(difficulty) ||
        difficulty < 1 ||
        difficulty > 24 ||
        !challenge.token
    )
      throw new ForumError('Форум вернул некорректный L7 челлендж');

    const nonce = Buffer.from(nonceHex, 'hex');
    const buffer = Buffer.alloc(nonce.length + 8);
    nonce.copy(buffer);

    const mask = (0xffffffff << (32 - difficulty)) >>> 0;
    const started = Date.now();
    const hash = createHash('sha256');
    let counter: number | null = null;

    for (let value = 0; value < 0xffffffff; value++) {
      buffer.writeUInt32BE(value, nonce.length + 4);
      const digest = hash.copy().update(buffer).digest();
      if ((digest.readUInt32BE(0) & mask) === 0) {
        counter = value;
        break;
      }
      if (value % 4096 === 0) {
        if (Date.now() - started >= 60000) break;
        await new Promise<void>((resolve) => setImmediate(resolve));
      }
    }

    if (counter === null) throw new ForumError('Таймаут обхода DDoS форума');

    const verified = await this.requestPage(
        verify,
        signal,
        JSON.stringify({
          token: challenge.token,
          counter: String(counter),
          solve_ms: Date.now() - started,
          flow: challenge.flow ?? config.attr('data-flow') ?? '',
          delivery: '',
        }),
        { 'X-Requested-With': 'XMLHttpRequest' },
    );

    const verifiedBody = (await verified.json()) as { receipt?: string };
    if (verified.status !== 200 || !verifiedBody.receipt)
      throw new ForumError('DDoS форума отклонил реквест.');

    const confirmed = await this.requestPage(
        confirm,
        signal,
        JSON.stringify({ receipt: verifiedBody.receipt }),
        { 'X-Requested-With': 'XMLHttpRequest' },
    );

    await confirmed.body?.cancel();

    if (confirmed.status !== 200 || !this.#cookies.has('__Host-l7_clearance')) {
      const probe = await this.requestPage('/', signal);
      await probe.body?.cancel();
    }

    if (!this.#cookies.has('__Host-l7_clearance')) {
      throw new ForumError(
          'Куки для обхода DDoS форума истекли/неверные, нужно обновить',
      );
    }
  }

  private async load(
      resource: string,
      id: number,
      page = 1,
      data?: URLSearchParams | string,
      headers?: Record<string, string>,
  ): Promise<string> {
    if (
        !Number.isSafeInteger(id) ||
        id < 1 ||
        !Number.isSafeInteger(page) ||
        page < 1
    )
      throw new RangeError('ID и номер страницы должны быть >0.');

    const url =
        `${FORUM_URL}/${resource}/${id}/` + (page > 1 ? `page-${page}` : '');

    const signal = AbortSignal.timeout(this.timeout);

    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await this.requestPage(url, signal, data, headers);
        const html = await response.text();

        if (/id=["']l7-config["']/.test(html)) {
          if (attempt > 0)
            throw new ForumError(
                'DDoS форума отклоняет реквест, нужно обновить куки',
                response.status,
            );
          if (!this.#clearanceRequest) {
            this.#clearanceRequest = this.refreshClearance(html).finally(
                () => {
                  this.#clearanceRequest = null;
                },
            );
          }
          await this.#clearanceRequest;
          continue;
        }

        if (response.status === 401 || response.status === 403)
          throw new ForumError(
              'Форум не отдал содержимое, скорее всего неверные куки/слетела сессия',
              response.status,
          );

        if (response.status === 404)
          throw new ForumError(
              'Тема или раздел не найдены, либо у вас нет к ним доступа',
              404,
          );

        if (response.status !== 200)
          throw new ForumError(
              `Форум вернул HTTP ${response.status}`,
              response.status,
          );

        if (!html || /data-template=["']login["']/.test(html))
          throw new ForumError(
              'Форум вернул страницу входа, обнови куки',
          );

        return html;
      } catch (cause) {
        if (cause instanceof ForumError) throw cause;

        throw new ForumError(
            signal.aborted ? 'Тайм-аут от форума' : 'Ошибка запроса к форуму',
            undefined,
            { cause },
        );
      }
    }

    throw new ForumError('Не удалось загрузить страницу форума');
  }

  async getThread(id: number, page = 1): Promise<Thread> {
    return parseThread(await this.load('threads', id, page), id, page);
  }

  async getSection(id: number, page = 1): Promise<Section> {
    return parseSection(await this.load('forums', id, page), id, page);
  }

  async getThreads(sectionId: number, page = 1): Promise<ThreadSummary[]> {
    return (await this.getSection(sectionId, page)).threads;
  }

  async getPost(id: number): Promise<Post> {
    return parsePost(await this.load('posts', id), id);
  }

  async getMember(id: number): Promise<Member> {
    return parseMember(await this.load('members', id), id);
  }
}