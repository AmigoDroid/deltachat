import { expireMessages } from "../models/product.model.mjs";
import { broadcastChat } from "../realtime/events.mjs";
import { unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { one, all, run } from '../database/connection.mjs';
import { media } from '../config/env.mjs';
import { now } from '../utils/common.mjs';
import { clients } from '../realtime/clients.mjs';
import { limits } from '../middlewares/rate-limit.mjs';
import { closeCall } from '../services/call.service.mjs';
export function startMaintenance() {
    run("UPDATE calls SET state='ended',ended=? WHERE state IN ('ringing','accepted')", now());
    setInterval(() => {
        for(const c of expireMessages()) broadcastChat(c.chat_id,"refresh");
        for (const set of clients.values())
            for (const r of set) {
                if (!one('SELECT 1 FROM sessions WHERE hash=? AND expiry>?', r.dcSession, now()))
                    r.end();
                else if (r.writableLength > 512 * 1024)
                    r.destroy();
                else
                    r.write(': ping\n\n');
            }
        ;
        for (const [k, v] of limits)
            if (v.until < now())
                limits.delete(k);
        for (const c of all("SELECT * FROM calls WHERE (state='ringing' AND created<?) OR (state='accepted' AND created<?)", now() - 45000, now() - 4 * 3600000))
            closeCall(c, c.state === 'ringing' ? 'missed' : 'ended');
        run('DELETE FROM sessions WHERE expiry<?', now());
        run('DELETE FROM codes WHERE expiry<?', now());
        run('DELETE FROM statuses WHERE created<?', now() - 86400000);
        for (const a of all('SELECT id FROM uploads WHERE created<? AND NOT EXISTS(SELECT 1 FROM messages WHERE upload_id=uploads.id) AND NOT EXISTS(SELECT 1 FROM chats WHERE avatar=uploads.id) AND NOT EXISTS(SELECT 1 FROM users WHERE avatar=uploads.id) AND NOT EXISTS(SELECT 1 FROM statuses WHERE upload_id=uploads.id)', now() - 86400000)) {
            try {
                unlinkSync(join(media, a.id));
            }
            catch {
            }
            run('DELETE FROM uploads WHERE id=?', a.id);
        }
    }, 15000).unref();
}
