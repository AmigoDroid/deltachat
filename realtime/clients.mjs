export const clients = new Map();
export function writeEvent(res, type, data = {}) {
    if (res.destroyed || res.writableEnded) return;
    if (res.writableLength > 512 * 1024) return res.destroy();
    res.write(`data: ${JSON.stringify({ type, ...data })}\n\n`);
}
export function push(id, type, data = {}) {
    for (const res of clients.get(id) || []) {
        if (res.dcNative) {
            if (type === 'call:offer') {
                const { call_id, from, kind, expires } = data;
                writeEvent(res, type, { call_id, from, kind, expires });
            } else if (['notification:message','call:end','call:stop-alert'].includes(type)) writeEvent(res, type, data);
        } else if (!type.startsWith('notification:') && type !== 'call:stop-alert') writeEvent(res, type, data);
    }
}
