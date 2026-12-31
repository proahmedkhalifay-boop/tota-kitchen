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
  window.TotaShared = { esc: esc, money: money, fmtDate: fmtDate };
})();
