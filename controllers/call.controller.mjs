import { rememberOffer, rememberIce, forgetOffer } from '../realtime/call-signals.mjs';
import { callHistory, insertCall, findParticipantCall, acceptCall } from '../models/call.model.mjs';
import { body, json } from '../utils/http.mjs';
import { fail, now, uid } from '../utils/common.mjs';
import { publicUser } from '../models/user.model.mjs';
import { peers, blocked } from '../models/chat.model.mjs';
import { clients, push } from '../realtime/clients.mjs';
import { rate } from '../middlewares/rate-limit.mjs';
import { activeCall, closeCall } from '../services/call.service.mjs';
import { createHmac } from 'node:crypto';
export async function callController({ req, res, url, path, method, ip, u, id }) {
    if (path === '/api/ice' && method === 'GET') {
        const iceServers = [], secret = process.env.TURN_SECRET;
        const stun = process.env.STUN_URLS || ''; // Self-hosted STUN; no third-party default.
        if (stun) iceServers.push({ urls: stun.split(',') });
        if (secret && process.env.TURN_URLS) {
            const username = `${Math.floor(now() / 1000) + 3600}:${id}`;
            iceServers.push({ urls: process.env.TURN_URLS.split(','), username, credential: createHmac('sha1', secret).update(username).digest('base64') });
        }
        return json(res, 200, { iceServers });
    }
    if (path === '/api/calls' && method === 'GET')
        return json(res, 200, callHistory(id, id));
    if (path === '/api/calls' && method === 'POST') {
        rate('call:' + id, 15, 60000);
        const b = await body(req), target = b.target, kind = b.kind === 'video' ? 'video' : 'audio';
        if (typeof target !== 'string' || target === id || !peers(id).includes(target) || blocked(id, target) || !clients.has(target))
            fail(409, 'Contato indisponível ou offline');
        if (activeCall(id) || activeCall(target))
            fail(409, 'Contato ocupado');
        if (b.offer?.type !== 'offer' || typeof b.offer.sdp !== 'string')
            fail(400, 'Oferta inválida');
        const call = uid();
        insertCall(call, id, target, kind, 'ringing', now());
        const signal = { call_id: call, from: publicUser(u), kind, offer: b.offer, expires: now() + 45000 };
        rememberOffer(target, signal);
        const timeout = setTimeout(() => {
            const pending = findParticipantCall(call, id, id);
            if (pending?.state === 'ringing') closeCall(pending, 'missed');
        }, 45000);
        timeout.unref();
        push(target, 'call:offer', signal);
        return json(res, 201, { id: call });
    }
    const ca = /^\/api\/calls\/([a-f0-9-]+)\/(answer|ice|end)$/.exec(path);
    if (ca && method === 'POST') {
        const b = await body(req);
        const [, cid, action] = ca, c = findParticipantCall(cid, id, id);
        if (!c || !['ringing', 'accepted'].includes(c.state))
            fail(404, 'Chamada encerrada');
        const other = c.caller === id ? c.callee : c.caller;
        if (action === 'answer') {
            if (c.callee !== id || c.state !== 'ringing' || b.answer?.type !== 'answer' || typeof b.answer.sdp !== 'string')
                fail(400, 'Resposta inválida');
            if (c.created + 45000 <= now()) { closeCall(c, 'missed'); fail(409, 'Chamada expirada'); }
            acceptCall(cid);
            forgetOffer(cid);
            push(id, 'call:stop-alert', { call_id: cid });
            push(other, 'call:answer', { call_id: cid, answer: b.answer });
        }
        if (action === 'ice') {
            if (typeof b.candidate?.candidate !== 'string' || b.candidate.candidate.length > 4096)
                fail(400, 'ICE inválido');
            const candidate = { candidate: b.candidate.candidate, sdpMid: typeof b.candidate.sdpMid === 'string' ? b.candidate.sdpMid.slice(0,256) : null, sdpMLineIndex: Number.isInteger(b.candidate.sdpMLineIndex) ? b.candidate.sdpMLineIndex : null };
            if (typeof b.candidate.usernameFragment === 'string') candidate.usernameFragment = b.candidate.usernameFragment.slice(0,256);
            if (c.state === 'ringing' && id === c.caller) rememberIce(cid, candidate);
            push(other, 'call:ice', { call_id: cid, candidate });
        }
        if (action === 'end')
            closeCall(c, c.state === 'ringing' ? (c.callee === id ? 'declined' : 'cancelled') : 'ended');
        return json(res, 200, { ok: true });
    }
    return false;
}
