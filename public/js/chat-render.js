import { esc } from './utils.js';

// Reconciliação por chave: não substitui elementos que não mudaram.
const snapshots = new WeakMap();
export function syncRows(root, markup, {newKeys = new Set(), reorder = false} = {}) {
    const template = root.ownerDocument.createElement('template');
    template.innerHTML = markup;
    const key = node => node.dataset.key;
    const old = new Map([...root.children].filter(n => key(n)).map(n => [key(n), n]));
    const allowMotion = !root.ownerDocument.documentElement?.matches('[data-reduced-motion="true"]') && !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const orderChanged = reorder && [...template.content.children].some((node,i)=>key(node)!==key(root.children[i] || {dataset:{}}));
    const positions = orderChanged && allowMotion ? new Map([...old].map(([id,node])=>[id,node.getBoundingClientRect().top])) : null;
    const wanted = new Set();
    let cursor = root.firstElementChild;
    for (const incoming of [...template.content.children]) {
        const id = key(incoming);
        let node = id && old.get(id);
        const isNew = !node;
        const priorReaction = node?.querySelector('.reaction')?.textContent;
        const priorUnread = node?.querySelector('.unread')?.textContent;
        const signature = incoming.outerHTML;
        if (node && snapshots.get(node) !== signature) {
            // Áudio em reprodução e controles de busca sobrevivem a mudanças de ticks/reação.
            const voice = node.querySelector('.voice');
            const nextVoice = incoming.querySelector('.voice');
            if (voice && nextVoice && voice.querySelector('audio').getAttribute('src') === nextVoice.querySelector('audio').getAttribute('src')) {
                // Mantenha a subárvore de áudio no mesmo elemento, atualizando as irmãs.
                for (const attr of [...node.attributes]) if (!incoming.hasAttribute(attr.name)) node.removeAttribute(attr.name);
                for (const attr of [...incoming.attributes]) node.setAttribute(attr.name, attr.value);
                for (const child of [...node.children]) if (child !== voice) child.remove();
                for (const child of [...incoming.children]) {
                    if (child === nextVoice) continue;
                    if (child.compareDocumentPosition(nextVoice) & 4) node.insertBefore(child, voice);
                    else node.append(child);
                }
                // Nenhuma chamada a play/pause, nem mudança de src.
            } else {
                const prior = node;
                node = incoming;
                prior.replaceWith(node);
                if (cursor === prior) cursor = node;
            }
        }
        if (!node) node = incoming;
        snapshots.set(node, signature);
        wanted.add(node);
        if (node !== cursor) root.insertBefore(node, cursor);
        if(allowMotion && isNew && newKeys.has(id)) {
            node.classList.add('motion-new'); node.addEventListener('animationend',()=>node.classList.remove('motion-new'),{once:true});
        }
        if(allowMotion && !isNew) for(const [selector,prior] of [['.reaction',priorReaction],['.unread',priorUnread]]) {
            const el=node.querySelector(selector);
            if(el && el.textContent!==prior){el.classList.add('motion-pop');el.addEventListener('animationend',()=>el.classList.remove('motion-pop'),{once:true});}
        }
        cursor = node.nextElementSibling;
    }
    for (const node of [...root.children]) if (!wanted.has(node)) node.remove();
    if(positions) {
        const moves=[...root.children].filter(node=>positions.has(key(node))).map(node=>[node,positions.get(key(node))-node.getBoundingClientRect().top]);
        for(const [node,dy] of moves)if(Math.abs(dy)>1 && node.animate)node.animate([{transform:`translateY(${dy}px)`},{transform:'translateY(0)'}],{duration:220,easing:'cubic-bezier(.16,1,.3,1)'});
    }
}
export function reactionCounts(reactions = []) {
    const counts = new Map();
    for (const reaction of reactions) counts.set(reaction.emoji, (counts.get(reaction.emoji) || 0) + 1);
    return [...counts];
}
export const reactionMarkup = reactions => reactionCounts(reactions).map(([emoji, count]) => `<span>${esc(emoji)}${count > 1 ? ` ${count}` : ''}</span>`).join('');
