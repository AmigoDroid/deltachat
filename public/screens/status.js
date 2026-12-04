import { esc, pathMedia, time } from '../js/utils.js';
import { avatar, button } from '../js/components.js';
import { icon } from '../js/icons.js';

// Sem alterar a API: a identidade visual do status de texto é derivada do texto.
export function statusTone(text) {
    let hash = 0;
    for (const char of String(text || '')) hash = (Math.imul(hash, 31) + char.codePointAt(0)) >>> 0;
    return hash % 5;
}
export function groupStatuses(list, userId) {
    const groups = new Map();
    for (const s of [...list].sort((a,b) => a.created - b.created)) {
        if (!groups.has(s.owner)) groups.set(s.owner, []);
        groups.get(s.owner).push(s);
    }
    return [...groups.values()].sort((a,b) => a[0].owner === userId ? -1 : b[0].owner === userId ? 1 : b.at(-1).created - a.at(-1).created);
}
export function statusListMarkup(groups, userId, me = null) {
    const ownGroup = groups.find(g => g[0].owner === userId);
    const others = groups.filter(g => g[0].owner !== userId);
    const myRow = ownGroup
        ? `<div class="status-row"><button class="row" data-action="storyid:${esc(ownGroup[0].id)}"><span class="status-ring">${avatar({...ownGroup.at(-1),id:userId})}</span><span class="rowbody"><b>Meu status</b><small>${ownGroup.length} ${ownGroup.length === 1 ? 'atualização' : 'atualizações'} · ${time(ownGroup.at(-1).created)}</small></span>${icon('chevron-right')}</button>${button('','statusmanage','icon','Gerenciar meus status','more')}</div>`
        : (me ? `<div class="status-row"><button class="row" data-action="newstatus"><span class="status-my-avatar">${avatar(me)}<span class="status-my-add">${icon('plus')}</span></span><span class="rowbody"><b>Meu status</b><small>Toque para adicionar atualização</small></span></button></div>` : '');
    const otherRows = others.map(group => {
        const latest = group.at(-1);
        return `<div class="status-row"><button class="row" data-action="storyid:${esc(group[0].id)}"><span class="status-ring">${avatar({...latest,id:latest.owner})}</span><span class="rowbody"><b>${esc(latest.name)}</b><small>${group.length} ${group.length === 1 ? 'atualização' : 'atualizações'} · ${time(latest.created)}</small></span>${icon('chevron-right')}</button></div>`;
    }).join('');
    if (!groups.length && !me) return '<div class="empty status-empty"><div><img src="/logo.svg" alt=""><h2>Nenhuma atualização</h2><p>Compartilhe um momento com seus contatos.</p></div></div>';
    return myRow + (otherRows ? `<div class="status-section-label">Atualizações recentes</div>${otherRows}` : (!ownGroup ? '<div class="empty status-empty"><div><img src="/logo.svg" alt=""><h2>Nenhuma atualização</h2><p>Compartilhe um momento com seus contatos.</p></div></div>' : ''));
}
export function statusComposerMarkup() {
    return `<h2>Novo status</h2><form id="statusform" class="status-compose"><div class="status-stage tone-0"><div id="statusPreview" hidden></div><textarea name="body" maxlength="700" rows="5" aria-label="Texto ou legenda do status" placeholder="O que está acontecendo?"></textarea></div><div class="status-compose-meta"><small>Status disponível por 24 horas</small><output id="statusCount">0/700</output></div><div class="status-compose-tools">${button('Foto ou vídeo','status-pick','soft','','image')}<button type="button" id="statusRemove" class="soft" hidden>${icon('trash')} Remover mídia</button></div><progress id="statusUpload" max="1" value="0" aria-label="Progresso de publicação" hidden></progress><button type="submit" class="primary status-publish">${icon('send')} Publicar status</button></form>`;
}
export function bindStatusComposer(root, {pick, upload, publish, onPublished, onError}) {
    const form = root.querySelector('#statusform'), text = form.elements.body;
    const preview = root.querySelector('#statusPreview'), remove = root.querySelector('#statusRemove');
    const choose = root.querySelector('[data-action="status-pick"]'), progress = root.querySelector('#statusUpload');
    // O seletor é local, não uma ação global.
    choose.removeAttribute('data-action');
    const submit = form.querySelector('[type="submit"]');
    let file, url, controller, disposed = false, busy = false;
    function release() {
        preview.replaceChildren();
        if (url) URL.revokeObjectURL(url);
        url = null; file = null; preview.hidden = true; remove.hidden = true;
    }
    function update() {
        root.querySelector('.status-stage').className = `status-stage tone-${statusTone(text.value)}${file ? ' has-media' : ''}`;
        root.querySelector('#statusCount').textContent = `${text.value.length}/700`;
        submit.disabled = busy || !(file || text.value.trim());
    }
    text.addEventListener('input', update);
    remove.onclick = () => { release(); update(); };
    choose.onclick = async () => {
        try {
            const selected = await pick('image/*,video/*');
            if (!selected || disposed || busy) return;
            if (!/^(image|video)\//.test(selected.type)) throw Error('Selecione uma foto ou vídeo.');
            if (selected.size > 50 * 1024 * 1024) throw Error('Limite de 50 MB');
            release(); file = selected; url = URL.createObjectURL(file);
            const media = document.createElement(file.type.startsWith('video/') ? 'video' : 'img');
            if (media.tagName === 'VIDEO') { media.controls = true; media.playsInline = true; } else media.alt = 'Prévia do status';
            media.src = url; preview.append(media); preview.hidden = false; remove.hidden = false; update();
        } catch (e) { if (!disposed) onError(e); }
    };
    form.onsubmit = async e => {
        e.preventDefault(); if (busy || disposed || !(file || text.value.trim())) return;
        busy = true; controller = new AbortController(); choose.disabled = remove.disabled = text.disabled = true; update();
        try {
            let upload_id;
            if (file) {
                progress.hidden = false; progress.value = 0;
                upload_id = (await upload(file,{signal:controller.signal,progress:v=>{progress.value=v;}})).id;
            }
            if (disposed) return;
            await publish({body:text.value, upload_id});
            if (!disposed) onPublished();
        } catch (e) { if (!disposed) onError(e); }
        finally { busy = false; if (!disposed) { choose.disabled = remove.disabled = text.disabled = false; progress.hidden = true; update(); } }
    };
    update();
    return () => { disposed = true; controller?.abort(); release(); };
}
export function storyMarkup(list, index) {
    const s = list[index], group = list.filter(item => item.owner === s.owner), segment = group.findIndex(item=>item.id===s.id);
    const media = s.upload_id ? (s.mime?.startsWith('video/') ? `<video playsinline preload="auto" src="${pathMedia(s.upload_id)}"></video>` : `<img src="${pathMedia(s.upload_id)}" alt="Foto do status">`) : `<div class="story-text tone-${statusTone(s.body)} ${String(s.body||'').length>240?'story-long':''}"><p>${esc(s.body)}</p></div>`;
    return `<div class="story-segments" aria-hidden="true">${group.map((_,i)=>`<div><span class="${i<segment?'done':i===segment?'current':''}"></span></div>`).join('')}</div><div class="viewer-head story-head">${avatar({...s,id:s.owner})}<div class="rowbody"><b>${esc(s.name)}</b><small>${time(s.created)} · ${segment+1}/${group.length}</small></div>${button('','close','icon','Fechar status','close')}</div><div class="viewer-media story-stage">${media}<button type="button" class="story-edge previous" aria-label="Status anterior"></button><button type="button" class="story-edge next" aria-label="Próximo status"></button></div>${s.upload_id && s.body ? `<p class="story-caption">${esc(s.body)}</p>`:''}<div class="story-controls"><button type="button" id="storyPrev" class="soft" ${index===0?'disabled':''}>${icon('back')} Anterior</button><button type="button" id="storyPause" class="soft" aria-label="Pausar status">${icon('pause')}</button><button type="button" id="storyNext" class="soft">${index+1<list.length?'Próximo':'Concluir'} ${icon('chevron-right')}</button></div><p class="story-error" role="status" hidden></p>`;
}
// Tempo visível, sem avançar enquanto o usuário segura ou deixa o app.
export function storyClock(total=7000) {
    let elapsed=0;
    return { advance(delta, paused=false) { if(!paused) elapsed=Math.min(total,elapsed+Math.max(0,delta)); return elapsed/total; }, get done(){return elapsed>=total;} };
}
export function bindStory(root, {previous,next,close}) {
    const stage = root.querySelector('.story-stage'), video = stage.querySelector('video'), image = stage.querySelector('img');
    const bar = root.querySelector('.story-segments .current'), pause = root.querySelector('#storyPause');
    const clock = storyClock(stage.querySelector('.story-long') ? 14000 : 7000); let manual=false, held=false, ready=!video&&!image, failed=false, ended=false, frame, last, pointer;
    const paused = () => manual || held || document.hidden || failed;
    function sync() {
        pause.innerHTML = icon(manual?'play':'pause'); pause.setAttribute('aria-label',manual?'Retomar status':'Pausar status');
        if (video && ready) { if (paused()) video.pause(); else video.play().catch(()=>{manual=true;pause.innerHTML=icon('play');pause.setAttribute('aria-label','Reproduzir vídeo');}); }
    }
    function finish() { if (!ended) { ended=true; next(); } }
    function tick(now) {
        if (ended) return;
        const delta = last===undefined?0:Math.min(250,now-last); last=now;
        const fraction = video ? (Number.isFinite(video.duration) && video.duration>0 ? video.currentTime/video.duration : 0) : clock.advance(delta,paused()||!ready);
        bar.style.transform=`scaleX(${Math.max(0,Math.min(1,fraction))})`;
        if (!video && clock.done) finish(); else frame=requestAnimationFrame(tick);
    }
    const onVisibility = () => {last=undefined;sync();};
    document.addEventListener('visibilitychange',onVisibility);
    const onReady=()=>{ready=true;last=undefined;sync();};
    const onError=()=>{failed=true;const msg=root.querySelector('.story-error');msg.hidden=false;msg.textContent='Não foi possível carregar esta mídia. Avance para o próximo status.';sync();};
    if(video){video.addEventListener('loadeddata',onReady);video.addEventListener('ended',finish);video.addEventListener('error',onError);if(video.readyState>=2)onReady();}
    if(image){image.addEventListener('load',onReady);image.addEventListener('error',onError);if(image.complete){if(image.naturalWidth)onReady();else onError();}}
    pause.onclick=()=>{manual=!manual;sync();};root.querySelector('#storyPrev').onclick=previous;root.querySelector('#storyNext').onclick=finish;
    stage.addEventListener('pointerdown',e=>{if(e.button!==0||e.target.closest('.story-long'))return;pointer={id:e.pointerId,x:e.clientX,y:e.clientY,at:performance.now()};held=true;stage.setPointerCapture?.(e.pointerId);sync();});
    stage.addEventListener('pointerup',e=>{if(pointer?.id!==e.pointerId)return;const p=pointer;pointer=null;held=false;const dx=e.clientX-p.x,dy=e.clientY-p.y;if(dy>75&&Math.abs(dy)>Math.abs(dx))return close();if(Math.abs(dx)>65)return dx>0?previous():finish();if(performance.now()-p.at<350){const r=stage.getBoundingClientRect();return e.clientX-r.left<r.width/2?previous():finish();}sync();});
    stage.addEventListener('pointercancel',()=>{pointer=null;held=false;sync();});
    stage.addEventListener('click',e=>{if(e.detail!==0)return;if(e.target.closest('.previous'))previous();else if(e.target.closest('.next'))finish();});
    frame=requestAnimationFrame(tick);
    return ()=>{ended=true;cancelAnimationFrame(frame);document.removeEventListener('visibilitychange',onVisibility);video?.pause();};
}
