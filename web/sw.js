// 오프라인에서도 열리도록 앱 파일을 기기에 보관한다(웹으로 설치했을 때만 쓰인다)
const CACHE = 'dalsum-__BUILD__';
const FILES = ['./', 'index.html', 'app.js', 'app.css', 'manifest.webmanifest', 'fonts/DalsumGothic.woff2', 'fonts/GowunBatang-Regular.woff2', 'fonts/CormorantGaramond-Medium.woff2', 'icons/icon-192.png', 'icons/icon-512.png'].concat(__IMGS__); // 그림 목록은 빌드할 때 채워진다
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((r) => r || fetch(e.request)));
});
