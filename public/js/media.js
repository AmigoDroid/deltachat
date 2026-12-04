const file = document.querySelector('#file');
export function pick(accept, multiple = false, capture = false) {
    return new Promise(resolve => {
        file.accept = accept; file.multiple = multiple;
        if (capture) file.setAttribute('capture', typeof capture === 'string' ? capture : 'environment');
        else file.removeAttribute('capture');
        file.value = '';
        file.onchange = () => resolve(multiple ? Array.from(file.files) : file.files[0] || null);
        file.oncancel = () => resolve(multiple ? [] : null);
        file.click();
    });
}
export async function compressImage(f, rotate = 0) {
    if (!['image/jpeg','image/png','image/webp'].includes(f.type)) return f;
    if (!rotate && f.size < 600000) return f;
    const url = URL.createObjectURL(f);
    try {
        const img = new Image(); img.src = url;
        await new Promise((resolve,reject) => { img.onload = resolve; img.onerror = reject; });
        const ratio = Math.min(1, 1600 / Math.max(img.width,img.height));
        const w = Math.max(1,Math.round(img.width*ratio)), h = Math.max(1,Math.round(img.height*ratio));
        const canvas = document.createElement('canvas');
        canvas.width = rotate%180 ? h : w; canvas.height = rotate%180 ? w : h;
        const ctx = canvas.getContext('2d'); ctx.translate(canvas.width/2,canvas.height/2); ctx.rotate(rotate*Math.PI/180); ctx.drawImage(img,-w/2,-h/2,w,h);
        const type = f.type === 'image/png' ? 'image/png' : 'image/jpeg';
        const blob = await new Promise(resolve => canvas.toBlob(resolve,type,.83));
        if (!blob || (!rotate && blob.size >= f.size)) return f;
        return new File([blob],f.name.replace(/\.[^.]+$/,type==='image/png'?'.png':'.jpg'),{type:blob.type});
    } finally { URL.revokeObjectURL(url); }
}
export async function upload(f, {progress, signal} = {}) {
    if (f.size > 50 * 1024 * 1024) throw Error('Limite de 50 MB');
    return new Promise((resolve,reject) => {
        if (signal?.aborted) return reject(Error('Envio cancelado'));
        const xhr = new XMLHttpRequest();
        xhr.open('POST','/api/uploads?name='+encodeURIComponent(f.name||'audio.webm'));
        xhr.setRequestHeader('Content-Type',f.type?.split(';')[0]||'application/octet-stream');
        const abort = () => xhr.abort();
        signal?.addEventListener('abort',abort,{once:true});
        xhr.upload.onprogress = e => { if (e.lengthComputable) progress?.(e.loaded/e.total); };
        xhr.onload = () => { let b; try { b=JSON.parse(xhr.responseText); } catch { return reject(Error('Resposta inválida')); } if (xhr.status>=200 && xhr.status<300) resolve(b); else reject(Error(b.error||'Falha no envio')); };
        xhr.onerror = () => reject(Error('Falha na conexão')); xhr.onabort = () => reject(Error('Envio cancelado'));
        xhr.ontimeout = () => reject(Error('Tempo limite do envio')); xhr.timeout=120000;
        xhr.onloadend = () => signal?.removeEventListener('abort',abort);
        xhr.send(f);
    });
}
