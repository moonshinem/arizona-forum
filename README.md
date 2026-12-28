<div align="center">

# Arizona Forum

**Строго типизированный TypeScript-клиент для парсинга и работы с форумом Arizona RP.**  
Получайте темы, разделы, сообщения и профили пользователей в виде удобных JS-объектов.

<p align="center">
    <img src="https://img.shields.io/badge/Node.js-22.13+-339933?style=flat-square&logo=node.js&logoColor=white"/>
    <img src="https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript"/>
    <img src="https://img.shields.io/badge/Cheerio-1.x-E88E3C?style=flat-square"/>
    <img src="https://img.shields.io/badge/Axios-1.x-5A29E4?style=flat-square&logo=axios&logoColor=white"/>
    <img src="https://img.shields.io/badge/tsx-4.x-3178C6?style=flat-square"/>
</p>

</div>

---

## 📦 Установка и сборка

Установите зависимости и соберите проект (скомпилированный JS и `.d.ts` декларации появятся в директории `dist/`):

```bash
npm ci
npm run build
```

---

## 🚀 Быстрый старт

### Пример использования

Передайте ID темы аргументом при запуске скрипта (например, `node index.ts 9049441`). Для прохождения L7-защиты и чтения закрытых разделов укажите актуальные cookies из браузера:

```typescript
import { ArizonaForum } from 'arizona-forum';

const forum = new ArizonaForum({
    cookies: {
        '__Host-l7_clearance': '',
        xf_session: '',
        xf_user: '',
        xf_csrf: '',
        xf_tfa_trust: '',
    },
    timeout: 30000,
});

const threadId = Number(process.argv[2]);
const thread = await forum.getThread(threadId);

console.log(`Тема #${thread.id}: ${thread.title}`);
console.log(`URL: ${thread.url}`);
console.log(`Страница: ${thread.page} из ${thread.totalPages}`);

if (thread.prefix) console.log(`Префикс: ${thread.prefix.name}`);
if (thread.section) console.log(`Раздел: ${thread.section.title}`);

console.log(
    `Автор: ${thread.author?.name ?? '—'} (${thread.author?.url ?? '—'})`,
);
console.log(`Создана: ${thread.createdAt ?? '—'}`);
console.log(
    `Закрыта: ${thread.isClosed ? 'да' : 'нет'} | Закреплена: ${thread.isPinned ? 'да' : 'нет'}`,
);
console.log(`Сообщений на странице: ${thread.posts.length}`);

for (const post of thread.posts) {
    console.log('\n' + '—'.repeat(60));
    console.log(`Пост #${post.id ?? '?'} от ${post.author.name ?? '—'}`);
    console.log(`Дата: ${post.createdAt ?? '—'}`);
    console.log(`URL: ${post.url ?? '—'}`);
    console.log(`Ссылок: ${post.links.length}`);

    const preview =
        post.text.length > 200 ? post.text.slice(0, 200) + '…' : post.text;
    console.log(`\n${preview}`);
}
```

> **Примечание:** Клиент хранит cookies в памяти экземпляра и автоматически обновляет их при получении заголовков `Set-Cookie` от сервера. Для работы с разными сессиями создавайте отдельные инстансы `ArizonaForum`.

---

## ⚙️ Конфигурация клиента

Все поля объекта настроек в конструкторе `new ArizonaForum(options)` опциональны:

| Параметр | Тип | По умолчанию | Описание |
| :--- | :--- | :--- | :--- |
| `cookies` | `Record<string, string>` | `{}` | Cookies сессии XenForo и L7-защиты (`__Host-l7_clearance`, `xf_session`, `xf_user`, `xf_csrf`, `xf_tfa_trust`). |
| `timeout` | `number` | `30000` | Максимальное время ожидания ответа от сервера (в мс). |
| `fetch` | `typeof fetch` | `globalThis.fetch` | Кастомная реализация `fetch` (например, для проксирования запросов). |

---

## 📚 Справочник API

Все числовые идентификаторы (`id`, `sectionId`, `page`) должны быть положительными целыми числами (`>= 1`).

| Метод | Возвращаемый тип | Описание |
| :--- | :--- | :--- |
| `getThread(id, page = 1)` | `Promise<Thread>` | Метаданные темы (заголовок, URL, раздел, префикс, статусы) и массив постов выбранной страницы. |
| `getSection(id, page = 1)` | `Promise<Section>` | Информация о разделе, пагинация и список тем (без дубликатов ID). |
| `getThreads(sectionId, page = 1)` | `Promise<ThreadSummary[]>` | Только массив кратких сводок по темам с указанной страницы раздела. |
| `getPost(id)` | `Promise<Post>` | Конкретное сообщение по его ID, включая данные автора, текст, HTML и ссылки. |
| `getMember(id)` | `Promise<Member>` | Профиль пользователя: никнейм, статус (`title`), ссылка на профиль и аватар. |

### Особенности возвращаемых данных

* **Пагинация:** Значение `totalPages` парсится из HTML-навигации. Если на странице всего одна страница или блок навигации скрыт, вернётся запрошенный номер страницы.
* **Статусы и метаданные темы:** У тем (`Thread` и `ThreadSummary`) доступны объект `prefix` (`prefix.name`), информация о разделе (`section.title`), прямая ссылка `url`, а также булевы флаги `isPinned` (закреплена) и `isClosed` (закрыта). У кратких сводок также есть `lastReplyAt`.
* **Даты и null-значения:** Все даты отдаются строками из HTML-атрибутов `datetime`. Отсутствующие в вёрстке поля возвращаются как `null`.
* **Контент постов:** Объект `Post` содержит очищенный `text`, сырой фрагмент `html` и массив уникальных ссылок `links`. *Перед рендерингом `html` в браузере обязательно пропускайте его через санитайзер (например, DOMPurify).*

---

## ⚠️ Обработка ошибок

Клиент выбрасывает кастомное исключение `ForumError` при сетевых сбоях, таймаутах, HTTP-ошибках или изменении вёрстки форума.

```typescript
import { ArizonaForum, ForumError } from 'arizona-forum';

try {
  const post = await forum.getPost(99999999);
} catch (err) {
  if (err instanceof ForumError) {
    console.error(`Ошибка форума [HTTP ${err.status ?? 'N/A'}]: ${err.message}`);
  }
}
```

* **`401` / `403`** — нет прав доступа или истекли куки `__Host-l7_clearance` / `xf_session`.
* **`404`** — тема, пост или пользователь не найдены (либо нет доступа к просмотру соответствующих ресурсов).
* **Без статуса (`undefined`)** — сработал таймаут, форум вернул страницу авторизации со статусом `200` или сработала защита от DDoS.
* **`RangeError` / `TypeError`** — выбрасываются синхронно или при вызове метода, если передан некорректный ID, номер страницы (`< 1`), невалидный таймаут или некорректные значения cookies.

---

## 🤝 Благодарности

Отдельное спасибо **[deryst1k](https://github.com/deryst1k)** за ресёрч и реализацию обхода DDoS-защиты форума Arizona RP.
