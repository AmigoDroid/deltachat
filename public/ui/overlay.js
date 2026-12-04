import { createRouter } from './router.js';
import { icon } from '../js/icons.js';

const focusSelector = 'button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex="0"]';
export function createLayers(root, background, backdrop, cleanup) {
    const router = createRouter();
    let current = null, returnFocus = null, touch = null;
    const focusables = () => [...root.querySelectorAll(focusSelector)].filter(el => el.getClientRects().length);
    function focus() { root.querySelector('.layer-back')?.focus({preventScroll:true}); if (!root.contains(document.activeElement)) root.focus({preventScroll:true}); }
    function display() {
        root.hidden = !current;
        backdrop.hidden = !current || current.mode === 'page' || current.mode === 'viewer';
        background.inert = !!current;
        background.classList.toggle('layer-inactive',!!current);
        if (current) background.setAttribute('aria-hidden','true'); else background.removeAttribute('aria-hidden');
        if (!current) { root.className = ''; root.removeAttribute('style'); return; }
        root.className = 'layer layer-' + current.mode; root.dataset.layerKey=current.key;
        root.setAttribute('aria-label',current.title || 'Opções');
        root.setAttribute('role',current.mode === 'page' ? 'region' : 'dialog');
        if(current.mode === 'page') root.removeAttribute('aria-modal'); else root.setAttribute('aria-modal','true');
        root.style.removeProperty('--popover-x'); root.style.removeProperty('--popover-y');
        if(current.mode === 'popover') {
            const r=current.anchor?.getBoundingClientRect();
            root.style.setProperty('--popover-x',`${Math.max(8,Math.min(innerWidth-288,(r?.right ?? innerWidth-8)-280))}px`);
            root.style.setProperty('--popover-y',`${Math.max(8,Math.min(innerHeight-root.offsetHeight-8,r?.bottom ?? 64))}px`);
        }
    }
    function closeAll() {
        cleanup(); router.clear(); current=null; root.replaceChildren(); display();
        if(returnFocus?.isConnected) returnFocus.focus({preventScroll:true}); returnFocus=null;
    }
    function back() {
        if(!current)return false;
        cleanup(); const previous=router.pop();
        if(!previous){closeAll();return true;}
        root.replaceChildren(previous.nodes); current=previous.meta; display(); root.scrollTop=previous.scroll;
        if(previous.focus?.isConnected)previous.focus.focus({preventScroll:true});else focus(); return true;
    }
    function open(mode, key, html, anchor) {
        if(!current)returnFocus=document.activeElement;
        const parent=router.peek();
        const returning=parent?.meta.key===key;
        if(returning)router.pop();
        const preserve=!returning && current?.mode==='page' && current.key!==key && current.key!=='media-preview';
        cleanup();
        if(preserve){const nodes=document.createDocumentFragment(); const active=document.activeElement;const scroll=root.scrollTop;while(root.firstChild)nodes.append(root.firstChild);router.push({nodes,meta:current,focus:active,scroll});}
        root.innerHTML=html;
        const title=root.querySelector('h2');
        current={mode,key,anchor,title:title?.textContent};
        if(mode!=='confirm')root.querySelectorAll('[data-layer-cancel]').forEach(el=>el.remove());
        if(mode==='page' || mode==='sheet'){
            const header=document.createElement('header');header.className='layer-header';
            const b=document.createElement('button');b.type='button';b.className='layer-back icon';b.setAttribute('aria-label',mode==='page'?'Voltar':'Fechar');b.innerHTML=icon(mode==='page'?'back':'close');b.onclick=back;
            if(mode==='sheet'){const handle=document.createElement('span');handle.className='sheet-handle';header.append(handle);}
            header.append(b); if(title){title.classList.add('layer-title');header.append(title);}root.prepend(header);
        }
        display(); root.scrollTop=0; focus();
    }
    backdrop.addEventListener('click',back);
    root.addEventListener('keydown',e=>{
        if(e.key==='Escape'){e.preventDefault();e.stopPropagation();back();return;}
        if(e.key!=='Tab')return;
        const list=focusables(); if(!list.length){e.preventDefault();return;}
        const first=list[0],last=list[list.length-1];
        if(e.shiftKey&&(document.activeElement===first||!list.includes(document.activeElement))){e.preventDefault();last.focus();}
        else if(!e.shiftKey&&(document.activeElement===last||!list.includes(document.activeElement))){e.preventDefault();first.focus();}
    });
    root.addEventListener('pointerdown',e=>{if(current?.mode==='sheet'&&e.target.closest('.sheet-handle')){touch={y:e.clientY,id:e.pointerId};e.target.setPointerCapture?.(e.pointerId);}});
    root.addEventListener('pointermove',e=>{if(touch?.id===e.pointerId)root.style.setProperty('--sheet-drag',`${Math.max(0,e.clientY-touch.y)}px`);});
    function end(e){if(touch?.id!==e.pointerId)return;const distance=e.clientY-touch.y;touch=null;root.style.removeProperty('--sheet-drag');if(e.type==='pointerup'&&distance>90)back();}
    root.addEventListener('pointerup',end);root.addEventListener('pointercancel',end);
    return {open,back,closeAll,get active(){return !!current;}};
}
