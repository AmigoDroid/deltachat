import { fail } from '../utils/common.mjs';

export const isSupportAccount = (u) => u.username.startsWith('sup_');

// Contas de suporte conversam apenas onde foram colocadas: não procuram pessoas, não criam conversas, grupos ou status.
const BLOCKED = /^\/api\/(chats$|status(\/|$)|contacts$|block$|group-join$|chats\/[a-f0-9-]+\/(invite|join-requests)$|calls$)/;
export function supportGuard(u, method, path) {
    if (!isSupportAccount(u))
        return;
    if ((method !== 'GET' && BLOCKED.test(path)) || (method === 'GET' && path === '/api/users'))
        fail(403, 'Disponível apenas para contas do DeltaChat');
}
