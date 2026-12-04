import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { button, avatar, avatarPalette } from '../public/js/components.js';
import { icon } from '../public/js/icons.js';
import { request } from '../public/js/http.js';
import { esc } from '../public/js/utils.js';

test('componentes mantêm rótulos, escape e ícones SVG', () => {
    assert.equal(esc('<script>'), '&lt;script&gt;');
    assert.match(button('', 'new', 'primary fab', 'Nova conversa', 'new'), /href="#dc-new"/);
    assert.match(button('Nova conversa', 'new', 'soft'), />Nova conversa<\/button>/);
    assert.match(button('', 'message:abc', 'msgmenu', 'Opções da mensagem', 'more'), /dc-more/);
    assert.equal(icon('❤️'), '');
    assert.match(icon('stop'), /dc-stop/);
});

test('transporte HTTP preserva sessão, corpo e tratamento de 401', async () => {
    const previous = globalThis.fetch;
    try {
        let called = 0;
        globalThis.fetch = async (path, options) => {
            assert.equal(path, '/api/login');
            assert.equal(options.credentials, 'same-origin');
            assert.equal(options.method, 'POST');
            assert.deepEqual(JSON.parse(options.body), { login: 'qa' });
            return new Response(JSON.stringify({ error: 'Sessão inválida' }), { status: 401 });
        };
        await assert.rejects(request('/login', 'POST', { login: 'qa' }, () => called++), /Sessão inválida/);
        assert.equal(called, 1);
    } finally { globalThis.fetch = previous; }
});

test('módulo de chamadas recebe oferta e encerra aviso', async () => {
    const previous = globalThis.document;
    const view = { hidden: true, innerHTML: '' };
    globalThis.document = { querySelector: selector => selector === '#call' ? view : null };
    try {
        const calls = await import('../public/js/calls.js');
        let sent;
        calls.initCalls({ api: async (...args) => { sent = args; }, toast: () => {}, go: () => {}, getChats: () => [], getRecord: () => null, getTab: () => 'chats', renderSidebar: () => {} });
        await calls.callEvent({ type: 'call:offer', call_id: 'qa', from: { id: 'a', name: 'Alice' }, kind: 'audio', offer: { type: 'offer', sdp: 'qa' }, expires: Date.now() + 3000 });
        assert.equal(view.hidden, false);
        assert.match(view.innerHTML, /Alice/);
        assert.match(view.innerHTML, /Recusar/);
        await calls.finishCall(true);
        assert.equal(calls.call, null);
        assert.equal(view.hidden, true);
        assert.deepEqual(sent, ['/calls/qa/end', 'POST', {}]);
    } finally { globalThis.document = previous; }
});

test('sprite contém todos os ícones utilizados', async () => {
    const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
    for (const name of ['chat','status','phone','settings','new','back','video','more','attach','mic','send','smile','stop','close','check','check-double','clock','pin','bell-off','trash','copy','forward','reply','star','edit','camera','image','file','headphones','play','pause','lock','search','filter','plus','switch-camera','speaker','mic-off','hang','radio','radio-checked','chevron-right','devices','palette','download','logout','users','user-plus','link','info','flag','poll']) {
        const id = /href="#([^"]+)"/.exec(icon(name))[1];
        assert.ok(html.includes(`id="${id}"`), id);
    }
});

import { createRouter } from '../public/ui/router.js';
import { settingsScreen } from '../public/screens/settings.js';
test('pilha conserva páginas em ordem e limpa no logout',()=>{
    const router=createRouter();router.push('contato');router.push('grupo');assert.equal(router.depth,2);assert.equal(router.pop(),'grupo');assert.equal(router.pop(),'contato');router.push('perfil');router.clear();assert.equal(router.depth,0);
});
test('configurações e avatar estáveis, sem inserir HTML de usuário',()=>{
    const u={id:'abc',name:'<img onerror=alert(1)>',username:'qa'};
    assert.equal(avatarPalette(u),avatarPalette({...u,name:'Outro'}));
    assert.match(avatar(u),/avatar-\d/);assert.match(settingsScreen(u,true),/&lt;img/);assert.match(settingsScreen(u,false),/data-action="blocks"/);assert.doesNotMatch(settingsScreen(u,false),/data-action="install"/);
});
test('camadas substituem diálogos antigos e shell inclui módulos',async()=>{
    const [app,html,sw,server]=await Promise.all(['../public/app.js','../public/index.html','../public/sw.js','../app.mjs'].map(f=>readFile(new URL(f,import.meta.url),'utf8')));
    assert.doesNotMatch(app,/showModal\(/);assert.doesNotMatch(html,/<dialog/);assert.match(app,/layers\.back\(\)/);assert.match(app,/location\.hash/);
    for(const path of ['/ui/router.js','/ui/overlay.js','/ui/snackbar.js','/screens/settings.js','/css/navigation.css','/css/motion.css']){assert.ok(sw.includes(path));assert.ok(server.includes(path));}
    assert.doesNotMatch(sw,/ui-gallery/);assert.doesNotMatch(server,/ui-gallery/);
});
