/* 다이어리 오피스 서비스 워커 (우사기 버터크림 리뉴얼)
 * - HTML/CSS/JS: 네트워크 우선 → 새 화면이 배포되면 다음 실행에 바로 보인다 (실패 시 캐시)
 * - 이미지(아이콘): 캐시 우선 + 백그라운드 갱신
 * - data.enc.json: 항상 네트워크에서 최신으로 (캐시 금지, no-store)
 *   → 아침마다 데이터를 새로 올리면 앱을 새로 열 때 바로 반영된다.
 */
const SHELL_CACHE = 'am-shell-v12';
const SHELL_FILES = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './manifest.webmanifest',
  './icon-180.png',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then((cache) => Promise.all(SHELL_FILES.map((f) => cache.add(f).catch(() => undefined))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys
        // 구버전 am-shell-* 캐시(옛 index.html·house-illustration.png 등)를 모두 삭제한다.
        // 다른 전용 페이지(moving-/oita-/study-)의 캐시는 건드리지 않는다.
        .filter((k) => k !== SHELL_CACHE && !/^(moving|oita|study)-/.test(k))
        .map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// 네트워크 우선 + 캐시 갱신, 실패하면 캐시
function networkFirst(request) {
  return fetch(request, { cache: 'no-cache' })
    .then((res) => {
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(SHELL_CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
      }
      return res;
    })
    .catch(() => caches.match(request));
}

// 캐시 우선 + 백그라운드 갱신
function cacheFirst(request) {
  return caches.match(request).then((cached) => {
    const network = fetch(request)
      .then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(SHELL_CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => cached);
    return cached || network;
  });
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // 암호화 데이터는 절대 캐시하지 않고 네트워크에서만 받는다.
  if (url.pathname.endsWith('data.enc.json')) {
    event.respondWith(
      fetch(request, { cache: 'no-store' })
        .catch(() => new Response('{"error":"offline"}', {
          status: 503,
          headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
        }))
    );
    return;
  }

  // 뉴스 페이지·데이터는 캐시하지 않고 항상 네트워크에서 받는다.
  // (별도 공개 페이지가 앱 오프라인 껍데기 캐시를 덮어쓰지 않도록 한다.)
  if (url.pathname.endsWith('/news.html') || url.pathname.endsWith('/news_data.json')) {
    event.respondWith(fetch(request, { cache: 'no-store' }));
    return;
  }

  // 이주·이사 대시보드(moving.html)는 전용 서비스워커(sw-moving.js)가 맡는다.
  // 여기서 응답을 가로채면 페이지 이동분이 index.html 캐시를 덮어쓰므로 그대로 통과시킨다.
  if (url.pathname.endsWith('/moving.html') || url.pathname.endsWith('/manifest-moving.json') ||
      url.pathname.indexOf('moving-icon-') > -1 || url.pathname.endsWith('/sw-moving.js')) {
    return;
  }

  // 오이타·벳푸 여행 대시보드(oita.html)도 전용 서비스워커(sw-oita.js)가 맡는다.
  // 여기서 페이지 이동을 가로채면 index.html 캐시가 여행 페이지로 덮어써지므로 그대로 통과시킨다.
  if (url.pathname.endsWith('/oita.html') || url.pathname.endsWith('/manifest-oita.json') ||
      url.pathname.indexOf('oita-icon-') > -1 || url.pathname.endsWith('/sw-oita.js')) {
    return;
  }

  // 겨울방학 공부 대시보드(study.html)도 전용 서비스워커(sw-study.js)가 맡는다.
  // 여기서 페이지 이동을 가로채면 index.html 캐시가 공부 페이지로 덮어써지므로 그대로 통과시킨다.
  if (url.pathname.endsWith('/study.html') || url.pathname.endsWith('/manifest-study.json') ||
      url.pathname.indexOf('study-icon-') > -1 || url.pathname.endsWith('/sw-study.js')) {
    return;
  }

  // 페이지 이동은 네트워크 우선, 실패 시 캐시된 껍데기
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request, { cache: 'no-cache' })
        .then((res) => {
          const copy = res.clone();
          caches.open(SHELL_CACHE).then((cache) => cache.put('./index.html', copy)).catch(() => {});
          return res;
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  // 앱 껍데기(HTML/CSS/JS/매니페스트)는 네트워크 우선
  if (/\.(css|js|webmanifest)$/.test(url.pathname) || url.pathname.endsWith('/')) {
    event.respondWith(networkFirst(request));
    return;
  }

  // 이미지 등은 캐시 우선 + 백그라운드 갱신
  event.respondWith(cacheFirst(request));
});
