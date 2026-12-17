import { insertUpload, findUpload, canMedia, allowedMime } from '../models/media.model.mjs';
import { json } from '../utils/http.mjs';
import { clean, fail, now, uid } from '../utils/common.mjs';
import { rate } from '../middlewares/rate-limit.mjs';
import { isSupportAccount } from '../middlewares/support-guard.mjs';
import { media } from '../config/env.mjs';
import { createReadStream, createWriteStream, statSync } from 'node:fs';
import { rename, unlink } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import { join } from 'node:path';
export async function mediaController({ req, res, url, path, method, ip, u, id }) {
    if (method === 'POST' && path === '/api/uploads') {
        rate('upload:' + id, 40, 3600000);
        const mime = (req.headers['content-type'] || '').split(';')[0].toLowerCase();
        if (!allowedMime.test(mime))
            fail(415, 'Tipo de arquivo não permitido');
        // Contas de suporte: limite menor, para os chamados não encherem o disco. Áudio e foto cabem com folga.
        const limit = isSupportAccount(u) ? 20 : 50, max = limit * 1024 * 1024;
        if (Number(req.headers['content-length']) > max)
            fail(413, `Limite de ${limit} MB`);
        const key = uid(), temp = join(media, key + '.tmp'), dest = join(media, key);
        let size = 0;
        try {
            await pipeline(req, new Transform({ transform(chunk, enc, cb) {
                    size += chunk.length;
                    cb(size > max ? Error(`Limite de ${limit} MB`) : null, chunk);
                } }), createWriteStream(temp, { flags: 'wx', mode: 0o600 }));
            if (!size)
                fail(400, 'Arquivo vazio');
            await rename(temp, dest);
            insertUpload(key, id, mime, size, clean(url.searchParams.get('name'), 120) || 'arquivo', now());
            return json(res, 201, { id: key, mime, size });
        }
        catch (e) {
            await unlink(temp).catch(() => {
            });
            await unlink(dest).catch(() => {
            });
            throw e;
        }
    }
    const am = /^\/api\/media\/([a-f0-9-]+)$/.exec(path);
    if (am && method === 'GET') {
        const key = am[1], a = findUpload(key);
        if (!a || !canMedia(key, id))
            fail(404, 'Arquivo não encontrado');
        const file = join(media, key), size = statSync(file).size, range = req.headers.range;
        const headers = { 'Content-Type': a.mime, 'Cache-Control': 'private, no-store', 'Accept-Ranges': 'bytes', 'Content-Security-Policy': "default-src 'none'; sandbox", 'Content-Disposition': `${a.mime.startsWith('application/') ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(a.name)}` };
        if (range) {
            const r = /^bytes=(\d*)-(\d*)$/.exec(range);
            if (!r || (!r[1] && !r[2])) {
                res.writeHead(416, { 'Content-Range': `bytes */${size}` });
                return res.end();
            }
            const start = r[1] ? Number(r[1]) : Math.max(0, size - Number(r[2])), end = r[1] && r[2] ? Math.min(size - 1, Number(r[2])) : size - 1;
            if (start >= size || end < start) {
                res.writeHead(416, { 'Content-Range': `bytes */${size}` });
                return res.end();
            }
            res.writeHead(206, { ...headers, 'Content-Length': end - start + 1, 'Content-Range': `bytes ${start}-${end}/${size}` });
            return createReadStream(file, { start, end }).pipe(res);
        }
        res.writeHead(200, { ...headers, 'Content-Length': size });
        return createReadStream(file).pipe(res);
    }
    return false;
}
