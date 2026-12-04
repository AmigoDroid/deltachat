import { randomInt } from 'node:crypto';
import { one, run } from '../database/connection.mjs';
import { now, hash, fail } from '../utils/common.mjs';
import { rate } from '../middlewares/rate-limit.mjs';
import { dev } from '../config/env.mjs';
export async function sendCode(u, purpose) {
    rate('code:' + u.id, 5, 3600000);
    const code = String(randomInt(100000, 1000000));
    run('INSERT INTO codes VALUES(?,?,?,?,0) ON CONFLICT(user_id,purpose) DO UPDATE SET hash=excluded.hash,expiry=excluded.expiry,attempts=0', u.id, purpose, hash(u.id + purpose + code), now() + 600000);
    if (dev) {
        console.log(`DEV CODE ${u.username} ${purpose} ${code}`);
        return;
    }
    const key = process.env.BREVO_API_KEY, from = process.env.BREVO_FROM_EMAIL;
    if (!key || !from)
        fail(503, 'Envio de e-mail ainda não configurado');
    const response = await fetch('https://api.brevo.com/v3/smtp/email', { method: 'POST', headers: { 'api-key': key, 'Content-Type': 'application/json' }, body: JSON.stringify({ sender: { name: process.env.BREVO_FROM_NAME || 'DeltaChat', email: from }, to: [{ email: u.email }], subject: purpose === 'verify' ? 'Confirme seu e-mail DeltaChat' : 'Redefinição de senha DeltaChat', textContent: `Seu código DeltaChat: ${code}. Válido por 10 minutos. Não compartilhe.` }), signal: AbortSignal.timeout(10000) }).catch(() => null);
    if (!response?.ok)
        fail(503, 'Não foi possível enviar o código. Tente novamente.');
}
export function verifyCode(u, purpose, code) {
    const c = one('SELECT * FROM codes WHERE user_id=? AND purpose=?', u.id, purpose);
    if (!c || c.expiry < now() || c.attempts >= 5)
        fail(400, 'Código expirado ou inválido');
    run('UPDATE codes SET attempts=attempts+1 WHERE user_id=? AND purpose=?', u.id, purpose);
    if (hash(u.id + purpose + String(code)) !== c.hash)
        fail(400, 'Código incorreto');
    run('DELETE FROM codes WHERE user_id=? AND purpose=?', u.id, purpose);
}
