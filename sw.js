/* مطبخ توتا — service worker
   الكاش للأصول الثابتة بس (css/js/صور/خطوط). أي حاجة من Supabase أو build.json بتروح للشبكة على طول. */
var CACHE = 'tota-202701010011';
var ASSETS = [
  './', 'index.html', 'admin.html', 'css/style.css', 'css/admin.css',
  'js/config.js', 'js/update.js', 'js/demo.js', 'js/shared.js', 'js/app.js', 'js/admin.js',
  'manifest.json', 'assets/logo.png', 'assets/icon-192.png', 'assets/favicon.png'
];
var STATIC = /\.(css|js|png|jpe?g|webp|gif|svg|ico|woff2?|ttf|otf)$/i;

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(ASSETS); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  /* Supabase والخطوط وأي دومين تاني: شبكة بس، من غير كاش */
  if (url.origin !== location.origin) return;
  /* رقم البناء لازم يكون دايمًا طازة */
  if (/\/build\.json$/.test(url.pathname)) return;

  if (STATIC.test(url.pathname)) {
    /* أصول ثابتة: الكاش الأول (الرابط بيتغير مع ?v= كل بناء) */
    e.respondWith(
      caches.match(req).then(function (hit) {
        if (hit) return hit;
        return fetch(req).then(function (res) {
          var copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put(req, copy); });
          return res;
        });
      })
    );
    return;
  }
  /* صفحات HTML: الشبكة الأول، والكاش لو النت وقع */
  e.respondWith(
    fetch(req).then(function (res) {
      var copy = res.clone();
      caches.open(CACHE).then(function (c) { c.put(req, copy); });
      return res;
    }).catch(function () {
      return caches.match(req).then(function (hit) { return hit || caches.match('index.html'); });
    })
  );
});
