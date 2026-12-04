import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { peaks } from '../public/js/waveform.js';
import { reactionCounts, reactionMarkup } from '../public/js/chat-render.js';
import { voiceMarkup } from '../public/js/experience.js';

test('waveform usa picos de amostras reais, inclusive canal direito e silêncio',()=>{
    assert.deepEqual(peaks([Float32Array.of(0,.5,-1,0)],4),[0,.5,1,0]);
    assert.deepEqual(peaks([Float32Array.of(0,0),Float32Array.of(.5,1)],2),[.5,1]);
    assert.deepEqual(peaks([Float32Array.of(0,0)],2),[0,0]);
    assert.deepEqual(peaks([],40),[]);
    assert.match(voiceMarkup('/api/media/test','abc'),/class="waveform"/);
    assert.match(voiceMarkup('/api/media/test','abc'),/class="voice-seek"/);
});
test('reações agrupadas sem HTML injetado',()=>{
    assert.deepEqual(reactionCounts([{emoji:'💜'},{emoji:'💜'},{emoji:'👍'}]),[['💜',2],['👍',1]]);
    assert.match(reactionMarkup([{emoji:'<img>'}]),/&lt;img&gt;/);
});
test('novos módulos presentes na allowlist web e no shell; galeria permanece privada',async()=>{
    const base=new URL('../',import.meta.url);
    const files=await Promise.all([new URL('public/sw.js',base),new URL('app.mjs',base)].map(u=>readFile(u,'utf8')));
    for(const p of ['/css/conversation.css','/js/chat-render.js','/js/waveform.js'])for(const f of files)assert.ok(f.includes(p),p);
    assert.match(files[0],/deltachat-shell-ui3-v1/);
    for(const f of files)assert.doesNotMatch(f,/ui-gallery\.html/);
});
