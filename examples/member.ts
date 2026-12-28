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

const memberId = Number(process.argv[2]);

if (!Number.isSafeInteger(memberId) || memberId < 1) {
    console.error('Укажите ID пользователя: tsx examples/member.ts <memberId>');
    process.exit(1);
}

const member = await forum.getMember(memberId);

console.log(`Пользователь #${member.id}: ${member.name}`);
console.log(`URL: ${member.url}`);
console.log(`Описание: ${member.title ?? '—'}`);
console.log(`Аватар: ${member.avatar ?? '—'}`);