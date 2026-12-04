import { editMessage, deleteMessage, upsertReaction, deleteReaction, addStar, removeStar, listStars, messageRow, getMessage } from '../models/message.model.mjs';
import { body, json } from '../utils/http.mjs';
import { clean, fail, now } from '../utils/common.mjs';
import { broadcastChat } from '../realtime/events.mjs';
export async function messageController({ req, res, url, path, method, ip, u, id }) {
    const mm = /^\/api\/messages\/([a-f0-9-]+)\/(edit|delete|react|star)$/.exec(path);
    if (mm && method === 'POST') {
        const [, mid, action] = mm, b = await body(req), m = getMessage(mid, id);
        if (m.deleted && action !== 'star')
            fail(400, 'Mensagem apagada');
        if (action === 'edit' || action === 'delete') {
            if (m.sender !== id)
                fail(403, 'Somente o remetente');
            if (action === 'edit') {
                if (m.kind !== 'text' || !clean(b.body, 8000))
                    fail(400, 'Texto inválido');
                editMessage(clean(b.body, 8000), now(), mid);
            }
            else
                deleteMessage('', mid);
        }
        if (action === 'react') {
            const e = clean(b.emoji, 16);
            if (e)
                upsertReaction(mid, id, e);
            else
                deleteReaction(mid, id);
        }
        if (action === 'star') {
            if (b.enabled)
                addStar(id, mid);
            else
                removeStar(id, mid);
        }
        broadcastChat(m.chat_id, 'message', { message_id: mid });
        return json(res, 200, { ok: true });
    }
    if (method === 'GET' && path === '/api/stars')
        return json(res, 200, listStars(id).map(x => messageRow(x, id)));
    return false;
}
