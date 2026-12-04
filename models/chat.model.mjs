import { visibleMessage } from './visibility.model.mjs';
import { db, one, all, run } from '../database/connection.mjs';
import { publicUser } from './user.model.mjs';
import { messageRow } from './message.model.mjs';
export function chatUsers(id) {
    return all('SELECT user_id FROM members WHERE chat_id=?', id).map(r => r.user_id);
}
export function peers(id) {
    return all('SELECT DISTINCT b.user_id id FROM members a JOIN members b ON b.chat_id=a.chat_id WHERE a.user_id=? AND b.user_id<>?', id, id).map(r => r.id);
}
export function blocked(a, b) {
    return !!one('SELECT 1 FROM blocks WHERE (owner=? AND target=?) OR (owner=? AND target=?)', a, b, b, a);
}
export function chats(u) {
    return all(`SELECT c.*,m.read_seq,m.role,m.joined_seq,COALESCE(p.archived,0) archived,COALESCE(p.muted,0) muted,COALESCE(p.pinned,0) pinned,(SELECT COUNT(*) FROM messages x WHERE x.chat_id=c.id AND x.seq>m.read_seq AND x.sender<>m.user_id AND x.deleted=0 AND ${visibleMessage("x", "m")}) unread FROM members m JOIN chats c ON c.id=m.chat_id LEFT JOIN prefs p ON p.user_id=m.user_id AND p.chat_id=m.chat_id WHERE m.user_id=?`, u).map(c => {
        const users = all('SELECT u.*,m.role FROM members m JOIN users u ON u.id=m.user_id WHERE m.chat_id=?', c.id).map(row => ({...publicUser(row),role:row.role}));
        const other = users.find(x => x.id !== u);
        const last = one(`SELECT m.* FROM messages m JOIN members p ON p.chat_id=m.chat_id WHERE m.chat_id=? AND p.user_id=? AND ${visibleMessage()} ORDER BY m.seq DESC LIMIT 1`, c.id, u);
        const pin = c.pinned_message && one(`SELECT m.* FROM messages m JOIN members p ON p.chat_id=m.chat_id WHERE m.id=? AND m.chat_id=? AND p.user_id=? AND m.deleted=0 AND ${visibleMessage()}`, c.pinned_message, c.id, u); 
        return { ...c, pinned_message: pin?.id || null, pinned_preview: pin?.body || null, pinned_seq: pin?.seq || null, title: c.kind === 'direct' ? other?.name : c.title, users, last: last ? messageRow(last, u) : null };
    }).sort((a, b) => b.pinned - a.pinned || (b.last?.created || b.created) - (a.last?.created || a.created));
}
export function createChat(id, kind, title, created, owner, key, participants) {
    db.exec('BEGIN');
    try {
        run('INSERT INTO chats(id,kind,title,created,owner,direct_key) VALUES(?,?,?,?,?,?)', id, kind, title, created, owner, key);
        for (const participant of participants)
            run('INSERT INTO members(chat_id,user_id,role) VALUES(?,?,?)', id, participant, kind === 'group' && participant === owner ? 'admin' : 'member');
        db.exec('COMMIT');
    }
    catch (error) {
        db.exec('ROLLBACK');
        throw error;
    }
}
export function findDirectChat(key) {
    return one('SELECT id FROM chats WHERE direct_key=?', key);
}
export function getPrefs(userId, chatId) {
    return one('SELECT * FROM prefs WHERE user_id=? AND chat_id=?', userId, chatId);
}
export function savePrefs(userId, chatId, archived, muted, pinned) {
    return run('INSERT INTO prefs VALUES(?,?,?,?,?) ON CONFLICT(user_id,chat_id) DO UPDATE SET archived=excluded.archived,muted=excluded.muted,pinned=excluded.pinned', userId, chatId, archived, muted, pinned);
}
export function renameChat(title, id) {
    return run('UPDATE chats SET title=? WHERE id=?', title, id);
}
export function addBlock(owner, target) {
    return run('INSERT OR IGNORE INTO blocks VALUES(?,?)', owner, target);
}
export function removeBlock(owner, target) {
    return run('DELETE FROM blocks WHERE owner=? AND target=?', owner, target);
}
export function listBlocks(owner) {
    return all('SELECT u.* FROM blocks b JOIN users u ON u.id=b.target WHERE b.owner=?', owner);
}
