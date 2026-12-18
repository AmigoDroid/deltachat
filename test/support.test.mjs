import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:net';
import {randomUUID} from 'node:crypto';
import {supportSecret} from '../config/env.mjs';

test('suporte: conversa por chamado, link de uso único e conta isolada', async t => {
  const probe = createServer(); await new Promise(r => probe.listen(0, '127.0.0.1', r)); const port = probe.address().port; await new Promise(r => probe.close(r));
  const origin = `http://127.0.0.1:${port}`, dir = await mkdtemp(join(tmpdir(), 'deltachat-support-')), secret = supportSecret;
  const proc = spawn(process.execPath, ['server.mjs'], {cwd: new URL('..', import.meta.url), env: {...process.env, HOST: '127.0.0.1', PORT: String(port), PUBLIC_ORIGIN: origin, DATA_DIR: dir, DEV_EMAIL: '1'}, stdio: ['ignore', 'pipe', 'pipe']});
  let logs = ''; proc.stdout.on('data', b => logs += b); proc.stderr.on('data', b => logs += b);
  t.after(async () => { proc.kill(); await new Promise(r => proc.once('close', r)); await rm(dir, {recursive: true, force: true}); });
  for (let i = 0; i < 100 && !logs.includes('DeltaChat 127.0.0.1:'); i++) await new Promise(r => setTimeout(r, 50));

  const open = (data, key = secret) => fetch(origin + '/api/integration/support', {method: 'POST', headers: {Authorization: 'Bearer ' + key, 'Content-Type': 'application/json'}, body: JSON.stringify(data)});
  const enter = async url => { const r = await fetch(url, {redirect: 'manual'}); return {status: r.status, location: r.headers.get('location'), cookie: r.headers.get('set-cookie')?.split(';')[0]}; };
  const api = async (path, cookie, method = 'GET', data) => { const r = await fetch(origin + path, {method, headers: {Cookie: cookie, ...(data ? {'Content-Type': 'application/json'} : {})}, body: data && JSON.stringify(data)}); return {status: r.status, body: await r.json()}; };

  const reseller = {id: 'partner:abc', name: 'Revenda Lesada'}, agent = {id: 'admin:xyz', name: 'Atendente'};
  const payload = {ticket: 'ticket-1', title: 'Chamado 1', description: 'Meu master sumiu', requester: reseller};
  assert.equal((await open({...payload, viewer: reseller}, 'errado'.repeat(8))).status, 401);
  // Pela internet (nginx põe o IP real) a rota não existe, mesmo com a chave.
  const outside = await fetch(origin + '/api/integration/support', {method: 'POST', headers: {Authorization: 'Bearer ' + secret, 'X-Real-IP': '203.0.113.9', 'Content-Type': 'application/json'}, body: JSON.stringify({...payload, viewer: reseller})});
  assert.ok([401, 404].includes(outside.status), 'recusado de fora: ' + outside.status);
  const first = await (await open({...payload, viewer: reseller})).json();
  const mine = await enter(first.url);
  assert.equal(mine.status, 302);
  assert.equal((await enter(first.url)).status, 410, 'link de uso único');
  const chatId = mine.location.split('#chat=')[1];
  const history = await api(`/api/chats/${chatId}/messages`, mine.cookie);
  assert.equal(history.body.messages[0].body, 'Meu master sumiu');

  const staff = await enter((await (await open({...payload, viewer: agent})).json()).url);
  assert.equal(staff.location, mine.location, 'mesma conversa');
  assert.equal((await api(`/api/chats/${chatId}/messages`, staff.cookie)).body.messages.length, 1, 'atendente vê desde o começo');
  assert.equal((await api(`/api/chats/${chatId}/messages`, staff.cookie, 'POST', {kind: 'text', body: 'Vou verificar', client_id: randomUUID()})).status, 201);

  // Não lidas de quem atende: a resposta do atendente aparece para a revenda; a mensagem da revenda para o atendente.
  const unread = (viewer, tickets, key = secret, extra = {}) => fetch(origin + '/api/integration/support/unread', {method: 'POST', headers: {Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', ...extra}, body: JSON.stringify({viewer, tickets})});
  assert.equal((await unread(reseller, ['ticket-1'], 'errado'.repeat(8))).status, 401);
  const mineUnread = (await (await unread(reseller, ['ticket-1', 'nao-existe'])).json()).unread;
  assert.equal(mineUnread['ticket-1'].unread, 1, 'resposta do atendente ainda não lida');
  assert.equal(mineUnread['ticket-1'].preview, 'Vou verificar');
  assert.equal(mineUnread['nao-existe'], undefined);
  assert.deepEqual((await (await unread({id: 'partner:ninguem', name: 'x'}, ['ticket-1'])).json()).unread, {}, 'quem nunca abriu não tem nada');
  assert.equal((await api(`/api/chats/${chatId}/read`, mine.cookie, 'POST', {seq: mineUnread['ticket-1'].lastSeq})).status, 200); // a conversa aberta marca como lida
  assert.equal((await (await unread(reseller, ['ticket-1'])).json()).unread['ticket-1'], undefined, 'lida depois de abrir');

  // Conta de suporte fica presa às próprias conversas.
  assert.equal((await api('/api/users?q=sup', mine.cookie)).status, 403);
  assert.equal((await api('/api/chats', mine.cookie, 'POST', {users: ['qualquer']})).status, 403);
  assert.equal((await api('/api/status', mine.cookie, 'POST', {body: 'oi'})).status, 403);

  // Resolvido: a revenda só lê.
  await open({...payload, viewer: agent, closed: true});
  assert.equal((await api(`/api/chats/${chatId}/messages`, mine.cookie, 'POST', {kind: 'text', body: 'ainda', client_id: randomUUID()})).status, 403);
});
