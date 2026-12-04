import { uploadMime, uploadOwn } from '../models/media.model.mjs';
import { listRecentStatuses, insertStatus, deleteStatus } from '../models/status.model.mjs';
import { body, json } from '../utils/http.mjs';
import { clean, fail, now, uid } from '../utils/common.mjs';
import { peers } from '../models/chat.model.mjs';
import { push } from '../realtime/clients.mjs';
export async function statusController({ req, res, url, path, method, ip, u, id }) {
    if (path === '/api/status' && method === 'GET') {
        const own = listRecentStatuses(now() - 86400000, id);
        return json(res, 200, own);
    }
    if (path === '/api/status' && method === 'POST') {
        const b = await body(req), text = clean(b.body, 700), upload = b.upload_id || null;
        if (upload) {
            uploadOwn(upload, id);
            if (!/^(image|video)\//.test(uploadMime(upload).mime))
                fail(400, 'Mídia inválida');
        }
        if (!text && !upload)
            fail(400, 'Status vazio');
        insertStatus(uid(), id, text, upload, now());
        for (const p of [id, ...peers(id)])
            push(p, 'status');
        return json(res, 201, { ok: true });
    }
    if (path.startsWith('/api/status/') && method === 'DELETE') {
        deleteStatus(path.split('/').at(-1), id);
        for (const p of [id, ...peers(id)])
            push(p, 'status');
        return json(res, 200, { ok: true });
    }
    return false;
}
