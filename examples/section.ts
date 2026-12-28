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

const sectionId = Number(process.argv[2]);
const page = Number(process.argv[3] ?? 1);

if (!Number.isSafeInteger(sectionId) || sectionId < 1) {
    console.error('Укажите ID раздела: tsx examples/section.ts <sectionId> [page]');
    process.exit(1);
}

const section = await forum.getSection(sectionId, page);

console.log(`Раздел #${section.id}: ${section.title}`);
console.log(`URL: ${section.url}`);
console.log(`Страница: ${section.page} из ${section.totalPages}`);
console.log(`Тем на странице: ${section.threads.length}`);

for (const thread of section.threads) {
    console.log('\n' + '—'.repeat(60));
    console.log(`Тема #${thread.id}: ${thread.title}`);
    console.log(`URL: ${thread.url}`);
    console.log(`Автор: ${thread.author.name ?? '—'} (${thread.author.url ?? '—'})`);
    console.log(`Создана: ${thread.createdAt ?? '—'}`);
    console.log(`Последний ответ: ${thread.lastReplyAt ?? '—'}`);
    console.log(
        `Закрыта: ${thread.isClosed ? 'да' : 'нет'} | Закреплена: ${thread.isPinned ? 'да' : 'нет'}`,
    );
    if (thread.prefix) console.log(`Префикс: ${thread.prefix.name}`);
}