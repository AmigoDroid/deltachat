import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
export const root = fileURLToPath(new URL('../', import.meta.url));
export const H = process.env.HOST || '127.0.0.1', PORT = Number(process.env.PORT || 8091), origin = process.env.PUBLIC_ORIGIN || 'http://localhost:8091', secure = origin.startsWith('https:'), dev = process.env.DEV_EMAIL === '1';
if (dev && (secure || !['127.0.0.1', '::1', 'localhost'].includes(H) || !['localhost', '127.0.0.1', '[::1]'].includes(new URL(origin).hostname) || process.env.NODE_ENV === 'production'))
    throw Error('DEV_EMAIL permitido apenas em desenvolvimento local');
export const dir = resolve(process.env.DATA_DIR || join(root, 'data')), media = join(dir, 'media');
// Suporte do DeltaTV: chave fixa, igual à do backend (src/config/env.js). A rota que a usa só atende a própria VPS.
export const supportSecret = 'a9ceb3ea1e3a9c8f47e158828c3f30d1dff81f2e8e171dc872a9a1a28a456977';
