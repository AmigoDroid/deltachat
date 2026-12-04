import { all, run } from '../database/connection.mjs';
export function listRecentStatuses(since, userId) {
    return all(`SELECT s.*,u.name,u.avatar,a.mime FROM statuses s
        JOIN users u ON u.id=s.owner LEFT JOIN uploads a ON a.id=s.upload_id
        WHERE s.created>? AND (s.owner=? OR (
          EXISTS (SELECT 1 FROM members m JOIN members p ON p.chat_id=m.chat_id WHERE m.user_id=s.owner AND p.user_id=?)
          AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.owner=s.owner AND b.target=?) OR (b.owner=? AND b.target=s.owner))
        )) ORDER BY s.created DESC`, since, userId, userId, userId, userId);
}
export function insertStatus(id, owner, body, uploadId, created) {
    return run('INSERT INTO statuses VALUES(?,?,?,?,?)', id, owner, body, uploadId, created);
}
export function deleteStatus(id, owner) {
    return run('DELETE FROM statuses WHERE id=? AND owner=?', id, owner);
}
