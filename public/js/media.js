const file = document.querySelector('#file');
export function pick(accept) { return new Promise(resolve => { file.accept = accept; file.value = ''; file.onchange = () => resolve(file.files[0] || null); file.oncancel = () => resolve(null); file.click(); }); }
export async function upload(f) { if (f.size > 50 * 1024 * 1024)
    throw Error('Limite de 50 MB'); const r = await fetch('/api/uploads?name=' + encodeURIComponent(f.name || 'audio.webm'), { method: 'POST', headers: { 'Content-Type': f.type?.split(';')[0] || 'application/octet-stream' }, body: f }); const b = await r.json(); if (!r.ok)
    throw Error(b.error || 'Falha no envio'); return b; }
