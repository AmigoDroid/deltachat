import { getMessage } from '../models/message.model.mjs';
import { clients, push } from './clients.mjs';
import { chatUsers, peers, blocked } from '../models/chat.model.mjs';
export function broadcastChat(id, type, data = {}) {
    for (const u of chatUsers(id)) {
        if(data.message_id) { try { getMessage(data.message_id,u); } catch(e) { if(e.status===404) continue; throw e; } }
        push(u, type, { chat_id: id, ...data });
    }
}
export function presence(id) {
    for (const p of peers(id))
        if (!blocked(p, id))
            push(p, 'presence', { user_id: id, online: clients.has(id) });
}
