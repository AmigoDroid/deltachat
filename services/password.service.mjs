import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
const scryptAsync = promisify(scrypt);
export async function password(p, salt = randomBytes(16).toString('hex')) {
    return salt + ':' + (await scryptAsync(p, salt, 64)).toString('hex');
}
export async function checkPassword(p, stored) {
    if (typeof p !== 'string' || p.length > 128)
        return false;
    const v = await password(p, stored.split(':')[0]);
    return timingSafeEqual(Buffer.from(v), Buffer.from(stored));
}
