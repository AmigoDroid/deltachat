import { run } from '../database/connection.mjs';
export function deleteUserSessions(id) {
    return run('DELETE FROM sessions WHERE user_id=?', id);
}
export function deleteSession(hash) {
    return run('DELETE FROM sessions WHERE hash=?', hash);
}
