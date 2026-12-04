import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { root, origin } from './config/env.mjs';
import { json } from './utils/http.mjs';
import { security } from './middlewares/security.mjs';
import { route } from './routes/index.mjs';
const staticFiles = {
    '/screens/status.js': ['screens/status.js', 'text/javascript; charset=utf-8'],
    '/screens/call-view.js': ['screens/call-view.js', 'text/javascript; charset=utf-8'],
    '/css/polish.css': ['css/polish.css', 'text/css; charset=utf-8'],

    '/js/sound.js': ['js/sound.js', 'text/javascript; charset=utf-8'],
    '/js/haptics.js': ['js/haptics.js', 'text/javascript; charset=utf-8'],
    '/js/live-feedback.js': ['js/live-feedback.js', 'text/javascript; charset=utf-8'],
    '/screens/feedback.js': ['screens/feedback.js', 'text/javascript; charset=utf-8'],

    '/css/conversation.css': ['css/conversation.css', 'text/css; charset=utf-8'],
    '/js/chat-render.js': ['js/chat-render.js', 'text/javascript; charset=utf-8'],
    '/js/waveform.js': ['js/waveform.js', 'text/javascript; charset=utf-8'],
    '/css/navigation.css': ['css/navigation.css', 'text/css; charset=utf-8'],
    '/css/motion.css': ['css/motion.css', 'text/css; charset=utf-8'],
    '/ui/router.js': ['ui/router.js', 'text/javascript; charset=utf-8'],
    '/ui/overlay.js': ['ui/overlay.js', 'text/javascript; charset=utf-8'],
    '/ui/snackbar.js': ['ui/snackbar.js', 'text/javascript; charset=utf-8'],
    '/screens/settings.js': ['screens/settings.js', 'text/javascript; charset=utf-8'],

    '/css/experience.css': ['css/experience.css', 'text/css; charset=utf-8'],
    '/js/experience.js': ['js/experience.js', 'text/javascript; charset=utf-8'],
    '/wallpaper.svg': ['wallpaper.svg', 'image/svg+xml'],
    '/manifest.webmanifest': ['manifest.webmanifest', 'application/manifest+json'],
    '/sw.js': ['sw.js', 'text/javascript; charset=utf-8'],
    '/icon-192.png': ['icon-192.png', 'image/png'],
    '/icon-512.png': ['icon-512.png', 'image/png'],
 '/': ['index.html', 'text/html; charset=utf-8'], '/app.js': ['app.js', 'text/javascript; charset=utf-8'], '/style.css': ['style.css', 'text/css; charset=utf-8'], '/logo.svg': ['logo.svg', 'image/svg+xml'],
    '/css/tokens.css': ['css/tokens.css', 'text/css; charset=utf-8'],
    '/js/calls.js': ['js/calls.js', 'text/javascript; charset=utf-8'],
    '/js/components.js': ['js/components.js', 'text/javascript; charset=utf-8'],
    '/js/http.js': ['js/http.js', 'text/javascript; charset=utf-8'],
    '/js/icons.js': ['js/icons.js', 'text/javascript; charset=utf-8'],
    '/js/media.js': ['js/media.js', 'text/javascript; charset=utf-8'],
    '/js/utils.js': ['js/utils.js', 'text/javascript; charset=utf-8'] };
export function createApp() {
    const server = http.createServer(async (req, res) => {
        try {
            const url = new URL(req.url, origin), path = url.pathname, method = req.method, ip = (['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress) && req.headers['x-real-ip']) || req.socket.remoteAddress;
            security(req, res, method);
            if (method === 'GET' && Object.hasOwn(staticFiles, path)) {
                const [file, mime] = staticFiles[path];
                res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'no-cache' });
                return res.end(await readFile(join(root, 'public', file)));
            }
            if (method === 'GET' && path === '/health')
                return json(res, 200, { ok: true });
            await route({ req, res, url, path, method, ip });
        }
        catch (e) {
            if (!e.status)
                console.error(e.message);
            if (!res.headersSent && !res.destroyed)
                json(res, e.status || 500, { error: e.status ? e.message : 'Erro interno' });
            else if (!res.writableEnded)
                res.end();
        }
    });
    server.requestTimeout = 120000;
    return server;
}
