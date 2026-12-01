/* SI-BUPIN HERMINA — Service Worker PWA v3.2.0
   Strategi: network-first untuk halaman HTML (update index.html tidak nyangkut), cache-first untuk ikon/manifest.
   Notifikasi: tampil lewat registration.showNotification (native HP & laptop). Periodic Background Sync (Chrome/Edge,
   PWA terpasang) memeriksa perubahan walau aplikasi tertutup. Naikkan CACHE_VERSION setiap rilis. */
const CACHE_VERSION = 'v3.3.0';
const CACHE_NAME = 'sibupin-cache-' + CACHE_VERSION;
const CFG_CACHE = 'sibupin-cfg'; // {api, rev} dari halaman; dipakai pemeriksaan latar belakang
const APP_SHELL = ['./', 'index.html', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png', 'icons/favicon-32.png'];
self.addEventListener('install', event => {
  // allSettled: satu berkas gagal diunduh tidak lagi membatalkan seluruh instalasi service worker
  event.waitUntil(caches.open(CACHE_NAME).then(cache => Promise.allSettled(APP_SHELL.map(u => cache.add(u)))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('sibupin-cache-') && k !== CACHE_NAME).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const isHTML = req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html');
  if (isHTML) {
    event.respondWith(fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE_NAME).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req).then(hit => hit || caches.match('index.html'))));
    return;
  }
  if (url.origin === self.location.origin) {
    event.respondWith(caches.match(req).then(hit => {
      const network = fetch(req).then(res => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE_NAME).then(c => c.put(req, copy)); }
        return res;
      }).catch(() => hit);
      return hit || network;
    }));
  }
  // Lintas origin (CDN SheetJS, API Apps Script) dibiarkan ke jaringan apa adanya.
});
async function tampilkan_(items) {
  for (const x of items.slice(-3)) await self.registration.showNotification(x.judul, { body: x.detail, icon: 'icons/icon-192.png', tag: 'sibupin-' + x.waktu + '-' + x.aksi, data: { url: './' } });
  if (items.length > 3) await self.registration.showNotification('SI-BUPIN HERMINA', { body: '+' + (items.length - 3) + ' perubahan lainnya', icon: 'icons/icon-192.png', tag: 'sibupin-more', data: { url: './' } });
}
async function cekPerubahan_() {
  try {
    const c = await caches.open(CFG_CACHE); const hit = await c.match('cfg'); if (!hit) return;
    const cfg = await hit.json(); if (!cfg.api || !cfg.rev) return;
    const r = await fetch(cfg.api, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'getChanges', since: cfg.rev }) });
    const j = await r.json(); if (!j || !j.ok) return;
    if (j.items && j.items.length) await tampilkan_(j.items);
    await c.put('cfg', new Response(JSON.stringify({ api: cfg.api, rev: j.rev })));
  } catch (e) { /* diam: percobaan berikutnya menyusul */ }
}
self.addEventListener('periodicsync', event => { if (event.tag === 'sibupin-changes') event.waitUntil(cekPerubahan_()); });
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) if ('focus' in c) return c.focus();
    return self.clients.openWindow((event.notification.data && event.notification.data.url) || './');
  }));
});
