import { load, type CheerioAPI, type Cheerio } from 'cheerio';
import type { AnyNode } from 'domhandler';
import { ForumError } from './error.js';

export const FORUM_URL = 'https://forum.arizona-rp.com';

const clean = (text: string): string => text.replace(/\s+/g, ' ').trim();

function entityId(value: string | undefined, type: string): number | null {
  const match = value?.match(
      new RegExp(`/${type}/(?:[^/?#]*\\.)?(\\d+)(?:[/?#]|$)`),
  );
  return match ? Number(match[1]) : null;
}

function absoluteURL(value: string | undefined): string | null {
  if (!value) return null;

  try {
    const url = new URL(value, FORUM_URL);
    return ['https:', 'http:'].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

function totalPages($: CheerioAPI, page: number): number {
  const pages = [page];

  $('.pageNav-page a, .pageNav-jump, .pageNavSimple-el').each((_, element) => {
    const link = $(element);
    const number = Number(link.attr('data-page') ?? link.text().trim());

    if (Number.isSafeInteger(number) && number > 0) pages.push(number);

    const match = link.attr('href')?.match(/\/page-(\d+)/);
    if (match) pages.push(Number(match[1]));

    const label = link.attr('title') ?? link.text();
    const lastPage = label.match(/(?:из|of)\s+(\d+)/i);
    if (lastPage) pages.push(Number(lastPage[1]));
  });

  return Math.max(...pages);
}

function parseContent($: CheerioAPI, content: Cheerio<AnyNode>) {
  const contentHTML = content.html() ?? '';
  const links: string[] = [];

  content
      .find('a[href], img[src], img[data-src], iframe[src]')
      .each((_, element) => {
        const node = $(element);
        const url = absoluteURL(
            node.attr('href') ?? node.attr('data-src') ?? node.attr('src'),
        );
        if (url) links.push(url);
      });

  content.find('[data-media-site-id]').each((_, element) => {
    const node = $(element);
    const site = node.attr('data-media-site-id')?.toLowerCase();
    const key = node.attr('data-media-key') ?? node.attr('data-media-id');

    if (!key || !/^[\w-]+$/.test(key)) return;

    if (site === 'youtube')
      links.push(`https://www.youtube.com/watch?v=${key}`);
    if (site === 'rutube') links.push(`https://rutube.ru/video/${key}/`);
    if (['vk', 'vkvideo'].includes(site ?? '') && /^-?\d+_\d+$/.test(key)) {
      links.push(`https://vkvideo.ru/video${key}`);
    }
  });

  content.find('script, style').remove();
  content.find('br').replaceWith('\n');
  content.find('p, div, li, blockquote, tr, h1, h2, h3').append('\n');

  const text = content
      .text()
      .split('\n')
      .map((line) => line.replace(/[\t ]+/g, ' ').trim())
      .filter(Boolean)
      .join('\n');

  for (const match of text.matchAll(/https?:\/\/[^\s<>"\]]+/g)) {
    const url = absoluteURL(match[0].replace(/[.,;!)]+$/, ''));
    if (url) links.push(url);
  }

  return { text, html: contentHTML, links: [...new Set(links)] };
}

type Nodes = Cheerio<AnyNode>;

function author(node: Nodes, fallback?: Nodes) {
  const href = node.attr('href');
  const id =
      Number(node.attr('data-user-id') ?? fallback?.attr('data-user-id')) ||
      entityId(href, 'members');

  return {
    id,
    name: clean(node.text()) || fallback?.attr('data-author') || null,
    url: absoluteURL(href) ?? (id ? `${FORUM_URL}/members/${id}/` : null),
  };
}

function prefix(title: Nodes) {
  const name = clean(title.find('.label').first().text());
  const href = title.find('a[href*="prefix_id="]').first().attr('href');

  return name
      ? { name, id: Number(href?.match(/[?&]prefix_id=(\d+)/)?.[1]) || null }
      : null;
}

const postSelector = '.message--post, .message[data-content^="post-"]';

function readPost($: CheerioAPI, post: Nodes) {
  const key = post.attr('data-content') ?? post.attr('id');
  const id = Number(key?.match(/^(?:js-)?post-(\d+)$/)?.[1]) || null;
  const body = post.find('.message-body .bbWrapper').first();
  const content = body.length ? body : post.find('.bbWrapper').first();

  if (!content.length) throw new ForumError('Не найдено содержимое сообщения');

  const user = post
      .find(
          '.message-userDetails .username, .message-name .username, .message-author .username',
      )
      .first();

  return {
    id,
    url: id ? `${FORUM_URL}/posts/${id}/` : null,
    author: author(user, post),
    createdAt:
        post.find('.message-attribution time').first().attr('datetime') ?? null,
    ...parseContent($, content.clone()),
  };
}

export function parsePost(html: string, id: number) {
  const $ = load(html);
  const post = $(postSelector)
      .filter((_, el) =>
          $(el).is(`[data-content="post-${id}"], #post-${id}, #js-post-${id}`),
      )
      .first();

  if (!post.length) throw new ForumError('Сообщение не найдено на странице');

  return readPost($, post);
}

export function parseThread(html: string, id: number, page = 1) {
  const $ = load(html);
  const title = $('h1.p-title-value').length
      ? $('h1.p-title-value').first()
      : $('h1').first();

  const posts = $(postSelector)
      .toArray()
      .map((el) => readPost($, $(el)));

  if (!title.length || !posts.length)
    throw new ForumError('Не удалось распознать тему');

  const label = prefix(title);
  title.find('.label, .labelLink, .label-append').remove();

  const section = $('.p-breadcrumbs a[href*="/forums/"]').last();
  const user = $('.p-description .username').first();
  const first = page === 1 ? posts[0] : null;

  return {
    id,
    url: `${FORUM_URL}/threads/${id}/`,
    title: clean(title.text()),
    prefix: label,
    author: user.length ? author(user) : (first?.author ?? null),
    createdAt:
        $('.p-description time').first().attr('datetime') ??
        first?.createdAt ??
        null,
    section: section.length
        ? {
          id: entityId(section.attr('href'), 'forums'),
          title: clean(section.text()),
        }
        : null,
    isClosed:
        $(
            '.thread-is-locked, .blockStatus-message--locked, .blockStatus-message--threadLocked, .blockStatus-message--closed',
        ).length > 0,
    isPinned: $('.thread-is-sticky, .blockStatus-message--sticky').length > 0,
    page,
    totalPages: totalPages($, page),
    posts,
  };
}

function readSummary(row: Nodes, id: number, title: string) {
  return {
    id,
    url: `${FORUM_URL}/threads/${id}/`,
    title,
    prefix: prefix(row.find('.structItem-title')),
    author: author(row.find('.structItem-parts .username').first(), row),
    createdAt:
        row
            .find('.structItem-startDate time, .structItem-parts time')
            .first()
            .attr('datetime') ?? null,
    lastReplyAt:
        row
            .find('.structItem-latestDate time, .structItem-cell--latest time')
            .last()
            .attr('datetime') ?? null,
    isClosed:
        row.hasClass('is-locked') ||
        row.find('.structItem-status--locked').length > 0,
    isPinned:
        row.hasClass('is-sticky') ||
        row.find('.structItem-status--sticky').length > 0,
  };
}

export function parseSection(html: string, id: number, page = 1) {
  const $ = load(html);

  if (!$('.structItemContainer, [data-template="forum_view"]').length)
    throw new ForumError('Не удалось распознать раздел');

  const threads = new Map<number, ReturnType<typeof readSummary>>();

  $('.structItem--thread').each((_, el) => {
    const row = $(el);
    const link = row
        .find('.structItem-title a[href*="/threads/"]')
        .not('.labelLink, [href*="prefix_id="]')
        .first();

    const threadId = entityId(link.attr('href'), 'threads');

    if (threadId && !threads.has(threadId))
      threads.set(threadId, readSummary(row, threadId, clean(link.text())));
  });

  return {
    id,
    url: `${FORUM_URL}/forums/${id}/`,
    title: clean($('h1.p-title-value, h1').first().text()),
    page,
    totalPages: totalPages($, page),
    threads: [...threads.values()],
  };
}

export function parseMember(html: string, id: number) {
  const $ = load(html);
  const name = clean(
      $('.memberHeader-name .username, .memberHeader-name.username')
          .first()
          .text(),
  );

  if (!name) throw new ForumError('Не удалось распознать профиль');

  return {
    id,
    url: `${FORUM_URL}/members/${id}/`,
    name,
    title: clean($('.memberHeader .userTitle').first().text()) || null,
    avatar: absoluteURL($('.memberHeader-avatar img').first().attr('src')),
  };
}

export type Thread = ReturnType<typeof parseThread>;
export type Post = ReturnType<typeof parsePost>;
export type Section = ReturnType<typeof parseSection>;
export type ThreadSummary = Section['threads'][number];
export type Member = ReturnType<typeof parseMember>;