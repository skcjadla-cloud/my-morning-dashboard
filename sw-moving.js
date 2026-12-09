/* 개포6·7 이주·이사 대시보드 전용 서비스 워커
 * - 범위(scope)는 ./moving.html 한 파일뿐이다. index.html·news.html과 캐시를 섞지 않는다.
 * - 화면(moving.html): 네트워크 우선 → 실패하면 캐시 (인터넷이 끊겨도 체크리스트가 열린다)
 * - 매니페스트·아이콘: 캐시 우선 + 백그라운드 갱신
 */
const CACHE = 'moving-shell-v1';
const SHELL = [
  './moving.html',
  './manifest-moving.json',
  './assets/moving-icon-192.png',
  './assets/moving-icon-512.png',
  './assets/moving-icon-maskable-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => Promise.all(SHELL.map((f) => cache.add(f).catch(() => undefined))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k.indexOf('moving-') === 0 && k !== CACHE).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

function isMine(url) {
  if (url.origin !== self.location.origin) return false;
  const p = url.pathname;
  return p.endsWith('/moving.html') || p.endsWith('/manifest-moving.json') || p.indexOf('moving-icon-') > -1;
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (!isMine(url)) return; // 이 대시보드의 파일이 아니면 손대지 않는다

  if (request.mode === 'navigate' || url.pathname.endsWith('/moving.html')) {
    event.respondWith(
      fetch(request, { cache: 'no-cache' })
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put('./moving.html', copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match('./moving.html').then((c) => c || Response.error()))
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      const network = fetch(request)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => cached || Response.error());
      return cached || network;
    })
  );
});
