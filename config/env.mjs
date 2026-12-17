import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
export const root = fileURLToPath(new URL('../', import.meta.url));
export const H = process.env.HOST || '127.0.0.1', PORT = Number(process.env.PORT || 8091), origin = process.env.PUBLIC_ORIGIN || 'http://localhost:8091', secure = origin.startsWith('https:'), dev = process.env.DEV_EMAIL === '1';
if (dev && (secure || !['127.0.0.1', '::1', 'localhost'].includes(H) || !['localhost', '127.0.0.1', '[::1]'].includes(new URL(origin).hostname) || process.env.NODE_ENV === 'production'))
    throw Error('DEV_EMAIL permitido apenas em desenvolvimento local');
export const dir = resolve(process.env.DATA_DIR || join(root, 'data')), media = join(dir, 'media');
// Integração de suporte (DeltaTV). Vazio ou curto = desligada.
export const supportSecret = (process.env.SUPPORT_SECRET || '').length >= 32 ? process.env.SUPPORT_SECRET : '';
