import { playSound, startLoop, stopLoop, stopEffects } from './sound.js';
import { haptic } from './haptics.js';
import { callMarkup, callControls, callElapsed } from '../screens/call-view.js';
const $ = s => document.querySelector(s), callView = $('#call');
export let call = null;
const earlyIce = new Map();
let context, api, toast, go, shownCall, clock, previousFocus, covered = [];
export function initCalls(deps) {
    context = deps; ({ api, toast, go } = deps);
    callView.addEventListener?.('keydown',e=>{
        if(!call||e.key!=='Tab')return;
        const controls=[...callView.querySelectorAll('button:not(:disabled)')];
        if(!controls.length){e.preventDefault();return;}
        if(e.shiftKey&&document.activeElement===controls[0]){e.preventDefault();controls.at(-1).focus();}
        else if(!e.shiftKey&&document.activeElement===controls.at(-1)){e.preventDefault();controls[0].focus();}
    });
}
export async function startCall(target, kind) { if (context.getRecord())
    throw Error('Finalize a gravação de áudio antes de ligar'); if (call)
    throw Error('Já existe uma chamada'); const p = context.getChats().flatMap(c => c.users).find(u => u.id === target); if (!p)
    throw Error('Contato não encontrado'); call = { target, kind, name: p.name, avatar:p.avatar, phase: 'Chamando…', outgoing: true, ice: [], pending: [] }; stopEffects(); renderCall(); const c = call; try {
    await createPeer(c);
    if (call !== c)
        return;
    const offer = await c.pc.createOffer();
    await c.pc.setLocalDescription(offer);
    if(call!==c)return;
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
    if(call === c) await finishCall(true);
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
} c.stream = stream; c.facing = stream.getVideoTracks()[0]?.getSettings?.().facingMode || 'user'; c.pc = new RTCPeerConnection(config); c.remote = new MediaStream(); stream.getTracks().forEach(t => c.pc.addTrack(t, stream)); c.pc.ontrack = e => { if (!c.remote.getTracks().some(t => t.id === e.track.id))
    c.remote.addTrack(e.track); if (call === c)
    bindStreams(c); }; c.pc.onicecandidate = e => { if (!e.candidate || call !== c)
    return; const candidate = e.candidate.toJSON(); if (c.id)
    api('/calls/' + c.id + '/ice', 'POST', { candidate }).catch(() => { });
else
    c.ice.push(candidate); }; c.pc.onconnectionstatechange = () => { if (call !== c)
    return; const s = c.pc.connectionState; if (s === 'connected') {
    if(!c.connectedAt){c.connectedAt=Date.now();stopLoop();playSound('call-connect');}
    c.phase = 'Em chamada';
    updateCall();
} if (s === 'disconnected') {
    c.phase = 'Reconectando…'; updateCall();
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
export function renderCall() {
    const c = call;
    if (!c) {
        callView.classList?.remove('call-video-active','call-has-local');
        clearInterval(clock); clock = null; shownCall = null;
        callView.hidden = true; callView.innerHTML = '';
        for(const [node,inert] of covered) node.inert = inert;
        covered = [];
        if(previousFocus?.isConnected) previousFocus.focus({preventScroll:true});
        previousFocus = null;
        return;
    }
    callView.hidden = false;
    // Não reconstruir os elementos de mídia ao alternar os controles.
    if(shownCall !== c) {
        shownCall = c;
        previousFocus = document.activeElement;
        covered = ['#app','#modal'].map($).filter(Boolean).map(node=>[node,node.inert]);
        covered.forEach(([node])=>{node.inert=true;});
        callView.setAttribute?.('role','dialog'); callView.setAttribute?.('aria-modal','true'); callView.setAttribute?.('aria-label','Chamada DeltaChat');
        callView.innerHTML = callMarkup(c);
        callView.querySelector?.('button')?.focus({preventScroll:true});
        const local = $('#local');
        if(local) bindLocalDrag(local);
        clearInterval(clock); clock = setInterval(updateCall,1000);
    } else {
        const buttons = callView.querySelector?.('.callbuttons');
        if(buttons) {
            const focused=document.activeElement?.dataset?.action;
            buttons.innerHTML=callControls(c);
            if(focused) ([...buttons.querySelectorAll('button:not(:disabled)')].find(b=>b.dataset.action===focused)||buttons.querySelector('button:not(:disabled)'))?.focus({preventScroll:true});
        }
    }
    updateCall(); bindStreams(c);
}
function updateCall() {
    if(!call) return;
    const p = $('#callphase');
    if(p && p.textContent!==call.phase) p.textContent=call.phase;
    p?.closest('.callinfo')?.classList.toggle('ringing',call.incoming||call.phase==='Chamando…');
    callView.classList?.toggle('call-video-active',call.kind==='video'&&!!call.connectedAt);
    callView.classList?.toggle('call-has-local',!!call.stream?.getVideoTracks().length&&!call.cameraOff);
    const timer=$('#callDuration'); if(timer){timer.hidden=!call.connectedAt;timer.textContent=callElapsed(call);}
    const quality=$('#callQuality'); if(quality){quality.hidden=!call.connectedAt;quality.textContent=call.pc?.connectionState==='connected'?'Conexão ativa':call.phase;}
}
function bindLocalDrag(el) {
    let pointer;
    el.addEventListener('pointerdown',e=>{pointer={id:e.pointerId,x:e.clientX,y:e.clientY};el.setPointerCapture?.(e.pointerId);});
    el.addEventListener('pointerup',e=>{
        if(pointer?.id!==e.pointerId)return;
        if(Math.hypot(e.clientX-pointer.x,e.clientY-pointer.y)>25){el.classList.toggle('local-left',e.clientX<innerWidth/2);el.classList.toggle('local-bottom',e.clientY>innerHeight/2);}
        pointer=null;
    });
    el.addEventListener('pointercancel',()=>{pointer=null;});
}
export async function flipCamera() {
    const c=call;
    if(!c?.stream||!c.pc||c.kind!=='video'||c.switching||c.cameraOff)return;
    const old=c.stream.getVideoTracks()[0], sender=c.pc.getSenders().find(s=>s.track===old);
    if(!old||!sender)return;
    const facing=c.facing==='environment'?'user':'environment';
    c.switching=true;renderCall();let fresh;
    try {
        // A tentativa não encerra a câmera original se o dispositivo recusar a troca.
        fresh=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{exact:facing}}});
        if(call!==c)return;
        const track=fresh.getVideoTracks()[0]; if(!track)throw Error('Câmera indisponível');
        await sender.replaceTrack(track);
        if(call!==c)return;
        c.stream.removeTrack(old);c.stream.addTrack(track);old.stop();c.facing=facing;fresh=null;
    } catch { if(call===c)toast('Não foi possível alternar a câmera neste aparelho.'); }
    finally {fresh?.getTracks().forEach(t=>t.stop());c.switching=false;if(call===c)renderCall();}
}
export async function callEvent(d) { if (d.type === 'call:offer') {
    if (d.expires && d.expires <= Date.now())
        return;
    if (call?.id === d.call_id)
        return;
    if (call) {
        await api('/calls/' + d.call_id + '/end', 'POST', {}).catch(() => { });
        return;
    }
    call = { id: d.call_id, target: d.from.id, name: d.from.name, avatar:d.from.avatar, kind: d.kind, offer: d.offer, incoming: true, phase: d.kind === 'video' ? 'Chamada de vídeo recebida' : 'Chamada de áudio recebida', ice: [], pending: [] };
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
    if(!c.connectedAt)c.phase = 'Conectando…';
    await c.pc.setRemoteDescription(d.answer);
    await flushRemote(c);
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
    if(call!==c)return;
    await api('/calls/' + c.id + '/answer', 'POST', { answer: c.pc.localDescription.toJSON() });
}
catch (e) {
    if(call === c) await finishCall(true);
    throw e;
} }
export async function finishCall(notify) { const c = call; call = null; if (!c)
    return; stopLoop(); c.stream?.getTracks().forEach(t => t.stop()); c.pc?.close(); if(!context.getRecord())playSound('call-end'); renderCall(); if (notify && c.id)
    await api('/calls/' + c.id + '/end', 'POST', {}).catch(() => { }); if (context.getTab() === 'calls')
    context.renderSidebar(); }
