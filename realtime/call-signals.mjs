import { writeEvent } from './clients.mjs';
import { now } from '../utils/common.mjs';
// A server restart already ends calls. Retain only live ringing offers/candidates,
// until answered, ended or timed out by the existing call lifecycle.
const ringing = new Map();
export function rememberOffer(callee, data) {
    ringing.set(data.call_id, { callee, data, candidates: [] });
}
export function rememberIce(id, candidate) {
    const entry = ringing.get(id);
    if (entry && entry.candidates.length < 128) entry.candidates.push(candidate);
}
export function forgetOffer(id) { ringing.delete(id); }
export function replayOffers(res, id) {
    for (const { callee, data, candidates } of ringing.values()) {
        if (callee !== id || data.expires <= now()) continue;
        if (res.dcNative) {
            const { call_id, from, kind, expires } = data;
            writeEvent(res, 'call:offer', { call_id, from, kind, expires });
        } else {
            writeEvent(res, 'call:offer', data);
            for (const candidate of candidates) writeEvent(res, 'call:ice', { call_id: data.call_id, candidate });
        }
    }
}
