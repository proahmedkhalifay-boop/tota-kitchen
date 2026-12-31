/* إشعار «فيه تحديث جديد» — مشترك بين المتجر ولوحة التحكم */
(function () {
  var cfg = window.TOTA_CONFIG || {};
  var running = String(cfg.BUILD || '');
  var shown = false;
  var isAdmin = !!document.getElementById('admin');

  function hide() {
    var b = document.getElementById('buildBar');
    if (b) b.remove();
    shown = false;
  }
  function show() {
    if (shown) return;
    shown = true;
    var bar = document.createElement('div');
    bar.id = 'buildBar';
    bar.className = 'build-bar';
    bar.innerHTML = '<span class="build-txt">فيه تحديث جديد</span>' +
      '<button type="button" class="build-btn">تحديث</button>';
    bar.querySelector('.build-btn').addEventListener('click', apply);
    document.body.appendChild(bar);
  }
  function apply() {
    if (isAdmin && window.__totaDirty &&
        !window.confirm('فيه تعديلات مش محفوظة. لو حدّثت الصفحة هتضيع. تحب تكمل؟')) return;
    var done = function () { location.reload(); };
    var jobs = [];
    if ('caches' in window) {
      jobs.push(caches.keys().then(function (keys) {
        return Promise.all(keys.map(function (k) { return caches.delete(k); }));
      }).catch(function () {}));
    }
    if (navigator.serviceWorker && navigator.serviceWorker.getRegistration) {
      jobs.push(navigator.serviceWorker.getRegistration().then(function (reg) {
        return reg && reg.update();
      }).catch(function () {}));
    }
    Promise.all(jobs).then(done, done);
  }
  function check() {
    if (!running) return;
    fetch('build.json?t=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (!d || !d.build) return;
        var latest = String(d.build);
        if (latest > running) show();
        else if (latest === running) hide();
      })
      .catch(function () {});
  }
  window.__totaCheckBuild = check;
  window.addEventListener('load', function () { setTimeout(check, 1000); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) check(); });
  window.addEventListener('focus', check);
  setInterval(function () { if (!document.hidden) check(); }, 300000);
})();
