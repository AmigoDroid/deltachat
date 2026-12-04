import { now, fail } from '../utils/common.mjs';
export const limits = new Map();
export function rate(key, max, window) {
    let a = limits.get(key);
    if (!a || a.until < now())
        a = { n: 0, until: now() + window };
    a.n++;
    limits.set(key, a);
    if (a.n > max)
        fail(429, 'Muitas tentativas. Tente mais tarde.');
}
