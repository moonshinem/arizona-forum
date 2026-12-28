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

const postId = Number(process.argv[2]);

if (!Number.isSafeInteger(postId) || postId < 1) {
    console.error('Укажите ID поста: tsx examples/post.ts <postId>');
    process.exit(1);
}

const post = await forum.getPost(postId);

console.log(`Пост #${post.id ?? '?'} от ${post.author.name ?? '—'}`);
console.log(`URL: ${post.url ?? '—'}`);
console.log(`Дата: ${post.createdAt ?? '—'}`);
console.log(`Ссылок: ${post.links.length}`);

if (post.links.length) {
    console.log('\nСсылки:');
    for (const link of post.links) console.log(' - ' + link);
}

console.log('\nТекст:\n');
console.log(post.text);