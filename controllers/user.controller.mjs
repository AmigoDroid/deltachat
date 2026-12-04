import { addBlock, removeBlock, listBlocks, peers, blocked } from '../models/chat.model.mjs';
import { updateProfile, findUser, searchUsers, userExists, publicUser } from '../models/user.model.mjs';
import { body, json } from '../utils/http.mjs';
import { clean, fail } from '../utils/common.mjs';
import { push } from '../realtime/clients.mjs';
import { uploadOwn, isImage } from '../models/media.model.mjs';
export async function userController({ req, res, url, path, method, ip, u, id }) {
    if (method === 'GET' && path === '/api/me')
        return json(res, 200, { user: publicUser(u) });
    if (method === 'PATCH' && path === '/api/me') {
        const b = await body(req), name = clean(b.name, 60) || u.name, bio = clean(b.bio, 160);
        let avatar = u.avatar;
        if (b.avatar !== undefined) {
            avatar = b.avatar || null;
            if (avatar) {
                uploadOwn(avatar, id);
                if (!isImage(avatar))
                    fail(400, 'Foto inválida');
            }
        }
        updateProfile(name, bio, avatar, id);
        for (const p of peers(id))
            push(p, 'refresh');
        return json(res, 200, { user: publicUser(findUser(id)) });
    }
    if (method === 'GET' && path === '/api/users') {
        const q = clean(url.searchParams.get('q'), 40);
        if (q.length < 2)
            return json(res, 200, []);
        return json(res, 200, searchUsers(id, q, q).filter(p => !blocked(id, p.id)).map(publicUser));
    }
    if (method === 'POST' && path === '/api/block') {
        const b = await body(req);
        if (typeof b.target !== 'string' || b.target === id || !userExists(b.target))
            fail(400, 'Contato inválido');
        if (b.enabled)
            addBlock(id, b.target);
        else
            removeBlock(id, b.target);
        push(id,'refresh'); push(b.target,'refresh');
        return json(res, 200, { ok: true });
    }
    if (method === 'GET' && path === '/api/blocks')
        return json(res, 200, listBlocks(id).map(publicUser));
    return false;
}
