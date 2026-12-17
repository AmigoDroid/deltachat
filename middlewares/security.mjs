import { origin } from '../config/env.mjs';
import { fail } from '../utils/common.mjs';
// Só os painéis do DeltaTV podem mostrar o DeltaChat dentro deles (janela de conversa do suporte).
const FRAME_ANCESTORS = origin.startsWith('https:') ? "'self' https://admin.deltatv.com.br https://revenda.deltatv.com.br" : "'self' http://localhost:* http://127.0.0.1:*";
export function security(req, res, method) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy', `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors ${FRAME_ANCESTORS}`);
    if (method !== 'GET' && method !== 'HEAD' && req.headers.origin && req.headers.origin !== origin)
        fail(403, 'Origem não permitida');
}
