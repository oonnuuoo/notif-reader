importScripts('core.js');

const CACHE = 'nreader-v2';
const ASSETS = ['./', 'index.html', 'core.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'badge-96.png'];

self.addEventListener('install', e => {
  // 1ファイルの取得失敗でインストール全体が止まらないよう個別にキャッシュ
  e.waitUntil(caches.open(CACHE)
    .then(c => Promise.all(ASSETS.map(a => c.add(a).catch(err => console.warn('cache fail', a, err)))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// ネット優先・オフライン時はキャッシュ（共有ターゲットの ?text= 付きURLにも対応）
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  e.respondWith(fetch(r).then(res => {
    if (res.ok && !new URL(r.url).search) caches.open(CACHE).then(c => c.put(r, res.clone()));
    return res;
  }).catch(() => caches.match(r, { ignoreSearch: true }).then(m => m || caches.match('index.html'))));
});

async function notifyClients() {
  for (const c of await self.clients.matchAll({ includeUncontrolled: true })) c.postMessage({ type: 'updated' });
}

async function openApp() {
  const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  if (list.length) return list[0].focus();
  return self.clients.openWindow('./');
}

self.addEventListener('notificationclick', e => {
  const action = e.action || 'body';
  const data = e.notification.data;
  e.waitUntil((async () => {
    const r = await NR.handle(self.registration, action, data);
    if (r === 'open') await openApp();
    await notifyClients();
  })());
});

// ページ側からの操作（動作テスト用）
self.addEventListener('message', e => {
  const m = e.data || {};
  if (m.type === 'action') {
    e.waitUntil(NR.handle(self.registration, m.action, m.data).then(notifyClients));
  }
});
