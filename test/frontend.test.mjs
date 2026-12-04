import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { button } from '../public/js/components.js';
import { iconFor } from '../public/js/icons.js';
import { request } from '../public/js/http.js';
import { esc } from '../public/js/utils.js';

test('componentes mantêm rótulos, escape e ícones SVG', () => {
    assert.equal(esc('<script>'), '&lt;script&gt;');
    assert.match(button('✎', 'new', 'primary fab', 'Nova conversa'), /href="#dc-new"/);
    assert.match(button('Nova conversa', 'new', 'soft'), />Nova conversa<\/button>/);
    assert.match(button('⋮', 'message:abc', 'msgmenu', 'Opções da mensagem'), /dc-more/);
    assert.equal(iconFor('❤️', 'sticker:1'), '');
    assert.match(iconFor('■', 'record'), /dc-stop/);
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
    for (const [text, action] of [['◉','tab-chats'],['◌','tab-status'],['☎','tab-calls'],['⚙','tab-settings'],['✎','new'],['‹','back'],['▣','videocall'],['⋮','chatmenu'],['＋','attach'],['🎙','record'],['➤','send'],['☺','stickers'],['■','record'],['×','replycancel']]) {
        const id = /href="#([^"]+)"/.exec(iconFor(text, action))[1];
        assert.ok(html.includes(`id="${id}"`), id);
    }
});
