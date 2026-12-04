import { esc } from '../js/utils.js';
import { avatar } from '../js/components.js';
import { icon } from '../js/icons.js';
const row = (label, action, symbol, danger=false) => `<button class="settings-row ${danger?'danger':''}" data-action="${action}">${icon(symbol)}<span>${esc(label)}</span>${icon('chevron-right')}</button>`;
const section = (title, rows) => `<div class="settings-caption">${title}</div><section class="settings-card">${rows.join('')}</section>`;
export function settingsScreen(me, installable) {
    return `<div class="section"><h2>Configurações</h2></div><div class="settings-list"><button class="settings-profile" data-action="profile">${avatar(me)}<div class="rowbody"><b>${esc(me.name)}</b><p class="muted">@${esc(me.username)}</p><small>${esc(me.bio || 'Disponível no DeltaChat')}</small></div>${icon('chevron-right')}</button>${section('Conta e privacidade',[row('Aparelhos conectados','sessions','devices'),row('Contatos bloqueados','blocks','lock'),row('Meus contatos','contacts','users')])}${section('Conversas',[row('Mensagens favoritas','stars','star'),row('Aparência','appearance','palette'),row('Sons e vibração','feedback','speaker')])}${section('Aplicativo',[...(installable?[row('Instalar app','install','download')]:[]),row('Sair da conta','logout','logout',true)])}</div>`;
}
