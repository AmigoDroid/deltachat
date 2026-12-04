import { replayNotifications } from '../realtime/notifications.mjs';
import { replayOffers } from '../realtime/call-signals.mjs';
import { deleteSession } from '../models/session.model.mjs';
import { updateLastSeen } from '../models/user.model.mjs';
import { json } from '../utils/http.mjs';
import { fail, now, hash } from '../utils/common.mjs';
import { clients } from '../realtime/clients.mjs';
import { presence } from '../realtime/events.mjs';
import { cookie } from '../services/session.service.mjs';
import { activeCall, closeCall } from '../services/call.service.mjs';
import { secure } from '../config/env.mjs';
export async function sessionController({ req, res, url, path, method, ip, u, id }) {
    if (method === 'GET' && path === '/api/events') {
        const set = clients.get(id) || new Set();
        if (set.size >= 5)
            fail(429, 'Muitas conexões');
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', 'Connection': 'keep-alive', 'X-Accel-Buffering': 'no' });
        res.dcSession = hash(cookie(req));
        res.dcNative = url.searchParams.get('native') === '1';
        set.add(res);
        clients.set(id, set);
        res.write('retry: 2000\n\ndata: {"type":"ready"}\n\n');
        if (res.dcNative) {
            const after = Number(url.searchParams.get('after') || 0);
            replayNotifications(res, id, Number.isSafeInteger(after) && after >= 0 ? after : 0);
        }
        replayOffers(res, id);
        presence(id);
        res.on('close', () => {
            set.delete(res);
            if (!res.dcNative && ![...set].some(stream => !stream.dcNative)) {
                // A native alert listener cannot keep an accepted media call alive.
                const t = setTimeout(() => {
                    if (![...(clients.get(id) || [])].some(stream => !stream.dcNative)) {
                        const c = activeCall(id);
                        if (c?.state === 'accepted') closeCall(c, 'ended');
                        else if (c?.state === 'ringing' && c.caller === id) closeCall(c, 'cancelled');
                    }
                }, 15000);
                t.unref();
            }
            if (!set.size) {
                clients.delete(id);
                updateLastSeen(now(), id);
                presence(id);
                const t = setTimeout(() => {
                    if (!clients.has(id)) {
                        const c = activeCall(id);
                        if (c)
                            closeCall(c, c.state === 'ringing' ? 'missed' : 'ended');
                    }
                }, 15000);
                t.unref();
            }
        });
        return;
    }
    if (method === 'POST' && path === '/api/logout') {
        deleteSession(hash(cookie(req)));
        for (const stream of clients.get(id) || [])
            if (stream.dcSession === hash(cookie(req)))
                stream.end();
        res.setHeader('Set-Cookie', 'dc_session=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0' + (secure ? '; Secure' : ''));
        return json(res, 200, { ok: true });
    }
    return false;
}
