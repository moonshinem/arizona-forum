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
    console.error('Укажите ID раздела: tsx examples/threads.ts <sectionId> [page]');
    process.exit(1);
}

const threads = await forum.getThreads(sectionId, page);

console.log(`Тем в разделе #${sectionId} (стр. ${page}): ${threads.length}`);

for (const thread of threads) {
    console.log(`${thread.id}\t${thread.title}\t${thread.lastReplyAt ?? '—'}`);
}