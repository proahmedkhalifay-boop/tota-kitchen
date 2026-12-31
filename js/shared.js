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
  /* حقل التاريخ: نغطي البلاسهولدر الإنجليزي (mm/dd/yyyy) اللي بيتقلب في RTL ونحط كلمة عربية واضحة */
  function enhanceDates(root) {
    var scope = root || document;
    var els = scope.querySelectorAll('input[type="date"]:not([data-dp])');
    Array.prototype.forEach.call(els, function (inp) {
      inp.setAttribute('data-dp', '1');
      if (!inp.getAttribute('dir')) inp.setAttribute('dir', 'ltr');
      var wrap = document.createElement('span');
      wrap.className = 'date-wrap';
      inp.parentNode.insertBefore(wrap, inp);
      wrap.appendChild(inp);
      var ph = document.createElement('span');
      ph.className = 'date-ph';
      ph.setAttribute('aria-hidden', 'true');
      ph.textContent = 'اختار اليوم';
      wrap.appendChild(ph);
      function sync() { wrap.classList.toggle('empty', !inp.value); }
      inp.addEventListener('change', sync);
      inp.addEventListener('input', sync);
      inp.addEventListener('blur', sync);
      sync();
    });
  }
  window.TotaShared = { esc: esc, money: money, fmtDate: fmtDate, arNum: arNum, enhanceDates: enhanceDates };
})();
