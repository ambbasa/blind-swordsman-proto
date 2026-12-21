/* v2/sw.js — 심안: 묵검 v538 2-티어 오프라인 캐시 서비스 워커 (코드 캐시 회전 + 3D/이미지/오디오 영구 캐시) */
const CACHE_NAME = 'siman-v573';
const ASSET_CACHE = 'siman-assets-v1';

self.addEventListener('install', function (event) {
  self.skipWaiting();
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys.filter(function (k) { return k.startsWith('siman-') && k !== CACHE_NAME && k !== ASSET_CACHE; })
            .map(function (k) { return caches.delete(k); })
      );
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (event) {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  const isHeavyAsset = /\.(glb|webp|png|jpg|jpeg|svg|woff2?|mp3|wav|ogg|m4a)(\?.*)?$/i.test(url.pathname + url.search)
    || url.pathname.indexOf('/vendor/') !== -1;

  if (isHeavyAsset) {
    /* 3D GLB·텍스처·오디오·벤더 모듈: 영구 에셋 캐시 Cache-First (패치 후에도 재다운로드 방지) */
    event.respondWith(
      caches.open(ASSET_CACHE).then(function (cache) {
        return cache.match(req).then(function (hit) {
          if (hit) return hit;
          return fetch(req, { cache: 'no-cache' }).then(function (res) {
            if (res && res.ok) cache.put(req, res.clone());
            return res;
          });
        });
      })
    );
  } else {
    /* HTML·JS·CSS: Network-First (최신 패치 즉시 반영, 오프라인 시 캐시 폴백) */
    event.respondWith(
      fetch(req, { cache: 'no-cache' }).then(function (res) {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then(function (cache) { cache.put(req, copy); });
        }
        return res;
      }).catch(function () {
        return caches.match(req);
      })
    );
  }
});
