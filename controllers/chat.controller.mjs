import { transaction, createPoll, groupMember, setRole, setGroup, transferOwner, nextOwner, setGroupAvatar, revokeInvite, clearRequest } from '../models/product.model.mjs';
import { notifyMessage } from '../realtime/notifications.mjs';
import { uploadMime, uploadOwn, isImage } from '../models/media.model.mjs';
import { receipts, updateReceipt, addMember, removeMember, member } from '../models/membership.model.mjs';
import { listMessages, findClientMessage, insertMessage, lastSequence, messageRow, getMessage } from '../models/message.model.mjs';
import { findDirectChat, getPrefs, savePrefs, renameChat, chatUsers, blocked, chats, createChat } from '../models/chat.model.mjs';
import { verifiedUser } from '../models/user.model.mjs';
import { body, json } from '../utils/http.mjs';
import { clean, fail, now, uid } from '../utils/common.mjs';
import { push } from '../realtime/clients.mjs';
import { broadcastChat } from '../realtime/events.mjs';
export async function chatController({ req, res, url, path, method, ip, u, id }) {
    if (method === 'GET' && path === '/api/chats')
        return json(res, 200, chats(id));
    if (method === 'POST' && path === '/api/chats') {
        const b = await body(req), kind = b.kind === 'group' ? 'group' : 'direct', ids = [...new Set(Array.isArray(b.users) ? b.users.filter(x => typeof x === 'string' && x !== id) : [])];
        if (!ids.length || ids.length > 49 || (kind === 'direct' && ids.length !== 1))
            fail(400, 'Participantes inválidos');
        for (const p of ids)
            if (!verifiedUser(p) || blocked(id, p))
                fail(400, 'Participante indisponível');
        const key = kind === 'direct' ? [id, ids[0]].sort().join(':') : null;
        const old = key && findDirectChat(key);
        if (old)
            return json(res, 200, { id: old.id });
        const c = uid();
        createChat(c, kind, kind === 'group' ? (clean(b.title, 80) || 'Grupo') : null, now(), id, key, [id, ...ids]);
        broadcastChat(c, 'refresh');
        return json(res, 201, { id: c });
    }
    const cm = /^\/api\/chats\/([a-f0-9-]+)\/(messages|read|typing|prefs|members)$/.exec(path);
    if (cm) {
        const [, cid, action] = cm;
        const b = method === 'POST' || method === 'PATCH' ? await body(req) : null;
        const c = member(cid, id);
        if (action === 'messages' && method === 'GET') {
            const before = Number(url.searchParams.get('before') || Number.MAX_SAFE_INTEGER);
            const rows = listMessages(cid, Number.isSafeInteger(before) ? before : Number.MAX_SAFE_INTEGER,id).reverse();
            return json(res, 200, { messages: rows.map(x => messageRow(x, id)), receipts: receipts(cid) });
        }
        if (action === 'messages' && method === 'POST') {
            const kind = b.kind || 'text', text = clean(b.body, 8000), upload = b.upload_id || null, client = clean(b.client_id, 80);
            if (!client || !['text', 'image', 'video', 'audio', 'file', 'sticker','poll'].includes(kind))
                fail(400, 'Mensagem inválida');
            const old = findClientMessage(id, client);
            if (old) {
                if (old.chat_id !== cid)
                    fail(409, 'Identificador duplicado');
                return json(res, 200, messageRow(getMessage(old.id, id), id));
            }
            if (c.kind === 'group' && c.admins_only && c.role !== 'admin') fail(403, 'Somente administradores podem enviar mensagens');
            if (c.kind === 'direct' && chatUsers(cid).some(p => p !== id && blocked(id, p)))
                fail(403, 'Contato indisponível');
            if (upload) {
                uploadOwn(upload, id);
                const m = uploadMime(upload).mime;
                if (['image', 'video', 'audio'].includes(kind) && !m.startsWith(kind + '/'))
                    fail(400, 'Tipo de mídia inválido');
                if (kind === 'sticker' && !m.startsWith('image/'))
                    fail(400, 'Figurinha inválida');
            }
            const options = kind === 'poll' && Array.isArray(b.options) ? b.options.map(v=>clean(v,100)) : [];
            if (kind === 'poll' && (!text || upload || options.length < 2 || options.length > 10 || options.some(v=>!v) || new Set(options.map(v=>v.toLowerCase())).size!==options.length)) fail(400,'Enquete inválida');
            if ((kind === 'text' || kind === 'sticker') && !text && !upload || !['text', 'sticker','poll'].includes(kind) && !upload)
                fail(400, 'Mensagem vazia');
            let reply = b.reply_to || null;
            if (reply && getMessage(reply, id).chat_id !== cid)
                fail(400, 'Resposta inválida');
            const mid = uid();
            const created=now();
            transaction(()=>{
                insertMessage(mid,cid,id,kind,text,upload,reply,created,client,c.disappearing_seconds ? created+c.disappearing_seconds*1000 : null);
                if(kind==='poll') createPoll(mid,options);
            });
            const row = getMessage(mid, id);
            broadcastChat(cid, 'message', { message_id: mid });
            for (const recipient of chatUsers(cid)) if (recipient !== id) notifyMessage(recipient, mid);
            return json(res, 201, messageRow(row, id));
        }
        if (action === 'read' && method === 'POST') {
            const seq = Number(b.seq), max = lastSequence(cid).n;
            if (!Number.isSafeInteger(seq) || seq < 0 || seq > max)
                fail(400, 'Sequência inválida');
            const changed = updateReceipt(seq, b.delivered_only ? 0 : seq, cid, id, seq, b.delivered_only ? 0 : seq);
            if (changed.changes)
                broadcastChat(cid, 'receipt');
            return json(res, 200, { ok: true });
        }
        if (action === 'typing' && method === 'POST') {
            for (const p of chatUsers(cid))
                if (p !== id && !blocked(id, p))
                    push(p, 'typing', { chat_id: cid, user_id: id, name: u.name });
            return json(res, 200, { ok: true });
        }
        if (action === 'prefs' && method === 'PATCH') {
            const p = getPrefs(id, cid) || { archived: 0, muted: 0, pinned: 0 };
            for (const k of ['archived', 'muted', 'pinned'])
                if (typeof b[k] === 'boolean')
                    p[k] = Number(b[k]);
            savePrefs(id, cid, p.archived, p.muted, p.pinned);
            return json(res, 200, { ok: true });
        }
        if (action === 'members' && method === 'PATCH') {
            if (c.kind !== 'group') fail(403, 'Somente grupos');
            const admin = c.role === 'admin';
            if (b.leave === true) {
                transaction(()=>{
                    if(c.owner===id) { const next=nextOwner(cid,id); transferOwner(cid,next); if(!next) revokeInvite(cid); }
                    removeMember(cid,id);
                });
                push(id,'refresh'); broadcastChat(cid,'refresh');
                return json(res,200,{ok:true});
            }
            for(const k of ['add','remove','promote','demote']) if(b[k]!==undefined && typeof b[k]!=='string') fail(400,'Participante inválido');
            if ((!admin && (c.edit_admins_only || b.add || b.remove || b.promote || b.demote || b.admins_only!==undefined || b.edit_admins_only!==undefined))) fail(403,'Somente o administrador');
            if (b.add && (chatUsers(cid).length >= 50 || !verifiedUser(b.add) || blocked(id,b.add))) fail(400,'Participante inválido');
            if (b.remove && (!groupMember(cid,b.remove) || b.remove===c.owner || b.remove===id || (groupMember(cid,b.remove).role==='admin' && c.owner!==id))) fail(403,'Não é possível remover este participante');
            if (b.promote || b.demote) {
                const target=b.promote || b.demote;
                if(c.owner!==id || !groupMember(cid,target) || target===c.owner || (b.promote && b.demote)) fail(403,'Somente o dono pode alterar administradores');
            }
            if(b.avatar!==undefined && b.avatar!==null){uploadOwn(b.avatar,id);if(!isImage(b.avatar))fail(400,'Foto inválida');}
            transaction(()=>{
                setGroup(cid,typeof b.title==='string' ? clean(b.title,80)||c.title : c.title,
                    typeof b.description==='string' ? clean(b.description,500) : c.description,
                    typeof b.admins_only==='boolean' ? Number(b.admins_only) : c.admins_only,
                    typeof b.edit_admins_only==='boolean' ? Number(b.edit_admins_only) : c.edit_admins_only);
                if(b.avatar!==undefined) setGroupAvatar(cid,b.avatar);
                if(b.add) { addMember(cid,b.add); clearRequest(cid,b.add); }
                if(b.remove) removeMember(cid,b.remove);
                if(b.promote) setRole(cid,b.promote,'admin');
                if(b.demote) setRole(cid,b.demote,'member');
            });
            if(b.remove) push(b.remove,'refresh');
            broadcastChat(cid,'refresh');
            return json(res, 200, { ok: true });
        }
    }
    return false;
}
