import { session } from '../services/session.service.mjs';
import { fail } from '../utils/common.mjs';
import { rate } from './rate-limit.mjs';
export function authenticate(req) {
    const u = session(req);
    if (!u)
        fail(401, 'Faça login');
    rate('user:' + u.id, 350, 60000);
    return u;
}
