/**
 * Dopamine Service Worker（Web 版のみ登録）
 * - アプリ本体（同一オリジンの GET）をキャッシュしてオフラインでも起動できるようにする
 * - 音声・Subsonic API・他オリジンのリクエストには一切手を出さない
 */
const CACHE_NAME = 'dopamine-shell-v1'
const PRECACHE = ['/', '/200.html', '/manifest.json', '/icon.png', '/favicon.ico']

self.addEventListener('install', (event) => {
  self.skipWaiting()
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE))
      .catch(() => {}),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  if (req.headers.has('range')) return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return
  if (url.pathname.startsWith('/rest/')) return

  // 画面遷移はネットワーク優先、失敗したらキャッシュした SPA の殻を返す
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone()
          caches.open(CACHE_NAME).then((c) => c.put('/200.html', copy))
          return res
        })
        .catch(() =>
          caches.match('/200.html').then((r) => r || caches.match('/')),
        ),
    )
    return
  }

  // ビルド済みアセット（ハッシュ付き）はキャッシュ優先
  if (url.pathname.startsWith('/_nuxt/') || url.pathname.startsWith('/icons/') || url.pathname.startsWith('/img/')) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone()
              caches.open(CACHE_NAME).then((c) => c.put(req, copy))
            }
            return res
          }),
      ),
    )
  }
})
