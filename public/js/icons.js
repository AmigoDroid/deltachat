const actions = { 'tab-chats': 'chat', 'tab-status': 'status', 'tab-calls': 'phone', 'tab-settings': 'settings', new: 'new', back: 'back', voicecall: 'phone', videocall: 'video', topmenu: 'more', chatmenu: 'more', attach: 'attach', record: 'mic', send: 'send', stickers: 'smile', replycancel: 'close' };
export function iconFor(text, action) {
    if (!['◉','◌','☎','⚙','✎','‹','▣','⋮','＋','🎙','➤','☺','×','■'].includes(text)) return '';
    const name = action === 'record' && text === '■' ? 'stop' : action.startsWith('message:') ? 'more' : Object.prototype.hasOwnProperty.call(actions, action) ? actions[action] : null;
    return name ? `<svg class="dc-icon" aria-hidden="true" viewBox="0 0 24 24"><use href="#dc-${name}"></use></svg>` : '';
}
