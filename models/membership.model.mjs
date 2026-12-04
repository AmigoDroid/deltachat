import { one, all, run } from '../database/connection.mjs';
import { fail } from '../utils/common.mjs';
export function member(id, u) {
    const c = one('SELECT c.*,m.read_seq,m.role,m.joined_seq FROM chats c JOIN members m ON m.chat_id=c.id WHERE c.id=? AND m.user_id=?', id, u);
    if (!c)
        fail(404, 'Conversa não encontrada');
    return c;
}
export function receipts(chatId) {
    return all('SELECT user_id,read_seq,delivered_seq,joined_seq FROM members WHERE chat_id=?', chatId);
}
export function updateReceipt(delivered, read, chatId, userId, minDelivered, minRead) {
    return run('UPDATE members SET delivered_seq=MAX(delivered_seq,?),read_seq=MAX(read_seq,?) WHERE chat_id=? AND user_id=? AND (delivered_seq<? OR read_seq<?)', delivered, read, chatId, userId, minDelivered, minRead);
}
export function addMember(chatId, userId) {
    const seq = one('SELECT COALESCE(MAX(seq),0) n FROM messages WHERE chat_id=?', chatId).n;
    return run('INSERT OR IGNORE INTO members(chat_id,user_id,joined_seq,read_seq,delivered_seq) VALUES(?,?,?,?,?)', chatId, userId, seq, seq, seq);
}
export function removeMember(chatId, userId) {
    return run('DELETE FROM members WHERE chat_id=? AND user_id=?', chatId, userId);
}
