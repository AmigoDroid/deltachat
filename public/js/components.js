import { esc, pathMedia } from './utils.js';
import { icon } from './icons.js';
export const brand = () => '<div class="brand"><img src="/logo.svg" alt="">Delta<span>Chat</span></div>';
const palettes = [ ['#51457e','#383164'], ['#286574','#19434f'], ['#875046','#5d302e'], ['#38578d','#253b66'], ['#81537d','#563753'], ['#4d674a','#32472f'], ['#87633d','#624323'] ];
export function avatarPalette(u) {
    const key=String(u?.id||u?.username||u?.name||u?.title||'?');
    let hash=0;
    for(let i=0;i<key.length;i++)hash=(Math.imul(hash,31)+key.charCodeAt(i))>>>0;
    return hash%palettes.length;
}
export const avatar = (u, mini = false) => `<span class="avatar avatar-${avatarPalette(u)} ${mini ? 'mini' : ''}">${u?.avatar ? `<img src="${pathMedia(u.avatar)}" alt="">` : esc((u?.name || u?.title || '?').slice(0, 2).toUpperCase())}</span>`;
export const button = (text, act, cls = 'icon', title = '', symbol = '') => `<button type="button" class="${esc(cls)}" data-action="${esc(act)}" aria-label="${esc(title || text)}" title="${esc(title || text)}">${symbol ? icon(symbol) : ''}${text}</button>`;
export function summary(m) {
    if (!m) return 'Comece uma conversa';
    if (m.deleted) return 'Mensagem apagada';
    return ({ audio:'Áudio', image:'Foto', video:'Vídeo', sticker:'Figurinha', file:'Documento', poll:'Enquete: '+m.body }[m.kind] || m.body);
}
