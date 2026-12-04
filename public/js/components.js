import { esc, pathMedia } from './utils.js';
import { iconFor } from './icons.js';
export const brand = () => '<div class="brand"><img src="/logo.svg" alt="">Delta<span>Chat</span></div>';
export const avatar = (u, mini = false) => `<span class="avatar ${mini ? 'mini' : ''}">${u?.avatar ? `<img src="${pathMedia(u.avatar)}" alt="">` : esc((u?.name || u?.title || '?').slice(0, 2).toUpperCase())}</span>`;
export const button = (text, act, cls = 'icon', title = '') => `<button type="button" class="${cls}" data-action="${act}" aria-label="${esc(title || text)}" title="${esc(title || text)}">${iconFor(text, act) || text}</button>`;
export function summary(m) { if (!m)
    return 'Comece uma conversa'; if (m.deleted)
    return 'Mensagem apagada'; return ({ audio: '🎙 Áudio', image: '▧ Foto', video: '▷ Vídeo', sticker: '☺ Figurinha', file: '▤ Documento', poll:'Enquete: '+m.body }[m.kind] || m.body); }
