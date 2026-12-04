import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { defaults, catalog, canPlay, preferences, playSound, audioContext, stopLoop, startLoop } from '../public/js/sound.js';
import { createLiveFeedback } from '../public/js/live-feedback.js';
import { feedbackScreen } from '../public/screens/feedback.js';

test('catálogo original e política de efeitos respeitam silêncio, volume, chamada e gravação',()=>{
    const state={hidden:false,allowed:true,muted:false,busy:false};
    for(const name of ['send','receive-open','receive-other','reaction','record-start','record-stop','record-cancel','call-ringtone','call-ringback','call-connect','call-end','error','toggle','tap']){
        assert.ok(catalog[name]);
        if(!['call-ringback','call-ringtone'].includes(name)) assert.ok(Math.max(...catalog[name].map(n=>n[2]+n[3]))<=.4);
    }
    assert.equal(canPlay('send',defaults,state),true);
    for(const s of [{hidden:true},{allowed:false},{muted:true},{busy:true}])assert.equal(canPlay('receive-open',defaults,{...state,...s}),false);
    assert.equal(canPlay('receive-other',{...defaults,sounds:false},state),false);
    assert.equal(canPlay('call-ringtone',{...defaults,calls:false},state),false);
    assert.equal(canPlay('call-ringtone',{...defaults,volume:0},state),false);
    assert.equal(canPlay('call-connect',defaults,{...state,busy:true}),true);
    assert.equal(canPlay('tap',defaults,state),false);
    assert.equal(canPlay('tap',{...defaults,taps:true},state),true);
    assert.match(feedbackScreen(),/Reduzir animações/);
    assert.equal(playSound('send'),false,'sem gesto/contexto não toca');
});

test('recebimento em tempo real não toca no histórico, edição, mensagem própria, conversa silenciada ou duplicata',()=>{
    const f=createLiveFeedback();
    const chat=(id,seq,sender='b',muted=false)=>({id,muted,last:{id:id+seq,seq,sender}});
    f.event('a','a1');assert.equal(f.observe([chat('a',1)],'me','a'),null);
    f.event('a','a2');assert.equal(f.observe([chat('a',2)],'me','a'),'receive-open');
    f.event('a','a2');assert.equal(f.observe([chat('a',2)],'me','a'),null);
    f.event('a','a3');assert.equal(f.observe([chat('a',3,'me')],'me','a'),null);
    f.event('a','a4');assert.equal(f.observe([chat('a',4,'b',true)],'me','a'),null);
    f.event('a','a5');f.event('c','c6');assert.equal(f.observe([chat('a',5),chat('c',6)],'me','c'),'receive-open');
    f.event('a','a7');assert.equal(f.observe([chat('a',7)],'me','c'),'receive-other');
    f.reset();f.event('a','a8');assert.equal(f.observe([chat('a',8)],'me','a'),null);
});

test('preferências inválidas são normalizadas e a tela não cria configuração fictícia',()=>{
    const prev=globalThis.localStorage;
    globalThis.localStorage={getItem:()=>JSON.stringify({sounds:false,volume:5,reduced:true,vibration:'sim'})};
    try {assert.deepEqual(preferences(),{...defaults,sounds:false,volume:1,reduced:true});}
    finally {if(prev===undefined)delete globalThis.localStorage;else globalThis.localStorage=prev;}
});

test('novos módulos presentes no shell e servidor; cache versionado',async()=>{
    const [sw,server]=await Promise.all(['../public/sw.js','../app.mjs'].map(p=>readFile(new URL(p,import.meta.url),'utf8')));
    for(const path of ['/js/sound.js','/js/haptics.js','/js/live-feedback.js','/screens/feedback.js'])for(const file of [sw,server])assert.ok(file.includes(path),path);
    assert.match(sw,/deltachat-shell-ui4-v1/);
});
