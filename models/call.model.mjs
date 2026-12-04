import { one, all, run } from '../database/connection.mjs';
export function callHistory(caller, callee) {
    return all('SELECT c.*,a.name caller_name,b.name callee_name FROM calls c JOIN users a ON a.id=c.caller JOIN users b ON b.id=c.callee WHERE caller=? OR callee=? ORDER BY created DESC LIMIT 100', caller, callee);
}
export function insertCall(id, caller, callee, kind, state, created) {
    return run('INSERT INTO calls VALUES(?,?,?,?,?,?,NULL)', id, caller, callee, kind, state, created);
}
export function findParticipantCall(id, caller, callee) {
    return one('SELECT * FROM calls WHERE id=? AND (caller=? OR callee=?)', id, caller, callee);
}
export function acceptCall(id) {
    return run("UPDATE calls SET state='accepted' WHERE id=?", id);
}
