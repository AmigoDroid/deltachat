import { forgetOffer } from '../realtime/call-signals.mjs';
import { one, run } from '../database/connection.mjs';
import { now } from '../utils/common.mjs';
import { push } from '../realtime/clients.mjs';
export function closeCall(c, state = 'ended') {
    forgetOffer(c.id);
    run('UPDATE calls SET state=?,ended=? WHERE id=?', state, now(), c.id);
    for (const id of [c.caller, c.callee])
        push(id, 'call:end', { call_id: c.id, state });
}
export const activeCall = id => one("SELECT * FROM calls WHERE (caller=? OR callee=?) AND state IN ('ringing','accepted')", id, id);
