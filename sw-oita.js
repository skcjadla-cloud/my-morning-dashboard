/* 오이타·벳푸 여행 대시보드 전용 서비스 워커
 * - 범위(scope)는 ./oita.html 한 파일뿐이다. index.html·moving.html·news.html과 캐시를 섞지 않는다.
 * - 화면(oita.html): 네트워크 우선 → 실패하면 캐시 (일본 현지에서 인터넷이 약해도 일정이 열린다)
 * - 매니페스트·아이콘: 캐시 우선 + 백그라운드 갱신
 */
const CACHE = 'oita-shell-v13';
const SHELL = [
  './oita.html',
  './manifest-oita.json',
  './assets/oita-icon-192.png',
  './assets/oita-icon-512.png',
  './assets/oita-icon-maskable-512.png'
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
        keys.filter((k) => k.indexOf('oita-') === 0 && k !== CACHE).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

function isMine(url) {
  if (url.origin !== self.location.origin) return false;
  const p = url.pathname;
  return p.endsWith('/oita.html') || p.endsWith('/manifest-oita.json') || p.indexOf('oita-icon-') > -1;
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (!isMine(url)) return; // 이 페이지의 파일이 아니면 손대지 않는다

  if (request.mode === 'navigate' || url.pathname.endsWith('/oita.html')) {
    event.respondWith(
      fetch(request, { cache: 'no-cache' })
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put('./oita.html', copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match('./oita.html').then((c) => c || Response.error()))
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
