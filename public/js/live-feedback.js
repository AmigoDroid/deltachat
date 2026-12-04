// O evento SSE de mensagem também é usado para edições e reações.
// Só sinalize uma nova sequência recebida, nunca a carga inicial/reconexão.
export function createLiveFeedback() {
    let ready = false;
    const latest = new Map(), events = new Map();
    return {
        reset() { ready = false; latest.clear(); events.clear(); },
        event(chat, id) { if (ready && chat && id) { events.set(chat,id); if(events.size>200)events.delete(events.keys().next().value); } },
        observe(chats, user, current) {
            let result = null;
            for (const c of chats) {
                const last = c.last;
                if (!last) continue;
                const previous = latest.get(c.id) || 0;
                if (ready && events.get(c.id) === last.id && last.seq > previous && last.sender !== user && !last.deleted && !c.muted) {
                    if (c.id === current || !result) result = c.id === current ? 'receive-open' : 'receive-other';
                }
                latest.set(c.id, Math.max(previous,last.seq));
                // Se chegou novo evento durante a requisição, espere a próxima observação.
                if (events.get(c.id) === last.id) events.delete(c.id);
            }
            ready = true;
            return result;
        }
    };
}
