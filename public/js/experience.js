import { icon } from './icons.js';
import { esc } from './utils.js';

// Texto do usuário nunca é tratado como HTML. URLs são limitadas a HTTP(S).
export function formatMessage(value) {
    const pattern = /(https?:\/\/[^\s<>"']+|\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~|`[^`\n]+`|@[\w.]{2,30})/g;
    return String(value ?? '').split(pattern).map((part, i) => {
        if (!(i % 2)) return esc(part);
        if (/^https?:\/\//i.test(part)) {
            try { const url = new URL(part); return `<a href="${esc(url.href)}" target="_blank" rel="noopener noreferrer">${esc(part)}</a>`; }
            catch { return esc(part); }
        }
        if (part[0] === '@') return `<span class="mention">${esc(part)}</span>`;
        const tag = {'*':'strong','_':'em','~':'s','`':'code'}[part[0]];
        return tag ? `<${tag}>${esc(part.slice(1,-1))}</${tag}>` : esc(part);
    }).join('');
}
export function localGet(key, fallback) { try { return JSON.parse(localStorage.getItem('dc:' + key)) ?? fallback; } catch { return fallback; } }
export function localSet(key, value) { try { localStorage.setItem('dc:' + key, JSON.stringify(value)); } catch {} }
export function applyTheme(mode = localGet('theme', 'dark')) {
    document.documentElement.dataset.theme = mode === 'auto' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : mode;
    document.documentElement.dataset.wallpaper = localGet('wallpaper', 'pattern');
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content',document.documentElement.dataset.theme==='light'?'#ffffff':'#172135');
}
export const emojiGroups = {
    'Rostos': [['😀','feliz sorriso'],['😂','risada'],['🤣','rindo'],['😍','amor'],['🥰','carinho'],['😎','óculos'],['🤔','pensando'],['😭','choro'],['😡','raiva'],['😴','sono'],['😮','surpresa'],['🙄','olhos'],['🥳','festa'],['🤯','choque'],['😅','suor'],['😉','piscada'],['😇','anjo'],['🤩','estrela']],
    'Pessoas': [['👍','positivo'],['👎','negativo'],['👋','oi'],['🙏','obrigado'],['👏','palmas'],['🤝','acordo'],['💪','força'],['✌️','paz'],['🙌','celebração']],
    'Natureza': [['🐶','cachorro'],['🐱','gato'],['🌻','flor'],['🌙','lua'],['☀️','sol'],['🌈','arco íris'],['🌴','palmeira'],['🔥','fogo']],
    'Comida': [['🍕','pizza'],['🍔','hambúrguer'],['🍟','batata'],['☕','café'],['🍎','maçã'],['🍰','bolo'],['🍉','melancia']],
    'Símbolos': [['❤️','coração'],['💜','roxo'],['💙','azul'],['💔','partido'],['✅','certo'],['❌','erro'],['🎉','festa'],['✨','brilho'],['💯','cem'],['⭐','estrela'],['⚽','futebol']]
};
export function emojiResults(group, query, recent = []) {
    const all = Object.values(emojiGroups).flat();
    const normalize = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    if (query.trim()) return all.filter(([e,n]) => normalize(e+' '+n).includes(normalize(query.trim())));
    return group === 'Recentes' ? recent.map(e => [e, e]) : emojiGroups[group] || [];
}
export function duration(seconds) { const s = Math.max(0, Math.floor(Number(seconds) || 0)); return `${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`; }
export function voiceMarkup(src, id, senderHtml = '') {
    return `<div class="voice">${senderHtml ? `<span class="voice-avatar">${senderHtml}<span class="voice-mic-badge">${icon('mic')}</span></span>` : ''}<button type="button" data-action="play:${esc(id)}" aria-label="Reproduzir áudio">${icon('play')}</button><div class="voicebody"><div class="waveform-track"><svg class="waveform" aria-hidden="true" preserveAspectRatio="none"></svg><input class="voice-seek" type="range" min="0" max="1000" value="0" aria-label="Posição do áudio"></div><small class="voice-time">0:00</small></div><button class="speed" type="button" data-action="speed:${esc(id)}" aria-label="Velocidade de reprodução">1×</button><audio preload="metadata" src="${esc(src)}" hidden></audio></div>`;
}
export function mergePending(server, pending) {
    const confirmed = new Set(server.map(m => m.client_id).filter(Boolean));
    return [...server, ...pending.filter(m => !confirmed.has(m.client_id))];
}
