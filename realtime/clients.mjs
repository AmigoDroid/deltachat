
export const clients = new Map();
export function push(id, type, data = {}) {
    for (const res of clients.get(id) || []) {
        if (res.writableLength > 512 * 1024) {
            res.destroy();
            continue;
        }
        res.write(`data: ${JSON.stringify({ type, ...data })}\n\n`);
    }
}
