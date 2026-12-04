import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {groupStatuses,statusTone,statusListMarkup,statusComposerMarkup,storyMarkup,storyClock} from '../public/screens/status.js';
import {callMarkup,callControls,callElapsed} from '../public/screens/call-view.js';

test('status agrupados por pessoa, ordem cronológica, links estáveis e escape',()=>{
    const list=[{id:'a2',owner:'a',name:'<img>',created:2,body:'<script>'},{id:'b1',owner:'b',name:'Bruno',created:3,body:'B'},{id:'a1',owner:'a',name:'Alice',created:1,body:'A'}];
    const groups=groupStatuses(list,'a');assert.deepEqual(groups.flat().map(s=>s.id),['a1','a2','b1']);
    assert.match(statusListMarkup(groups,'a'),/storyid:a1/);assert.match(statusListMarkup(groups,'a'),/Gerenciar meus status/);
    assert.match(storyMarkup(groups.flat(),1),/&lt;script&gt;/);assert.match(storyMarkup(groups.flat(),1),/class="done"/);
    assert.equal(statusTone('DeltaChat'),statusTone('DeltaChat'));assert.ok(statusTone('💜')<5);
    assert.match(statusComposerMarkup(),/maxlength="700"/);
});
test('relógio do status não conta tempo pausado nem ultrapassa a duração',()=>{
    const c=storyClock(1000);assert.equal(c.advance(200),.2);assert.equal(c.advance(300,true),.2);assert.equal(c.advance(-30),.2);assert.equal(c.advance(1200),1);assert.equal(c.done,true);
});
test('controles reais de chamada, estado acessível e duração',()=>{
    const c={name:'<script>',target:'a',kind:'video',phase:'Chamando…',incoming:true};
    assert.match(callMarkup(c),/&lt;script&gt;/);assert.match(callMarkup(c),/data-action="acceptcall"/);assert.match(callMarkup(c),/id="remote"/);
    assert.doesNotMatch(callControls(c),/flipcall/);
    const active={...c,incoming:false,stream:{},muted:true,connectedAt:1000};
    assert.match(callControls(active),/aria-pressed="true"/);assert.match(callControls(active),/flipcall/);assert.doesNotMatch(callControls(active),/speaker/);
    assert.equal(callElapsed(active,66000),'1:05');
});
test('shell UI4, allowlists e galeria de desenvolvimento',async()=>{
    const paths=['../public/sw.js','../app.mjs','../../android/app/src/main/java/br/com/deltatv/deltachat/MainActivity.java'];
    const contents=await Promise.all(paths.map(p=>readFile(new URL(p,import.meta.url),'utf8')));
    for(const path of ['/screens/status.js','/screens/call-view.js','/css/polish.css'])for(const f of contents)assert.ok(f.includes(path),path);
    assert.match(contents[0],/deltachat-shell-ui4-v1/);
    for(const f of contents)assert.doesNotMatch(f,/ui-gallery\.html/);
});
