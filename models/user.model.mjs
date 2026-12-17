import { one, all, run } from '../database/connection.mjs';
import { clients } from '../realtime/clients.mjs';
export function publicUser(u) {
    return { id: u.id, username: u.username, name: u.name, bio: u.bio, avatar: u.avatar, last_seen: u.last_seen, online: clients.has(u.id) };
}
export function accountConflict(username, email) {
    return one('SELECT 1 FROM users WHERE username=? OR email=?', username, email);
}
export function insertUser(id, username, email, password, name, created) {
    return run('INSERT INTO users(id,username,email,password,name,created) VALUES(?,?,?,?,?,?)', id, username, email, password, name, created);
}
export function findByLogin(username, email) {
    return one('SELECT * FROM users WHERE username=? OR email=?', username, email);
}
export function currentPassword(id) {
    return one('SELECT password FROM users WHERE id=?', id);
}
export function markVerified(id) {
    return run('UPDATE users SET verified=1 WHERE id=?', id);
}
export function updatePassword(password, id) {
    return run('UPDATE users SET password=? WHERE id=?', password, id);
}
export function verifiedUser(id) {
    return one('SELECT 1 FROM users WHERE id=? AND verified=1', id);
}
export function updateLastSeen(lastSeen, id) {
    return run('UPDATE users SET last_seen=? WHERE id=?', lastSeen, id);
}
export function updateProfile(name, bio, avatar, id) {
    return run('UPDATE users SET name=?,bio=?,avatar=? WHERE id=?', name, bio, avatar, id);
}
export function findUser(id) {
    return one('SELECT * FROM users WHERE id=?', id);
}
export function searchUsers(id, username, name) {
    return all("SELECT * FROM users WHERE verified=1 AND username NOT LIKE 'sup^_%' ESCAPE '^' AND id<>? AND (instr(lower(username),lower(?))>0 OR instr(lower(name),lower(?))>0) LIMIT 30", id, username, name);
}
export function userExists(id) {
    return one('SELECT 1 FROM users WHERE id=?', id);
}
