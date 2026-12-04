import { visibleMessage } from '../models/visibility.model.mjs';
import { all, one } from '../database/connection.mjs';
import { clients, push, writeEvent } from './clients.mjs';

// Messages are the durable source of truth; no extra queue or polling table.
const base = `SELECT m.seq,m.id message_id,m.chat_id,m.kind,substr(m.body,1,160) preview,
 u.name sender_name,c.title chat_title,c.kind chat_kind
 FROM messages m JOIN members x ON x.chat_id=m.chat_id
 JOIN users u ON u.id=m.sender JOIN chats c ON c.id=m.chat_id
 LEFT JOIN prefs p ON p.user_id=x.user_id AND p.chat_id=m.chat_id
 WHERE x.user_id=? AND m.sender<>x.user_id AND m.deleted=0 AND m.seq>x.read_seq
 AND ${visibleMessage("m", "x")} AND COALESCE(p.muted,0)=0 AND NOT EXISTS (SELECT 1 FROM blocks b
 WHERE (b.owner=x.user_id AND b.target=m.sender) OR (b.owner=m.sender AND b.target=x.user_id))`;
export function replayNotifications(res, user, after) {
    const cursor = one('SELECT COALESCE(MAX(seq),0) n FROM messages').n;
    const rows = all(base + ' AND m.seq>? AND m.seq<=? ORDER BY m.seq DESC LIMIT 100', user, after > cursor ? 0 : after, cursor).reverse();
    for (const row of rows) writeEvent(res, 'notification:message', row);
    writeEvent(res, 'notification:cursor', { seq: cursor });
}
export function notifyMessage(user, message) {
    if (![...(clients.get(user) || [])].some(res => res.dcNative)) return;
    const row = one(base + ' AND m.id=?', user, message);
    if (row) push(user, 'notification:message', row);
}
