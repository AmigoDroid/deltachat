import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { formatMessage, emojiResults, mergePending, duration, voiceMarkup } from '../public/js/experience.js';
test('formatação e URLs seguras sem HTML injetado',()=>{
    assert.equal(formatMessage('*oi* _sim_ ~não~ `ok`'),'<strong>oi</strong> <em>sim</em> <s>não</s> <code>ok</code>');
    assert.match(formatMessage('<img src=x onerror=alert(1)>'),/&lt;img/);
    assert.doesNotMatch(formatMessage('javascript:alert(1)'),/<a/);
    assert.match(formatMessage('https://example.com/?a=1&b=2'),/href="https:\/\/example.com\/\?a=1&amp;b=2"/);
    assert.match(formatMessage('@alice'),/class="mention"/);
});
test('emoji por busca, recentes e categorias',()=>{
    assert.ok(emojiResults('Comida','cafe').some(x=>x[0]==='☕'));
    assert.deepEqual(emojiResults('Recentes','',['💜']),[['💜','💜']]);
    assert.ok(emojiResults('Rostos','').length>10);
});
test('envio otimista não duplica client_id confirmado',()=>{
    const pending=[{id:'local1',client_id:'one'},{id:'local2',client_id:'two'}], server=[{id:'srv',client_id:'one'}];
    assert.deepEqual(mergePending(server,pending),[server[0],pending[1]]);
    assert.equal(duration(125),'2:05');assert.equal(duration(NaN),'0:00');
    assert.match(voiceMarkup('/api/media/test','id'),/voice-seek/);
});
test('PWA utiliza lista explícita de assets sem APIs ou mídia privada',async()=>{
    const sw=await readFile(new URL('../public/sw.js',import.meta.url),'utf8');
    const list=sw.match(/const SHELL = \[(.*?)\];/)[1];
    assert.doesNotMatch(list,/\/api\//);assert.doesNotMatch(list,/\/health/);
    const manifest=JSON.parse(await readFile(new URL('../public/manifest.webmanifest',import.meta.url),'utf8'));
    assert.equal(manifest.display,'standalone');assert.equal(manifest.icons.length,2);
    for(const icon of manifest.icons){const data=await readFile(new URL('../public'+icon.src,import.meta.url));assert.equal(data.readUInt32BE(16),Number(icon.sizes.split('x')[0]));}
});
