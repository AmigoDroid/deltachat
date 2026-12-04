export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const pathMedia = id => '/api/media/' + encodeURIComponent(id), time = v => new Date(v).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }), day = v => new Date(v).toLocaleDateString('pt-BR'), uuid = () => crypto.randomUUID();
