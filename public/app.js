import { groupStatuses, statusListMarkup, statusComposerMarkup, bindStatusComposer, storyMarkup, bindStory } from './screens/status.js';
import { initSound, playSound, stopEffects, stopLoop, audioContext } from './js/sound.js';
import { haptic } from './js/haptics.js';
import { createLiveFeedback } from './js/live-feedback.js';
import { feedbackScreen, bindFeedback } from './screens/feedback.js';
import { syncRows, reactionMarkup } from './js/chat-render.js';
import { getWaveform, paintWaveform, clearWaveforms } from './js/waveform.js';
import { esc, pathMedia, time, day, uuid } from './js/utils.js';
import { brand, avatar, avatarPalette, button, summary } from './js/components.js';
import { pick, upload, compressImage } from './js/media.js';
import { request } from './js/http.js';
import { call, initCalls, startCall, renderCall, callEvent, acceptCall, finishCall, flipCamera } from './js/calls.js';
import { icon } from './js/icons.js';
import { createLayers } from './ui/overlay.js';
import { createSnackbar } from './ui/snackbar.js';
import { settingsScreen } from './screens/settings.js';
import { formatMessage, localGet, localSet, applyTheme, emojiGroups, emojiResults, duration, voiceMarkup, mergePending } from './js/experience.js';
const liveFeedback = createLiveFeedback();
const liveNewKeys = new Set(), liveEventIds = new Set();
const typingDots = '<span class="typing-dots" aria-hidden="true"><i></i><i></i><i></i></span>';
const pending = new Map(), scrolls = new Map(), typingChats = new Map();
let listLoading = true, chatLoading = false;
const selectedChats = new Set();
let unreadBoundary = 0, moreHistory = true, loadingOlder = false, chatQuery = '', statusList = [], storyCleanup = null, mediaCleanup = null;
const $ = s => document.querySelector(s), app = $('#app'), modal = $('#modal');
let me, chats = [], current = null, messages = [], receipts = [], tab = 'chats', filter = 'all', search = '', events, reply = null, toastTimer, typingTimer, lastTyping = 0, loadSeq = 0, refreshTimer, refreshMessagesPending = false, readTimer, record = null, delivered = new Map(), online = false;
const peer = c => c?.users?.find(u => u.id !== me?.id), cavatar = c => avatar(c.kind === 'direct' ? peer(c) : { id:c.id, title: c.title, avatar:c.avatar }), currentChat = () => chats.find(c => c.id === current);
function api(url, method = 'GET', data) { return request(url, method, data, () => { if (me) {
    closeModal();
    events?.close();
    pending.clear(); scrolls.clear(); me = null;
    window.DeltaNative?.signedOut();
    auth();
} }); }
const toast = createSnackbar($('#toast'));
const go = fn => Promise.resolve().then(fn).catch(e => { playSound('error'); haptic('error'); toast(e.message || 'Erro'); });
function cleanupLayer() {
    if (storyCleanup) { storyCleanup(); storyCleanup = null; }
    if (mediaCleanup) { mediaCleanup(); mediaCleanup = null; }
}
const layers = createLayers(modal, app, $('#layerBackdrop'), cleanupLayer);
let actionAnchor = null;
const openPage = (key, html) => layers.open('page', key, html);
const openSheet = (key, html) => layers.open('sheet', key, html);
const openPopover = (key, html) => layers.open('popover', key, html, actionAnchor);
const openConfirm = (key, html) => layers.open('confirm', key, html);
const openViewer = (key, html) => layers.open('viewer', key, html);
const closeModal = () => layers.closeAll();
const modalTitle = t => `<h2>${esc(t)}</h2>`;
const cancel = () => '<button type="button" class="soft" data-action="close" data-layer-cancel>Cancelar</button>';
let serverState = 'checking', healthRunning = false, sessionChecked = false, authTouched = false;
function renderServerStatus() { const el = $('#serverStatus'); if (!el)
    return; el.dataset.state = serverState; el.textContent = ({ checking: 'Verificando servidor…', online: 'Servidor online', offline: 'Servidor offline / sem conexão' })[serverState]; }
async function checkServer() {
    if (healthRunning || me || document.hidden)
        return;
    healthRunning = true;
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 4000);
    try {
        const response = await fetch('/health', { cache: 'no-store', credentials: 'omit', signal: controller.signal });
        const data = await response.json();
        serverState = response.ok && data.ok === true ? 'online' : 'offline';
    }
    catch {
        serverState = 'offline';
    }
    finally {
        clearTimeout(timer);
        healthRunning = false;
        renderServerStatus();
    }
    if (serverState === 'online' && !sessionChecked && !authTouched && !me) {
        sessionChecked = true;
        try {
            const result = await api('/me');
            if (!authTouched && !me && result.user) {
                me = result.user;
                start();
            }
        }
        catch { }
    }
}
function auth(mode = 'login', login = '') { liveFeedback.reset(); liveEventIds.clear(); liveNewKeys.clear(); stopLoop(); clearWaveforms(); discardVoicePreview(); selectedChats.clear(); const labels = { login: ['Entrar', 'Suas conversas, em outro nível.'], register: ['Criar conta', 'Escolha seu nome de usuário.'], verify: ['Confirme seu e-mail', 'Digite o código de 6 números recebido no e-mail.'], reset: ['Recuperar senha', 'Enviaremos um código para seu e-mail.'], confirm: ['Nova senha', 'Digite o código enviado e sua nova senha.'] }, [title, desc] = labels[mode]; app.className = ''; app.innerHTML = `<main class="auth"><div class="authbox">${brand()}<div id="serverStatus" class="server-status" role="status" aria-live="polite"></div><h2>${title}</h2><p class="muted">${desc}</p><form id="authform">${mode === 'register' ? '<input name="name" aria-label="Seu nome" placeholder="Seu nome" required maxlength="60"><input name="username" aria-label="Nome de usuário" placeholder="Nome de usuário" required minlength="3" maxlength="30" autocomplete="username"><input name="email" type="email" aria-label="E-mail" placeholder="E-mail" required>' : `<input name="login" aria-label="Usuário ou e-mail" placeholder="Usuário ou e-mail" value="${esc(login)}" required autocomplete="username">`}${['verify', 'confirm'].includes(mode) ? '<input name="code" aria-label="Código de verificação" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" placeholder="Código de 6 dígitos" required>' : ''}${['login', 'register', 'confirm'].includes(mode) ? '<div class="password-field"><input id="authPassword" name="password" type="password" aria-label="Senha" placeholder="Senha" required minlength="8" maxlength="128" autocomplete="' + (mode === 'login' ? 'current-password' : 'new-password') + '"><button type="button" id="passwordToggle" aria-label="Exibir senha" title="Exibir senha" aria-controls="authPassword"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/><path class="password-slash" d="M3 3l18 18"/></svg></button></div>' : ''}<button type="submit" class="primary">${title}</button></form>${mode === 'login' ? button('Criar conta', 'auth-register', 'link') + button('Esqueci a senha', 'auth-reset', 'link') + button('Verificar e-mail', 'auth-verify', 'link') : button('Voltar ao login', 'auth-login', 'link')}${mode === 'verify' ? button('Reenviar código', 'resend', 'link') : ''}</div></main>`; renderServerStatus(); const password = $('#authPassword'), toggle = $('#passwordToggle'); if (password && toggle)
    toggle.onclick = () => { authTouched = true; const show = password.type === 'password'; password.type = show ? 'text' : 'password'; toggle.setAttribute('aria-label', show ? 'Ocultar senha' : 'Exibir senha'); toggle.title = show ? 'Ocultar senha' : 'Exibir senha'; }; $('#authform').oninput = () => { authTouched = true; }; $('#authform').onsubmit = e => { e.preventDefault(); authTouched = true; if (serverState === 'offline') {
    toast('Servidor indisponível. Tente novamente quando estiver online.');
    return;
} const data = Object.fromEntries(new FormData(e.target)), b = e.target.querySelector('button[type="submit"]'); b.disabled = true; go(async () => { try {
    const route = { login: '/login', register: '/register', verify: '/verify', reset: '/reset/request', confirm: '/reset/confirm' }[mode], r = await api(route, 'POST', data);
    if (r.user) {
        me = r.user;
        start();
    }
    else if (mode === 'register') {
        auth('verify', data.username);
        toast('Código enviado');
    }
    else if (mode === 'reset') {
        auth('confirm', data.login);
        toast('Se a conta existir, o código será enviado');
    }
    else {
        auth();
        toast('Senha alterada');
    }
}
finally {
    b.disabled = false;
} }); }; }
function shell() { discardVoicePreview(); app.className = current ? 'chatopen' : ''; app.innerHTML = `<aside class="sidebar"><header class="top">${brand()}<div class="top-actions">${button('', 'global-search', 'icon', 'Buscar mensagens', 'search')}${button('', 'topmenu', 'icon', 'Menu', 'more')}</div></header><div id="connection" class="connection"></div><div id="sidebarControls"></div><div id="items" class="items"></div><div id="fab"></div><nav class="nav">${[['chats', 'chat', 'Conversas'], ['status', 'status', 'Status'], ['calls', 'phone', 'Chamadas'], ['settings', 'settings', 'Configurações']].map(([t, i, l]) => `<button data-action="tab-${t}" class="${tab === t ? 'active' : ''}"><span>${icon(i)}</span>${l}</button>`).join('')}</nav></aside><main class="chat" id="chat"></main>`; renderConnection(); renderSidebar(); renderChat(); }
function renderConnection() { const c = $('#connection'); if (c)
    c.textContent = online ? '' : 'Reconectando…'; }
function chatRow(c) { const lastIcon = c.last && !c.last.deleted ? ({image:'image',video:'video',audio:'mic',file:'file',sticker:'smile',poll:'poll'})[c.last.kind] : ''; return `<button class="row ${c.id === current ? 'selected' : ''}" data-key="chat:${c.id}" aria-pressed="${selectedChats.has(c.id)}" data-action="open:${c.id}">${selectedChats.has(c.id)?`<span class="avatar selection-avatar">${icon('check')}</span>`:`<span class="row-avatar">${cavatar(c)}${c.kind==='direct'&&peer(c)?.online?'<span class="online-dot" aria-label="Online"></span>':''}</span>`}<div class="rowbody"><div class="rowtitle"><span class="ellipsis">${esc(c.title)}</span><small class="${c.unread ? 'unread-time' : ''}">${c.last ? time(c.last.created) : ''}</small></div><div class="rowmeta"><small class="ellipsis">${typingChats.has(c.id) ? '<span class="typing-preview">Digitando…'+typingDots+'</span>' : `${c.last?.sender === me.id && !c.last?.deleted ? `<span class="row-ticks">${icon('check-double')}</span>` : ''}${lastIcon ? icon(lastIcon) : ''}${esc(summary(c.last))}`}</small><span class="rowbadges">${c.pinned ? `<span class="row-pin" aria-label="Fixada">${icon('pin')}</span>` : ''}${c.muted ? `<span class="row-mute" aria-label="Silenciada">${icon('bell-off')}</span>` : ''}${c.unread ? `<span class="unread">${c.unread}</span>` : ''}</span></div></div></button>`; }
function renderSidebar() { const controls = $('#sidebarControls'), items = $('#items'), fab = $('#fab'); if (!items)
    return; document.querySelectorAll('.nav button').forEach(b => b.classList.toggle('active', b.dataset.action === 'tab-' + tab)); fab.innerHTML = ''; if($('#chatSelection'))$('#chatSelection').hidden=true; if (tab === 'chats') {
    if (!$('#search')) {
        controls.innerHTML = `<label class="search-wrap">${icon('search')}<input id="search" class="search" aria-label="Pesquisar conversas" placeholder="Pesquisar conversas" value="${esc(search)}"></label><div class="filters">${[['all', 'Todas'], ['unread', 'Não lidas'], ['groups', 'Grupos'], ['archived', 'Arquivadas']].map(([k, v]) => button(v, 'filter-' + k, 'chip ' + (filter === k ? 'active' : ''))).join('')}</div>`;
        $('#search').oninput = e => { search = e.target.value; renderChatList(); };
    }
    document.querySelectorAll('.filters button').forEach(b => b.classList.toggle('active', b.dataset.action === 'filter-' + filter));
    renderChatList();
    fab.innerHTML = button('', 'new', 'primary fab', 'Nova conversa', 'new');
    return;
} controls.innerHTML = ''; if (tab === 'settings') {
    items.innerHTML = settingsScreen(me, !window.DeltaNative);
    return;
} if (tab === 'calls') {
    items.innerHTML = '<div class="section"><h2>Chamadas</h2></div><div id="tabdata"></div>';
    fab.innerHTML = button('', 'new', 'primary fab', 'Nova chamada', 'phone');
    go(async () => { const list = await api('/calls'), d = $('#tabdata'); if (tab !== 'calls' || !d)
        return; d.innerHTML = list.map(c => { const out = c.caller === me.id, bad = c.state === 'missed' || c.state === 'declined'; return `<button class="row call-row" data-action="callagain:${out ? c.callee : c.caller}:${c.kind}">${avatar({ name: out ? c.callee_name : c.caller_name })}<div class="rowbody"><div class="rowtitle"><span class="ellipsis ${bad ? 'danger' : ''}">${esc(out ? c.callee_name : c.caller_name)}</span></div><small class="call-meta"><span class="call-dir ${bad ? 'danger' : 'online'}">${out ? '↗' : '↙'}</span> ${day(c.created)}, ${time(c.created)} · ${esc(({ missed: 'Perdida', declined: 'Recusada', cancelled: 'Cancelada', ended: 'Encerrada', ringing: 'Chamando', accepted: 'Em chamada' })[c.state] || c.state)}</small></div><span class="call-type-icon">${icon(c.kind === 'video' ? 'video' : 'phone')}</span></button>`; }).join('') || '<div class="empty">Nenhuma chamada ainda.</div>'; });
    return;
} items.innerHTML = `<div class="section status-header"><h2>Atualizações</h2></div><div id="tabdata" aria-live="polite"><div class="chat-skeleton" aria-label="Carregando status"><span></span><span></span></div></div>`;
    fab.innerHTML = button('', 'newstatus', 'primary fab', 'Novo status', 'camera');
    go(async () => {
        const d = $('#tabdata'), userId = me.id, list = await api('/status');
        if (tab !== 'status' || !d?.isConnected || me?.id !== userId) return;
        const groups = groupStatuses(list, me.id);
        statusList = groups.flat();
        d.innerHTML = statusListMarkup(groups, me.id, me);
    });
}
function renderSelection(){
    let bar=$('#chatSelection');if(!bar){bar=document.createElement('div');bar.id='chatSelection';bar.className='selection-bar';$('.top')?.before(bar);}if(!bar)return;
    bar.hidden=!selectedChats.size||tab!=='chats';
    const top=$('.top');if(top)top.hidden=!bar.hidden;
    bar.innerHTML=bar.hidden?'':`${button('','selection-clear','icon','Limpar seleção','back')}<b>${selectedChats.size}</b>${button('','selection-pin','icon','Fixar selecionadas','pin')}${button('','selection-mute','icon','Silenciar selecionadas','bell-off')}${button('','selection-archive','icon','Arquivar selecionadas','file')}`;
}
function renderChatList() { const items = $('#items'); if (!items)
    return; const list = chats.filter(c => (filter === 'archived' ? c.archived : !c.archived) && (filter !== 'unread' || c.unread) && (filter !== 'groups' || c.kind === 'group') && (!search || (c.title + ' ' + (peer(c)?.username || '')).toLowerCase().includes(search.toLowerCase()))); syncRows(items, list.map(chatRow).join('') || (listLoading ? '<div data-key="loading" class="chat-skeleton" aria-label="Carregando conversas">'+ '<span></span>'.repeat(6)+'</div>' : '<div data-key="empty" class="empty"><div><img src="/logo.svg" alt=""><h2>Nenhuma conversa</h2><p>Encontre alguém para começar.</p></div></div>'), {reorder:!listLoading}); renderSelection(); }
const participants = c => `${c.users.length} participante${c.users.length === 1 ? '' : 's'}`;
function renderChat() { discardVoicePreview(); const el = $('#chat'), c = currentChat(); if (!el)
    return; if (!c) {
    el.innerHTML = `<div class="empty chat-empty"><div><img src="/logo.svg" alt=""><h2>DeltaChat</h2><p>Envie e receba mensagens com rapidez e privacidade.</p></div><small class="empty-lock">${icon('lock')} Suas mensagens pessoais são privadas</small></div>`;
    return;
} const p = peer(c); el.innerHTML = `<header class="chathead">${button('', 'back', 'icon back', 'Voltar', 'back')}${cavatar(c)}<div class="rowbody" data-action="chatinfo"><div class="ellipsis"><b>${esc(c.title)}</b></div><small id="presence" class="${p?.online ? 'online' : ''}">${esc(c.kind === 'group' ? participants(c) : p?.online ? 'online' : p?.last_seen ? 'visto ' + day(p.last_seen) + ' ' + time(p.last_seen) : 'offline')}</small></div>${c.kind === 'direct' ? button('', 'voicecall', 'icon', 'Chamada de áudio', 'phone') + button('', 'videocall', 'icon', 'Chamada de vídeo', 'video') : ''}${button('', 'chatmenu', 'icon', 'Menu da conversa', 'more')}</header><div id="pinnedBanner" class="pinned-banner" hidden></div><div id="chatSearch" class="chat-search" hidden><input id="messageSearch" placeholder="Buscar no histórico carregado" aria-label="Buscar mensagens"><button data-action="searchclose">Fechar</button></div><div id="messages" class="messagearea"><div class="chat-skeleton" aria-label="Carregando mensagens"><span></span><span></span><span></span></div></div><button id="jumpLatest" class="jump-latest" data-action="latest" hidden aria-label="Última mensagem">↓</button><div id="replybar" class="replybar" hidden></div><div class="compose"><div class="compose-box">${button('', 'stickers', 'icon', 'Figurinhas e emojis', 'smile')}<textarea id="draft" rows="1" placeholder="Mensagem" aria-label="Mensagem"></textarea>${button('', 'attach', 'icon', 'Anexar arquivo', 'attach')}${button('', 'camera', 'icon', 'Tirar foto', 'camera')}</div>${button('', 'record', 'primary compose-action', 'Gravar áudio', 'mic')}${button('', 'send', 'primary compose-action', 'Enviar', 'send')}</div><section id="emojiPanel" class="emoji-panel" hidden aria-label="Emojis e figurinhas"></section>`; $('#draft').value = localGet('draft:'+me.id+':'+current,''); $('#draft').oninput = e => { localSet('draft:'+me.id+':'+current,e.target.value); updateComposer(); const d = e.target; d.style.height = 'auto'; d.style.height = Math.min(d.scrollHeight, 110) + 'px'; if (Date.now() - lastTyping > 2500) {
    lastTyping = Date.now();
    go(() => api('/chats/' + current + '/typing', 'POST', {}));
} }; $('#draft').onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    go(sendText);
} }; $('#messageSearch').oninput = e => { chatQuery=e.target.value; renderMessages(); }; $('#messages').onscroll = () => { const m=$('#messages'); if (!m) return; scrolls.set(current,m.scrollTop); $('#jumpLatest').hidden=m.scrollHeight-m.scrollTop-m.clientHeight<120; if(m.scrollHeight>m.clientHeight+20 && m.scrollTop<35 && moreHistory && messages.length && !loadingOlder && !chatQuery) go(()=>fetchMessages(false,true)); }; updateComposer(); if(!chatLoading)renderMessages(true); renderReply(); renderProductChat(); }
function updateComposer() { const d=$('#draft'); if(!d)return; const hasText=!!d.value.trim(), send=$('[data-action="send"]'), mic=$('[data-action="record"]'), cam=$('.compose-box [data-action="camera"]'); if(send) send.hidden=!!record||!hasText; if(mic) mic.hidden=hasText&&!record; if(cam) cam.hidden=hasText; }
function renderReply() { const el = $('#replybar'); if (!el)
    return; el.hidden = !reply; el.innerHTML = reply ? `<div class="ellipsis">Respondendo: ${esc(summary(reply))}</div>${button('', 'replycancel', 'icon', 'Cancelar resposta', 'close')}` : ''; }
// Aberto dentro de um painel (janela do suporte): mostra só a conversa.
const embedded = window.self !== window.top;
if (embedded) document.documentElement.classList.add('embed');
// Chamado de suporte: cada balão diz quem escreveu e de que lado está (suporte ou revenda), inclusive os seus.
const isSupportChat = c => !!c?.users?.some(u => u.username?.startsWith('sup_'));
function senderLabel(c, m, mine) {
    if (!isSupportChat(c)) return m.sender_name;
    const role = c.users.find(u => u.id === m.sender)?.role === 'admin' ? 'Suporte' : 'Revenda';
    if (!mine && m.sender_name?.startsWith(role)) return m.sender_name; // "Suporte · Ana" já diz o papel
    return `${mine ? 'Você' : m.sender_name || role} · ${role}`;
}
function renderMessages(bottom = false) { const el = $('#messages'); if (!el)
    return; const oldHeight = el.scrollHeight, oldTop = el.scrollTop, near = oldHeight - oldTop - el.clientHeight < 100; let prev = '', previousSender = null, unreadShown=false; const c = currentChat(); const visible = mergePending(messages,[...pending.values()].filter(m=>m.chat_id===current)).filter(m=>!chatQuery||String(m.body||'').toLowerCase().includes(chatQuery.toLowerCase())); const markup = (moreHistory && messages.length >= 50 ? '<div data-key="older" class="older-wrap">'+button('Carregar anteriores', 'older', 'soft')+'</div>' : '') + visible.map(m => { const d = day(m.created), date = d !== prev ? `<div class="day" data-key="day:${esc(d)}">${esc(d)}</div>` : ''; const grouped = !date && previousSender === m.sender; previousSender=m.sender; prev = d; const unread = !unreadShown && unreadBoundary && m.seq>unreadBoundary && m.sender!==me.id && !m.pending ? (unreadShown=true,'<div class="unread-divider" data-key="unread">Mensagens não lidas</div>') : ''; const mine = m.sender === me.id, others = receipts.filter(r => r.user_id !== me.id && m.seq>(r.joined_seq||0)), seen = others.length && others.every(r => r.read_seq >= m.seq), got = others.length && others.every(r => r.delivered_seq >= m.seq), quoted = messages.find(x => x.id === m.reply_to); let content = ''; if (m.deleted)
    content = '<p class="muted">Mensagem apagada</p>';
else {
    if (m.upload_id) {
        const src = pathMedia(m.upload_id);
        if (m.kind === 'image' || m.kind === 'sticker')
            content = `<img data-action="viewmedia:${m.id}" class="media ${m.kind === 'sticker' ? 'stickerimg' : ''}" src="${src}" alt="${m.kind === 'sticker' ? 'Figurinha' : 'Foto'}" loading="lazy">`;
        else if (m.kind === 'video')
            content = `<button class="video-preview" data-action="viewmedia:${m.id}" aria-label="Abrir vídeo"><video muted playsinline preload="metadata" src="${src}"></video><span>${icon('play')}</span></button>`;
        else if (m.kind === 'audio') {
            const voiceSender = mine ? me : (c?.users?.find(u => u.id === m.sender) || { id: m.sender, name: m.sender_name || c?.title });
            content = voiceMarkup(src, m.id, avatar(voiceSender, true));
        } else
            content = `<a class="doc-card" href="${src}" download="${esc(m.file_name || 'arquivo')}"><span class="doc-icon">${icon('file')}</span><span class="doc-info"><b class="ellipsis">${esc(m.file_name || 'Documento')}</b><small>Documento</small></span><span class="doc-dl">${icon('download')}</span></a>`;
    }
    if (m.kind === 'poll' && m.poll) {
        const total=m.poll.options.reduce((n,o)=>n+o.votes,0);
        content += `<div class="poll"><b>${esc(m.body)}</b><small>Escolha uma opção</small>${m.poll.options.map(o=>`<button type="button" class="poll-option ${m.poll.selected===o.idx?'selected':''}" data-action="vote:${m.id}:${o.idx}"><span>${icon(m.poll.selected===o.idx?'radio-checked':'radio')} ${esc(o.label)}</span><small>${o.votes} voto(s)</small><progress max="${total||1}" value="${o.votes}"></progress></button>`).join('')}<small>${total} voto(s)</small></div>`;
    } else if (m.body)
        content += `<p class="${m.kind === 'sticker' && !m.upload_id ? 'sticker' : ''}">${formatMessage(m.body)}</p>`;
} return `${date}${unread}<article class="bubble ${mine ? 'mine' : ''} ${grouped && !unread ? 'grouped' : 'first-bubble'} ${m.upload_id && !m.deleted && (m.kind === 'image' || m.kind === 'video') ? (m.body ? 'has-media' : 'has-media media-only') : ''}" data-key="message:${esc(m.id)}" data-message="${esc(m.id)}">${!m.pending ? button('', 'message:' + m.id, 'msgmenu', 'Opções da mensagem', 'more') : ''}${c?.kind === 'group' && (!mine || isSupportChat(c)) && (!grouped || unread) ? `<div class="sender sender-${avatarPalette({id:m.sender})}">${esc(senderLabel(c, m, mine))}</div>` : ''}${m.reply_to && !m.deleted ? `<button class="replyquote" data-action="quote:${m.reply_to}">${esc(quoted ? summary(quoted) : 'Mensagem anterior')}</button>` : ''}${content}<div class="meta">${m.starred ? icon('star') : ''}${m.edited ? 'editada · ' : ''}${time(m.created)} ${m.pending ? (m.failed ? button('Falhou · reenviar','retry:'+m.id,'retry') : `<span aria-label="Enviando">${icon('clock')}</span>`) : mine ? `<span class="ticks ${seen ? 'read' : ''}">${icon(seen || got ? 'check-double' : 'check')}</span>` : ''}</div>${m.reactions?.length ? `<div class="reaction">${reactionMarkup(m.reactions)}</div>` : ''}</article>`; }).join(''); syncRows(el, markup || '<div class="empty" data-key="empty"><div><img src="/logo.svg" alt=""><p>Nenhuma mensagem</p></div></div>',{newKeys:liveNewKeys}); liveNewKeys.clear(); if (bottom || near) el.scrollTop=el.scrollHeight; else el.scrollTop=oldTop; bindVoice(el); }
async function refreshChats() { chats = await api('/chats'); const cue=liveFeedback.observe(chats,me?.id,current); if(cue)playSound(cue); listLoading=false; for(const id of selectedChats)if(!chats.some(c=>c.id===id))selectedChats.delete(id); if (current && !currentChat()) {
    current = null;
    messages = [];
    reply = null;
    shell();
} renderSidebar(); renderProductChat(); const p = currentChat()?.kind==='direct' ? peer(currentChat()) : null, presence = $('#presence'); if (presence && p && presence.dataset.typing !== '1') {
    presence.textContent = p.online ? 'online' : p.last_seen ? 'visto ' + day(p.last_seen) + ' ' + time(p.last_seen) : 'offline';
    presence.classList.toggle('online', p.online);
    if(currentChat()?.disappearing_seconds)presence.insertAdjacentHTML('beforeend',` ${icon('clock')}`);
} for (const c of chats)
    if (c.last && c.last.seq > (delivered.get(c.id) || 0)) {
        delivered.set(c.id, c.last.seq);
        api('/chats/' + c.id + '/read', 'POST', { seq: c.last.seq, delivered_only: true }).catch(() => delivered.delete(c.id));
    } }
async function fetchMessages(bottom = false, older = false) { const cid = current; if (!cid)
    return; if(older && loadingOlder) return; if(older) loadingOlder=true; const previousSeq=messages.at(-1)?.seq||0; const token = ++loadSeq, before = older && messages.length ? '?before=' + messages[0].seq : '', r = await api('/chats/' + cid + '/messages' + before).finally(()=>{if(older)loadingOlder=false;}); if (cid !== current || token !== loadSeq)
    return; if(!older&&!bottom&&!document.hidden&&previousSeq)for(const m of r.messages)if(m.seq>previousSeq&&m.sender!==me?.id&&liveEventIds.delete(m.id))liveNewKeys.add('message:'+m.id);
    chatLoading=false; const el = $('#messages'), oldHeight = el?.scrollHeight || 0; if(older || !messages.length) moreHistory=r.messages.length===50; messages = older ? [...r.messages, ...messages] : [...messages.filter(m => r.messages.length && m.seq < r.messages[0].seq), ...r.messages]; receipts = r.receipts; for(const m of r.messages)if(m.client_id)pending.delete(m.client_id); const signature = JSON.stringify(messages); if (older || bottom || el?.dataset.signature !== signature) {
    renderMessages(bottom);
    if (el)
        el.dataset.signature = signature;
}
else {
    const others = receipts.filter(x => x.user_id !== me.id);
    for (const m of messages.filter(x => x.sender === me.id)) {
        const tick = el?.querySelector('[data-message="' + m.id + '"] .ticks');
        if (!tick)
            continue;
        const eligible=others.filter(x=>m.seq>(x.joined_seq||0));
        const seen = eligible.length && eligible.every(x => x.read_seq >= m.seq), got = eligible.length && eligible.every(x => x.delivered_seq >= m.seq);
        tick.innerHTML = icon(seen || got ? 'check-double' : 'check');
        tick.classList.toggle('read', !!seen);
    }
} ; if (older && el)
    el.scrollTop += el.scrollHeight - oldHeight; if (!document.hidden && messages.length && me) {
    const seq = messages.at(-1).seq, read = receipts.find(x => x.user_id === me.id)?.read_seq || 0;
    if (seq > read) {
        clearTimeout(readTimer);
        readTimer = setTimeout(() => { if (current === cid && !document.hidden)
            go(() => api('/chats/' + cid + '/read', 'POST', { seq })); }, 250);
    }
} }
async function openChat(id) { if(record||startingRecord) throw Error('Finalize a gravação antes de trocar de conversa'); closeModal(); const savedScroll=scrolls.get(id); current = id; chatLoading=true; chatQuery=''; moreHistory=true; unreadBoundary=currentChat()?.unread ? currentChat().read_seq || -1 : 0; messages = []; receipts = []; reply = null; tab = 'chats'; if (!currentChat())
    await refreshChats(); shell(); try{await fetchMessages(true);}finally{if(current===id&&chatLoading){chatLoading=false;renderMessages(true);}} if(savedScroll!==undefined&&$('#messages')) $('#messages').scrollTop=savedScroll; }
function scheduleRefresh(msg = false) { refreshMessagesPending ||= msg; clearTimeout(refreshTimer); refreshTimer = setTimeout(() => go(async () => { const fetch = refreshMessagesPending; refreshMessagesPending = false; await refreshChats(); if (current && fetch)
    await fetchMessages(); }), 110); }
// Devolve a linha de baixo do título ao que era antes do "digitando…" (vale também para grupos).
function clearTyping() {
    const p = $('#presence'), c = currentChat();
    clearTimeout(typingTimer);
    if (!p || !p.dataset.typing) return;
    delete p.dataset.typing;
    if (c?.kind === 'group') p.textContent = participants(c);
    scheduleRefresh();
}
function connect() { events?.close(); events = new EventSource('/api/events'); events.onopen = () => { liveFeedback.reset(); liveEventIds.clear(); liveNewKeys.clear(); online = true; renderConnection(); scheduleRefresh(true); }; events.onerror = () => { liveFeedback.reset(); liveEventIds.clear(); liveNewKeys.clear(); online = false; renderConnection(); }; events.onmessage = e => { const d = JSON.parse(e.data); if(d.type==='message'&&!document.hidden){liveFeedback.event(d.chat_id,d.message_id);if(d.message_id){liveEventIds.add(d.message_id);if(liveEventIds.size>200)liveEventIds.delete(liveEventIds.values().next().value);}} if (d.type.startsWith('call:'))
    return go(() => callEvent(d)); if(d.type==='message'){ typingChats.delete(d.chat_id); if(d.chat_id===current) clearTyping(); } if(d.type==='typing'){ const stamp=Date.now(); typingChats.set(d.chat_id,stamp); if(tab==='chats')renderChatList(); setTimeout(()=>{if(typingChats.get(d.chat_id)===stamp){typingChats.delete(d.chat_id);if(tab==='chats')renderChatList();}},3000); } if (d.type === 'typing' && d.chat_id === current && $('#presence')) {
    const p = $('#presence');
    p.dataset.typing = '1';
    p.textContent = d.name + ' digitando…'; p.insertAdjacentHTML('beforeend',typingDots);
    clearTimeout(typingTimer);
    typingTimer = setTimeout(() => { if ($('#presence') === p) {
        clearTyping();
    } }, 3000);
    return;
} if (d.type === 'receipt') {
    if (d.chat_id === current)
        go(() => fetchMessages());
    return;
} if (d.type === 'message' || d.type === 'refresh' || d.type === 'ready') {
    if(d.type==='refresh' && (!d.chat_id || d.chat_id===current)) { messages=[]; moreHistory=true; }
    if(d.type==='message' && d.chat_id===current && messages.length>50 && messages.slice(0,-50).some(m=>m.id===d.message_id)) { messages=[]; moreHistory=true; }
    scheduleRefresh(true);
}
else if (d.type === 'presence')
    scheduleRefresh();
else if (d.type === 'status' && tab === 'status')
    renderSidebar(); }; }
function start() { listLoading=true; chatLoading=false; selectedChats.clear(); const joinCode=new URLSearchParams(location.hash.slice(1)).get('join'); if(joinCode&&/^[a-f0-9]{48}$/.test(joinCode)){history.replaceState(null,'',location.pathname);setTimeout(()=>joinGroup(joinCode),0);} pending.clear(); scrolls.clear(); typingChats.clear(); tab = 'chats'; current = null; chats = []; messages = []; delivered.clear(); shell(); connect(); window.DeltaNative?.authenticated(); const openId=new URLSearchParams(location.hash.slice(1)).get('chat'); if(openId&&/^[a-f0-9-]{36}$/.test(openId)){history.replaceState(null,'',location.pathname);go(async()=>{await refreshChats();await openChat(openId);});} else go(refreshChats); }
async function send(kind, body = '', upload_id = null, cid = current) {
    if(cid!==current) reply=null; if(!cid) throw Error('Abra uma conversa');
    const id=uuid(), item={id,client_id:id,chat_id:cid,sender:me.id,kind,body,upload_id,reply_to:reply?.id||null,created:Date.now(),pending:true};
    pending.set(id,item); liveNewKeys.add('message:'+id); playSound('send',{muted:currentChat()?.muted}); reply=null; renderReply(); renderMessages(true); await transmit(item);
}
async function transmit(item) {
    if(item.sending)return; item.sending=true; item.failed=false; if(current===item.chat_id)renderMessages();
    try {
        const m=await api('/chats/'+item.chat_id+'/messages','POST',{kind:item.kind,body:item.body,upload_id:item.upload_id,reply_to:item.reply_to,client_id:item.client_id});
        pending.delete(item.id); if(me?.id===item.sender&&current===item.chat_id){ if(!messages.some(x=>x.id===m.id))messages.push(m); messages.sort((a,b)=>a.seq-b.seq); renderMessages(); }
        if(me?.id===item.sender)go(refreshChats);
    } catch(e) { item.failed=true; if(me?.id===item.sender&&current===item.chat_id)renderMessages(); playSound('error'); haptic('error'); toast(e.message||'Falha no envio'); }
    finally {item.sending=false;}
}
async function sendText() {
    const d=$('#draft'), text=d?.value.trim(); if(!text)return; closeEmoji();
    d.value=''; localSet('draft:'+me.id+':'+current,''); updateComposer(); await send('text',text);
}
async function attach(kind) {
    closeEmoji(); closeModal(); const cid=current;
    if (kind === 'gallery') return openMediaGrid(cid);
    const selected=await pick(({image:'image/*',video:'video/*',audio:'audio/*',sticker:'image/png,image/webp,image/jpeg',file:'*/*'})[kind],true);
    if(!selected.length||current!==cid||!me)return; previewFiles(selected.slice(0,10),kind,cid);
}
async function openCamera() {
    closeEmoji(); closeModal(); const cid = current; if (!cid || !me) return;
    if (!navigator.mediaDevices?.getUserMedia) {
        const photo = await pick('image/*', false, 'environment');
        if (photo && current === cid && me) previewFiles([photo], 'image', cid);
        return;
    }
    let facing = 'environment', stream = null, stopped = false;
    openViewer('camera-capture', `<div class="camera-viewer"><div class="viewer-head">${button('', 'close', 'icon', 'Fechar câmera', 'close')}<b>Câmera</b>${button('', 'cam-flip', 'icon', 'Virar câmera', 'switch-camera')}</div><div class="camera-stage"><video id="camPreview" autoplay playsinline muted></video></div><div class="camera-bar">${button('', 'cam-gallery', 'icon', 'Galeria', 'image')}<button type="button" id="camShutter" class="cam-shutter" aria-label="Tirar foto"></button><span class="cam-spacer"></span></div></div>`);
    const video = $('#camPreview'), flipBtn = modal.querySelector('[data-action="cam-flip"]');
    const stopStream = () => { stream?.getTracks().forEach(t => t.stop()); stream = null; };
    mediaCleanup = () => { stopped = true; stopStream(); };
    async function startStream() {
        stopStream();
        try {
            stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing }, audio: false });
            if (stopped) return stopStream();
            video.srcObject = stream;
        } catch {
            closeModal();
            const photo = await pick('image/*', false, 'environment');
            if (photo && current === cid && me) previewFiles([photo], 'image', cid);
        }
    }
    if (flipBtn) { flipBtn.removeAttribute('data-action'); flipBtn.onclick = () => { facing = facing === 'environment' ? 'user' : 'environment'; startStream(); }; }
    const galBtn = modal.querySelector('[data-action="cam-gallery"]');
    if (galBtn) { galBtn.removeAttribute('data-action'); galBtn.onclick = () => openMediaGrid(cid); }
    $('#camShutter').onclick = () => {
        if (!video.videoWidth || !video.videoHeight) return;
        const canvas = document.createElement('canvas');
        canvas.width = video.videoWidth; canvas.height = video.videoHeight;
        canvas.getContext('2d').drawImage(video, 0, 0);
        canvas.toBlob(blob => {
            if (!blob || current !== cid || !me) return;
            const file = new File([blob], 'foto_' + Date.now() + '.jpg', { type: 'image/jpeg' });
            previewFiles([file], 'image', cid);
        }, 'image/jpeg', 0.9);
    };
    startStream();
}
function openMediaGrid(cid) {
    if (!cid || !me) return;
    const recent = messages.filter(m => !m.deleted && m.upload_id && m.kind === 'image').slice(-12).reverse();
    openSheet('media-grid', `${modalTitle('Galeria de fotos')}<div class="stack"><div class="media-picker-grid"><button type="button" class="media-pick-tile media-pick-action" data-pick="camera">${icon('camera')}<span>Câmera</span></button><button type="button" class="media-pick-tile media-pick-action" data-pick="device">${icon('image')}<span>Galeria do aparelho</span></button>${recent.map(m => `<button type="button" class="media-pick-tile" data-pick-id="${esc(m.upload_id)}"><img src="${pathMedia(m.upload_id)}" alt="Foto recente" loading="lazy"></button>`).join('')}</div>${cancel()}</div>`);
    modal.querySelectorAll('[data-pick]').forEach(b => b.onclick = async () => {
        if (b.dataset.pick === 'camera') return openCamera();
        closeModal();
        const selected = await pick('image/*', true);
        if (selected.length && current === cid && me) previewFiles(selected.slice(0, 10), 'image', cid);
    });
    modal.querySelectorAll('[data-pick-id]').forEach(b => b.onclick = () => go(async () => {
        const res = await fetch(pathMedia(b.dataset.pickId), { credentials: 'same-origin' });
        if (!res.ok) throw Error('Não foi possível abrir a foto');
        const blob = await res.blob(), ext = (blob.type.split('/')[1] || 'jpg').replace('jpeg', 'jpg');
        const file = new File([blob], 'foto.' + ext, { type: blob.type || 'image/jpeg' });
        if (current === cid && me) previewFiles([file], 'image', cid);
    }));
}
function previewFiles(files,kind,cid) {
    const owner=me.id, urls=files.map(f=>URL.createObjectURL(f)), rotations=files.map(()=>0), controller=new AbortController();
    openPage('media-preview', `${modalTitle('Prévia do envio')}<div class="stack"><div class="media-previews">${files.map((f,i)=>`<div class="media-tile">${f.type.startsWith('image/')?`<img src="${urls[i]}" alt="Prévia ${i+1}">`:f.type.startsWith('video/')?`<video src="${urls[i]}" controls playsinline></video>`:`<p>${esc(f.name)}</p>`}${f.type.startsWith('image/')?`<button data-rotate="${i}" class="soft">Girar</button>`:''}<progress class="tile-progress" max="1" value="0" aria-label="Progresso do arquivo ${i+1}" hidden></progress></div>`).join('')}</div><textarea id="caption" placeholder="Legenda" maxlength="8000"></textarea>${kind==='image'||kind==='video'?'<label><input id="asDocument" type="checkbox"> Enviar como documento (original)</label>':''}<progress id="uploadProgress" max="1" value="0" hidden></progress><button id="submitMedia" class="primary">Enviar ${files.length} arquivo(s)</button><button id="cancelMedia" class="soft">Cancelar envio</button></div>`);
    mediaCleanup=()=>{controller.abort(); urls.forEach(u=>URL.revokeObjectURL(u));};
    modal.querySelectorAll('[data-rotate]').forEach(b=>b.onclick=()=>{const i=Number(b.dataset.rotate);rotations[i]=(rotations[i]+90)%360;b.previousElementSibling.style.transform=`rotate(${rotations[i]}deg)`;});
    $('#cancelMedia').onclick=closeModal;
    $('#submitMedia').onclick=()=>go(async()=>{const btn=$('#submitMedia'), progress=$('#uploadProgress'), caption=$('#caption').value, doc=$('#asDocument')?.checked;btn.disabled=true;progress.hidden=false;
        try{for(let i=0;i<files.length;i++){if(controller.signal.aborted||current!==cid||me?.id!==owner)throw Error('Envio cancelado');const f=!doc&&kind==='image'?await compressImage(files[i],rotations[i]):files[i]; const u=await upload(f,{signal:controller.signal,progress:v=>{progress.value=(i+v)/files.length;const tile=modal.querySelectorAll('.tile-progress')[i];if(tile){tile.hidden=false;tile.value=v;}}}); if(controller.signal.aborted||current!==cid||me?.id!==owner)throw Error('Envio cancelado');await send(doc?'file':kind,i===0?caption:'',u.id);} closeModal();}
        finally{if(btn.isConnected)btn.disabled=false;}
    });
}
let voicePreviewUrl=null, voicePreviewAbort=null;
function discardVoicePreview(){voicePreviewAbort?.abort();voicePreviewAbort=null;if(voicePreviewUrl)URL.revokeObjectURL(voicePreviewUrl);voicePreviewUrl=null;$('#voicePreview')?.remove();}
async function sendVoiceFile(f, cid, owner) {
    toast('Enviando áudio…');
    try {
        const u=await upload(f);
        if(me?.id===owner) await send('audio','',u.id,cid);
    } catch(e) {
        if(current===cid&&me?.id===owner) showVoiceRetry(f,cid,owner);
        throw e;
    }
}
function showVoiceRetry(f, cid, owner) {
    discardVoicePreview();const url=voicePreviewUrl=URL.createObjectURL(f);const controller=voicePreviewAbort=new AbortController();
    $('.compose')?.insertAdjacentHTML('beforebegin',`<div id="voicePreview" class="inline-voice"><button id="discardVoice" aria-label="Descartar áudio">${icon('trash')}</button><audio controls src="${url}"></audio><button id="sendVoice" class="primary" aria-label="Enviar áudio">${icon('send')}</button></div>`);
    if(!$('#voicePreview'))return;
    $('#discardVoice').onclick=discardVoicePreview;
    $('#sendVoice').onclick=()=>go(async()=>{const b=$('#sendVoice');b.disabled=true;try{const u=await upload(f,{signal:controller.signal});if(current===cid&&me?.id===owner&&b.isConnected){discardVoicePreview();await send('audio','',u.id,cid);}}finally{if(b.isConnected)b.disabled=false;}});
}
function recordWave(stream, target) {
    const c=audioContext(); if(!target||!c||c.state!=='running')return ()=>{};
    let source, analyser, timer;
    try {
        source=c.createMediaStreamSource(stream);analyser=c.createAnalyser();analyser.fftSize=256;source.connect(analyser);
        const samples=new Uint8Array(analyser.fftSize), bars=[...target.children], history=Array(bars.length).fill(.12);
        timer=setInterval(()=>{if(document.hidden||document.documentElement.dataset.reducedMotion==='true'||matchMedia('(prefers-reduced-motion: reduce)').matches)return;analyser.getByteTimeDomainData(samples);let max=0;for(const v of samples)max=Math.max(max,Math.abs(v-128)/128);history.shift();history.push(Math.max(.12,Math.min(1,max*2)));bars.forEach((bar,i)=>bar.style.transform=`scaleY(${history[i]})`);},80);
    } catch {source?.disconnect();return ()=>{};}
    return ()=>{clearInterval(timer);source?.disconnect();analyser?.disconnect();};
}
let startingRecord=false, micGesture=null;
async function toggleRecord() {
    if(call)throw Error('Encerre a chamada antes de gravar áudio');
    if(record){if(record.rec.state==='recording')record.rec.stop();return;}
    if(startingRecord)return;
    discardVoicePreview();closeEmoji();
    if(!navigator.mediaDevices||!window.MediaRecorder)throw Error('Gravação indisponível neste dispositivo');
    stopEffects(); const startCue=playSound('record-start',{muted:currentChat()?.muted}); startingRecord=true; const cid=current, owner=me.id; let stream;
    try {if(startCue)await new Promise(r=>setTimeout(r,130)); stream=await navigator.mediaDevices.getUserMedia({audio:true});} finally {startingRecord=false;}
    if(current!==cid||me?.id!==owner||call){stream.getTracks().forEach(t=>t.stop());return;}
    let rec;try{rec=new MediaRecorder(stream);}catch(e){stream.getTracks().forEach(t=>t.stop());throw e;}
    const chunks=[], state={rec,stream,cid,cancelled:false,start:Date.now()};record=state;
    const clock=()=>{const b=$('#recordTime');if(b)b.textContent=duration((Date.now()-state.start)/1000);};
    const limit=setTimeout(()=>{if(rec.state==='recording')rec.stop();},300000), tick=setInterval(clock,250);
    rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
    rec.onstop=()=>{state.stopWave?.();const tooShort=!state.cancelled&&Date.now()-state.start<700;if(tooShort)state.cancelled=true;clearTimeout(limit);clearInterval(tick);stream.getTracks().forEach(t=>t.stop());record=null;playSound(state.cancelled?'record-cancel':'record-stop',{muted:currentChat()?.muted});$('#recordBar')?.remove();$('.compose')?.classList.remove('recording');const b=$('[data-action="record"]');if(b){b.innerHTML=icon('mic');b.setAttribute('aria-label','Gravar áudio');}if(tooShort)toast('Áudio curto demais');updateComposer();
        if(state.cancelled||me?.id!==owner||!chunks.length)return;
        const blob=new Blob(chunks,{type:rec.mimeType||'audio/webm'}), f=new File([blob],'audio.'+(blob.type.includes('mp4')?'m4a':'webm'),{type:blob.type.split(';')[0]});
        go(()=>sendVoiceFile(f,cid,owner));
    };
    rec.onerror=()=>{state.cancelled=true;if(rec.state!=='inactive')rec.stop();toast('Falha na gravação');};
    rec.start();haptic('record');const b=$('[data-action="record"]');if(b){b.innerHTML=icon('send');b.setAttribute('aria-label','Enviar áudio');}
    const holding=!!micGesture&&!micGesture.ended&&!micGesture.locked;
    $('.compose').classList.add('recording');
    $('.compose').insertAdjacentHTML('afterbegin',`<div class="recordbar" id="recordBar"><button class="icon" data-action="recordcancel" aria-label="Cancelar áudio">${icon('trash')}</button><b>● <span id="recordTime">0:00</span></b><span class="record-wave" id="recordWave" aria-hidden="true">${' <i></i>'.repeat(24)}</span><span id="recordHint">${holding?'‹ Deslize para cancelar':''}</span></div>`);
    state.stopWave=recordWave(stream,$('#recordWave'));
    updateComposer();clock();if(micGesture?.ended&&!micGesture.locked){state.cancelled=micGesture.cancelled;rec.stop();}
}
function newChat(group = false) { openPage(group ? 'new-group' : 'new-chat', `${modalTitle(group ? 'Novo grupo' : 'Nova conversa')}<div class="stack">${group ? '<input id="gtitle" placeholder="Nome do grupo" maxlength="80"><div id="chosen"></div>' : ''}<input id="finduser" placeholder="Pesquisar nome ou @usuário"><div id="results"></div>${group ? button('Criar grupo', 'creategroup', 'primary') : button('Novo grupo', 'newgroup', 'soft', '', 'users')}${cancel()}</div>`); let timer, chosen = new Map(); const chosenEl = $('#chosen'); function renderChosen() { if (chosenEl)
    chosenEl.textContent = [...chosen.values()].map(u => u.name).join(', '); } $('#finduser').oninput = e => { clearTimeout(timer); const q = e.target.value.trim().replace(/^@/, ''); timer = setTimeout(() => go(async () => { const list = await api('/users?q=' + encodeURIComponent(q)); const el = $('#results'); if (!el)
    return; el.innerHTML = list.map(u => `<button class="row" data-user="${u.id}">${avatar(u, true)}<div class="rowbody"><b>${esc(u.name)}</b><br><small>@${esc(u.username)}</small></div>${chosen.has(u.id) ? '✓' : ''}</button>`).join('') || '<p class="muted">Nenhum resultado</p>'; el.querySelectorAll('[data-user]').forEach(b => b.onclick = () => go(async () => { const u = list.find(x => x.id === b.dataset.user); if (group) {
    if (chosen.has(u.id))
        chosen.delete(u.id);
    else
        chosen.set(u.id, u);
    renderChosen();
    b.classList.toggle('selected', chosen.has(u.id));
}
else {
    const r = await api('/chats', 'POST', { users: [u.id] });
    closeModal();
    await refreshChats();
    await openChat(r.id);
} })); }), 300); }; if (group)
    $('[data-action="creategroup"]').onclick = () => go(async () => { const r = await api('/chats', 'POST', { kind: 'group', title: $('#gtitle').value, users: [...chosen.keys()] }); closeModal(); await refreshChats(); await openChat(r.id); }); }
function messageMenu(id) { const m = messages.find(x => x.id === id); if (!m)
    return; openSheet('message-actions', `${modalTitle('Mensagem')}<div class="message-context">${esc(summary(m))}</div><div class="quick-reactions">${['❤️','👍','😂','😮','😢','🙏'].map((e,i)=>button(e,'setreact:'+id+':'+i,'soft')).join('')}</div><div class="menu">${button('Responder', 'reply:' + id, 'soft', '', 'reply')}${m.body&&!m.deleted?button('Copiar','copymsg:'+id,'soft','','copy'):''}${button('Reagir', 'react:' + id, 'soft', '', 'smile')}${button(m.starred ? 'Remover dos favoritos' : 'Favoritar', 'star:' + id, 'soft')}${!m.deleted && m.kind!=='poll' ? button('Encaminhar', 'forward:' + id, 'soft', '', 'forward') : ''}${button('Apagar para mim', 'hide:'+id, 'soft danger', '', 'trash')}${m.sender===me.id&&!m.deleted?button('Informações de entrega', 'msg-receipts:'+id, 'soft', '', 'check-double'):''}${m.sender!==me.id&&!m.deleted?button('Denunciar mensagem', 'reportmsg:'+id, 'soft danger', '', 'flag'):''}${!m.deleted && (currentChat()?.kind==='direct'||currentChat()?.role==='admin') ? button(currentChat()?.pinned_message===id?'Desafixar mensagem':'Fixar mensagem','pinmsg:'+id,'soft') : ''}${m.sender === me.id && !m.deleted ? (m.kind === 'text' ? button('Editar', 'edit:' + id, 'soft', '', 'edit') : '') + button('Apagar para todos', 'delete:' + id, 'soft danger', '', 'trash') : ''}${cancel()}</div>`); }
function profile() { openPage('profile', `${modalTitle('Editar perfil')}<form id="profileform" class="stack"><input name="name" value="${esc(me.name)}" required maxlength="60" placeholder="Nome"><textarea name="bio" maxlength="160" placeholder="Recado">${esc(me.bio)}</textarea><button type="button" class="soft" id="avatarbtn">Alterar foto</button><button class="primary">Salvar</button>${cancel()}</form>`); let av; $('#avatarbtn').onclick = () => go(async () => { const f = await pick('image/*'); if (f) {
    av = (await upload(f)).id;
    toast('Foto selecionada');
} }); $('#profileform').onsubmit = e => { e.preventDefault(); go(async () => { const b = Object.fromEntries(new FormData(e.target)); if (av)
    b.avatar = av; me = (await api('/me', 'PATCH', b)).user; closeModal(); renderSidebar(); }); }; }
async function chatInfo() { const c = currentChat(); if (!c)
    return; const p = peer(c), isBlocked = c.kind === 'direct' && (await api('/blocks')).some(u => u.id === p.id); if (!me || currentChat()?.id !== c.id)
    return; openPage('chat-info', `${modalTitle(c.title)}<div class="stack"><div class="info-hero">${cavatar(c)}<h2>${esc(c.title)}</h2>${c.kind==='direct'?`<div class="info-actions">${button('Áudio','voicecall','soft','','phone')}${button('Vídeo','videocall','soft','','video')}${button('Buscar','server-search','soft','','search')}</div>`:''}</div>${c.kind === 'direct' ? `<p>@${esc(p.username)}</p><p>${esc(p.bio)}</p>${button(isBlocked ? 'Desbloquear contato' : 'Bloquear contato', (isBlocked ? 'unblock:' : 'block:') + p.id, isBlocked ? 'soft' : 'soft danger')}${!isBlocked?button('Salvar contato','save-contact:'+p.id,'soft'):''}${button('Denunciar contato','reportuser:'+p.id,'soft danger')}` : groupInfo(c)}${button('Mídia, links e documentos', 'gallery', 'soft', '', 'file')}${cancel()}</div>`); }
function newStatus() {
    openPage('status-compose', statusComposerMarkup());
    mediaCleanup = bindStatusComposer(modal, {pick,upload,publish:data=>api('/status','POST',data),onPublished:()=>{closeModal();toast('Status publicado');renderSidebar();},onError:e=>go(()=>{throw e;})});
}
function manageStatuses() {
    const own = statusList.filter(s=>s.owner===me.id);
    openPage('status-manage', `${modalTitle('Meus status')}<div class="stack">${own.map(s=>`<div class="status-manage-row"><button class="row" data-action="storyid:${esc(s.id)}"><span class="rowbody"><b>${esc(s.body|| (s.mime?.startsWith('video/')?'Vídeo':'Foto'))}</b><small>${time(s.created)}</small></span></button>${button('','statusdelete:'+s.id,'icon danger','Apagar status','trash')}</div>`).join('')||'<p>Nenhum status ativo.</p>'}</div>`);
}
const stickers = ['😀', '😂', '😍', '😎', '😭', '😡', '🤔', '🤯', '🥳', '😴', '❤️', '🔥', '👍', '👋', '🎉', '💜'];
function bindVoice(root) {
    root.querySelectorAll('.voice').forEach(v=>{
        if(v.dataset.bound)return; v.dataset.bound='1';
        const a=v.querySelector('audio'), seek=v.querySelector('input'), label=v.querySelector('.voice-time'), play=v.querySelector('[data-action^="play:"]');
        const update=()=>{seek.value=Number.isFinite(a.duration)&&a.duration>0 ? Math.round(a.currentTime/a.duration*1000):0;label.textContent=duration(a.paused&&a.currentTime===0?a.duration:a.currentTime)+' / '+duration(a.duration);v.querySelectorAll('.waveform line').forEach((line,i,all)=>line.classList.toggle('played',i/all.length<Number(seek.value)/1000));play.innerHTML=icon(a.paused?'play':'pause');play.setAttribute('aria-label',a.paused?'Reproduzir áudio':'Pausar áudio');};
        ['loadedmetadata','timeupdate','play','pause','ended'].forEach(e=>a.addEventListener(e,update));
        a.addEventListener('play',()=>{if(!v.classList.contains('has-waveform'))getWaveform(a.getAttribute('src')).then(values=>{if(v.isConnected)paintWaveform(v.querySelector('.waveform'),values);});});
        seek.oninput=()=>{if(Number.isFinite(a.duration))a.currentTime=Number(seek.value)/1000*a.duration;};update();
    });
}
function closeEmoji() { const panel=$('#emojiPanel'); if(panel&&!panel.hidden){panel.hidden=true;return true;}return false; }
function emojiMenu() {
    const panel=$('#emojiPanel'), draft=$('#draft'); if(!panel||!draft||draft.disabled)return;
    if(!panel.hidden){closeEmoji();return;}
    const key='emoji:'+me.id;let recent=localGet(key,[]),group=recent.length?'Recentes':'Rostos',mode='emoji';
    draft.blur();panel.hidden=false;
    panel.innerHTML=`<div class="emoji-tabs"><button id="emojiTab" aria-pressed="true">Emojis</button><button id="stickerTab" aria-pressed="false">Figurinhas</button><button id="emojiClose" aria-label="Fechar painel">${icon('close')}</button></div><input id="emojiSearch" placeholder="Buscar emoji" aria-label="Buscar emoji"><div id="emojiCategories" class="filters"></div><div id="emojiResults" class="emoji-grid"></div>`;
    const render=()=>{
        $('#emojiTab').setAttribute('aria-pressed',String(mode==='emoji'));$('#stickerTab').setAttribute('aria-pressed',String(mode==='sticker'));
        $('#emojiSearch').hidden=mode!=='emoji';$('#emojiCategories').hidden=mode!=='emoji';
        $('#emojiCategories').innerHTML=['Recentes',...Object.keys(emojiGroups)].map(g=>`<button class="chip ${g===group?'active':''}" data-group="${esc(g)}">${esc(g)}</button>`).join('');
        $('#emojiResults').innerHTML=mode==='sticker'?stickers.map((e,i)=>button(esc(e),'sticker:'+i,'soft')).join('')+button('Imagem','attach:sticker','soft','','image'):emojiResults(group,$('#emojiSearch').value,recent).map(([e,n])=>`<button type="button" data-emoji="${esc(e)}" aria-label="${esc(n)}">${esc(e)}</button>`).join('')||'<p>Nenhum emoji encontrado.</p>';
    };
    $('#emojiTab').onclick=()=>{mode='emoji';render();};$('#stickerTab').onclick=()=>{mode='sticker';render();};$('#emojiClose').onclick=closeEmoji;
    $('#emojiCategories').onclick=e=>{const b=e.target.closest('[data-group]');if(b){group=b.dataset.group;render();}};
    $('#emojiSearch').oninput=render;$('#emojiResults').onclick=e=>{const b=e.target.closest('[data-emoji]');if(!b)return;const emoji=b.dataset.emoji;draft.setRangeText(emoji,draft.selectionStart,draft.selectionEnd,'end');draft.dispatchEvent(new Event('input'));recent=[emoji,...recent.filter(x=>x!==emoji)].slice(0,24);localSet(key,recent);};render();
}
function gallery() {
    const media=messages.filter(m=>m.upload_id&&!m.deleted), links=messages.filter(m=>!m.deleted&&/https?:\/\//.test(m.body||''));
    openPage('gallery', `${modalTitle('Mídia, links e documentos')}<p class="muted">Histórico carregado nesta conversa</p><div class="gallery-grid">${media.filter(m=>['image','video','sticker'].includes(m.kind)).map(m=>`<button data-action="viewmedia:${m.id}" aria-label="Abrir mídia">${m.kind==='video'?`<video src="${pathMedia(m.upload_id)}" muted preload="metadata"></video>`:`<img src="${pathMedia(m.upload_id)}" loading="lazy" alt="Foto">`}</button>`).join('')}</div><div class="stack">${media.filter(m=>m.kind==='file').map(m=>`<a href="${pathMedia(m.upload_id)}" download>${esc(m.file_name||'Documento')}</a>`).join('')}${links.map(m=>`<p>${formatMessage(m.body)}</p>`).join('')}${cancel()}</div>`);
}
function mediaViewer(id) {
    const list=messages.filter(m=>m.upload_id&&!m.deleted&&['image','video','sticker'].includes(m.kind)), index=list.findIndex(m=>m.id===id), m=list[index]; if(!m)return;
    const url=pathMedia(m.upload_id); openViewer('media-viewer', `<div class="viewer-head">${button('Fechar','close','soft')}<span>${index+1} / ${list.length}</span><a href="${url}" download="${esc(m.file_name||'midia')}">Salvar</a></div><div class="viewer-media">${m.kind==='video'?`<video controls autoplay playsinline src="${url}"></video>`:`<img src="${url}" alt="Mídia" id="zoomImage">`}</div><div class="viewer-nav">${index>0?button('Anterior','viewmedia:'+list[index-1].id,'soft'):''}${m.kind!=='video'?button('Zoom','zoom','soft'):''}${index+1<list.length?button('Próxima','viewmedia:'+list[index+1].id,'soft'):''}</div><p>${formatMessage(m.body)}</p>`);
    let startX=0; const v=modal.querySelector('.viewer-media');v.addEventListener('touchstart',e=>{startX=e.changedTouches[0].clientX;},{passive:true});v.addEventListener('touchend',e=>{const dx=e.changedTouches[0].clientX-startX;if(Math.abs(dx)>80){const next=list[index+(dx<0?1:-1)];if(next)mediaViewer(next.id);}},{passive:true});
}
function story(index, list = [...statusList]) {
    if (!list[index]) return closeModal();
    openViewer('story', storyMarkup(list,index));
    modal.setAttribute('aria-label','Visualizador de status');
    storyCleanup = bindStory(modal,{previous:()=>{if(index>0)story(index-1,list);},next:()=>story(index+1,list),close:closeModal});
}
let installPrompt;
async function experienceAction(a) {
    if(a.startsWith('rowpref:')){const [,id,k]=a.split(':'),c=chats.find(x=>x.id===id);if(c&&['archived','pinned','muted'].includes(k)){await api('/chats/'+id+'/prefs','PATCH',{[k]:!c[k]});closeModal();await refreshChats();}return true;}
    if(a==='recordcancel'){if(record){record.cancelled=true;record.rec.stop();}return true;}
    if(a==='feedback'){openPage('feedback',feedbackScreen());bindFeedback(modal);return true;}
    if(a==='appearance'){openPage('appearance', `${modalTitle('Aparência')}<div class="stack"><label>Tema<select id="themeChoice"><option value="auto">Automático</option><option value="dark">Escuro</option><option value="light">Claro</option></select></label><label>Papel de parede<select id="wallChoice"><option value="pattern">Padrão DeltaChat</option><option value="plain">Cor lisa</option></select></label>${cancel()}</div>`);$('#themeChoice').value=localGet('theme','dark');$('#wallChoice').value=localGet('wallpaper','pattern');$('#themeChoice').onchange=e=>{localSet('theme',e.target.value);applyTheme();};$('#wallChoice').onchange=e=>{localSet('wallpaper',e.target.value);applyTheme();};return true;}
    if(a==='install'){if(installPrompt){await installPrompt.prompt();installPrompt=null;}else toast('Use o menu do navegador para instalar, se disponível.');return true;}
    if(a==='searchchat'){closeModal();$('#chatSearch').hidden=false;$('#messageSearch').focus();return true;}
    if(a==='searchclose'){chatQuery='';$('#messageSearch').value='';$('#chatSearch').hidden=true;renderMessages();return true;}
    if(a==='latest'){const m=$('#messages');if(m)m.scrollTop=m.scrollHeight;return true;}
    if(a==='gallery'){gallery();return true;}
    if(a==='zoom'){$('#zoomImage')?.classList.toggle('zoomed');return true;}
    if(a.startsWith('viewmedia:')){mediaViewer(a.slice(10));return true;}
    if(a.startsWith('storyid:')){const i=statusList.findIndex(s=>s.id===a.slice(8));if(i>=0)story(i);else toast('Status não disponível');return true;}
    if(a.startsWith('story:')){story(Number(a.slice(6)));return true;}
    if(a.startsWith('quote:')){const id=a.slice(6);let el=document.querySelector(`[data-message="${id}"]`);if(!el&&moreHistory){await fetchMessages(false,true);el=document.querySelector(`[data-message="${id}"]`);}if(el){el.scrollIntoView({block:'center'});el.classList.add('highlight-message');setTimeout(()=>el.classList.remove('highlight-message'),1500);}else toast('Mensagem fora do histórico carregado.');return true;}
    if(a.startsWith('retry:')){const item=pending.get(a.slice(6));if(item)await transmit(item);return true;}
    if(a.startsWith('play:')||a.startsWith('speed:')){const id=a.split(':')[1],v=document.querySelector(`[data-message="${id}"] .voice`), audio=v?.querySelector('audio');if(audio){if(a.startsWith('play:')){if(record||call)throw Error('Finalize a chamada ou gravação antes de reproduzir áudio');if(audio.paused){document.querySelectorAll('.voice audio').forEach(x=>{if(x!==audio)x.pause();});await audio.play();}else audio.pause();}else{audio.playbackRate=audio.playbackRate===1?1.5:audio.playbackRate===1.5?2:1;v.querySelector('.speed').textContent=audio.playbackRate+'×';}}return true;}
    return false;
}
function renderProductChat() {
    const c=currentChat(), banner=$('#pinnedBanner'), compose=$('.compose');
    if(!c||!banner||!compose)return;
    banner.hidden=!c.pinned_message;
    banner.innerHTML=c.pinned_message ? `<button data-action="jumpmsg:${esc(c.pinned_message)}" class="row">${icon('pin')} ${esc(c.pinned_preview||'Mensagem fixada')}</button>${c.kind==='direct'||c.role==='admin'?button('Desafixar','unpinmsg','soft'):''}` : '';
    const restricted=c.kind==='group'&&c.admins_only&&c.role!=='admin';
    compose.querySelectorAll('button,textarea').forEach(el=>el.disabled=restricted);
    compose.hidden=restricted; if(restricted){closeEmoji();discardVoicePreview();if(record){record.cancelled=true;record.rec.stop();}}
    let notice=$('#restrictedComposer');
    if(!notice){notice=document.createElement('div');notice.id='restrictedComposer';notice.className='restricted-composer';notice.textContent='Somente administradores podem enviar mensagens';compose.after(notice);}
    notice.hidden=!restricted;
    const presence=$('#presence');if(c.disappearing_seconds&&presence&&!presence.querySelector('.dc-icon'))presence.insertAdjacentHTML('beforeend', ` ${icon('clock')}`);
}
function groupMemberActions(c, u) {
    const admin=c.role==='admin', owner=c.owner===me.id;
    return `${admin&&u.id!==me.id&&u.id!==c.owner&&(u.role!=='admin'||owner)?button('Remover','remove:'+u.id,'soft danger','','trash'):''}${owner&&u.id!==me.id?button(u.role==='admin'?'Remover admin':'Tornar admin',(u.role==='admin'?'demote:':'promote:')+u.id,'soft','','users'):''}`;
}
function groupInfo(c) {
    const admin=c.role==='admin';
    const people=c.users.map(u=>`<div class="group-person"><button class="row" data-action="member-options:${esc(u.id)}">${avatar(u,true)}<div class="rowbody">${esc(u.name)} <small>@${esc(u.username)}</small><br><span class="group-role">${u.id===c.owner?'Dono':u.role==='admin'?'Administrador':'Membro'}</span></div>${icon('chevron-right')}</button></div>`).join('');
    return `<p>${esc(c.description||'Sem descrição')}</p><p class="muted">${c.users.length} participantes</p>${people}`+(admin?button('Adicionar participante','addmember','soft','','user-plus')+button('Convites e solicitações','group-invites','soft','','link'):'')+(admin||!c.edit_admins_only?button('Editar grupo','group-settings','soft','','edit'):'')+button('Sair do grupo','group-leave','soft danger','','logout');
}
function groupSettings() {
    const c=currentChat(); if(!c)return;
    openPage('group-settings', `${modalTitle('Editar grupo')}<form id="groupSettings" class="stack"><label>Nome<input name="title" maxlength="80" required value="${esc(c.title)}"></label><label>Descrição<textarea name="description" maxlength="500">${esc(c.description)}</textarea></label><button type="button" class="soft" id="groupPhoto">Alterar foto do grupo</button><small id="groupPhotoState"></small>${c.role==='admin'?`<label><input type="checkbox" name="admins_only" ${c.admins_only?'checked':''}> Só admins enviam mensagens</label><label><input type="checkbox" name="edit_admins_only" ${c.edit_admins_only?'checked':''}> Só admins editam dados</label>`:''}<button class="primary">Salvar</button>${cancel()}</form>`);
    let groupAvatar; $('#groupPhoto').onclick=()=>go(async()=>{const f=await pick('image/*');if(f){groupAvatar=(await upload(f)).id;const state=$('#groupPhotoState');if(state)state.textContent='Foto selecionada';}});
    $('#groupSettings').onsubmit=e=>{e.preventDefault();const f=new FormData(e.target);go(async()=>{const b={title:f.get('title'),description:f.get('description')};if(groupAvatar)b.avatar=groupAvatar;if(c.role==='admin'){b.admins_only=f.has('admins_only');b.edit_admins_only=f.has('edit_admins_only');}await api('/chats/'+c.id+'/members','PATCH',b);await refreshChats();await chatInfo();});};
}
let productSearchResults=[];
function serverSearch(cid=null) {
    openPage('search', `${modalTitle(cid?'Buscar na conversa':'Buscar em todas as conversas')}<form id="productSearch" class="stack"><input name="q" placeholder="Palavras da mensagem" minlength="2" maxlength="100" required><button class="primary">Pesquisar</button></form><div id="productResults" class="stack"></div>${cancel()}`);
    const form=$('#productSearch'); form.onsubmit=e=>{e.preventDefault();const q=new FormData(form).get('q');go(async()=>{const list=await api('/search/messages?q='+encodeURIComponent(q)+(cid?'&chat='+encodeURIComponent(cid):''));if($('#productSearch')!==form)return;productSearchResults=list;$('#productResults').innerHTML=list.map((m,i)=>`<button class="row" data-action="search-result:${i}"><div class="rowbody"><b>${esc(chats.find(c=>c.id===m.chat_id)?.title||m.chat_title||'Conversa')}</b><br>${esc(summary(m))}<br><small>${day(m.created)} · ${esc(m.sender_name)}</small></div></button>`).join('')||'<p>Nenhum resultado.</p>';});};
    form.elements.q.focus();
}
async function jumpToMessage(cid,mid,seq) {
    if(current!==cid) await openChat(cid);
    if(seq && !messages.some(m=>m.id===mid)) {
        const r=await api('/chats/'+cid+'/messages?before='+(seq+1));
        if(current!==cid)return; messages=r.messages; receipts=r.receipts; moreHistory=r.messages.length===50; renderMessages(true);
    }
    const el=[...document.querySelectorAll('[data-message]')].find(e=>e.dataset.message===mid);
    if(el){el.scrollIntoView({block:'center'});el.classList.add('highlight-message');setTimeout(()=>el.classList.remove('highlight-message'),1500);}else toast('Mensagem fora do histórico carregado.');
}
function joinGroup(code='') {
    openPage('join', `${modalTitle('Entrar no grupo')}<form id="joinGroup" class="stack"><label>Link ou código do convite<input name="code" required maxlength="300" value="${esc(code)}"></label><button class="primary">Entrar</button>${cancel()}</form>`);
    $('#joinGroup').onsubmit=e=>{e.preventDefault();const raw=String(new FormData(e.target).get('code')).trim();go(async()=>{let code=raw;if(raw.startsWith('https://')||raw.startsWith('http://')){const url=new URL(raw);if(url.origin!==location.origin)throw Error('Link de convite inválido');code=new URLSearchParams(url.hash.slice(1)).get('join')||'';}const r=await api('/group-join','POST',{code});closeModal();if(r.pending)toast('Solicitação enviada aos administradores');else{await refreshChats();await openChat(r.id);}});};
}
async function groupInvites() {
    const cid=current;if(!cid)return;
    const [invite,requests]=await Promise.all([api('/chats/'+cid+'/invite'),api('/chats/'+cid+'/join-requests')]);if(current!==cid)return;
    openPage('invites', `${modalTitle('Convites de grupo')}<div class="stack"><p>${invite&&invite.expiry>Date.now()?'Convite ativo até '+day(invite.expiry):'Nenhum convite ativo'}</p><label><input type="checkbox" id="joinApproval" checked> Exigir aprovação dos administradores</label>${button('Gerar novo convite','invite-new','primary')}${invite?button('Revogar convite','invite-revoke','soft danger'):''}<h3>Solicitações de entrada</h3>${requests.map(r=>`<div class="group-person"><b>${esc(r.name)}</b><small> @${esc(r.username)}</small><div class="actions">${button('Aprovar','approve:'+r.user_id,'soft')}${button('Recusar','reject:'+r.user_id,'soft danger')}</div></div>`).join('')||'<p>Nenhuma solicitação.</p>'}${cancel()}</div>`);
}
async function savedContacts() {
    const list=await api('/contacts');openPage('contacts', `${modalTitle('Meus contatos')}<div class="stack">${list.map(u=>`<div class="group-person"><button class="row" data-action="contact-open:${u.id}">${avatar(u,true)}<span>${esc(u.name)}<br><small>@${esc(u.username)}</small></span></button><div class="actions">${button(u.favorite?'Remover favorito':'Favoritar','contact-fav:'+u.id+':'+Number(!u.favorite),'soft')}${button('Remover','contact-remove:'+u.id,'soft danger')}</div></div>`).join('')||'<p>Salve contatos nas informações da conversa privada.</p>'}${button('Nova conversa', 'new', 'soft', '', 'new')}${cancel()}</div>`);
}
async function productAction(a) {
    const c=currentChat(), [k,id,extra]=a.split(':');
    if(k==='member-options'){
        const u=c?.users.find(user=>user.id===id);
        if(u&&c.kind==='group')openSheet('member-options',`${modalTitle(u.name)}<div class="profilehead">${avatar(u)}<p>@${esc(u.username)}</p></div><div class="menu">${groupMemberActions(c,u)}</div>`);
        return true;
    }
    if(a==='join-group'){joinGroup();return true;}
    if(a==='group-invites'){await groupInvites();return true;}
    if(a==='invite-new'){const r=await api('/chats/'+current+'/invite','POST',{approval:$('#joinApproval').checked});const link=location.origin+'/#join='+r.code;openPage('invite-new', `${modalTitle('Novo convite')}<p>O código expira em 7 dias. Compartilhe apenas com quem deve entrar.</p><input id="inviteLink" readonly value="${esc(link)}">${button('Copiar link','copy-invite','primary')}${button('Voltar','group-invites','soft')}${cancel()}`);return true;}
    if(a==='copy-invite'){const el=$('#inviteLink');el.select();try{await navigator.clipboard.writeText(el.value);toast('Link copiado');}catch{toast('Selecione e copie o link manualmente');}return true;}
    if(a==='invite-revoke'){await api('/chats/'+current+'/invite','DELETE');await groupInvites();return true;}
    if(k==='approve'||k==='reject'){await api('/chats/'+current+'/join-requests','POST',{user_id:id,approve:k==='approve'});await groupInvites();return true;}
    if(a==='contacts'){await savedContacts();return true;}
    if(k==='save-contact'){await api('/contacts','POST',{target:id,enabled:true});toast('Contato salvo');return true;}
    if(k==='contact-fav'||k==='contact-remove'){await api('/contacts','POST',{target:id,enabled:k!=='contact-remove',favorite:extra==='1'});await savedContacts();return true;}
    if(k==='contact-open'){const r=await api('/chats','POST',{users:[id]});closeModal();await refreshChats();await openChat(r.id);return true;}
    if(k==='reportuser'||k==='reportmsg'){openSheet('report', `${modalTitle('Denunciar')}<form id="reportForm" class="stack"><label>Motivo<textarea name="reason" required maxlength="500"></textarea></label><button class="primary">Enviar denúncia</button>${cancel()}</form>`);$('#reportForm').onsubmit=e=>{e.preventDefault();const reason=new FormData(e.target).get('reason');go(async()=>{await api('/reports','POST',{reason,[k==='reportmsg'?'message_id':'target']:id});closeModal();toast('Denúncia registrada');});};return true;}
    if(a==='global-search' ||a==='server-search'){serverSearch(a==='server-search'?current:null);return true;}
    if(k==='search-result'){const m=productSearchResults[Number(id)];closeModal();if(m)await jumpToMessage(m.chat_id,m.id,m.seq);return true;}
    if(k==='jumpmsg'){await jumpToMessage(current,id,c?.pinned_seq);return true;}
    if(k==='msg-receipts'){const m=messages.find(x=>x.id===id);if(!m)return true;const list=receipts.filter(r=>r.user_id!==me.id&&m.seq>(r.joined_seq||0));openSheet('receipts', `${modalTitle('Informações de entrega')}<div class="stack">${list.map(r=>`<div class="row"><div class="rowbody">${esc(c.users.find(u=>u.id===r.user_id)?.name||'Participante')}</div><small>${r.read_seq>=m.seq?'Lida':r.delivered_seq>=m.seq?'Entregue':'Enviada'}</small></div>`).join('')||'<p>Nenhum destinatário atual.</p>'}${cancel()}</div>`);return true;}
    if(k==='hide'){openConfirm('hide', `${modalTitle('Apagar para mim?')}<p>A mensagem será ocultada apenas para você.</p>${button('Apagar','confirmhide:'+id,'soft danger')}${cancel()}`);return true;}
    if(k==='confirmhide'){await api('/messages/'+id+'/hide','POST',{});messages=messages.filter(m=>m.id!==id);closeModal();await refreshChats();await fetchMessages();return true;}
    if(k==='pinmsg'||a==='unpinmsg'){await api('/chats/'+current+'/pin-message','PATCH',{message_id:k==='pinmsg'&&c.pinned_message!==id?id:null});closeModal();await refreshChats();return true;}
    if(a==='disappearing'){openSheet('temporary', `${modalTitle('Mensagens temporárias')}<p>Aplica-se somente a novas mensagens.</p><div class="stack">${[[0,'Desativadas'],[86400,'24 horas'],[604800,'7 dias'],[7776000,'90 dias']].map(([n,label])=>button((c.disappearing_seconds===n?'✓ ':'')+label,'expire:'+n,'soft')).join('')}${cancel()}</div>`);return true;}
    if(k==='expire'){await api('/chats/'+current+'/disappearing','PATCH',{seconds:Number(id)});closeModal();await refreshChats();return true;}
    if(a==='group-settings'){groupSettings();return true;}
    if(a==='group-leave'){openConfirm('leave', `${modalTitle('Sair do grupo?')}<p>Você deixará de receber mensagens. Se for o dono, outro participante assumirá o grupo.</p>${button('Sair','confirmleave','soft danger')}${cancel()}`);return true;}
    if(a==='confirmleave'){await api('/chats/'+current+'/members','PATCH',{leave:true});closeModal();await refreshChats();return true;}
    if(k==='promote'||k==='demote'){await api('/chats/'+current+'/members','PATCH',{[k]:id});await refreshChats();await chatInfo();return true;}
    if(a==='poll-new') {
        const cid=current;openPage('poll', `${modalTitle('Criar enquete')}<form id="pollForm" class="stack"><input name="question" placeholder="Pergunta" required maxlength="500"><div id="pollOptions"><input name="option" placeholder="Opção 1" required maxlength="100"><input name="option" placeholder="Opção 2" required maxlength="100"></div><button type="button" class="soft" id="pollAdd">Adicionar opção</button><button class="primary">Enviar enquete</button>${cancel()}</form>`);
        $('#pollAdd').onclick=()=>{const el=$('#pollOptions'),n=el.children.length;if(n<10)el.insertAdjacentHTML('beforeend',`<input name="option" placeholder="Opção ${n+1}" required maxlength="100">`);};
        const form=$('#pollForm');form.onsubmit=e=>{e.preventDefault();const f=new FormData(form);go(async()=>{await api('/chats/'+cid+'/messages','POST',{kind:'poll',body:f.get('question'),options:f.getAll('option'),client_id:uuid()});closeModal();if(current===cid)await fetchMessages(true);});};return true;
    }
    if(k==='vote'){const m=messages.find(x=>x.id===id),option=Number(extra);if(m?.poll)await api('/messages/'+id+'/vote','POST',{option:m.poll.selected===option?null:option});await fetchMessages();return true;}
    if(a==='sessions'){const list=await api('/sessions');openPage('sessions', `${modalTitle('Aparelhos conectados')}<div class="stack">${list.map(s=>`<div class="row"><div class="rowbody"><b>${s.current?'Este aparelho':'Outra sessão'}</b><br><small>Expira em ${day(s.expiry)} ${time(s.expiry)}</small></div>${s.current?'':button('Encerrar','revoke:'+s.id,'soft danger')}</div>`).join('')}${cancel()}</div>`);return true;}
    if(k==='revoke'){await api('/sessions/'+id,'DELETE');await productAction('sessions');return true;}
    return false;
}
function initExperience() {
    window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;});
    if(!window.DeltaNative&&'serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{});
    document.addEventListener('click',e=>{const a=e.target.closest('a[target="_blank"]');if(a&&window.DeltaNative){if(new URL(a.href).origin===location.origin){e.preventDefault();toast(a.href);}else a.removeAttribute('target');}},true);
    document.addEventListener('keydown',e=>{if(call)return;if(e.key==='Escape'&&!layers.active&&closeEmoji()){e.preventDefault();return;}if(e.key==='Escape'&&layers.active){e.preventDefault();layers.back();}if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'&&me){e.preventDefault();if(current)go(()=>action('searchchat'));else $('#search')?.focus();}});
    let gesture=null, rowGesture=null, rowTimer, timer, suppressUntil=0, micTimer, micSuppress=0;
    document.addEventListener('pointerdown',e=>{if(e.pointerType==='mouse'||!e.target.closest('.compose [data-action="record"]')||record||startingRecord)return; const g={x:e.clientX,y:e.clientY,ended:false,locked:false,cancelled:false,started:false};micGesture=g;micTimer=setTimeout(()=>{g.started=true;micSuppress=Date.now()+1000;go(toggleRecord);},220);});
    document.addEventListener('pointermove',e=>{const g=micGesture;if(!g?.started||g.ended)return;if(e.clientX-g.x< -65){g.cancelled=true;g.ended=true;haptic('cancel');if(record){record.cancelled=true;record.rec.stop();}}else if(e.clientY-g.y< -65&&!g.locked){g.locked=true;haptic('lock');const h=$('#recordHint');if(h)h.textContent='Gravação travada';}});
    document.addEventListener('pointerup',()=>{clearTimeout(micTimer);const g=micGesture;if(!g||g.released)return;g.released=true;g.ended=true;if(g.started){micSuppress=Date.now()+800;if(record&&!g.locked){record.cancelled=g.cancelled;if(record.rec.state==='recording')record.rec.stop();}}else micGesture=null;});
    document.addEventListener('pointercancel',()=>{clearTimeout(micTimer);if(micGesture?.started){micGesture.ended=true;micGesture.cancelled=true;if(record&&!micGesture.locked){record.cancelled=true;if(record.rec.state==='recording')record.rec.stop();}}else micGesture=null;});
    document.addEventListener('click',e=>{if(Date.now()<micSuppress&&e.target.closest('.compose [data-action="record"]')){e.preventDefault();e.stopImmediatePropagation();}else if(e.target.closest('.compose [data-action="record"]')&&!startingRecord)micGesture=null;},true);
    document.addEventListener('pointerdown',e=>{const row=e.target.closest('#items [data-action^="open:"]');rowGesture=row?{id:row.dataset.action.slice(5),x:e.clientX,y:e.clientY}:null;clearTimeout(rowTimer);if(rowGesture&&e.pointerType!=='mouse')rowTimer=setTimeout(()=>{if(!rowGesture)return;selectedChats.add(rowGesture.id);haptic('select');suppressUntil=Date.now()+700;rowGesture=null;renderChatList();},520);const b=e.target.closest('.bubble[data-message]');if(!b||e.target.closest('button,a,input,audio,video')||!messages.some(m=>m.id===b.dataset.message))return;gesture={id:b.dataset.message,x:e.clientX,y:e.clientY};if(e.pointerType!=='mouse')timer=setTimeout(()=>{if(!gesture)return;suppressUntil=Date.now()+700;haptic('menu');messageMenu(gesture.id);gesture=null;},520);});
    document.addEventListener('pointermove',e=>{if(rowGesture&&Math.hypot(e.clientX-rowGesture.x,e.clientY-rowGesture.y)>12)clearTimeout(rowTimer);if(gesture&&Math.hypot(e.clientX-gesture.x,e.clientY-gesture.y)>12)clearTimeout(timer);});
    document.addEventListener('pointerup',e=>{clearTimeout(rowTimer);if(!selectedChats.size&&rowGesture&&Math.abs(e.clientX-rowGesture.x)>75&&Math.abs(e.clientY-rowGesture.y)<45){const c=chats.find(x=>x.id===rowGesture.id);if(c){suppressUntil=Date.now()+500;openSheet('row-actions', `${modalTitle(c.title)}<div class="menu">${button(c.archived?'Desarquivar':'Arquivar','rowpref:'+c.id+':archived','soft')}${button(c.pinned?'Desafixar':'Fixar','rowpref:'+c.id+':pinned','soft','','pin')}${button(c.muted?'Reativar aviso':'Silenciar','rowpref:'+c.id+':muted','soft','','bell-off')}${cancel()}</div>`);}}rowGesture=null;clearTimeout(timer);if(gesture&&e.clientX-gesture.x>65&&Math.abs(e.clientY-gesture.y)<55){suppressUntil=Date.now()+500;haptic('reply');go(()=>action('reply:'+gesture.id));}gesture=null;});
    document.addEventListener('pointercancel',()=>{clearTimeout(timer);clearTimeout(rowTimer);gesture=null;rowGesture=null;});
    document.addEventListener('click',e=>{if(Date.now()<suppressUntil&&e.target.closest('.bubble,#items [data-action^="open:"]')){e.stopImmediatePropagation();e.preventDefault();}},true);
    document.addEventListener('contextmenu',e=>{const row=e.target.closest('#items [data-action^="open:"]');if(row&&tab==='chats'){e.preventDefault();selectedChats.add(row.dataset.action.slice(5));renderChatList();return;}const b=e.target.closest('.bubble[data-message]');if(b&&messages.some(m=>m.id===b.dataset.message)){e.preventDefault();messageMenu(b.dataset.message);}});
    document.addEventListener('paste',e=>{if(!current||layers.active||!me)return;const f=[...(e.clipboardData?.files||[])].find(f=>f.type.startsWith('image/'));if(f){e.preventDefault();previewFiles([f],'image',current);}});
    document.addEventListener('dragover',e=>{if(current&&e.target.closest('#chat')&&e.dataTransfer?.types.includes('Files'))e.preventDefault();});
    document.addEventListener('drop',e=>{if(!current||!e.target.closest('#chat')||layers.active)return;const files=[...(e.dataTransfer?.files||[])];if(files.length){e.preventDefault();const kind=files.every(f=>f.type.startsWith('image/'))?'image':files.every(f=>f.type.startsWith('video/'))?'video':'file';previewFiles(files.slice(0,10),kind,current);}});
}

function stickerMenu() { openSheet('stickers', `${modalTitle('Figurinhas')}<div class="stickergrid">${stickers.map((s, i) => button(s, 'sticker:' + i, 'soft')).join('')}</div><div class="actions">${button('Enviar imagem como figurinha', 'attach:sticker', 'soft')}${cancel()}</div>`); }
async function back() { if (record||startingRecord) {
    toast('Finalize a gravação antes de sair');
    return;
} current = null; chatLoading=false; messages = []; reply = null; chatQuery=''; loadSeq++; shell(); }
async function action(a) { if (a.startsWith('auth-')) {
    authTouched = true;
    return auth(a.slice(5));
} if (a === 'resend') {
    if (serverState === 'offline')
        return toast('Servidor indisponível. Tente novamente quando estiver online.');
    const login = $('[name="login"]').value;
    if (!login)
        throw Error('Informe o usuário ou e-mail');
    await api('/resend', 'POST', { login });
    return toast('Solicitação enviada');
} if (a === 'close')
    return layers.back(); if (!me)
    return; if (a.startsWith('tab-')) {
    if(record||startingRecord)throw Error('Finalize a gravação antes de sair');
    selectedChats.clear(); tab = a.slice(4);
    if (!current || matchMedia('(max-width:700px)').matches) {
        current = null;
        messages = [];
        reply = null;
        shell();
    }
    else
        renderSidebar();
    return;
} if (a.startsWith('filter-')) {
    filter = a.slice(7);
    return renderSidebar();
} if (a.startsWith('selection-')) { const op=a.slice(10); if(op==='clear'){selectedChats.clear();return renderChatList();}const key={pin:'pinned',archive:'archived',mute:'muted'}[op];if(!key)return;const targets=chats.filter(c=>selectedChats.has(c.id)),enabled=targets.some(c=>!c[key]);try{for(const c of targets)await api('/chats/'+c.id+'/prefs','PATCH',{[key]:enabled});}finally{selectedChats.clear();await refreshChats();}return; } if (a.startsWith('open:')) { const id=a.slice(5);if(selectedChats.size){if(selectedChats.has(id))selectedChats.delete(id);else selectedChats.add(id);return renderChatList();}return openChat(id); } if (a === 'back')
    return back(); if (a === 'new')
    return newChat(); if (a === 'newgroup')
    return newChat(true); if (a === 'creategroup')
    return; if (a === 'topmenu') {
    openPopover('top-menu', `${modalTitle('DeltaChat')}<div class="menu">${button('Nova conversa', 'new', 'soft', '', 'new')}${button('Novo grupo', 'newgroup', 'soft', '', 'users')}${button('Entrar por convite', 'join-group', 'soft', '', 'link')}${button('Meus contatos', 'contacts', 'soft', '', 'users')}${button('Configurações', 'tab-settings', 'soft', '', 'settings')}${button('Favoritas', 'stars', 'soft', '', 'star')}${cancel()}</div>`);
    return;
} if(await productAction(a)) return; if(await experienceAction(a)) return; if (a === 'send')
    return sendText(); if (a === 'record')
    return toggleRecord(); if (a === 'older')
    return fetchMessages(false, true); if (a === 'replycancel') {
    reply = null;
    return renderReply();
} if (a === 'attach') {
    closeEmoji(); openSheet('attach', `${modalTitle('Anexar')}<div class="attachment-grid">${button('Câmera', 'camera', 'soft', '', 'camera')}${[['gallery', 'Galeria','image'], ['video', 'Vídeo','video'], ['audio', 'Áudio','headphones'], ['file', 'Documento','file']].map(([k, t, symbol]) => button(t, 'attach:' + k, 'soft','',symbol)).join('')}${button('Enquete', 'poll-new', 'soft', '', 'poll')}${cancel()}</div>`);
    return;
} if (a === 'camera')
    return openCamera(); if (a.startsWith('attach:'))
    return attach(a.split(':')[1]); if (a === 'stickers')
    return emojiMenu(); if(a==='stickerpacks')return stickerMenu(); if (a.startsWith('sticker:')) {
    closeEmoji(); closeModal();
    return send('sticker', stickers[Number(a.split(':')[1])]);
} if (a.startsWith('message:'))
    return messageMenu(a.slice(8)); if (a === 'chatinfo')
    return chatInfo(); if (a === 'chatmenu') {
    const c = currentChat();
    openPopover('chat-menu', `${modalTitle('Conversa')}<div class="menu">${button('Informações', 'chatinfo', 'soft', '', 'info')}${button('Buscar mensagens', 'server-search', 'soft', '', 'search')}${button('Mídia, links e documentos', 'gallery', 'soft', '', 'file')}${button(c.pinned ? 'Desafixar' : 'Fixar', 'pref:pinned', 'soft')}${button(c.archived ? 'Desarquivar' : 'Arquivar', 'pref:archived', 'soft')}${button(c.muted ? 'Reativar aviso' : 'Silenciar', 'pref:muted', 'soft')}${c.kind==='direct'||c.role==='admin'?button('Mensagens temporárias', 'disappearing', 'soft', '', 'clock'):''}${cancel()}</div>`);
    return;
} if (a.startsWith('pref:')) {
    const c = currentChat(), k = a.slice(5);
    await api('/chats/' + c.id + '/prefs', 'PATCH', { [k]: !c[k] });
    closeModal();
    await refreshChats();
    return;
} if (a === 'profile')
    return profile(); if (a === 'newstatus')
    return newStatus(); if(a==='statusmanage') return manageStatuses(); if (a.startsWith('statusdelete:')) {
    const id=a.split(':')[1];
    openConfirm('delete-status', `${modalTitle('Apagar status?')}<p>Esta atualização será removida.</p><div class="stack">${button('Apagar','confirm-statusdelete:'+id,'danger soft')}${cancel()}</div>`);return;
} if(a.startsWith('confirm-statusdelete:')) {
    await api('/status/'+a.split(':')[1],'DELETE'); closeModal(); return renderSidebar();
} if (a === 'stars') {
    const list = await api('/stars');
    openPage('stars', `${modalTitle('Mensagens favoritas')}<div class="stack">${list.map(m => `<button class="row" data-action="staropen:${m.chat_id}"><div class="rowbody">${esc(summary(m))}<br><small>${esc(m.sender_name)} · ${day(m.created)}</small></div></button>`).join('') || '<p>Nenhuma mensagem favorita.</p>'}${cancel()}</div>`);
    return;
} if (a.startsWith('staropen:')) {
    closeModal();
    return openChat(a.split(':')[1]);
} if (a === 'blocks') {
    const list = await api('/blocks');
    openPage('blocks', `${modalTitle('Contatos bloqueados')}<div id="blockedContacts" class="stack">${list.map(u => `<div class="row">${avatar(u, true)}<div class="rowbody">${esc(u.name)}</div>${button('Desbloquear', 'unblock:' + u.id, 'soft')}</div>`).join('') || '<p>Nenhum contato bloqueado.</p>'}${cancel()}</div>`);
    return;
} if (a.startsWith('block:') || a.startsWith('unblock:')) {
    const enabled = a.startsWith('block:'), fromList = !!modal.querySelector('#blockedContacts');
    await api('/block', 'POST', { target: a.split(':')[1], enabled });
    if (fromList)
        await action('blocks');
    else
        await chatInfo();
    messages=[]; moreHistory=true; await refreshChats(); if(current) await fetchMessages();
    toast(enabled ? 'Contato bloqueado' : 'Contato desbloqueado');
    return;
} if (a === 'logout') {
    if(record||startingRecord)throw Error('Finalize a gravação antes de sair');
    if (call)
        await finishCall(true);
    events?.close();
    await api('/logout', 'POST', {});
    window.DeltaNative?.signedOut();
    pending.clear(); scrolls.clear(); me = null;
    authTouched = true;
    closeModal();
    auth();
    serverState = 'checking';
    renderServerStatus();
    checkServer();
    return;
} if (a === 'voicecall' || a === 'videocall') {
    closeModal();
    return startCall(peer(currentChat()).id, a === 'voicecall' ? 'audio' : 'video');
} if (a.startsWith('callagain:')) {
    const [, target, kind] = a.split(':');
    return startCall(target, kind);
} if (a === 'acceptcall')
    return acceptCall(); if(a==='flipcall')return flipCamera(); if (a === 'endcall')
    return finishCall(true); if (a === 'mutecall' || a === 'cameracall') {
    if (!call)
        return;
    const isMic = a === 'mutecall', key = isMic ? 'muted' : 'cameraOff';
    call[key] = !call[key];
    (isMic ? call.stream?.getAudioTracks() : call.stream?.getVideoTracks())?.forEach(t => t.enabled = !call[key]);
    return renderCall();
} if (a === 'renamegroup') {
    const c = currentChat();
    openPage('rename', `${modalTitle('Renomear grupo')}<form id="renameform" class="stack"><input name="title" value="${esc(c.title)}" required maxlength="80"><button class="primary">Salvar</button>${cancel()}</form>`);
    $('#renameform').onsubmit = e => { e.preventDefault(); go(async () => { await api('/chats/' + c.id + '/members', 'PATCH', { title: new FormData(e.target).get('title') }); closeModal(); await refreshChats(); renderChat(); }); };
    return;
} if (a === 'addmember') {
    const c = currentChat();
    openPage('add-member', `${modalTitle('Adicionar participante')}<div class="stack"><input id="addfind" placeholder="Nome ou usuário"><div id="addresults"></div>${cancel()}</div>`);
    let t;
    $('#addfind').oninput = e => { clearTimeout(t); const q = e.target.value; t = setTimeout(() => go(async () => { const users = await api('/users?q=' + encodeURIComponent(q.replace(/^@/, ''))), el = $('#addresults'); if (!el)
        return; el.innerHTML = users.filter(u => !c.users.some(x => x.id === u.id)).map(u => button(esc(u.name) + ' @' + esc(u.username), 'add:' + u.id, 'row')).join(''); }), 300); };
    return;
} if (a.startsWith('add:') || a.startsWith('remove:')) {
    const [k, id] = a.split(':');
    await api('/chats/' + current + '/members', 'PATCH', { [k]: id });
    closeModal();
    await refreshChats();
    return chatInfo();
} const [k, id, extra] = a.split(':'), m = messages.find(x => x.id === id); if (!m)
    return; if(k==='copymsg'){if(!navigator.clipboard?.writeText)throw Error('Área de transferência indisponível');await navigator.clipboard.writeText(m.body);closeModal();toast('Mensagem copiada');return;} if (k === 'reply') {
    reply = m;
    closeEmoji(); closeModal();
    renderReply();
    $('#draft')?.focus();
    return;
} if (k === 'star') {
    await api('/messages/' + id + '/star', 'POST', { enabled: !m.starred });
    closeModal();
    return fetchMessages();
} if (k === 'delete') {
    openConfirm('delete', `${modalTitle('Apagar para todos?')}<p>O conteúdo será removido da conversa.</p><div class="actions">${cancel()}${button('Apagar', 'confirmdelete:' + id, 'soft danger')}</div>`);
    return;
} if (k === 'confirmdelete') {
    await api('/messages/' + id + '/delete', 'POST', {});
    closeModal();
    return fetchMessages();
} if (k === 'edit') {
    openPage('edit', `${modalTitle('Editar mensagem')}<form class="stack" id="editform"><textarea name="body" required maxlength="8000">${esc(m.body)}</textarea><button class="primary">Salvar</button>${cancel()}</form>`);
    $('#editform').onsubmit = e => { e.preventDefault(); go(async () => { await api('/messages/' + id + '/edit', 'POST', { body: new FormData(e.target).get('body') }); closeModal(); await fetchMessages(); }); };
    return;
} if (k === 'react') {
    openSheet('reactions', `${modalTitle('Reagir')}<div class="stickergrid">${['❤️', '👍', '😂', '😮', '😢', '🙏', ''].map((x, i) => button(x || '×', 'setreact:' + id + ':' + i, 'soft')).join('')}</div>${cancel()}`);
    return;
} if (k === 'setreact') {
    await api('/messages/' + id + '/react', 'POST', { emoji: ['❤️', '👍', '😂', '😮', '😢', '🙏', ''][Number(extra)] });
    playSound('reaction',{muted:currentChat()?.muted});
    closeModal();
    return fetchMessages();
} if (k === 'forward') {
    openPage('forward', `${modalTitle('Encaminhar para')}<input id="forwardSearch" placeholder="Buscar conversa" aria-label="Buscar conversa"><div id="forwardList" class="stack">${chats.filter(c=>c.id!==current).map(c=>`<label class="row forward-row">${cavatar(c)}<span class="rowbody">${esc(c.title)}</span><input type="checkbox" value="${esc(c.id)}" aria-label="${esc(c.title)}"></label>`).join('')||'<p>Nenhuma outra conversa.</p>'}</div><button id="forwardSend" class="primary" disabled>Enviar</button>`);
    const list=$('#forwardList'), submit=$('#forwardSend');let forwarding=false;const checked=()=>[...list.querySelectorAll('input:checked')];
    list.onchange=()=>{const n=checked().length;submit.disabled=forwarding||!n;submit.textContent=n?`Enviar para ${n}`:'Enviar';};
    $('#forwardSearch').oninput=e=>list.querySelectorAll('label').forEach(row=>row.hidden=!row.textContent.toLowerCase().includes(e.target.value.toLowerCase()));
    submit.onclick=()=>go(async()=>{if(forwarding)return;forwarding=true;submit.disabled=true;let sent=0;try{for(const input of checked()){if(!submit.isConnected)break;let upload_id;if(m.upload_id){const r=await fetch(pathMedia(m.upload_id));if(!r.ok)throw Error('Arquivo indisponível');const blob=await r.blob();upload_id=(await upload(new File([blob],m.file_name||'arquivo',{type:blob.type}))).id;}if(!submit.isConnected)break;await api('/chats/'+input.value+'/messages','POST',{kind:m.kind,body:m.body,upload_id,client_id:uuid()});input.checked=false;sent++;}if(submit.isConnected){closeModal();toast(`${sent} encaminhamento(s)`);await refreshChats();}}finally{forwarding=false;if(submit.isConnected)list.onchange();}});
    return;
} }
document.addEventListener('click', e => { const b = e.target.closest('[data-action]'); if (!b)
    return; if(!b.disabled&&!b.dataset.action.startsWith('open:'))playSound('tap'); actionAnchor = b; if (b.dataset.action === 'creategroup')
    return; if (b.dataset.action.startsWith('tab-'))
    closeModal(); go(() => action(b.dataset.action)); });
document.addEventListener('visibilitychange', () => { if (me && !document.hidden) { liveFeedback.reset(); liveEventIds.clear(); liveNewKeys.clear(); scheduleRefresh(true); } });
window.deltaOpenChat = id => { if (me && /^[a-f0-9-]{36}$/.test(id))
    go(() => openChat(id)); };
window.deltaBack = () => { if (call) {
    toast('Encerre a chamada antes de sair');
    return true;
} if (layers.active) {
    layers.back();
    return true;
} if (closeEmoji()) return true; if ($('#voicePreview')) { discardVoicePreview(); return true; } if (selectedChats.size) { selectedChats.clear(); renderChatList(); return true; } if (current) {
    go(back);
    return true;
} return false; };
initCalls({ api, toast, go, getChats: () => chats, getRecord: () => record || startingRecord, getTab: () => tab, renderSidebar });
initSound(()=>!!(record||startingRecord||call||[...document.querySelectorAll('audio')].some(a=>!a.paused&&!a.ended)));
applyTheme(); matchMedia('(prefers-color-scheme: light)').addEventListener?.('change',()=>applyTheme());
initExperience();
auth();
checkServer();
setInterval(checkServer, 5000);
window.addEventListener('online', checkServer);
window.addEventListener('offline', () => { if (!me) {
    serverState = 'offline';
    renderServerStatus();
} });
document.addEventListener('visibilitychange', () => { if (!document.hidden)
    checkServer(); });
// O navegador tem uma sessão só. Se outra conta entrou em outra aba (ex.: abrir o chamado como suporte e como
// revenda no mesmo navegador), esta aba recarrega em vez de continuar enviando com o nome errado.
async function checkAccount() {
    const id = me?.id;
    if (!id || document.hidden) return;
    try {
        const r = await api('/me'), now = (r.user || r).id;
        if (!now || me?.id !== id || now === id) return;
        if (!embedded) return location.reload();
        events?.close(); me = null;
        app.innerHTML = '<div class="empty"><div><p>Outra conta entrou no DeltaChat neste navegador. Feche esta janela e abra a conversa de novo.</p></div></div>';
    } catch { /* sem sessão: o fluxo normal já trata */ }
}
addEventListener('focus', checkAccount);
document.addEventListener('visibilitychange', checkAccount);
