import { esc, pathMedia, time, day, uuid } from './js/utils.js';
import { brand, avatar, button, summary } from './js/components.js';
import { pick, upload } from './js/media.js';
import { request } from './js/http.js';
import { call, initCalls, startCall, renderCall, callEvent, acceptCall, finishCall } from './js/calls.js';
import { iconFor } from './js/icons.js';
const $ = s => document.querySelector(s), app = $('#app'), modal = $('#modal');
let me, chats = [], current = null, messages = [], receipts = [], tab = 'chats', filter = 'all', search = '', events, reply = null, toastTimer, typingTimer, lastTyping = 0, loadSeq = 0, refreshTimer, refreshMessagesPending = false, readTimer, record = null, delivered = new Map(), online = false;
const peer = c => c?.users?.find(u => u.id !== me?.id), cavatar = c => avatar(c.kind === 'direct' ? peer(c) : { title: c.title }), currentChat = () => chats.find(c => c.id === current);
function api(url, method = 'GET', data) { return request(url, method, data, () => { if (me) {
    events?.close();
    me = null;
    window.DeltaNative?.signedOut();
    auth();
} }); }
function toast(t) { const el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => el.hidden = true, 3300); }
const go = (fn) => Promise.resolve().then(fn).catch(e => toast(e.message || 'Erro'));
function showModal(html) { modal.innerHTML = html; if (!modal.open)
    modal.showModal(); }
function closeModal() { if (modal.open)
    modal.close(); }
const modalTitle = t => `<h2>${esc(t)}</h2>`;
const cancel = () => button('Cancelar', 'close', 'soft');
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
function auth(mode = 'login', login = '') { const labels = { login: ['Entrar', 'Suas conversas, em outro nível.'], register: ['Criar conta', 'Escolha seu nome de usuário.'], verify: ['Confirme seu e-mail', 'Digite o código de 6 números recebido no e-mail.'], reset: ['Recuperar senha', 'Enviaremos um código para seu e-mail.'], confirm: ['Nova senha', 'Digite o código enviado e sua nova senha.'] }, [title, desc] = labels[mode]; app.className = ''; app.innerHTML = `<main class="auth"><div class="authbox">${brand()}<div id="serverStatus" class="server-status" role="status" aria-live="polite"></div><h2>${title}</h2><p class="muted">${desc}</p><form id="authform">${mode === 'register' ? '<input name="name" placeholder="Seu nome" required maxlength="60"><input name="username" placeholder="Nome de usuário" required minlength="3" maxlength="30" autocomplete="username"><input name="email" type="email" placeholder="E-mail" required>' : `<input name="login" placeholder="Usuário ou e-mail" value="${esc(login)}" required autocomplete="username">`}${['verify', 'confirm'].includes(mode) ? '<input name="code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" placeholder="Código de 6 dígitos" required>' : ''}${['login', 'register', 'confirm'].includes(mode) ? '<div class="password-field"><input id="authPassword" name="password" type="password" placeholder="Senha" required minlength="8" maxlength="128" autocomplete="' + (mode === 'login' ? 'current-password' : 'new-password') + '"><button type="button" id="passwordToggle" aria-label="Exibir senha" title="Exibir senha" aria-controls="authPassword"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/><path class="password-slash" d="M3 3l18 18"/></svg></button></div>' : ''}<button type="submit" class="primary">${title}</button></form>${mode === 'login' ? button('Criar conta', 'auth-register', 'link') + button('Esqueci a senha', 'auth-reset', 'link') + button('Verificar e-mail', 'auth-verify', 'link') : button('Voltar ao login', 'auth-login', 'link')}${mode === 'verify' ? button('Reenviar código', 'resend', 'link') : ''}</div></main>`; renderServerStatus(); const password = $('#authPassword'), toggle = $('#passwordToggle'); if (password && toggle)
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
function shell() { app.className = current ? 'chatopen' : ''; app.innerHTML = `<aside class="sidebar"><header class="top">${brand()}${button('⋮', 'topmenu', 'icon', 'Menu')}</header><div id="connection" class="connection"></div><div id="sidebarControls"></div><div id="items" class="items"></div><div id="fab"></div><nav class="nav">${[['chats', '◉', 'Conversas'], ['status', '◌', 'Status'], ['calls', '☎', 'Chamadas'], ['settings', '⚙', 'Perfil']].map(([t, i, l]) => `<button data-action="tab-${t}" class="${tab === t ? 'active' : ''}"><span>${iconFor(i, 'tab-' + t) || i}</span>${l}</button>`).join('')}</nav></aside><main class="chat" id="chat"></main>`; renderConnection(); renderSidebar(); renderChat(); }
function renderConnection() { const c = $('#connection'); if (c)
    c.textContent = online ? '' : 'Reconectando…'; }
function chatRow(c) { return `<button class="row ${c.id === current ? 'selected' : ''}" data-action="open:${c.id}">${cavatar(c)}<div class="rowbody"><div class="rowtitle"><span class="ellipsis">${c.pinned ? '◆ ' : ''}${esc(c.title)}</span><small>${c.last ? time(c.last.created) : ''}</small></div><div class="rowmeta"><small class="ellipsis">${c.last?.sender === me.id ? 'Você: ' : ''}${esc(summary(c.last))}</small>${c.unread ? `<span class="unread">${c.unread}</span>` : c.muted ? '◌' : ''}</div></div></button>`; }
function renderSidebar() { const controls = $('#sidebarControls'), items = $('#items'), fab = $('#fab'); if (!items)
    return; document.querySelectorAll('.nav button').forEach(b => b.classList.toggle('active', b.dataset.action === 'tab-' + tab)); fab.innerHTML = ''; if (tab === 'chats') {
    if (!$('#search')) {
        controls.innerHTML = `<input id="search" class="search" placeholder="Pesquisar conversas" value="${esc(search)}"><div class="filters">${[['all', 'Todas'], ['unread', 'Não lidas'], ['groups', 'Grupos'], ['archived', 'Arquivadas']].map(([k, v]) => button(v, 'filter-' + k, 'chip ' + (filter === k ? 'active' : ''))).join('')}</div>`;
        $('#search').oninput = e => { search = e.target.value; renderChatList(); };
    }
    document.querySelectorAll('.filters button').forEach(b => b.classList.toggle('active', b.dataset.action === 'filter-' + filter));
    renderChatList();
    fab.innerHTML = button('✎', 'new', 'primary fab', 'Nova conversa');
    return;
} controls.innerHTML = ''; if (tab === 'settings') {
    items.innerHTML = `<div class="profilehead">${avatar(me)}<h2>${esc(me.name)}</h2><p class="muted">@${esc(me.username)}</p><p>${esc(me.bio || 'Disponível no DeltaChat')}</p></div><div class="section">${button('Editar perfil', 'profile', 'soft')}${button('Mensagens favoritas', 'stars', 'soft')}${button('Contatos bloqueados', 'blocks', 'soft')}${button('Sair da conta', 'logout', 'soft danger')}</div>`;
    return;
} if (tab === 'calls') {
    items.innerHTML = '<div class="section"><h2>Chamadas</h2><small>Histórico de áudio e vídeo</small></div><div id="tabdata"></div>';
    go(async () => { const list = await api('/calls'), d = $('#tabdata'); if (tab !== 'calls' || !d)
        return; d.innerHTML = list.map(c => `<button class="row" data-action="callagain:${c.caller === me.id ? c.callee : c.caller}:${c.kind}">${avatar({ name: c.caller === me.id ? c.callee_name : c.caller_name })}<div class="rowbody"><div class="rowtitle">${esc(c.caller === me.id ? c.callee_name : c.caller_name)} ${c.kind === 'video' ? '▣' : '☎'}</div><small>${day(c.created)} ${time(c.created)} · ${esc(({ missed: 'Perdida', declined: 'Recusada', cancelled: 'Cancelada', ended: 'Encerrada', ringing: 'Chamando', accepted: 'Em chamada' })[c.state] || c.state)}</small></div></button>`).join('') || '<div class="empty">Nenhuma chamada ainda.</div>'; });
    return;
} items.innerHTML = '<div class="section"><h2>Atualizações</h2><small>Status que desaparecem em 24 horas.</small><button class="primary" data-action="newstatus">＋ Meu status</button><div id="tabdata"></div></div>'; go(async () => { const list = await api('/status'), d = $('#tabdata'); if (tab !== 'status' || !d)
    return; d.innerHTML = list.map(s => `<article class="statuscard"><div class="rowtitle">${esc(s.name)} <small>${time(s.created)}</small></div>${s.upload_id ? (s.mime?.startsWith('video/') ? `<video controls playsinline src="${pathMedia(s.upload_id)}"></video>` : `<img src="${pathMedia(s.upload_id)}" alt="Status">`) : ''}<p>${esc(s.body)}</p>${s.owner === me.id ? button('Apagar', 'statusdelete:' + s.id, 'soft danger') : ''}</article>`).join('') || '<p class="muted">Nenhum status por enquanto.</p>'; }); }
function renderChatList() { const items = $('#items'); if (!items)
    return; const list = chats.filter(c => (filter === 'archived' ? c.archived : !c.archived) && (filter !== 'unread' || c.unread) && (filter !== 'groups' || c.kind === 'group') && (!search || (c.title + ' ' + (peer(c)?.username || '')).toLowerCase().includes(search.toLowerCase()))); items.innerHTML = list.map(chatRow).join('') || '<div class="empty">Nenhuma conversa. Toque no botão para encontrar alguém.</div>'; }
function renderChat() { const el = $('#chat'), c = currentChat(); if (!el)
    return; if (!c) {
    el.innerHTML = `<div class="empty"><div><img src="/logo.svg" alt=""><h2>DeltaChat</h2><p>Selecione uma conversa para começar.</p></div></div>`;
    return;
} const p = peer(c); el.innerHTML = `<header class="chathead">${button('‹', 'back', 'icon back', 'Voltar')}${cavatar(c)}<div class="rowbody" data-action="chatinfo"><div class="ellipsis"><b>${esc(c.title)}</b></div><small id="presence" class="${p?.online ? 'online' : ''}">${esc(c.kind === 'group' ? `${c.users.length} participantes` : p?.online ? 'online' : p?.last_seen ? 'visto ' + day(p.last_seen) + ' ' + time(p.last_seen) : 'offline')}</small></div>${c.kind === 'direct' ? button('☎', 'voicecall', 'icon', 'Chamada de áudio') + button('▣', 'videocall', 'icon', 'Chamada de vídeo') : ''}${button('⋮', 'chatmenu', 'icon', 'Menu da conversa')}</header><div id="messages" class="messagearea"></div><div id="replybar" class="replybar" hidden></div><div class="compose">${button('☺', 'stickers', 'icon', 'Figurinhas e emojis')}${button('＋', 'attach', 'icon', 'Anexar arquivo')}<textarea id="draft" rows="1" placeholder="Mensagem" aria-label="Mensagem"></textarea>${button('🎙', 'record', 'primary', 'Gravar áudio')}${button('➤', 'send', 'primary', 'Enviar')}</div>`; $('#draft').oninput = e => { const d = e.target; d.style.height = 'auto'; d.style.height = Math.min(d.scrollHeight, 110) + 'px'; if (Date.now() - lastTyping > 2500) {
    lastTyping = Date.now();
    go(() => api('/chats/' + current + '/typing', 'POST', {}));
} }; $('#draft').onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    go(sendText);
} }; renderMessages(true); renderReply(); }
function renderReply() { const el = $('#replybar'); if (!el)
    return; el.hidden = !reply; el.innerHTML = reply ? `<div class="ellipsis">Respondendo: ${esc(summary(reply))}</div>${button('×', 'replycancel', 'icon', 'Cancelar resposta')}` : ''; }
function renderMessages(bottom = false) { const el = $('#messages'); if (!el)
    return; const oldHeight = el.scrollHeight, oldTop = el.scrollTop, near = oldHeight - oldTop - el.clientHeight < 100; let prev = ''; const c = currentChat(); el.innerHTML = (messages.length >= 50 ? button('Carregar anteriores', 'older', 'soft') : '') + messages.map(m => { const d = day(m.created), date = d !== prev ? `<div class="day">${d}</div>` : ''; prev = d; const mine = m.sender === me.id, others = receipts.filter(r => r.user_id !== me.id), seen = others.length && others.every(r => r.read_seq >= m.seq), got = others.length && others.every(r => r.delivered_seq >= m.seq), quoted = messages.find(x => x.id === m.reply_to); let content = ''; if (m.deleted)
    content = '<p class="muted">Mensagem apagada</p>';
else {
    if (m.upload_id) {
        const src = pathMedia(m.upload_id);
        if (m.kind === 'image' || m.kind === 'sticker')
            content = `<img class="media ${m.kind === 'sticker' ? 'stickerimg' : ''}" src="${src}" alt="${m.kind === 'sticker' ? 'Figurinha' : 'Foto'}" loading="lazy">`;
        else if (m.kind === 'video')
            content = `<video controls playsinline preload="metadata" src="${src}"></video>`;
        else if (m.kind === 'audio')
            content = `<audio controls preload="metadata" src="${src}"></audio>`;
        else
            content = `<a href="${src}" download="${esc(m.file_name || 'arquivo')}">▤ ${esc(m.file_name || 'Documento')}</a>`;
    }
    if (m.body)
        content += `<p class="${m.kind === 'sticker' && !m.upload_id ? 'sticker' : ''}">${esc(m.body)}</p>`;
} return `${date}<article class="bubble ${mine ? 'mine' : ''}" data-message="${m.id}">${c?.kind === 'group' && !mine ? `<div class="sender">${esc(m.sender_name)}</div>` : ''}${m.reply_to && !m.deleted ? `<div class="replyquote">${esc(quoted ? summary(quoted) : 'Mensagem anterior')}</div>` : ''}${content}<div class="meta">${m.starred ? '★ ' : ''}${m.edited ? 'editada · ' : ''}${time(m.created)} ${mine ? `<span class="ticks ${seen ? 'read' : ''}">${seen || got ? '✓✓' : '✓'}</span>` : ''}${button('⋮', 'message:' + m.id, 'msgmenu', 'Opções da mensagem')}</div>${m.reactions?.length ? `<div class="reaction">${m.reactions.map(r => esc(r.emoji)).join(' ')}</div>` : ''}</article>`; }).join(''); if (bottom || near)
    el.scrollTop = el.scrollHeight;
else
    el.scrollTop = oldTop; }
async function refreshChats() { chats = await api('/chats'); if (current && !currentChat()) {
    current = null;
    messages = [];
    reply = null;
    shell();
} renderSidebar(); const p = peer(currentChat()), presence = $('#presence'); if (presence && p && presence.dataset.typing !== '1') {
    presence.textContent = p.online ? 'online' : p.last_seen ? 'visto ' + day(p.last_seen) + ' ' + time(p.last_seen) : 'offline';
    presence.classList.toggle('online', p.online);
} for (const c of chats)
    if (c.last && c.last.seq > (delivered.get(c.id) || 0)) {
        delivered.set(c.id, c.last.seq);
        api('/chats/' + c.id + '/read', 'POST', { seq: c.last.seq, delivered_only: true }).catch(() => delivered.delete(c.id));
    } }
async function fetchMessages(bottom = false, older = false) { const cid = current; if (!cid)
    return; const token = ++loadSeq, before = older && messages.length ? '?before=' + messages[0].seq : '', r = await api('/chats/' + cid + '/messages' + before); if (cid !== current || token !== loadSeq)
    return; const el = $('#messages'), oldHeight = el?.scrollHeight || 0; messages = older ? [...r.messages, ...messages] : [...messages.filter(m => r.messages.length && m.seq < r.messages[0].seq), ...r.messages]; receipts = r.receipts; const signature = JSON.stringify(messages); if (older || bottom || el?.dataset.signature !== signature) {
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
        const seen = others.length && others.every(x => x.read_seq >= m.seq), got = others.length && others.every(x => x.delivered_seq >= m.seq);
        tick.textContent = seen || got ? '✓✓' : '✓';
        tick.classList.toggle('read', !!seen);
    }
} ; if (older && el)
    el.scrollTop = el.scrollHeight - oldHeight; if (!document.hidden && messages.length) {
    const seq = messages.at(-1).seq, read = receipts.find(x => x.user_id === me.id)?.read_seq || 0;
    if (seq > read) {
        clearTimeout(readTimer);
        readTimer = setTimeout(() => { if (current === cid && !document.hidden)
            go(() => api('/chats/' + cid + '/read', 'POST', { seq })); }, 250);
    }
} }
async function openChat(id) { current = id; messages = []; receipts = []; reply = null; tab = 'chats'; if (!currentChat())
    await refreshChats(); shell(); await fetchMessages(true); }
function scheduleRefresh(msg = false) { refreshMessagesPending ||= msg; clearTimeout(refreshTimer); refreshTimer = setTimeout(() => go(async () => { const fetch = refreshMessagesPending; refreshMessagesPending = false; await refreshChats(); if (current && fetch)
    await fetchMessages(); }), 110); }
function connect() { events?.close(); events = new EventSource('/api/events'); events.onopen = () => { online = true; renderConnection(); scheduleRefresh(true); }; events.onerror = () => { online = false; renderConnection(); }; events.onmessage = e => { const d = JSON.parse(e.data); if (d.type.startsWith('call:'))
    return go(() => callEvent(d)); if (d.type === 'typing' && d.chat_id === current && $('#presence')) {
    const p = $('#presence');
    p.dataset.typing = '1';
    p.textContent = d.name + ' digitando…';
    clearTimeout(typingTimer);
    typingTimer = setTimeout(() => { if ($('#presence') === p) {
        delete p.dataset.typing;
        scheduleRefresh();
    } }, 3000);
    return;
} if (d.type === 'receipt') {
    if (d.chat_id === current)
        go(() => fetchMessages());
    return;
} if (d.type === 'message' || d.type === 'refresh' || d.type === 'ready')
    scheduleRefresh(true);
else if (d.type === 'presence')
    scheduleRefresh();
else if (d.type === 'status' && tab === 'status')
    renderSidebar(); }; }
function start() { tab = 'chats'; current = null; chats = []; messages = []; delivered.clear(); shell(); connect(); window.DeltaNative?.authenticated(); go(refreshChats); }
async function send(kind, body = '', upload_id = null) { const cid = current; if (!cid)
    throw Error('Abra uma conversa'); const draftReply = reply?.id || null; await api('/chats/' + cid + '/messages', 'POST', { kind, body, upload_id, reply_to: draftReply, client_id: uuid() }); if (cid === current) {
    reply = null;
    renderReply();
    await fetchMessages(true);
} await refreshChats(); }
async function sendText() { const d = $('#draft'), text = d?.value.trim(); if (!text)
    return; const cid = current; d.value = ''; try {
    await send('text', text);
}
catch (e) {
    if (cid === current && $('#draft') && !$('#draft').value)
        $('#draft').value = text;
    throw e;
} }
async function attach(kind) { closeModal(); const cid = current, f = await pick(({ image: 'image/*', video: 'video/*', audio: 'audio/*', sticker: 'image/png,image/webp,image/jpeg', file: '*/*' })[kind]); if (!f)
    return; toast('Enviando arquivo…'); const u = await upload(f); if (current !== cid)
    throw Error('Conversa mudou; arquivo não enviado'); await send(kind, '', u.id); }
async function toggleRecord() { if (call)
    throw Error('Encerre a chamada antes de gravar áudio'); if (record) {
    record.rec.stop();
    return;
} if (!navigator.mediaDevices || !window.MediaRecorder)
    throw Error('Gravação indisponível neste dispositivo'); const cid = current, stream = await navigator.mediaDevices.getUserMedia({ audio: true }); if (current !== cid) {
    stream.getTracks().forEach(t => t.stop());
    return;
} const rec = new MediaRecorder(stream), chunks = []; record = { rec, stream, cid }; const recordLimit = setTimeout(() => { if (rec.state === 'recording')
    rec.stop(); }, 300000); rec.ondataavailable = e => { if (e.data.size)
    chunks.push(e.data); }; rec.onstop = () => { clearTimeout(recordLimit); stream.getTracks().forEach(t => t.stop()); record = null; const b = $('[data-action="record"]'); if (b)
    b.innerHTML = iconFor('🎙', 'record'); go(async () => { if (cid !== current)
    throw Error('Gravação descartada: conversa mudou'); const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' }), f = new File([blob], 'audio.' + (blob.type.includes('mp4') ? 'm4a' : 'webm'), { type: blob.type }); const u = await upload(f); if (cid === current)
    await send('audio', '', u.id); }); }; rec.start(); const b = $('[data-action="record"]'); if (b)
    b.innerHTML = iconFor('■', 'record'); toast('Gravando. Toque no quadrado para enviar.'); }
function newChat(group = false) { showModal(`${modalTitle(group ? 'Novo grupo' : 'Nova conversa')}<div class="stack">${group ? '<input id="gtitle" placeholder="Nome do grupo" maxlength="80"><div id="chosen"></div>' : ''}<input id="finduser" placeholder="Pesquisar nome ou @usuário"><div id="results"></div>${group ? button('Criar grupo', 'creategroup', 'primary') : button('Novo grupo', 'newgroup', 'soft')}${cancel()}</div>`); let timer, chosen = new Map(); const chosenEl = $('#chosen'); function renderChosen() { if (chosenEl)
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
    return; showModal(`${modalTitle('Mensagem')}<div class="menu">${button('Responder', 'reply:' + id, 'soft')}${button('Reagir', 'react:' + id, 'soft')}${button(m.starred ? 'Remover dos favoritos' : 'Favoritar', 'star:' + id, 'soft')}${!m.deleted ? button('Encaminhar', 'forward:' + id, 'soft') : ''}${m.sender === me.id && !m.deleted ? (m.kind === 'text' ? button('Editar', 'edit:' + id, 'soft') : '') + button('Apagar para todos', 'delete:' + id, 'soft danger') : ''}${cancel()}</div>`); }
function profile() { showModal(`${modalTitle('Editar perfil')}<form id="profileform" class="stack"><input name="name" value="${esc(me.name)}" required maxlength="60" placeholder="Nome"><textarea name="bio" maxlength="160" placeholder="Recado">${esc(me.bio)}</textarea><button type="button" class="soft" id="avatarbtn">Alterar foto</button><button class="primary">Salvar</button>${cancel()}</form>`); let av; $('#avatarbtn').onclick = () => go(async () => { const f = await pick('image/*'); if (f) {
    av = (await upload(f)).id;
    toast('Foto selecionada');
} }); $('#profileform').onsubmit = e => { e.preventDefault(); go(async () => { const b = Object.fromEntries(new FormData(e.target)); if (av)
    b.avatar = av; me = (await api('/me', 'PATCH', b)).user; closeModal(); renderSidebar(); }); }; }
async function chatInfo() { const c = currentChat(); if (!c)
    return; const p = peer(c), isBlocked = c.kind === 'direct' && (await api('/blocks')).some(u => u.id === p.id); if (!me || currentChat()?.id !== c.id)
    return; showModal(`${modalTitle(c.title)}<div class="stack">${cavatar(c)}${c.kind === 'direct' ? `<p>@${esc(p.username)}</p><p>${esc(p.bio)}</p>${button(isBlocked ? 'Desbloquear contato' : 'Bloquear contato', (isBlocked ? 'unblock:' : 'block:') + p.id, isBlocked ? 'soft' : 'soft danger')}` : c.users.map(u => `<div class="row">${avatar(u, true)}<div class="rowbody">${esc(u.name)} <small>@${esc(u.username)}</small></div>${c.owner === me.id && u.id !== me.id ? button('Remover', 'remove:' + u.id, 'soft danger') : ''}</div>`).join('') + (c.owner === me.id ? button('Adicionar participante', 'addmember', 'soft') + button('Renomear grupo', 'renamegroup', 'soft') : '')}${cancel()}</div>`); }
async function newStatus() { showModal(`${modalTitle('Meu status')}<form class="stack" id="statusform"><textarea name="body" placeholder="O que está acontecendo?" maxlength="700"></textarea><button type="button" class="soft" id="statusfile">Anexar foto ou vídeo</button><button class="primary">Publicar</button>${cancel()}</form>`); let upload_id; $('#statusfile').onclick = () => go(async () => { const f = await pick('image/*,video/*'); if (f) {
    upload_id = (await upload(f)).id;
    toast('Mídia selecionada');
} }); $('#statusform').onsubmit = e => { e.preventDefault(); go(async () => { await api('/status', 'POST', { body: new FormData(e.target).get('body'), upload_id }); closeModal(); renderSidebar(); }); }; }
const stickers = ['😀', '😂', '😍', '😎', '😭', '😡', '🤔', '🤯', '🥳', '😴', '❤️', '🔥', '👍', '👋', '🎉', '💜'];
function stickerMenu() { showModal(`${modalTitle('Figurinhas')}<div class="stickergrid">${stickers.map((s, i) => button(s, 'sticker:' + i, 'soft')).join('')}</div><div class="actions">${button('Enviar imagem como figurinha', 'attach:sticker', 'soft')}${cancel()}</div>`); }
async function back() { if (record) {
    toast('Finalize a gravação antes de sair');
    return;
} current = null; messages = []; reply = null; loadSeq++; shell(); }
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
    return closeModal(); if (!me)
    return; if (a.startsWith('tab-')) {
    tab = a.slice(4);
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
} if (a.startsWith('open:'))
    return openChat(a.slice(5)); if (a === 'back')
    return back(); if (a === 'new')
    return newChat(); if (a === 'newgroup')
    return newChat(true); if (a === 'creategroup')
    return; if (a === 'topmenu') {
    showModal(`${modalTitle('DeltaChat')}<div class="menu">${button('Nova conversa', 'new', 'soft')}${button('Novo grupo', 'newgroup', 'soft')}${button('Meu perfil', 'tab-settings', 'soft')}${button('Favoritas', 'stars', 'soft')}${cancel()}</div>`);
    return;
} if (a === 'send')
    return sendText(); if (a === 'record')
    return toggleRecord(); if (a === 'older')
    return fetchMessages(false, true); if (a === 'replycancel') {
    reply = null;
    return renderReply();
} if (a === 'attach') {
    showModal(`${modalTitle('Anexar')}<div class="menu">${[['image', 'Foto'], ['video', 'Vídeo'], ['audio', 'Áudio'], ['file', 'Documento']].map(([k, t]) => button(t, 'attach:' + k, 'soft')).join('')}${cancel()}</div>`);
    return;
} if (a.startsWith('attach:'))
    return attach(a.split(':')[1]); if (a === 'stickers')
    return stickerMenu(); if (a.startsWith('sticker:')) {
    closeModal();
    return send('sticker', stickers[Number(a.split(':')[1])]);
} if (a.startsWith('message:'))
    return messageMenu(a.slice(8)); if (a === 'chatinfo')
    return chatInfo(); if (a === 'chatmenu') {
    const c = currentChat();
    showModal(`${modalTitle('Conversa')}<div class="menu">${button('Informações', 'chatinfo', 'soft')}${button(c.pinned ? 'Desafixar' : 'Fixar', 'pref:pinned', 'soft')}${button(c.archived ? 'Desarquivar' : 'Arquivar', 'pref:archived', 'soft')}${button(c.muted ? 'Reativar aviso' : 'Silenciar', 'pref:muted', 'soft')}${cancel()}</div>`);
    return;
} if (a.startsWith('pref:')) {
    const c = currentChat(), k = a.slice(5);
    await api('/chats/' + c.id + '/prefs', 'PATCH', { [k]: !c[k] });
    closeModal();
    await refreshChats();
    return;
} if (a === 'profile')
    return profile(); if (a === 'newstatus')
    return newStatus(); if (a.startsWith('statusdelete:')) {
    await api('/status/' + a.split(':')[1], 'DELETE');
    return renderSidebar();
} if (a === 'stars') {
    const list = await api('/stars');
    showModal(`${modalTitle('Mensagens favoritas')}<div class="stack">${list.map(m => `<button class="row" data-action="staropen:${m.chat_id}"><div class="rowbody">${esc(summary(m))}<br><small>${esc(m.sender_name)} · ${day(m.created)}</small></div></button>`).join('') || '<p>Nenhuma mensagem favorita.</p>'}${cancel()}</div>`);
    return;
} if (a.startsWith('staropen:')) {
    closeModal();
    return openChat(a.split(':')[1]);
} if (a === 'blocks') {
    const list = await api('/blocks');
    showModal(`${modalTitle('Contatos bloqueados')}<div id="blockedContacts" class="stack">${list.map(u => `<div class="row">${avatar(u, true)}<div class="rowbody">${esc(u.name)}</div>${button('Desbloquear', 'unblock:' + u.id, 'soft')}</div>`).join('') || '<p>Nenhum contato bloqueado.</p>'}${cancel()}</div>`);
    return;
} if (a.startsWith('block:') || a.startsWith('unblock:')) {
    const enabled = a.startsWith('block:'), fromList = !!modal.querySelector('#blockedContacts');
    await api('/block', 'POST', { target: a.split(':')[1], enabled });
    if (fromList)
        await action('blocks');
    else
        await chatInfo();
    toast(enabled ? 'Contato bloqueado' : 'Contato desbloqueado');
    return;
} if (a === 'logout') {
    if (call)
        await finishCall(true);
    events?.close();
    await api('/logout', 'POST', {});
    window.DeltaNative?.signedOut();
    me = null;
    authTouched = true;
    closeModal();
    auth();
    serverState = 'checking';
    renderServerStatus();
    checkServer();
    return;
} if (a === 'voicecall' || a === 'videocall')
    return startCall(peer(currentChat()).id, a === 'voicecall' ? 'audio' : 'video'); if (a.startsWith('callagain:')) {
    const [, target, kind] = a.split(':');
    return startCall(target, kind);
} if (a === 'acceptcall')
    return acceptCall(); if (a === 'endcall')
    return finishCall(true); if (a === 'mutecall' || a === 'cameracall') {
    if (!call)
        return;
    const isMic = a === 'mutecall', key = isMic ? 'muted' : 'cameraOff';
    call[key] = !call[key];
    (isMic ? call.stream?.getAudioTracks() : call.stream?.getVideoTracks())?.forEach(t => t.enabled = !call[key]);
    return renderCall();
} if (a === 'renamegroup') {
    const c = currentChat();
    showModal(`${modalTitle('Renomear grupo')}<form id="renameform" class="stack"><input name="title" value="${esc(c.title)}" required maxlength="80"><button class="primary">Salvar</button>${cancel()}</form>`);
    $('#renameform').onsubmit = e => { e.preventDefault(); go(async () => { await api('/chats/' + c.id + '/members', 'PATCH', { title: new FormData(e.target).get('title') }); closeModal(); await refreshChats(); renderChat(); }); };
    return;
} if (a === 'addmember') {
    const c = currentChat();
    showModal(`${modalTitle('Adicionar participante')}<div class="stack"><input id="addfind" placeholder="Nome ou usuário"><div id="addresults"></div>${cancel()}</div>`);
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
    return; if (k === 'reply') {
    reply = m;
    closeModal();
    renderReply();
    $('#draft')?.focus();
    return;
} if (k === 'star') {
    await api('/messages/' + id + '/star', 'POST', { enabled: !m.starred });
    closeModal();
    return fetchMessages();
} if (k === 'delete') {
    showModal(`${modalTitle('Apagar para todos?')}<p>O conteúdo será removido da conversa.</p><div class="actions">${cancel()}${button('Apagar', 'confirmdelete:' + id, 'soft danger')}</div>`);
    return;
} if (k === 'confirmdelete') {
    await api('/messages/' + id + '/delete', 'POST', {});
    closeModal();
    return fetchMessages();
} if (k === 'edit') {
    showModal(`${modalTitle('Editar mensagem')}<form class="stack" id="editform"><textarea name="body" required maxlength="8000">${esc(m.body)}</textarea><button class="primary">Salvar</button>${cancel()}</form>`);
    $('#editform').onsubmit = e => { e.preventDefault(); go(async () => { await api('/messages/' + id + '/edit', 'POST', { body: new FormData(e.target).get('body') }); closeModal(); await fetchMessages(); }); };
    return;
} if (k === 'react') {
    showModal(`${modalTitle('Reagir')}<div class="stickergrid">${['❤️', '👍', '😂', '😮', '😢', '🙏', ''].map((x, i) => button(x || '×', 'setreact:' + id + ':' + i, 'soft')).join('')}</div>${cancel()}`);
    return;
} if (k === 'setreact') {
    await api('/messages/' + id + '/react', 'POST', { emoji: ['❤️', '👍', '😂', '😮', '😢', '🙏', ''][Number(extra)] });
    closeModal();
    return fetchMessages();
} if (k === 'forward') {
    showModal(`${modalTitle('Encaminhar para')}<div class="stack">${chats.filter(c => c.id !== current).map(c => button(esc(c.title), 'fwd:' + id + ':' + c.id, 'row')).join('') || '<p>Nenhuma outra conversa.</p>'}${cancel()}</div>`);
    return;
} if (k === 'fwd') {
    let upload_id;
    if (m.upload_id) {
        const r = await fetch(pathMedia(m.upload_id));
        if (!r.ok)
            throw Error('Arquivo indisponível');
        const blob = await r.blob();
        upload_id = (await upload(new File([blob], m.file_name || 'arquivo', { type: blob.type }))).id;
    }
    await api('/chats/' + extra + '/messages', 'POST', { kind: m.kind, body: m.body, upload_id, client_id: uuid() });
    closeModal();
    toast('Mensagem encaminhada');
    return refreshChats();
} }
document.addEventListener('click', e => { const b = e.target.closest('[data-action]'); if (!b)
    return; if (b.dataset.action === 'creategroup')
    return; if (b.dataset.action.startsWith('tab-'))
    closeModal(); go(() => action(b.dataset.action)); });
document.addEventListener('visibilitychange', () => { if (me && !document.hidden)
    scheduleRefresh(true); });
window.deltaOpenChat = id => { if (me && /^[a-f0-9-]{36}$/.test(id))
    go(() => openChat(id)); };
window.deltaBack = () => { if (call) {
    toast('Encerre a chamada antes de sair');
    return true;
} if (modal.open) {
    closeModal();
    return true;
} if (current) {
    go(back);
    return true;
} return false; };
initCalls({ api, toast, go, getChats: () => chats, getRecord: () => record, getTab: () => tab, renderSidebar });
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
