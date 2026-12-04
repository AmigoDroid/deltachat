import { one, all, run } from '../database/connection.mjs';
import { fail } from '../utils/common.mjs';
import { member } from './membership.model.mjs';
export function messageRow(row, u) {
    if (!row)
        return null;
    const { password, ...safe } = row;
    return { ...safe, body: row.deleted ? '' : row.body, upload_id: row.deleted ? null : row.upload_id, reactions: row.deleted ? [] : all('SELECT user_id,emoji FROM reactions WHERE message_id=?', row.id), starred: !!one('SELECT 1 FROM stars WHERE user_id=? AND message_id=?', u, row.id) };
}
export function getMessage(id, u) {
    const row = one('SELECT m.*,u.name sender_name,a.mime,a.name file_name FROM messages m JOIN users u ON u.id=m.sender LEFT JOIN uploads a ON a.id=m.upload_id WHERE m.id=?', id);
    if (!row)
        fail(404, 'Mensagem não encontrada');
    member(row.chat_id, u);
    return row;
}
export function listMessages(chatId, before) {
    return all('SELECT m.*,u.name sender_name,a.mime,a.name file_name FROM messages m JOIN users u ON u.id=m.sender LEFT JOIN uploads a ON a.id=m.upload_id WHERE m.chat_id=? AND m.seq<? ORDER BY m.seq DESC LIMIT 50', chatId, before);
}
export function findClientMessage(sender, clientId) {
    return one('SELECT id,chat_id FROM messages WHERE sender=? AND client_id=?', sender, clientId);
}
export function insertMessage(id, chatId, sender, kind, body, uploadId, replyTo, created, clientId) {
    return run('INSERT INTO messages(id,chat_id,sender,kind,body,upload_id,reply_to,created,client_id) VALUES(?,?,?,?,?,?,?,?,?)', id, chatId, sender, kind, body, uploadId, replyTo, created, clientId);
}
export function lastSequence(chatId) {
    return one('SELECT COALESCE(MAX(seq),0) n FROM messages WHERE chat_id=?', chatId);
}
export function editMessage(body, edited, id) {
    return run('UPDATE messages SET body=?,edited=? WHERE id=?', body, edited, id);
}
export function deleteMessage(body, id) {
    return run('UPDATE messages SET deleted=1,body=?,upload_id=NULL WHERE id=?', body, id);
}
export function upsertReaction(messageId, userId, emoji) {
    return run('INSERT INTO reactions VALUES(?,?,?) ON CONFLICT(message_id,user_id) DO UPDATE SET emoji=excluded.emoji', messageId, userId, emoji);
}
export function deleteReaction(messageId, userId) {
    return run('DELETE FROM reactions WHERE message_id=? AND user_id=?', messageId, userId);
}
export function addStar(userId, messageId) {
    return run('INSERT OR IGNORE INTO stars VALUES(?,?)', userId, messageId);
}
export function removeStar(userId, messageId) {
    return run('DELETE FROM stars WHERE user_id=? AND message_id=?', userId, messageId);
}
export function listStars(userId) {
    return all('SELECT m.*,u.name sender_name FROM stars s JOIN messages m ON m.id=s.message_id JOIN users u ON u.id=m.sender JOIN members p ON p.chat_id=m.chat_id AND p.user_id=s.user_id WHERE s.user_id=? ORDER BY m.seq DESC LIMIT 100', userId);
}
