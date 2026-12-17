import { randomBytes } from 'node:crypto';
import { one, run } from '../database/connection.mjs';
import { secure } from '../config/env.mjs';
import { now, hash } from '../utils/common.mjs';
export const cookie = (req) => /(?:^|;\s*)dc_session=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie || '')?.[1];
export function session(req) {
    const t = cookie(req);
    return t && one('SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.hash=? AND s.expiry>? AND u.verified=1', hash(t), now());
}
export function setSession(res, u, days = 30) {
    const token = randomBytes(32).toString('hex');
    run('INSERT INTO sessions VALUES(?,?,?)', hash(token), u.id, now() + days * 86400000);
    res.setHeader('Set-Cookie', `dc_session=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${days * 86400}${secure ? '; Secure' : ''}`);
}
