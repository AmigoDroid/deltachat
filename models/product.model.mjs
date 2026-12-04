import { db, all, one, run } from '../database/connection.mjs';
import { visibleMessage } from './visibility.model.mjs';
import { now } from '../utils/common.mjs';
export function transaction(fn) {
    db.exec('BEGIN IMMEDIATE');
    try { const result = fn(); db.exec('COMMIT'); return result; }
    catch (e) { db.exec('ROLLBACK'); throw e; }
}
export function groupMember(chat, user) {
    return one('SELECT * FROM members WHERE chat_id=? AND user_id=?', chat, user);
}
export function setRole(chat, user, role) {
    run('UPDATE members SET role=? WHERE chat_id=? AND user_id=?', role, chat, user);
}
export function setGroup(chat, title, description, adminsOnly, editAdminsOnly) {
    run('UPDATE chats SET title=?,description=?,admins_only=?,edit_admins_only=? WHERE id=?', title, description, adminsOnly, editAdminsOnly, chat);
}
export function transferOwner(chat, owner) {
    run('UPDATE chats SET owner=? WHERE id=?', owner, chat);
    if (owner) setRole(chat, owner, 'admin');
}
export function nextOwner(chat, user) {
    return one("SELECT user_id FROM members WHERE chat_id=? AND user_id<>? ORDER BY role='admin' DESC, joined_seq, user_id LIMIT 1", chat, user)?.user_id || null;
}
export function hideMessage(user, message) {
    run('INSERT OR IGNORE INTO hidden_messages VALUES(?,?)', user, message);
}
export function pinMessage(chat, message) {
    run('UPDATE chats SET pinned_message=? WHERE id=?', message, chat);
}
export function setDisappearing(chat, seconds) {
    run('UPDATE chats SET disappearing_seconds=? WHERE id=?', seconds, chat);
}
export function createPoll(message, options) {
    options.forEach((label, idx) => run('INSERT INTO poll_options VALUES(?,?,?)', message, idx, label));
}
export function pollData(message, user) {
    const options = all('SELECT o.idx,o.label,(SELECT count(*) FROM poll_votes v WHERE v.message_id=o.message_id AND v.option_idx=o.idx) votes FROM poll_options o WHERE o.message_id=? ORDER BY o.idx', message);
    return { options, selected: one('SELECT option_idx FROM poll_votes WHERE message_id=? AND user_id=?', message, user)?.option_idx ?? null };
}
export function vote(message, user, option) {
    if (option === null) { run('DELETE FROM poll_votes WHERE message_id=? AND user_id=?', message, user); return true; }
    if (!one('SELECT 1 FROM poll_options WHERE message_id=? AND idx=?', message, option)) return false;
    run('INSERT INTO poll_votes VALUES(?,?,?) ON CONFLICT(message_id,user_id) DO UPDATE SET option_idx=excluded.option_idx', message, user, option);
    return true;
}
export function searchMessages(user, query, chat) {
    // Aspas literais impedem que operadores FTS digitados pelo usuário alterem a consulta.
    const terms = query.trim().split(/\s+/).slice(0, 10).map(t => '"' + t.replaceAll('"', '""') + '"').join(' AND ');
    if (!terms) return [];
    return all(`SELECT m.*,u.name sender_name,c.title chat_title FROM message_search
        JOIN messages m ON m.seq=message_search.rowid JOIN members p ON p.chat_id=m.chat_id
        JOIN users u ON u.id=m.sender JOIN chats c ON c.id=m.chat_id
        WHERE message_search MATCH ? AND p.user_id=? AND m.deleted=0 AND ${visibleMessage()}
        AND (? IS NULL OR m.chat_id=?) ORDER BY m.seq DESC LIMIT 50`, terms, user, chat, chat);
}
export function expireMessages() {
    // A autorização já exclui mensagens vencidas, mesmo antes desta limpeza periódica.
    const affected = all('SELECT DISTINCT chat_id FROM messages WHERE expires_at<=? AND deleted=0', now());
    run("UPDATE messages SET deleted=1,body='',upload_id=NULL WHERE expires_at<=? AND deleted=0", now());
    return affected;
}
export function listSessions(user) {
    return all('SELECT hash id,expiry FROM sessions WHERE user_id=? AND expiry>? ORDER BY expiry DESC', user, now());
}
export function revokeSession(user, session) {
    return run('DELETE FROM sessions WHERE user_id=? AND hash=?', user, session).changes;
}

export function setGroupAvatar(chat, avatar) { run('UPDATE chats SET avatar=? WHERE id=?',avatar,chat); }
export function inviteInfo(chat) { return one('SELECT approval,expiry FROM group_invites WHERE chat_id=?',chat); }
export function makeInvite(chat, hash, approval, expiry) {
    run('INSERT INTO group_invites VALUES(?,?,?,?) ON CONFLICT(chat_id) DO UPDATE SET token_hash=excluded.token_hash,approval=excluded.approval,expiry=excluded.expiry',chat,hash,approval,expiry);
}
export function revokeInvite(chat) { run('DELETE FROM group_invites WHERE chat_id=?',chat); run('DELETE FROM group_requests WHERE chat_id=?',chat); }
export function lookupInvite(hash) { return one('SELECT i.*,c.owner FROM group_invites i JOIN chats c ON c.id=i.chat_id WHERE i.token_hash=? AND i.expiry>? AND c.owner IS NOT NULL',hash,now()); }
export function requestJoin(chat,user) { run('INSERT OR IGNORE INTO group_requests VALUES(?,?,?)',chat,user,now()); }
export function joinRequests(chat) { return all('SELECT r.user_id,u.name,u.username,r.created FROM group_requests r JOIN users u ON u.id=r.user_id WHERE r.chat_id=? ORDER BY r.created LIMIT 100',chat); }
export function hasRequest(chat,user) { return !!one('SELECT 1 FROM group_requests WHERE chat_id=? AND user_id=?',chat,user); }
export function clearRequest(chat,user) { run('DELETE FROM group_requests WHERE chat_id=? AND user_id=?',chat,user); }
export function contacts(user) { return all('SELECT u.*,c.favorite FROM contacts c JOIN users u ON u.id=c.target WHERE c.owner=? AND u.verified=1 ORDER BY c.favorite DESC,u.name COLLATE NOCASE',user); }
export function saveContact(user,target,favorite) { run('INSERT INTO contacts VALUES(?,?,?) ON CONFLICT(owner,target) DO UPDATE SET favorite=excluded.favorite',user,target,Number(favorite)); }
export function removeContact(user,target) { run('DELETE FROM contacts WHERE owner=? AND target=?',user,target); }
export function createReport(id,reporter,target,message,reason) { run('INSERT INTO reports(id,reporter,target,message_id,reason,created) VALUES(?,?,?,?,?,?)',id,reporter,target,message,reason,now()); }
