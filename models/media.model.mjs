import { visibleMessage } from './visibility.model.mjs';
import { one, run } from '../database/connection.mjs';
import { fail, now } from '../utils/common.mjs';
export function uploadOwn(id, u) {
    if (!id || !one('SELECT 1 FROM uploads WHERE id=? AND owner=?', id, u))
        fail(400, 'Arquivo inválido');
}
export function canMedia(id, u) {
    return one(`SELECT 1 FROM uploads a WHERE a.id=? AND (a.owner=? OR EXISTS(SELECT 1 FROM messages m JOIN members p ON p.chat_id=m.chat_id WHERE m.upload_id=a.id AND m.deleted=0 AND p.user_id=? AND ${visibleMessage()}) OR EXISTS(SELECT 1 FROM chats c JOIN members gm ON gm.chat_id=c.id WHERE c.avatar=a.id AND gm.user_id=?) OR EXISTS(SELECT 1 FROM users z WHERE z.avatar=a.id AND z.verified=1) OR EXISTS(SELECT 1 FROM statuses s JOIN members m ON m.user_id=s.owner JOIN members p ON p.chat_id=m.chat_id WHERE s.upload_id=a.id AND s.created>? AND p.user_id=? AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.owner=s.owner AND b.target=?) OR (b.owner=? AND b.target=s.owner))))`, id, u, u, u, now() - 86400000, u, u, u);
}
export const allowedMime = /^(image\/(jpeg|png|gif|webp|heic|heif)|video\/(mp4|webm|quicktime|3gpp)|audio\/(webm|ogg|mp4|mpeg|wav|aac|3gpp|x-m4a)|application\/(pdf|octet-stream))$/;
export function isImage(id) {
    return one('SELECT mime FROM uploads WHERE id=?', id)?.mime.startsWith('image/');
}
export function uploadMime(id) {
    return one('SELECT mime FROM uploads WHERE id=?', id);
}
export function insertUpload(id, owner, mime, size, name, created) {
    return run('INSERT INTO uploads VALUES(?,?,?,?,?,?)', id, owner, mime, size, name, created);
}
export function findUpload(id) {
    return one('SELECT * FROM uploads WHERE id=?', id);
}
