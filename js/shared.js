/* مطبخ توتا — دوال مشتركة بين المتجر ولوحة التحكم */
(function () {
  'use strict';
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function money(n) {
    var v = Number(n) || 0;
    return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(v) + ' ج.م';
  }
  function fmtDate(d) {
    try { return new Date(d).toLocaleDateString('ar-EG', { day: 'numeric', month: 'long' }); }
    catch (e) { return ''; }
  }
  function arNum(n) {
    return String(n == null ? '' : n).replace(/[0-9]/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'[Number(d)]; });
  }
  /* حقل التاريخ: بنعرض النص بتاعنا (اختار التاريخ / التاريخ المختار) وفوقه حقل التاريخ الأصلي شفاف
     — كده العميل بيشوف كلام عربي واضح، ولسه بياخد بيكر التاريخ الأصلي بتاع الموبايل/الديسكتوب */
  var dateObserver = false;
  function enhanceDates(root) {
    var scope = root || document;
    var els = scope.querySelectorAll('input[type="date"]:not([data-dp])');
    Array.prototype.forEach.call(els, function (inp) {
      inp.setAttribute('data-dp', '1');
      var phText = inp.getAttribute('data-ph') || 'اختار التاريخ';
      var wrap = document.createElement('span');
      wrap.className = 'dfield';
      inp.parentNode.insertBefore(wrap, inp);
      wrap.appendChild(inp);
      var txt = document.createElement('span');
      txt.className = 'dfield-txt';
      txt.setAttribute('aria-hidden', 'true');
      wrap.appendChild(txt);
      function label() {
        var v = inp.value;
        if (!v) return phText;
        try {
          return new Date(v + 'T00:00:00').toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
        } catch (e) { return v; }
      }
      function sync() {
        txt.textContent = label();
        wrap.classList.toggle('empty', !inp.value);
      }
      ['change', 'input', 'blur', 'focus', 'click'].forEach(function (ev) { inp.addEventListener(ev, sync); });
      sync();
    });
    if (!dateObserver && window.MutationObserver && document.body) {
      dateObserver = true;
      var t = null;
      new MutationObserver(function () {
        clearTimeout(t);
        t = setTimeout(function () { enhanceDates(document); }, 60);
      }).observe(document.body, { childList: true, subtree: true });
    }
  }
  window.TotaShared = { esc: esc, money: money, fmtDate: fmtDate, arNum: arNum, enhanceDates: enhanceDates };
})();
