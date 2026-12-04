import { randomUUID, createHash } from 'node:crypto';
export const now = () => Date.now(), uid = () => randomUUID(), hash = s => createHash('sha256').update(s).digest('hex');
export const fail = (status, message) => {
    throw Object.assign(Error(message), { status });
};
export const clean = (v, max = 1000) => typeof v === 'string' ? v.trim().slice(0, max) : '';
export const emailOK = e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 254;
export const passOK = p => typeof p === 'string' && p.length >= 8 && p.length <= 128;
