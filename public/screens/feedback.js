import { preferences, saveFeedback, playSound } from '../js/sound.js';
const check = (key,label,description,p) => `<label class="feedback-row"><span><b>${label}</b><small>${description}</small></span><input type="checkbox" name="${key}" ${p[key]?'checked':''}></label>`;
export function feedbackScreen() {
    const p=preferences();
    return `<h2>Sons e vibração</h2><form id="feedbackForm" class="stack feedback-form">${check('sounds','Sons do aplicativo','Envio, recebimento, reações e avisos',p)}<label class="feedback-volume">Volume dos efeitos <output id="feedbackVolume">${Math.round(p.volume*100)}%</output><input name="volume" type="range" min="0" max="100" value="${Math.round(p.volume*100)}" aria-label="Volume dos efeitos"></label>${check('vibration','Vibração','Retorno tátil e avisos',p)}${check('calls','Sons de chamadas','Toques e sinais de chamada',p)}${check('taps','Sons de toque','Microcliques opcionais',p)}${check('reduced','Reduzir animações','Também respeita a preferência do sistema',p)}<button type="button" class="soft" id="feedbackPreview">Ouvir exemplo</button><p class="muted">O volume acima controla os efeitos dentro do app. No Android, os canais de notificação também podem ser personalizados nas configurações do sistema.</p></form>`;
}
export function bindFeedback(root) {
    const form=root.querySelector('#feedbackForm');
    if(!form)return;
    form.addEventListener('input',event=>{
        const p=preferences();
        for(const key of ['sounds','vibration','calls','taps','reduced'])p[key]=form.elements[key].checked;
        p.volume=Number(form.elements.volume.value)/100;
        root.querySelector('#feedbackVolume').textContent=Math.round(p.volume*100)+'%';
        saveFeedback(p);
        if(event.target.type==='checkbox')playSound('toggle');
    });
    root.querySelector('#feedbackPreview').onclick=()=>playSound('receive-open');
}
