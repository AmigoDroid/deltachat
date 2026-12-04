// Apenas o shell estático público; nunca cachear sessão, mensagens ou mídias privadas.
const CACHE = 'deltachat-shell-ui4-v1';
const SHELL = ['/screens/status.js', '/screens/call-view.js', '/css/polish.css', '/js/sound.js', '/js/haptics.js', '/js/live-feedback.js', '/screens/feedback.js', '/css/conversation.css', '/js/chat-render.js', '/js/waveform.js', '/', '/app.js', '/style.css', '/css/tokens.css', '/css/experience.css', '/logo.svg', '/wallpaper.svg', '/manifest.webmanifest', '/icon-192.png', '/icon-512.png', '/js/utils.js', '/js/components.js', '/js/icons.js', '/js/http.js', '/js/media.js', '/js/calls.js', '/js/experience.js', '/css/navigation.css', '/css/motion.css', '/ui/router.js', '/ui/overlay.js', '/ui/snackbar.js', '/screens/settings.js'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL))));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('deltachat-shell-') && k !== CACHE).map(k => caches.delete(k))))));
self.addEventListener('fetch', e => {
    const u = new URL(e.request.url);
    if (e.request.method !== 'GET' || u.origin !== self.location.origin || u.search || !SHELL.includes(u.pathname)) return;
    e.respondWith(fetch(e.request).catch(async () => (await caches.open(CACHE)).match(u.pathname).then(r => r || Response.error())));
});
