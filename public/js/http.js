export async function request(url, method = 'GET', data, onUnauthorized) { const r = await fetch('/api' + url, { method, credentials: 'same-origin', ...(data === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }) }); const b = await r.json().catch(() => ({ error: 'Resposta inválida' })); if (!r.ok) {
    if (r.status === 401)
        onUnauthorized?.();
    throw Error(b.error || 'Falha na comunicação');
} return b; }
