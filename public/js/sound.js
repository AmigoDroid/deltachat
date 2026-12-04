import { localGet, localSet } from './experience.js';

export const defaults = Object.freeze({ sounds:true, volume:0.55, vibration:true, calls:true, taps:false, reduced:false });
export function preferences() {
    const saved = localGet('feedback', {}) || {};
    const result = {...defaults};
    for (const key of Object.keys(defaults)) if (typeof defaults[key] === 'boolean' && typeof saved[key] === 'boolean') result[key] = saved[key];
    if (typeof saved.volume === 'number' && Number.isFinite(saved.volume)) result.volume = Math.max(0, Math.min(1, saved.volume));
    return result;
}
export function applyFeedback(p = preferences()) {
    document.documentElement.dataset.reducedMotion = p.reduced ? 'true' : 'false';
    try { globalThis.DeltaNative?.setFeedback?.(p.sounds && p.volume > 0, p.vibration, p.calls && p.volume > 0); } catch {}
    if (!p.calls || p.volume === 0 || !p.sounds) silence();
}
export function saveFeedback(p) { localSet('feedback', p); applyFeedback(); }
export function systemAllowsVibration() { try { return !globalThis.DeltaNative?.feedbackMode || globalThis.DeltaNative.feedbackMode() > 0; } catch { return false; } }
export function systemAllowsAudio() {
    try { return !globalThis.DeltaNative?.feedbackMode || globalThis.DeltaNative.feedbackMode() === 2; } catch { return false; }
}
// One AudioContext for effects, live analysis and file decoding. No autoplay on load.
let context, master, compressor, busy = () => false, loop = null, timer = null, expiry = null, lastReceive = 0;
const active = new Set();
export function audioContext() {
    const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Audio) return null;
    if (!context || context.state === 'closed') {
        context = new Audio(); master = context.createGain(); compressor = context.createDynamicsCompressor();
        master.gain.value = 0.25; master.connect(compressor); compressor.connect(context.destination);
    }
    return context;
}
export function unlockAudio() {
    try { const c = audioContext(); if (c?.state === 'suspended') c.resume().catch(() => {}); } catch {}
}
export function initSound(isBusy) {
    busy = isBusy;
    for (const event of ['pointerdown','pointerup','click','keydown']) document.addEventListener(event, unlockAudio, {capture:true, passive:true});
    document.addEventListener('visibilitychange', () => { if (document.hidden) silence(); else if (loop) pulseLoop(); });
    applyFeedback();
}
// [frequency start, frequency end, onset, duration, relative gain, oscillator]
export const catalog = Object.freeze({
    send:[[520,880,0,.12,.6,'sine'],[740,1100,.055,.095,.28,'triangle']],
    'receive-open':[[660,660,0,.10,.5,'sine'],[880,880,.075,.14,.42,'sine']],
    'receive-other':[[440,490,0,.14,.45,'sine'],[660,660,.09,.14,.25,'triangle']],
    reaction:[[980,1250,0,.095,.4,'sine']],
    'record-start':[[480,680,0,.10,.4,'sine']],
    'record-stop':[[680,480,0,.10,.4,'sine']],
    'record-cancel':[[360,220,0,.15,.4,'triangle']],
    'call-ringtone':[[523,523,0,.24,.46,'sine'],[659,659,.22,.23,.4,'sine'],[784,784,.44,.34,.4,'sine'],[1047,1047,.76,.25,.25,'triangle']],
    'call-ringback':[[425,425,0,.65,.38,'sine'],[480,480,0,.65,.14,'sine']],
    'call-connect':[[440,660,0,.11,.42,'sine'],[660,880,.10,.13,.3,'sine']],
    'call-end':[[660,330,0,.19,.4,'sine']],
    error:[[220,150,0,.21,.4,'triangle']],
    toggle:[[800,700,0,.035,.22,'sine']], tap:[[1100,850,0,.028,.18,'sine']]
});
export function canPlay(event, p, state) {
    const isCall = event.startsWith('call-');
    if (state.hidden || !state.allowed || state.muted || p.volume <= 0 || (isCall ? !p.calls : !p.sounds)) return false;
    if (state.busy && !isCall) return false;
    return !['tap','toggle'].includes(event) || p.taps;
}
function silence() { for (const o of active) { try { o.stop(); } catch {} } }
export function playSound(event, {muted=false} = {}) {
    const p = preferences();
    if (!catalog[event] || !canPlay(event,p,{hidden:globalThis.document?.hidden,allowed:systemAllowsAudio(),muted,busy:busy()})) return false;
    if (event.startsWith('receive-') && Date.now() - lastReceive < 600) return false;
    // No context creation/resume on remote events. The first user gesture unlocks it.
    if (!context || context.state !== 'running') return false;
    if (event.startsWith('receive-')) lastReceive = Date.now();
    try {
        const start = context.currentTime; master.gain.setValueAtTime(p.volume * 0.25,start);
        for (const [from,to,offset,length,gain,type] of catalog[event]) {
            const at=start+offset, end=at+length, o=context.createOscillator(), envelope=context.createGain();
            o.type=type; o.frequency.setValueAtTime(from,at); o.frequency.exponentialRampToValueAtTime(to,end);
            envelope.gain.setValueAtTime(0.0001,at); envelope.gain.exponentialRampToValueAtTime(gain,at+Math.min(.015,length/3)); envelope.gain.exponentialRampToValueAtTime(.0001,end);
            o.connect(envelope); envelope.connect(master); active.add(o);
            o.onended=()=>{active.delete(o);o.disconnect();envelope.disconnect();}; o.start(at);o.stop(end+.005);
        }
        return true;
    } catch { return false; }
}
function pulseLoop() { if (loop) playSound(loop); }
export function startLoop(event, duration=45000) { stopLoop(); if (!['call-ringtone','call-ringback'].includes(event)||duration<=0) return; loop=event; pulseLoop(); timer=setInterval(pulseLoop,event==='call-ringtone'?2700:3600); expiry=setTimeout(stopLoop,Math.min(45000,duration)); }
export function stopLoop() { clearInterval(timer);clearTimeout(expiry);timer=null;expiry=null;loop=null;silence(); }
export function stopEffects() { silence(); }
