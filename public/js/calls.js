import { playSound, startLoop, stopLoop, stopEffects } from './sound.js';
import { haptic } from './haptics.js';
import { esc } from './utils.js';
import { button } from './components.js';
const $ = s => document.querySelector(s), callView = $('#call');
export let call = null;
const earlyIce = new Map();
let context, api, toast, go;
export function initCalls(deps) { context = deps; ({ api, toast, go } = deps); }
export async function startCall(target, kind) { if (context.getRecord())
    throw Error('Finalize a gravação de áudio antes de ligar'); if (call)
    throw Error('Já existe uma chamada'); const p = context.getChats().flatMap(c => c.users).find(u => u.id === target); if (!p)
    throw Error('Contato não encontrado'); call = { target, kind, name: p.name, phase: 'Chamando…', outgoing: true, ice: [], pending: [] }; stopEffects(); renderCall(); try {
    await createPeer(call);
    const c = call;
    if (!c)
        return;
    const offer = await c.pc.createOffer();
    await c.pc.setLocalDescription(offer);
    const r = await api('/calls', 'POST', { target, kind, offer: c.pc.localDescription.toJSON() });
    if (call !== c) {
        api('/calls/' + r.id + '/end', 'POST', {}).catch(() => { });
        return;
    }
    c.id = r.id;
    startLoop('call-ringback');
    await flushLocal(c);
    const queued = earlyIce.get(c.id) || [];
    earlyIce.delete(c.id);
    for (const ev of queued)
        await callEvent(ev);
}
catch (e) {
    await finishCall(true);
    throw e;
} }
async function createPeer(c) { if (!navigator.mediaDevices || !window.RTCPeerConnection)
    throw Error('WebRTC não disponível neste dispositivo'); const config = await api('/ice'); let stream; try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: c.kind === 'video' ? { facingMode: 'user' } : false });
}
catch (e) {
    if (e.name === 'NotReadableError' || e.name === 'AbortError')
        throw Error('Não foi possível iniciar o microfone ou a câmera. Confira as permissões e feche outros apps que estejam usando esses recursos.');
    if (e.name === 'NotAllowedError')
        throw Error('Permita o acesso ao microfone e à câmera nas configurações do Android.');
    throw e;
} if (call !== c) {
    stream.getTracks().forEach(t => t.stop());
    throw Error('Chamada encerrada');
} c.stream = stream; c.pc = new RTCPeerConnection(config); c.remote = new MediaStream(); stream.getTracks().forEach(t => c.pc.addTrack(t, stream)); c.pc.ontrack = e => { if (!c.remote.getTracks().some(t => t.id === e.track.id))
    c.remote.addTrack(e.track); if (call === c)
    bindStreams(c); }; c.pc.onicecandidate = e => { if (!e.candidate || call !== c)
    return; const candidate = e.candidate.toJSON(); if (c.id)
    api('/calls/' + c.id + '/ice', 'POST', { candidate }).catch(() => { });
else
    c.ice.push(candidate); }; c.pc.onconnectionstatechange = () => { if (call !== c)
    return; const s = c.pc.connectionState; if (s === 'connected') {
    if(c.phase!=='Em chamada'){stopLoop();playSound('call-connect');}
    c.phase = 'Em chamada';
    updateCall();
} if (s === 'failed') {
    toast('Falha na conexão da chamada');
    go(() => finishCall(true));
} }; renderCall(); }
async function flushLocal(c) { for (const candidate of c.ice.splice(0))
    await api('/calls/' + c.id + '/ice', 'POST', { candidate }).catch(() => { }); }
async function flushRemote(c) { for (const candidate of c.pending.splice(0))
    await c.pc.addIceCandidate(candidate).catch(() => { }); }
function bindStreams(c) { const remote = $('#remote'), local = $('#local'); if (remote && c.remote && remote.srcObject !== c.remote) {
    remote.srcObject = c.remote;
    remote.play().catch(() => { });
} if (local && c.stream && local.srcObject !== c.stream) {
    local.srcObject = c.stream;
    local.play().catch(() => { });
} }
export function renderCall() { const c = call; if (!c) {
    callView.hidden = true;
    callView.innerHTML = '';
    return;
} callView.hidden = false; callView.innerHTML = `<${c.kind === 'video' ? 'video' : 'audio'} id="remote" class="remote" autoplay playsinline></${c.kind === 'video' ? 'video' : 'audio'}>${c.kind === 'video' ? '<video id="local" class="local" autoplay muted playsinline></video>' : ''}<div class="callinfo ${c.incoming||c.phase==='Chamando…'?'ringing':''}"><div class="call-avatar" aria-hidden="true">${esc(c.name.slice(0,2).toUpperCase())}</div><h2>${esc(c.name)}</h2><p id="callphase">${esc(c.phase)}</p></div><div class="callbuttons">${c.incoming ? button('Aceitar', 'acceptcall', 'accept') : button(c.muted ? 'Ativar mic' : 'Silenciar', 'mutecall', 'soft') + (c.kind === 'video' ? button(c.cameraOff ? 'Ligar câmera' : 'Desligar câmera', 'cameracall', 'soft') : '')}${button(c.incoming ? 'Recusar' : 'Encerrar', 'endcall', 'hang')}</div>`; bindStreams(c); }
function updateCall() { const p = $('#callphase'); if (p && call)
    {p.textContent = call.phase; p.closest('.callinfo')?.classList.toggle('ringing',call.incoming||call.phase==='Chamando…');} }
export async function callEvent(d) { if (d.type === 'call:offer') {
    if (d.expires && d.expires <= Date.now())
        return;
    if (call?.id === d.call_id)
        return;
    if (call) {
        await api('/calls/' + d.call_id + '/end', 'POST', {}).catch(() => { });
        return;
    }
    call = { id: d.call_id, target: d.from.id, name: d.from.name, kind: d.kind, offer: d.offer, incoming: true, phase: d.kind === 'video' ? 'Chamada de vídeo recebida' : 'Chamada de áudio recebida', ice: [], pending: [] };
    renderCall();
    // Native notifications ring only in background.
    if(!context.getRecord()){startLoop('call-ringtone',d.expires?d.expires-Date.now():45000);haptic('call');}
    return;
} if (!call || call.id !== d.call_id) {
    if (call && !call.id && earlyIce.size < 10) {
        const q = earlyIce.get(d.call_id) || [];
        if (q.length < 100)
            q.push(d);
        earlyIce.set(d.call_id, q);
    }
    return;
} const c = call; if (d.type === 'call:end') {
    await finishCall(false);
    toast(d.state === 'missed' ? 'Chamada não atendida' : d.state === 'declined' ? 'Chamada recusada' : 'Chamada encerrada');
    return;
} if (d.type === 'call:ice') {
    const key = JSON.stringify(d.candidate);
    c.seenIce ||= new Set();
    if (c.seenIce.has(key))
        return;
    c.seenIce.add(key);
    if (c.pc?.remoteDescription)
        await c.pc.addIceCandidate(d.candidate).catch(() => { });
    else
        c.pending.push(d.candidate);
    return;
} if (d.type === 'call:answer' && c.pc) {
    stopLoop();
    await c.pc.setRemoteDescription(d.answer);
    await flushRemote(c);
    c.phase = 'Conectando…';
    updateCall();
} }
export async function acceptCall() { const c = call; if (!c?.incoming)
    return; if (context.getRecord())
    throw Error('Finalize a gravação de áudio antes de atender'); stopLoop(); c.incoming = false; c.phase = 'Conectando…'; renderCall(); try {
    await createPeer(c);
    await c.pc.setRemoteDescription(c.offer);
    await flushRemote(c);
    const answer = await c.pc.createAnswer();
    await c.pc.setLocalDescription(answer);
    await api('/calls/' + c.id + '/answer', 'POST', { answer: c.pc.localDescription.toJSON() });
}
catch (e) {
    await finishCall(true);
    throw e;
} }
export async function finishCall(notify) { const c = call; call = null; if (!c)
    return; stopLoop(); c.stream?.getTracks().forEach(t => t.stop()); c.pc?.close(); if(!context.getRecord())playSound('call-end'); renderCall(); if (notify && c.id)
    await api('/calls/' + c.id + '/end', 'POST', {}).catch(() => { }); if (context.getTab() === 'calls')
    context.renderSidebar(); }
