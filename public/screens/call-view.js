import { esc } from '../js/utils.js';
import { avatar } from '../js/components.js';
import { icon } from '../js/icons.js';
import { duration } from '../js/experience.js';

export function callControl(label, action, symbol, kind='', pressed=null, disabled=false) {
    return `<button type="button" class="call-control ${kind}" data-action="${action}" aria-label="${label}" ${pressed===null?'':`aria-pressed="${pressed}"`} ${disabled?'disabled':''}><span>${icon(symbol)}</span><small>${label}</small></button>`;
}
export function callControls(c) {
    if(c.incoming) return callControl('Recusar','endcall','hang','hang')+callControl('Aceitar','acceptcall',c.kind==='video'?'video':'phone','accept');
    return callControl(c.muted?'Ativar mic':'Silenciar','mutecall',c.muted?'mic-off':'mic','',!!c.muted,!c.stream)+
        (c.kind==='video'?callControl(c.cameraOff?'Ligar câmera':'Desligar câmera','cameracall','video','',!!c.cameraOff,!c.stream)+callControl('Virar câmera','flipcall','switch-camera','',null,!c.stream||!!c.switching||!!c.cameraOff):'')+
        callControl('Encerrar','endcall','hang','hang');
}
export function callMarkup(c) {
    const tag=c.kind==='video'?'video':'audio';
    return `<${tag} id="remote" class="remote" autoplay playsinline></${tag}>${c.kind==='video'?'<video id="local" class="local" autoplay muted playsinline aria-label="Prévia da sua câmera"></video>':''}<div class="callinfo"><div class="call-label">${icon(c.kind==='video'?'video':'phone')} ${c.kind==='video'?'Chamada de vídeo':'Chamada de voz'}</div><div class="call-avatar">${avatar({id:c.target,name:c.name,avatar:c.avatar})}</div><h2>${esc(c.name)}</h2><p id="callphase" role="status">${esc(c.phase)}</p><p id="callDuration" class="call-duration" hidden>0:00</p><p id="callQuality" class="call-quality" hidden></p></div><div class="callbuttons">${callControls(c)}</div>`;
}
export function callElapsed(c,now=Date.now()) { return duration(c.connectedAt?Math.max(0,now-c.connectedAt)/1000:0); }
