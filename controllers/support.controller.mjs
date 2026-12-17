/**
 * Suporte do DeltaTV Revenda Pro. O servidor do DeltaTV (com SUPPORT_SECRET) abre uma conversa por chamado e recebe
 * um link de acesso de uso único para a pessoa que vai conversar. Sem SUPPORT_SECRET, as rotas não existem.
 *
 * As contas criadas aqui ("sup_...") não têm senha nem e-mail real: só entram pelo link e só usam as conversas em que
 * foram colocadas (ver middlewares/support-guard.mjs).
 */
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { one, run } from '../database/connection.mjs';
import { origin, supportSecret } from '../config/env.mjs';
import { findByLogin, findUser, insertUser, markVerified } from '../models/user.model.mjs';
import { insertMessage } from '../models/message.model.mjs';
import { password } from '../services/password.service.mjs';
import { setSession } from '../services/session.service.mjs';
import { broadcastChat } from '../realtime/events.mjs';
import { body, json } from '../utils/http.mjs';
import { clean, fail, hash, now, uid } from '../utils/common.mjs';
import { rate } from '../middlewares/rate-limit.mjs';

const ID = /^[a-zA-Z0-9:_-]{3,80}$/;
const LINK_TTL_MS = 60_000;

// Só o backend do DeltaTV, na mesma máquina: quem vem pela internet passa pelo nginx, que muda o Host e põe o IP real.
function fromThisServer(req) {
    return ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)
        && !req.headers['x-real-ip'] && !req.headers['x-forwarded-for']
        && /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(req.headers.host || '');
}

function trusted(req) {
    const given = Buffer.from(String(req.headers.authorization || ''));
    const wanted = Buffer.from('Bearer ' + supportSecret);
    return given.length === wanted.length && timingSafeEqual(given, wanted);
}

async function externalUser(person) {
    const externalId = clean(person?.id, 80), name = clean(person?.name, 60) || 'Suporte';
    if (!ID.test(externalId))
        fail(400, 'Participante inválido');
    const username = 'sup_' + hash(externalId).slice(0, 26), email = username + '@support.invalid';
    let user = findByLogin(username, email);
    if (!user) {
        const unusable = await password(randomBytes(32).toString('hex'));
        // Outra requisição pode ter criado enquanto a senha era calculada.
        user = findByLogin(username, email);
        if (!user) {
            const id = uid();
            insertUser(id, username, email, unusable, name, now());
            markVerified(id);
            return id;
        }
    }
    run('UPDATE users SET name=? WHERE id=?', name, user.id);
    return user.id;
}

export async function supportController({ req, res, url, path, method, ip }) {
    if (!supportSecret)
        return false;
    if (path === '/api/integration/support' && method === 'POST' && fromThisServer(req)) {
        if (!trusted(req))
            fail(401, 'Não autorizado');
        const b = await body(req), ticket = clean(b.ticket, 64), title = clean(b.title, 80) || 'Suporte';
        if (!ID.test(ticket))
            fail(400, 'Chamado inválido');
        const requester = await externalUser(b.requester), viewer = await externalUser(b.viewer);
        const key = 'support:' + ticket;
        let chat = one('SELECT id FROM chats WHERE direct_key=?', key)?.id;
        let created = false;
        if (!chat) {
            chat = uid();
            run("INSERT INTO chats(id,kind,title,created,owner,direct_key) VALUES(?,'group',?,?,NULL,?)", chat, title, now(), key);
            run("INSERT INTO members(chat_id,user_id,role) VALUES(?,?,'member')", chat, requester);
            created = true;
        }
        // joined_seq fica 0: quem atende depois precisa ver a conversa desde o começo.
        run("INSERT OR IGNORE INTO members(chat_id,user_id,role) VALUES(?,?,?)", chat, viewer, viewer === requester ? 'member' : 'admin');
        // Chamado resolvido: só o atendimento escreve.
        run('UPDATE chats SET admins_only=? WHERE id=?', b.closed === true ? 1 : 0, chat);
        const first = clean(b.description, 4000);
        if (created && first)
            insertMessage(uid(), chat, requester, 'text', first, null, null, now(), 'support-open-' + ticket);
        broadcastChat(chat, 'refresh');
        const token = randomBytes(32).toString('hex');
        run("INSERT INTO codes(user_id,purpose,hash,expiry,attempts) VALUES(?,?,?,?,0) ON CONFLICT(user_id,purpose) DO UPDATE SET hash=excluded.hash,expiry=excluded.expiry",
            viewer, 'sso:' + chat, hash(token), now() + LINK_TTL_MS);
        return json(res, 200, { url: `${origin}/support/entry?token=${token}` });
    }
    if (path === '/support/entry' && method === 'GET') {
        rate('support-entry:' + ip, 30, 60000);
        const token = url.searchParams.get('token') || '';
        const row = /^[a-f0-9]{64}$/.test(token) && one("SELECT user_id,purpose,expiry FROM codes WHERE hash=? AND purpose LIKE 'sso:%'", hash(token));
        if (row)
            run('DELETE FROM codes WHERE user_id=? AND purpose=?', row.user_id, row.purpose);
        if (!row || row.expiry < now())
            fail(410, 'Este link expirou. Abra a conversa de novo pelo painel.');
        setSession(res, findUser(row.user_id), 1);
        res.writeHead(302, { Location: '/#chat=' + row.purpose.slice(4), 'Cache-Control': 'no-store' });
        res.end();
        return;
    }
    return false;
}
