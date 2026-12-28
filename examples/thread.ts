import { ArizonaForum } from 'arizona-forum';

const forum = new ArizonaForum({
    cookies: {
        '__Host-l7_clearance': '', // вставь куки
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