import { fail } from './common.mjs';
export function json(res, status, data) {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(data));
}
export async function body(req) {
    let size = 0, parts = [];
    for await (const c of req) {
        size += c.length;
        if (size > 128 * 1024)
            fail(413, 'Requisição grande demais');
        parts.push(c);
    }
    try {
        const data = JSON.parse(Buffer.concat(parts).toString() || '{}');
        if (!data || typeof data !== 'object' || Array.isArray(data))
            fail(400, 'JSON inválido');
        return data;
    }
    catch {
        fail(400, 'JSON inválido');
    }
}
