import { audioContext } from './sound.js';
// Picos reais, reduzidos por janelas; não se inventa forma de onda para áudio não decodificado.
export function peaks(channels, count = 40) {
    const length = channels[0]?.length || 0;
    if (!length || !count) return [];
    const result = Array.from({length:count}, (_,i) => {
        const start = Math.floor(i*length/count), end = Math.min(length, Math.max(start+1, Math.floor((i+1)*length/count)));
        let max = 0;
        for (const channel of channels) for (let j=start;j<end;j++) max=Math.max(max,Math.abs(channel[j] || 0));
        return max;
    });
    const max = Math.max(...result, 0.001);
    return result.map(v=>v/max);
}
const cache = new Map();
let queue = Promise.resolve(), generation = 0, active;
export function clearWaveforms() { generation++; cache.clear(); active?.abort(); }
export function getWaveform(src) {
    if (cache.has(src)) return cache.get(src);
    const epoch=generation;
    const task=queue.then(async()=>{
        const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
        if (!Audio || epoch!==generation) return [];
        const abort=new AbortController(); active=abort;
        try {
            const response=await fetch(src,{credentials:'same-origin',signal:abort.signal});
            if(!response.ok || Number(response.headers.get('content-length'))>12*1024*1024) { await response.body?.cancel(); return []; }
            const reader=response.body?.getReader(); if(!reader)return [];
            const parts=[];let total=0;
            while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>12*1024*1024){await reader.cancel();return [];}parts.push(value);}
            if(epoch!==generation)return [];
            const bytes=new Uint8Array(total);let offset=0;for(const part of parts){bytes.set(part,offset);offset+=part.byteLength;}
            const context=audioContext(); if(!context)return [];
            const decoded=await context.decodeAudioData(bytes.buffer);
            return epoch===generation?peaks(Array.from({length:decoded.numberOfChannels},(_,i)=>decoded.getChannelData(i))):[];
        } catch { return []; } finally { if(active===abort)active=null; }
    });
    queue=task.catch(()=>{});cache.set(src,task);
    if(cache.size>64)cache.delete(cache.keys().next().value);
    return task;
}
export function paintWaveform(svg, values) {
    if(!values.length)return;
    const ns='http://www.w3.org/2000/svg';
    svg.setAttribute('viewBox',`0 0 ${values.length*4} 32`);
    const lines=values.map((v,i)=>{const line=svg.ownerDocument.createElementNS(ns,'line');const h=2+v*26;line.setAttribute('x1',i*4+2);line.setAttribute('x2',i*4+2);line.setAttribute('y1',16-h/2);line.setAttribute('y2',16+h/2);return line;});
    svg.replaceChildren(...lines);svg.closest('.voice')?.classList.add('has-waveform');
}
