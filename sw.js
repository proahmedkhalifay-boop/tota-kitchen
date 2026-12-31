/* مطبخ توتا — service worker
   الكود (js/css) والصفحات: الشبكة الأول عشان أي تعديل جديد يوصل فورًا، والكاش بس لو النت وقع.
   الصور والخطوط: الكاش الأول (اللينك بيتغير مع ?v= كل بناء).
   أي حاجة من Supabase أو build.json: شبكة على طول، من غير كاش. */
var CACHE = 'tota-202701010034';
var ASSETS = [
  './', 'index.html', 'admin.html', 'css/style.css', 'css/admin.css',
  'js/config.js', 'js/update.js', 'js/demo.js', 'js/shared.js', 'js/app.js', 'js/admin.js',
  'js/vendor/supabase.js',
  'manifest.json', 'assets/logo.png', 'assets/icon-192.png', 'assets/favicon.png'
];
var IMG = /\.(png|jpe?g|webp|gif|svg|ico|woff2?|ttf|otf)$/i;
var CODE = /\.(css|js)$/i;

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE)
      .then(function (c) { return c.addAll(ASSETS); })
      .catch(function () {})
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

function put(req, res) {
  if (!res || !res.ok) return;
  var copy = res.clone();
  caches.open(CACHE).then(function (c) { c.put(req, copy); }).catch(function () {});
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (/\/build\.json$/.test(url.pathname)) return;

  /* الصور والخطوط: الكاش الأول */
  if (IMG.test(url.pathname)) {
    e.respondWith(
      caches.match(req).then(function (hit) {
        if (hit) return hit;
        return fetch(req).then(function (res) { put(req, res); return res; });
      })
    );
    return;
  }

  /* الكود: الشبكة الأول — عشان نسخة قديمة متبقاش عالقة في الكاش */
  if (CODE.test(url.pathname)) {
    e.respondWith(
      fetch(req).then(function (res) { put(req, res); return res; })
        .catch(function () {
          return caches.match(req).then(function (hit) {
            return hit || caches.match(req, { ignoreSearch: true });
          });
        })
    );
    return;
  }

  /* صفحات HTML: الشبكة الأول، والكاش لو النت وقع */
  e.respondWith(
    fetch(req).then(function (res) { put(req, res); return res; })
      .catch(function () {
        return caches.match(req).then(function (hit) { return hit || caches.match('index.html'); });
      })
  );
});
