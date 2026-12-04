import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:net';
import {randomUUID} from 'node:crypto';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
test('contas, chats, SSE, grupos, mídias, status, chamadas e autorização',async t=>{
 const probe=createServer();await new Promise(r=>probe.listen(0,'127.0.0.1',r));const port=probe.address().port;await new Promise(r=>probe.close(r));const origin=`http://127.0.0.1:${port}`,dir=await mkdtemp(join(tmpdir(),'deltachat-test-'));
 const proc=spawn(process.execPath,['server.mjs'],{cwd:new URL('..',import.meta.url),env:{...process.env,HOST:'127.0.0.1',PORT:String(port),PUBLIC_ORIGIN:origin,DATA_DIR:dir,DEV_EMAIL:'1',STUN_URLS:'stun:turn.example.com:3478',TURN_URLS:'turn:turn.example.com:3478?transport=udp',TURN_SECRET:'test-secret'},stdio:['ignore','pipe','pipe']});let logs='';proc.stdout.on('data',b=>logs+=b);proc.stderr.on('data',b=>logs+=b);const streams=[];t.after(async()=>{for(const s of streams)s.abort();proc.kill();await new Promise(r=>proc.once('close',r));await rm(dir,{recursive:true,force:true})});
 const until=async(fn)=>{for(let i=0;i<100;i++){const v=fn();if(v)return v;await sleep(50)}throw Error('Timeout '+logs)};await until(()=>logs.includes('DeltaChat 127.0.0.1:'));
 // Public modules must remain available without a session, under the existing CSP.
 for (const asset of ['/','/app.js','/css/tokens.css','/style.css','/js/utils.js','/js/components.js','/js/media.js','/js/http.js','/js/calls.js','/js/icons.js','/js/experience.js','/css/experience.css','/wallpaper.svg','/manifest.webmanifest','/sw.js','/icon-192.png','/icon-512.png']) {
    const response = await fetch(origin+asset);
    assert.equal(response.status,200,asset);
    assert.match(response.headers.get('content-security-policy'), /script-src 'self'/);
    assert.ok((await response.text()).length>0,asset);
 }
 const req=async(path,{method='GET',cookie='',data,raw,headers={}}={})=>{const r=await fetch(origin+path,{method,headers:{...(cookie?{Cookie:cookie}:{}),...(data!==undefined?{'Content-Type':'application/json'}:{}),...headers},body:raw??(data===undefined?undefined:JSON.stringify(data))});return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]}};
 const post=(path,data,cookie)=>req(path,{method:'POST',data,cookie});
 const register=async username=>{const r=await post('/api/register',{username,name:username,email:username+'@example.com',password:'testpass123'});assert.equal(r.status,201,JSON.stringify(r));assert.equal((await post('/api/login',{login:username,password:'testpass123'})).status,403);const code=await until(()=>new RegExp('DEV CODE '+username+' verify (\\d{6})').exec(logs)?.[1]);const v=await post('/api/verify',{login:username,code});assert.equal(v.status,200);return {...v.body.user,cookie:v.cookie}};
 const a=await register('alice'),b=await register('bruno'),c=await register('carla');assert.equal((await req('/api/chats')).status,401);assert.equal((await req('/api/users?q=bruno',{cookie:a.cookie})).body[0].id,b.id);assert.equal((await req('/api/me',{method:'PATCH',cookie:a.cookie,data:{name:'Alice Delta',bio:'Teste'}})).body.user.name,'Alice Delta');assert.equal((await post('/api/login',{login:'alice',password:'wrong'})).status,401);
 const listen=async (u,query='')=>{const ctrl=new AbortController();streams.push(ctrl);const r=await fetch(origin+'/api/events'+query,{headers:{Cookie:u.cookie},signal:ctrl.signal});assert.equal(r.status,200);const events=[];events.close=()=>ctrl.abort();const reader=r.body.getReader();const decoder=new TextDecoder();let partial='';(async()=>{try{while(true){const {value,done}=await reader.read();if(done)break;partial+=decoder.decode(value,{stream:true});let i;while((i=partial.indexOf('\n\n'))>=0){const line=partial.slice(0,i);partial=partial.slice(i+2);if(line.startsWith('data: '))events.push(JSON.parse(line.slice(6)))}}}catch{}})();await until(()=>events.find(x=>x.type==='ready'));return events};
 const ea=await listen(a),eb=await listen(b);let r=await post('/api/chats',{users:[b.id]},a.cookie);assert.equal(r.status,201);const chat=r.body.id;assert.equal((await post('/api/chats',{users:[a.id]},b.cookie)).body.id,chat);assert.equal((await req(`/api/chats/${chat}/messages`,{cookie:c.cookie})).status,404);
 const payload={kind:'text',body:'Olá Delta!',client_id:randomUUID()};r=await post(`/api/chats/${chat}/messages`,payload,a.cookie);assert.equal(r.status,201);const msg=r.body;assert.equal((await req('/api/chats',{cookie:a.cookie})).body[0].id,chat);assert.equal((await post(`/api/messages/${msg.id}/star`,{enabled:true},a.cookie)).status,200);assert.equal((await req('/api/stars',{cookie:a.cookie})).body[0].id,msg.id);assert.equal((await req(`/api/chats/${chat}/prefs`,{method:'PATCH',cookie:a.cookie,data:{pinned:true}})).status,200);assert.equal((await req('/api/chats',{cookie:a.cookie})).body[0].pinned,1);assert.equal((await post(`/api/chats/${chat}/messages`,payload,a.cookie)).body.id,msg.id);await until(()=>eb.find(e=>e.type==='message'&&e.message_id===msg.id));assert.equal((await req(`/api/chats/${chat}/messages`,{cookie:b.cookie})).body.messages[0].body,'Olá Delta!');assert.equal((await post(`/api/chats/${chat}/read`,{seq:msg.seq},b.cookie)).status,200);assert.equal((await post(`/api/messages/${msg.id}/edit`,{body:'editado'},b.cookie)).status,403);assert.equal((await post(`/api/messages/${msg.id}/react`,{emoji:'💜'},b.cookie)).status,200);assert.equal((await post(`/api/messages/${msg.id}/edit`,{body:'editado'},a.cookie)).status,200);
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/WuoAAAAASUVORK5CYII=','base64');r=await req('/api/uploads?name=foto.png',{method:'POST',cookie:a.cookie,raw:png,headers:{'Content-Type':'image/png'}});assert.equal(r.status,201);const upload_id=r.body.id;assert.equal((await fetch(origin+'/api/media/'+upload_id,{headers:{Cookie:b.cookie}})).status,404);assert.equal((await post(`/api/chats/${chat}/messages`,{kind:'image',upload_id,client_id:randomUUID()},a.cookie)).status,201);const media=await fetch(origin+'/api/media/'+upload_id,{headers:{Cookie:b.cookie,Range:'bytes=0-3'}});assert.equal(media.status,206);assert.deepEqual(Buffer.from(await media.arrayBuffer()),png.subarray(0,4));assert.equal((await fetch(origin+'/api/media/'+upload_id,{headers:{Cookie:c.cookie}})).status,404);
 r=await post('/api/chats',{kind:'group',title:'Equipe',users:[b.id,c.id]},a.cookie);assert.equal(r.status,201);const group=r.body.id;assert.equal((await req(`/api/chats/${group}/members`,{method:'PATCH',cookie:b.cookie,data:{title:'não'}})).status,403);assert.equal((await req(`/api/chats/${group}/members`,{method:'PATCH',cookie:a.cookie,data:{title:'Equipe Delta'}})).status,200);assert.equal((await post('/api/status',{body:'Olá status'},a.cookie)).status,201);assert.equal((await req('/api/status',{cookie:b.cookie})).body.length,1);assert.equal((await req(`/api/chats/${group}/members`,{method:'PATCH',cookie:a.cookie,data:{title:'Não alterar',add:'invalido'}})).status,400);assert.equal((await req('/api/chats',{cookie:a.cookie})).body.find(x=>x.id===group).title,'Equipe Delta');assert.equal((await req(`/api/chats/${group}/members`,{method:'PATCH',cookie:a.cookie,data:{remove:c.id}})).status,200);assert.equal((await req(`/api/chats/${group}/messages`,{cookie:c.cookie})).status,404);assert.equal((await req('/api/status',{cookie:c.cookie})).body.length,0);
 r=await post('/api/calls',{target:b.id,kind:'video',offer:{type:'offer',sdp:'test-sdp'}},a.cookie);assert.equal(r.status,201,JSON.stringify(r));const call=r.body.id;await until(()=>eb.find(e=>e.type==='call:offer'&&e.call_id===call));assert.equal((await post(`/api/calls/${call}/answer`,{answer:{type:'answer',sdp:'test-answer'}},c.cookie)).status,404);assert.equal((await post(`/api/calls/${call}/answer`,{answer:{type:'answer',sdp:'test-answer'}},b.cookie)).status,200);await until(()=>ea.find(e=>e.type==='call:answer'));assert.equal((await post(`/api/calls/${call}/ice`,{candidate:{candidate:'test-candidate'}},a.cookie)).status,200);await until(()=>eb.find(e=>e.type==='call:ice'));assert.equal((await post(`/api/calls/${call}/end`,{},b.cookie)).status,200);await until(()=>ea.find(e=>e.type==='call:end'));assert.equal((await req('/api/calls',{cookie:a.cookie})).body[0].state,'ended');const ice=await req('/api/ice',{cookie:a.cookie});assert.equal(ice.status,200);assert.equal(ice.body.iceServers[0].urls[0],'stun:turn.example.com:3478');assert.ok(ice.body.iceServers[1].credential);assert.equal(ice.body.iceServers[1].urls[0],'turn:turn.example.com:3478?transport=udp');
 assert.equal((await post('/api/block',{target:a.id,enabled:true},b.cookie)).status,200);assert.equal((await post(`/api/chats/${chat}/messages`,{kind:'text',body:'blocked',client_id:randomUUID()},a.cookie)).status,403);assert.equal((await post('/api/block',{target:a.id,enabled:false},b.cookie)).status,200);
 // Native connection, delivery while the UI is closed, and replay from the message database.
 const nb=await listen(b,'?native=1&after=0'),nc=await listen(c,'?native=1&after=0');
 await until(()=>nb.find(e=>e.type==='notification:cursor'));
 const initialCursor=nb.find(e=>e.type==='notification:cursor').seq;
 assert.equal((await req('/api/events?native=1')).status,401);
 const sendNative=async text=>(await post(`/api/chats/${chat}/messages`,{kind:'text',body:text,client_id:randomUUID()},a.cookie)).body;
 const nativeMsg=await sendNative('Notificação em tempo real');
 const n=await until(()=>nb.find(e=>e.type==='notification:message'&&e.message_id===nativeMsg.id));
 assert.equal(n.preview,'Notificação em tempo real');assert.equal(n.sender_name,'Alice Delta');assert.ok(n.seq>initialCursor);
 assert.equal(nc.some(e=>e.message_id===nativeMsg.id),false);
 assert.equal(eb.some(e=>e.type==='notification:message'),false);
 await post(`/api/messages/${nativeMsg.id}/edit`,{body:'Editada'},a.cookie);
 assert.equal(nb.filter(e=>e.message_id===nativeMsg.id).length,1);
 await req(`/api/chats/${chat}/prefs`,{method:'PATCH',cookie:b.cookie,data:{muted:true}});
 const muted=await sendNative('Silenciada');await sleep(100);assert.equal(nb.some(e=>e.message_id===muted.id),false);
 nb.close();eb.close();await sleep(150);
 await req(`/api/chats/${chat}/prefs`,{method:'PATCH',cookie:b.cookie,data:{muted:false}});
 // Mark the muted message as read; it must not be replayed after unmuting.
 await post(`/api/chats/${chat}/read`,{seq:muted.seq},b.cookie);
 const lost=await sendNative('Recebida durante desconexão');
 const nb2=await listen(b,`?native=1&after=${nativeMsg.seq}`);
 await until(()=>nb2.find(e=>e.type==='notification:message'&&e.message_id===lost.id));
 await until(()=>nb2.find(e=>e.type==='notification:cursor'));
 assert.equal(nb2.some(e=>e.message_id===nativeMsg.id||e.message_id===muted.id),false);
 // A native-only listener can receive a call; the newly opened UI gets offer and ICE.
 const ring=await post('/api/calls',{target:b.id,kind:'audio',offer:{type:'offer',sdp:'native-offer'}},a.cookie);
 assert.equal(ring.status,201,JSON.stringify(ring));const ringId=ring.body.id;
 const alert=await until(()=>nb2.find(e=>e.type==='call:offer'&&e.call_id===ringId));
 assert.equal(alert.offer,undefined);assert.ok(alert.expires>Date.now());
 assert.equal((await post(`/api/calls/${ringId}/ice`,{candidate:{candidate:'candidate-before-ui',sdpMid:'0',sdpMLineIndex:0}},a.cookie)).status,200);
 const reopened=await listen(b);
 const offer=await until(()=>reopened.find(e=>e.type==='call:offer'&&e.call_id===ringId));assert.equal(offer.offer.sdp,'native-offer');
 await until(()=>reopened.find(e=>e.type==='call:ice'&&e.call_id===ringId&&e.candidate.candidate==='candidate-before-ui'));
 assert.equal(nc.some(e=>e.call_id===ringId),false);
 assert.equal((await post(`/api/calls/${ringId}/answer`,{answer:{type:'answer',sdp:'native-answer'}},b.cookie)).status,200);
 await until(()=>nb2.find(e=>e.type==='call:stop-alert'&&e.call_id===ringId));
 await post(`/api/calls/${ringId}/end`,{},a.cookie);
 await until(()=>nb2.find(e=>e.type==='call:end'&&e.call_id===ringId));
 const afterCall=await listen(b);await sleep(100);assert.equal(afterCall.some(e=>e.type==='call:offer'&&e.call_id===ringId),false);
 // Logout invalidates the same cookie used by the native stream.
 assert.equal((await post('/api/logout',{},c.cookie)).status,200);
 assert.equal((await req('/api/events?native=1',{cookie:c.cookie})).status,401);
 assert.equal((await post('/api/reset/request',{login:'alice'})).status,200);const reset=await until(()=>/DEV CODE alice reset (\d{6})/.exec(logs)?.[1]);assert.equal((await post('/api/reset/confirm',{login:'alice',code:reset,password:'newpassword123'})).status,200);assert.equal((await req('/api/me',{cookie:a.cookie})).status,401);assert.equal((await post('/api/login',{login:'alice',password:'newpassword123'})).status,200);
});
