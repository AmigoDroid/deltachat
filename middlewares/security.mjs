import { origin } from '../config/env.mjs';
import { fail } from '../utils/common.mjs';
export function security(req, res, method) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
    if (method !== 'GET' && method !== 'HEAD' && req.headers.origin && req.headers.origin !== origin)
        fail(403, 'Origem não permitida');
}
