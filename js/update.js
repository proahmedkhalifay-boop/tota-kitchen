/* إشعار «فيه تحديث جديد» — مشترك بين المتجر ولوحة التحكم */
(function () {
  var cfg = window.TOTA_CONFIG || {};
  var running = String(cfg.BUILD || '');
  var shown = false;
  var isAdmin = !!document.getElementById('admin');

  function hide() {
    var b = document.getElementById('buildBar');
    if (b) b.remove();
    document.body.classList.remove('has-build-bar');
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
    document.body.classList.add('has-build-bar');
  }
  function apply() {
    if (isAdmin && window.__totaDirty &&
        !window.confirm('فيه تعديلات مش محفوظة. لو حدّثت الصفحة هتضيع. تحب تكمل؟')) return;
    var btn = document.querySelector('.build-btn');
    if (btn) { btn.disabled = true; btn.textContent = 'بنحدّث…'; }
    /* إعادة التحميل العادية بترجع نفس الملفات القديمة من كاش المتصفح (جيت هب بيخزّن الملفات
       دقايق)، فالنسخة القديمة تفضل شغالة والشريط يفضل ظاهر. الحل: نفتح الصفحة بمسار جديد
       (?t=) عشان الـHTML والملفات اللي جواه تتجاب طازة من الشبكة. */
    var done = function () {
      var u = location.pathname + '?t=' + Date.now() + (location.hash || '');
      location.replace(u);
    };
    var jobs = [];
    if ('caches' in window) {
      jobs.push(caches.keys().then(function (keys) {
        return Promise.all(keys.map(function (k) { return caches.delete(k); }));
      }).catch(function () {}));
    }
    if (navigator.serviceWorker && navigator.serviceWorker.getRegistration) {
      jobs.push(navigator.serviceWorker.getRegistration().then(function (reg) {
        return reg && reg.unregister();
      }).catch(function () {}));
    }
    Promise.race([
      Promise.all(jobs).catch(function () {}),
      new Promise(function (r) { setTimeout(r, 2000); })
    ]).then(done, done);
  }
  function check() {
    if (!running) return;
    fetch('build.json?t=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (!d || !d.build) return;
        var latest = String(d.build);
        if (latest > running) show();
        else hide();
      })
      .catch(function () {});
  }
  window.__totaCheckBuild = check;
  window.addEventListener('load', function () { setTimeout(check, 1000); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) check(); });
  window.addEventListener('focus', check);
  setInterval(function () { if (!document.hidden) check(); }, 300000);
})();
