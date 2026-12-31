/* مطبخ توتا — واجهة العميل */
(function () {
  'use strict';
  var cfg = window.TOTA_CONFIG || {};
  var app = document.getElementById('app');
  /* لو مكتبة قاعدة البيانات مش متحمّلة (شبكة بطيئة أو حجب) بنطلع رسالة عربية بدل شاشة معلّقة */
  if (!window.supabase || !window.supabase.createClient) {
    if (window.__totaBootFail) window.__totaBootFail('مكتبة قاعدة البيانات مش متحمّلة. اتأكد من النت وجرب تاني.');
    return;
  }
  var sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);
  var state = { categories: [], products: [], works: [], recipes: [], top: [], settings: {}, guests: [], reviews: [], ready: false, error: null, search: '' };
  var ui = { gal: 0, size: 0, qty: 1, servings: 0, code: '', codePercent: 0, codeMsg: '', pickDate: '' };

  var esc = TotaShared.esc;
  var money = TotaShared.money;
  /* أقل مدة تحضير بالساعات (من إعدادات الأدمن، الافتراضي 24) */
  function leadHours() {
    var n = Number(state.settings && state.settings.lead_hours);
    return isFinite(n) && n >= 0 ? n : 24;
  }
  function isoDate(d) {
    var m = String(d.getMonth() + 1), day = String(d.getDate());
    return d.getFullYear() + '-' + (m.length < 2 ? '0' + m : m) + '-' + (day.length < 2 ? '0' + day : day);
  }
  /* أقرب يوم مسموح للاستلام */
  function earliestPick() {
    var d = new Date(Date.now() + leadHours() * 3600 * 1000);
    d.setHours(0, 0, 0, 0);
    return d;
  }
  function fmtPick(iso) {
    try { return new Date(iso + 'T12:00:00').toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' }); }
    catch (e) { return iso; }
  }
  var fmtDate = TotaShared.fmtDate;
  var DEFAULT_TRUST = 'مفيش دفع أونلاين — بتتكلم معانا على واتساب ونتفق على كل التفاصيل قبل ما نبدأ';
  var DEFAULT_PWA = 'ثبّت مطبخ توتا على شاشتك واطلب في ثانية';
  function setOn(key) { var v = state.settings[key]; return v == null || v === '' ? true : String(v) !== '0'; }
  function waNum() { return String(cfg.WHATSAPP || '201142307953').replace(/\D/g, ''); }
  function absUrl(u) {
    if (!u) return '';
    try { return new URL(u, location.href).href; } catch (e) { return u; }
  }
  function ph(text) {
    var t = String(text || 'مطبخ توتا');
    var icon = /كنافة/.test(t) ? '🍯' : /جلاش/.test(t) ? '🥮' : /تورت/.test(t) ? '🎂'
      : /اصابع/.test(t) ? '🥨' : /طاجن|^كب /.test(t) ? '🍮' : /كيك/.test(t) ? '🍰' : '🧁';
    var name = t.length > 24 ? t.slice(0, 24) + '…' : t;
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600">' +
      '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FDEAF3"/><stop offset="1" stop-color="#F6C6DC"/></linearGradient></defs>' +
      '<rect width="600" height="600" fill="url(#g)"/>' +
      '<text x="300" y="300" font-size="150" text-anchor="middle">' + icon + '</text>' +
      '<text x="300" y="400" font-family="Cairo,Arial,sans-serif" font-size="40" font-weight="700" fill="#8B0F3D" text-anchor="middle">' + esc(name) + '</text></svg>';
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }
  /* يصغّر الصورة قبل الرفع — أسرع للعميل وأخف على التخزين */
  function shrinkImage(file, maxPx) {
    return new Promise(function (resolve) {
      if (!/^image\//.test(file.type) || /gif|svg/i.test(file.type)) { resolve(file); return; }
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        try {
          var scale = Math.min(1, maxPx / Math.max(img.width, img.height));
          if (scale >= 1 && file.size <= 900 * 1024) { URL.revokeObjectURL(url); resolve(file); return; }
          var c = document.createElement('canvas');
          c.width = Math.round(img.width * scale);
          c.height = Math.round(img.height * scale);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          c.toBlob(function (blob) {
            URL.revokeObjectURL(url);
            resolve(blob && blob.size < file.size ? blob : file);
          }, 'image/jpeg', 0.85);
        } catch (e) { URL.revokeObjectURL(url); resolve(file); }
      };
      img.onerror = function () { URL.revokeObjectURL(url); resolve(file); };
      img.src = url;
    });
  }
  function imgOf(p) {
    if (p && p.images && p.images.length && p.images[0]) return p.images[0];
    return ph(p && p.name);
  }
  /* الكمية المتاحة: null أو مش موجودة = غير محدود، 0 = نفدت */
  function stockOf(p) {
    var n = p && p.stock_qty;
    if (n === null || n === undefined || n === '') return null;
    n = Number(n);
    return isFinite(n) ? n : null;
  }
  function discountOf(p) {
    var pct = Number(p && p.discount_percent) || 0;
    if (!pct) return null;
    if (p.discount_ends_at && new Date(p.discount_ends_at).getTime() < Date.now()) return null;
    var base = Number(p.price) || 0;
    var now = Math.round(base * (100 - pct)) / 100;
    return { pct: pct, base: base, now: now, endsAt: p.discount_ends_at };
  }
  function priceBlock(p) {
    var d = discountOf(p);
    if (d) {
      return '<span class="price-now">' + money(d.now) + '</span><span class="price-old">' + money(d.base) + '</span>';
    }
    return '<span class="price-now">' + money(p.price) + '</span>';
  }
  function stars(n) {
    var s = '';
    for (var i = 1; i <= 5; i++) s += (i <= n ? '★' : '☆');
    return '<span class="stars">' + s + '</span>';
  }

  /* ---------- data ---------- */
  /* تحميل البيانات — بمهلة: لو الشبكة علّقت بنفكّ الشاشة بعد ١٥ ثانية بدل ما نستنى للأبد */
  var LOAD_TIMEOUT = 15000;
  function loadAll() {
    var q = Promise.all([
      sb.from('categories').select('*').eq('is_active', true).order('sort_order', { ascending: true }),
      sb.from('products').select('*').eq('is_active', true).order('sort_order', { ascending: true }).order('created_at', { ascending: false }),
      sb.from('works').select('*').eq('is_active', true).order('sort_order', { ascending: true }).order('created_at', { ascending: false }),
      sb.from('recipes').select('*').eq('is_active', true).order('sort_order', { ascending: true }).order('created_at', { ascending: false }),
      sb.rpc('top_products', { p_limit: 6 }),
      sb.from('settings').select('key,value'),
      sb.from('guest_works').select('*').eq('status', 'approved').order('created_at', { ascending: false }),
      sb.from('reviews').select('*').eq('is_approved', true).order('created_at', { ascending: false })
    ]).then(function (res) {
      var err = res.map(function (r) { return r.error; }).filter(Boolean)[0];
      if (err) throw err;
      state.categories = res[0].data || [];
      state.products = res[1].data || [];
      state.works = res[2].data || [];
      state.recipes = res[3].data || [];
      var topRows = (res[4] && res[4].data) || [];
      state.top = topRows.map(function (r) { return r.product_id; }).filter(Boolean);
      state.settings = {};
      ((res[5] && res[5].data) || []).forEach(function (row) { state.settings[row.key] = row.value; });
      state.guests = (res[6] && res[6].data) || [];
      state.reviews = (res[7] && res[7].data) || [];
      state.error = null;
      state.ready = true;
    }).catch(function (e) {
      /* رسالة عربية للعميل، والتفاصيل التقنية في الكونسول بس */
      try { console.warn('[tota] load failed:', e && (e.message || e.hint) || e); } catch (_) {}
      state.error = 'مش عارفين نحمّل المنيو دلوقتي. اتأكد من اتصال النت وجرب تاني.';
      state.ready = true;
    });
    var guard = new Promise(function (resolve) {
      setTimeout(function () {
        if (!state.ready) {
          state.error = 'التحميل خد وقت طويل — اتأكد من النت وجرب تاني';
          state.ready = true;
          render();
        }
        resolve();
      }, LOAD_TIMEOUT);
    });
    return Promise.race([q, guard]);
  }

  /* ---------- السلة ---------- */
  var CART_KEY = 'tota_cart';
  var CODE_KEY = 'tota_cart_code';
  var cartCode = (function () {
    try { var v = JSON.parse(localStorage.getItem(CODE_KEY) || 'null'); return (v && v.code && Number(v.percent) > 0) ? v : null; } catch (e) { return null; }
  })();
  function saveCartCode(c) {
    cartCode = (c && c.code && Number(c.percent) > 0) ? { code: c.code, percent: Number(c.percent) } : null;
    try { if (cartCode) localStorage.setItem(CODE_KEY, JSON.stringify(cartCode)); else localStorage.removeItem(CODE_KEY); } catch (e) {}
  }
  var cart = (function () {
    try { var v = JSON.parse(localStorage.getItem(CART_KEY) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; }
  })();
  function saveCart() {
    try { localStorage.setItem(CART_KEY, JSON.stringify(cart)); } catch (e) {}
  }
  function cartCount() { return cart.reduce(function (a, it) { return a + (Number(it.qty) || 1); }, 0); }
  var lastCartN = -1;
  function sizesOf(p) {
    return Array.isArray(p.sizes) ? p.sizes.filter(function (x) { return x && (x.label || x.price); }) : [];
  }
  function cartUnit(p, sizeIdx) {
    var sizes = sizesOf(p);
    var base = sizes.length ? Number(sizes[Math.min(Number(sizeIdx) || 0, sizes.length - 1)].price) || 0 : Number(p.price) || 0;
    var d = discountOf(p);
    var unit = d ? Math.round(base * (100 - d.pct)) / 100 : base;
    if (cartCode) unit = Math.round(unit * (100 - cartCode.percent)) / 100;
    return unit;
  }
  function cartSizeLabel(p, sizeIdx) {
    var sizes = sizesOf(p);
    return sizes.length ? (sizes[Math.min(Number(sizeIdx) || 0, sizes.length - 1)].label || '') : '';
  }
  function cartItems() {
    return cart.map(function (it, idx) {
      var p = state.products.filter(function (x) { return x.id === it.id; })[0];
      if (!p) return null;
      return {
        idx: idx, p: p, qty: Math.max(1, Number(it.qty) || 1), size: Number(it.size) || 0,
        unit: cartUnit(p, it.size), label: cartSizeLabel(p, it.size),
        soldout: stockOf(p) === 0
      };
    }).filter(Boolean);
  }
  function cartTotal(items) {
    return items.reduce(function (a, i) { return a + i.unit * i.qty; }, 0);
  }
  function addToCart(p) {
    var size = ui.size || 0;
    var found = cart.filter(function (i) { return i.id === p.id && (Number(i.size) || 0) === size; })[0];
    if (found) found.qty = Math.min(99, (Number(found.qty) || 1) + ui.qty);
    else cart.push({ id: p.id, size: size, qty: ui.qty });
    saveCart();
    syncCartBadge();
    return found ? 'اتحدثت الكمية في السلة ✓' : 'اتضاف للسلة ✓';
  }
  function syncCartBadge() {
    var b = document.getElementById('cartBadge');
    var n = cartCount();
    if (b) {
      b.textContent = n;
      b.style.display = n ? 'grid' : 'none';
    }
    if (lastCartN >= 0 && n > lastCartN) {
      var btn = document.querySelector('.cart-btn');
      if (btn) { btn.classList.remove('bump'); void btn.offsetWidth; btn.classList.add('bump'); }
      if (b) { b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump'); }
    }
    lastCartN = n;
  }

  /* ---------- حركات: دخول الكروت عند النزول ---------- */
  function revealInit() {
    var nodes = document.querySelectorAll('.card,.cat-card,.recipe-card,.panel,.hero');
    if (!nodes.length) return;
    if (!('IntersectionObserver' in window)) return;
    var vh = window.innerHeight || 800;
    var list = [];
    Array.prototype.forEach.call(nodes, function (el) {
      if (el.getBoundingClientRect().top < vh * 0.92) return; // اللي في الشاشة يفضل زي ما هو
      el.classList.add('reveal');
      list.push(el);
    });
    if (!list.length) return;
    list.forEach(function (el, i) { el.style.transitionDelay = (i % 4) * 55 + 'ms'; });
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    list.forEach(function (el) { io.observe(el); });
    /* أمان: أي حاجة لسه مخفية بعد ثانيتين تظهر */
    setTimeout(function () { list.forEach(function (el) { el.classList.add('in'); }); }, 2200);
  }

  /* ---------- shared bits ---------- */
  function header() {
    return '<header class="topbar">' +
      '<a class="brand" href="#/home" id="brandLink" aria-label="مطبخ توتا">' +
      '<img src="assets/mark.png" alt="مطبخ توتا">' +
      '<span class="brand-txt"><span class="brand-name">مطبخ توتا</span><span class="brand-sub">حلويات بيتي ووصفات مصرية</span></span>' +
      '</a>' +
      '<nav class="topnav" aria-label="روابط سريعة">' +
      '<a href="#/categories">الأصناف</a>' +
      '<a href="#/works">أعمالي</a>' +
      '<a class="hot" href="#/showcase">اعرض شغلك ✨</a>' +
      '<a href="#/recipes">الوصفات</a>' +
      '</nav>' +
      '<div class="topbar-actions">' +
      '<a class="icon-btn cart-btn" href="#/cart" aria-label="سلة الطلب">🛒<span class="cart-badge" id="cartBadge" style="display:none">0</span></a>' +
      '<a class="icon-btn" href="https://wa.me/' + waNum() + '" target="_blank" rel="noopener" aria-label="واتساب">💬</a>' +
      '</div></header>';
  }
  function searchBox() {
    return '<div class="search-wrap"><input id="q" type="search" inputmode="search" placeholder="بتدور على إيه؟ تورت، كنافة، جلاش…" value="' + esc(state.search) + '">' +
      '<span class="search-ico">🔍</span></div>';
  }
  function activeCats() {
    return state.categories.filter(function (c) {
      return state.products.some(function (p) { return p.category_id === c.id; });
    });
  }
  function catName(id) {
    var c = state.categories.filter(function (x) { return x.id === id; })[0];
    return c ? c.name : '';
  }
  function productCard(p, opts) {
    var d = discountOf(p);
    var st = stockOf(p);
    var noFeatBadge = !!(opts && opts.noFeatBadge);
    return '<a class="card' + (st === 0 ? ' soldout' : '') + '" href="#/product/' + p.id + '">' +
      (st === 0 ? '<span class="badge sold">غير متوفر</span>' : (d ? '<span class="badge">خصم ' + d.pct + '%</span>' : (p.is_featured && !noFeatBadge ? '<span class="badge feat">مميز</span>' : ''))) +
      '<div class="thumb"><img loading="lazy" src="' + esc(imgOf(p)) + '" alt="' + esc(p.name) + '"></div>' +
      '<div class="card-body"><div class="card-name">' + esc(p.name) + '</div>' +
      '<div class="card-unit">' + esc(p.unit || '') + '</div>' +
      '<div class="card-price">' + priceBlock(p) + '</div></div></a>';
  }
  function emptyBox(icon, text) {
    return '<div class="empty"><span class="big">' + icon + '</span>' + text + '</div>';
  }

  /* ---------- views ---------- */
  function viewHome() {
    var q = state.search.trim();
    var list = state.products;
    if (q) {
      list = list.filter(function (p) {
        return (p.name + ' ' + (p.description || '') + ' ' + catName(p.category_id)).indexOf(q) > -1;
      });
    }
    var featured = list.filter(function (p) { return p.is_featured; });
    var shown = featured.length ? featured : list;
    var works = state.works.slice(0, 8);
    var recipes = state.recipes.slice(0, 4);
    var h = header() + searchBox();
    if (state.error) h += '<div class="err-box">فيه مشكلة في تحميل البيانات: ' + esc(state.error) + '</div>';

    if (q) {
      h += '<section class="section"><div class="section-head"><h2 class="section-title"><span class="dot"></span>نتيجة البحث</h2></div>';
      h += list.length ? '<div class="grid">' + list.map(productCard).join('') + '</div>' : emptyBox('🔍', 'مفيش صنف بالاسم ده. جرّب كلمة تانية.');
      h += '</section>';
      return h;
    }

    h += '<div class="hero"><h1>حلويات معمولة بإيد بيتي…<br>وطعم يفتح النفس</h1>' +
      '<p>تورت وكنافة وجلاش وكيك وكوبات — اطلب على واتساب والطلب يوصلك زي ما تحب.</p>' +
      '<div class="hero-tags"><span>🍰 تورت بالطلب</span><span>🍯 كنافة وجلاش</span><span>🍫 كيك وكوبات</span></div></div>';
    if (setOn('coupon_on') && String(state.settings.coupon_banner_text || '').trim()) {
      h += '<div class="coupon-strip">' + esc(String(state.settings.coupon_banner_text).trim()) + '</div>';
    }
    if (setOn('custom_on')) {
      h += '<a class="cx-banner" href="#/custom"><span class="cx-banner-ico">🎨</span>' +
        '<span class="cx-banner-tx"><b>' + esc(customTitle()) + '</b><span>عندك تصميم أو صورة عاجبتك؟ ابعتها وإحنا نعملها ونبعتلك السعر على واتساب.</span></span>' +
        '<span class="cx-banner-cta">ابعت صورتك ←</span></a>';
    }

    h += '<section class="section"><div class="section-head"><h2 class="section-title"><span class="dot"></span>الأقسام</h2>' +
      '<a class="link-more" href="#/categories">شوف الكل</a></div>';
    var shownCats = activeCats();
    h += shownCats.length
      ? '<div class="cats">' + shownCats.map(function (c) {
          var n = state.products.filter(function (p) { return p.category_id === c.id; }).length;
          return '<a class="cat-card" href="#/category/' + c.id + '"><div class="cat-ico">' + esc(c.icon || '🍰') + '</div>' +
            '<div class="cat-name">' + esc(c.name) + '</div><div class="cat-count">' + n + ' صنف</div></a>';
        }).join('') + '</div>'
      : emptyBox('🧁', 'الأقسام هتظهر هنا أول ما تتضاف من لوحة التحكم.');
    h += '</section>';

    var special = shownCats.filter(function (c) { return c.is_special; });
    if (special.length) {
      h += '<section class="section"><div class="section-head"><h2 class="section-title"><span class="dot"></span>بوكسات ومناسبات</h2>' +
        '<a class="link-more" href="#/categories">شوف الكل</a></div><div class="special-grid">' +
        special.map(function (c) {
          var items = state.products.filter(function (p) { return p.category_id === c.id; });
          return '<a class="special-card" href="#/category/' + c.id + '">' +
            (items.length ? '<img loading="lazy" src="' + esc(imgOf(items[0])) + '" alt="' + esc(c.name) + '">'
              : '<div class="special-ph">' + esc(c.icon || '🎁') + '</div>') +
            '<div class="special-body"><div class="special-name">' + esc(c.icon ? c.icon + ' ' : '') + esc(c.name) + '</div>' +
            '<div class="special-count">' + items.length + ' صنف</div></div></a>';
        }).join('') + '</div></section>';
    }

    h += '<section class="section"><div class="section-head"><h2 class="section-title"><span class="dot"></span>' + (featured.length ? 'أصناف مميزة' : 'أصنافنا') + '</h2>' +
      '<a class="link-more" href="#/categories">كل الأصناف</a></div>';
    h += shown.length ? '<div class="grid">' + shown.slice(0, 8).map(function (p) { return productCard(p, { noFeatBadge: true }); }).join('') + '</div>' : emptyBox('🍰', 'لسه مفيش أصناف. أول ما تضيفها من لوحة التحكم هتظهر هنا.');
    h += '</section>';

    var topItems = state.top.map(function (id) {
      return state.products.filter(function (p) { return p.id === id; })[0];
    }).filter(Boolean).slice(0, 4);
    if (topItems.length >= 2) {
      h += '<section class="section"><div class="section-head"><h2 class="section-title"><span class="dot"></span>الأكثر طلباً</h2></div>' +
        '<div class="grid">' + topItems.map(productCard).join('') + '</div></section>';
    }

    if (state.guests.length) {
      h += '<section class="section"><div class="section-head"><h2 class="section-title"><span class="dot"></span>أعمال الضيوف</h2>' +
        '<a class="link-more" href="#/showcase">اعرض شغلك</a></div><div class="grid">' +
        state.guests.slice(0, 4).map(function (g) {
          var img = (g.images && g.images[0]) || ph(g.name);
          var ph2 = String(g.phone || '').replace(/\D/g, '');
          if (ph2.indexOf('0') === 0) ph2 = '2' + ph2;
          return '<div class="card"><div class="thumb"><img loading="lazy" src="' + esc(img) + '" alt="' + esc(g.name) + '"></div>' +
            '<div class="card-body"><div class="card-name">' + esc(g.name) + '</div>' +
            (g.caption ? '<div class="card-unit">' + esc(g.caption) + '</div>' : '') +
            (ph2 ? '<a class="btn btn-ghost" style="margin-top:8px;padding:9px;font-size:13px" href="https://wa.me/' + ph2 + '?text=' + encodeURIComponent('شفت شغلك في مطبخ توتا وعايز أطلب') + '" target="_blank" rel="noopener">كلم صاحب الشغل</a>' : '') +
            '</div></div>';
        }).join('') + '</div></section>';
    }

    if (works.length) {
      h += '<section class="section"><div class="section-head"><h2 class="section-title"><span class="dot"></span>آخر أعمالي</h2>' +
        '<a class="link-more" href="#/works">شوف الكل</a></div><div class="works-strip">' +
        works.map(function (w) {
          return '<a href="#/works"><img loading="lazy" src="' + esc(w.image) + '" alt="' + esc(w.caption || 'من أعمال مطبخ توتا') + '"></a>';
        }).join('') + '</div></section>';
    }

    if (recipes.length) {
      h += '<section class="section"><div class="section-head"><h2 class="section-title"><span class="dot"></span>وصفات مصرية</h2>' +
        '<a class="link-more" href="#/recipes">كل الوصفات</a></div><div class="grid">' +
        recipes.map(recipeCard).join('') + '</div></section>';
    }

    var homeRevs = homeReviews();
    if (homeRevs.length >= 1) {
      h += '<section class="section"><div class="section-head"><h2 class="section-title"><span class="dot"></span>آراء العملاء</h2></div>' +
        '<div class="rev-grid">' + homeRevs.map(function (r) {
          var p = state.products.filter(function (x) { return x.id === r.product_id; })[0];
          return '<div class="rev-card"><div class="rev-stars">' + '★'.repeat(Math.max(1, Math.min(5, Number(r.rating) || 5))) + '</div>' +
            (r.comment ? '<div class="rev-text">' + esc(r.comment) + '</div>' : '') +
            (r.image_url ? '<a class="rev-shot" href="' + esc(r.image_url) + '" target="_blank" rel="noopener" title="افتح الصورة بالحجم الكامل"><img src="' + esc(r.image_url) + '" alt="صورة من المحادثة" loading="lazy"></a>' : '') +
            '<div class="rev-who">— ' + esc(r.name) + (p ? ' · ' + esc(p.name) : '') + '</div></div>';
        }).join('') + '</div></section>';
    }
    h += '<div class="footer"><a href="#/about" style="color:#8B0F3D;font-weight:700">عن توتا</a> · <a href="#/showcase" style="color:#8B0F3D;font-weight:700">اعرض شغلك</a> · <a href="admin.html" class="foot-admin">لوحة التحكم</a><br>مطبخ توتا — حلويات بيتي ووصفات مصرية<br>للطلب: <span dir="ltr">01142307953</span></div>';
    return h;
  }

  function viewCategories() {
    var h = header() + searchBox();
    h += '<section class="section"><div class="section-head"><h2 class="section-title"><span class="dot"></span>كل الأقسام</h2></div>';
    var allCats = activeCats();
    h += allCats.length
      ? '<div class="cats">' + allCats.map(function (c) {
          var n = state.products.filter(function (p) { return p.category_id === c.id; }).length;
          return '<a class="cat-card" href="#/category/' + c.id + '"><div class="cat-ico">' + esc(c.icon || '🍰') + '</div>' +
            '<div class="cat-name">' + esc(c.name) + '</div><div class="cat-count">' + n + ' صنف</div></a>';
        }).join('') + '</div>'
      : emptyBox('🧁', 'لسه مفيش أقسام.');
    h += '</section>';
    h += '<section class="section"><div class="section-head"><h2 class="section-title"><span class="dot"></span>كل الأصناف</h2></div>';
    h += state.products.length ? '<div class="grid">' + state.products.map(productCard).join('') + '</div>' : emptyBox('🍰', 'لسه مفيش أصناف.');
    h += '</section>';
    return h;
  }

  function viewCategory(id) {
    var c = state.categories.filter(function (x) { return x.id === id; })[0];
    var list = state.products.filter(function (p) { return p.category_id === id; });
    var h = header() + '<a class="back" href="#/categories">→ كل الأقسام</a>';
    h += '<section class="section"><div class="section-head"><h2 class="section-title"><span class="dot"></span>' +
      esc(c ? (c.icon ? c.icon + ' ' : '') + c.name : 'القسم') + '</h2><span class="link-more">' + list.length + ' صنف</span></div>';
    h += list.length ? '<div class="grid">' + list.map(productCard).join('') + '</div>' : emptyBox('🍰', 'مفيش أصناف في القسم ده دلوقتي.');
    h += '</section>';
    return h;
  }

  function viewProduct(id) {
    var p = state.products.filter(function (x) { return x.id === id; })[0];
    if (!p) return header() + emptyBox('🤔', 'الصنف ده مش موجود أو اتشال.') + '<div style="text-align:center;margin-top:14px"><a class="back" href="#/home">→ الرئيسية</a></div>';
    var imgs = (p.images && p.images.length) ? p.images : [ph(p.name)];
    if (ui.gal >= imgs.length) ui.gal = 0;
    var sizes = Array.isArray(p.sizes) ? p.sizes.filter(function (s) { return s && (s.label || s.price); }) : [];
    var d = discountOf(p);
    var basePrice = sizes.length ? Number(sizes[Math.min(ui.size, sizes.length - 1)].price) || 0 : Number(p.price) || 0;
    var unit = sizes.length ? (sizes[Math.min(ui.size, sizes.length - 1)].label || p.unit || '') : (p.unit || '');
    var unitPrice = d ? Math.round(basePrice * (100 - d.pct)) / 100 : basePrice;
    if (ui.codePercent) unitPrice = Math.round(unitPrice * (100 - ui.codePercent)) / 100;
    var total = unitPrice * ui.qty;

    var h = header() + '<a class="back" href="#/category/' + esc(p.category_id || '') + '">→ ' + esc(catName(p.category_id) || 'رجوع') + '</a>';
    h += '<div class="pd"><div class="gallery">';
    h += '<div class="gallery-main"><img id="galImg" src="' + esc(imgs[ui.gal]) + '" alt="' + esc(p.name) + '">';
    if (imgs.length > 1) {
      h += '<button class="gal-arrow prev" data-gal="-1" aria-label="السابق">›</button><button class="gal-arrow next" data-gal="1" aria-label="التالي">‹</button>';
    }
    if (imgs.length > 1) h += '<div class="gal-dots">' + imgs.map(function (_, i) { return '<i class="' + (i === ui.gal ? 'on' : '') + '"></i>'; }).join('') + '</div>';
    h += '</div>';
    if (imgs.length > 1) {
      h += '<div class="gal-thumbs">' + imgs.map(function (src, i) {
        return '<img data-thumb="' + i + '" class="' + (i === ui.gal ? 'on' : '') + '" src="' + esc(src) + '" alt="">';
      }).join('') + '</div>';
    }
    h += '</div><div class="pd-info">';
    h += '<h1 class="pd-title">' + esc(p.name) + '</h1>';
    if (p.description) h += '<p class="pd-desc">' + esc(p.description) + '</p>';
    h += '<div class="pd-price"><span class="now" id="pdPrice">' + money(unitPrice) + '</span>' + (d ? '<span class="old">' + money(basePrice) + '</span>' : '') + '</div>';
    h += '<div class="pd-unit" id="pdUnit">' + esc(unit) + (sizes.length ? '' : ' — السعر للوحدة') + '</div>';
    if (d) {
      h += '<div class="disc-strip">🔥 خصم ' + d.pct + '%' + (d.endsAt ? ' لحد ' + esc(fmtDate(d.endsAt)) : '') + ' — العرض ساري لفترة محدودة</div>';
    }
    if (sizes.length) {
      h += '<div class="opt-label">اختار الحجم</div><div class="sizes">' + sizes.map(function (s, i) {
        return '<button class="size-btn ' + (i === ui.size ? 'on' : '') + '" data-size="' + i + '">' + esc(s.label || 'مقاس') + '<small>' + money(s.price) + '</small></button>';
      }).join('') + '</div>';
    }
    h += '<div class="opt-label">الكمية</div><div class="qty"><button data-qty="-1" aria-label="أقل">−</button><span id="qtyVal">' + ui.qty + '</span><button data-qty="1" aria-label="أكتر">+</button></div>';
    if (setOn('calc_on') && sizeKg(p) > 0) {
      var defPeople = Math.max(1, Number(state.settings.calc_default_people) || 20);
      h += '<div class="calc-box"><div class="calc-head">🧮 حاسبة الكمية للمناسبات</div>' +
        '<div class="calc-row"><label for="calcPeople">عدد الأفراد</label>' +
        '<input id="calcPeople" type="number" min="1" max="500" inputmode="numeric" value="' + defPeople + '"></div>' +
        '<div class="calc-out" id="calcOut" aria-live="polite">' + calcLine(defPeople, p) + '</div>' +
        '<button class="btn btn-ghost" id="calcUse" type="button">حط الكمية في الطلب</button></div>';
    }
    var minD = earliestPick(), maxD = new Date(minD.getTime() + 30 * 864e5);
    var minIso = isoDate(minD), maxIso = isoDate(maxD);
    var pickVal = (ui.pickDate && ui.pickDate >= minIso) ? ui.pickDate : '';
    h += '<div class="opt-label">يوم الاستلام أو التسليم</div>' +
      '<input type="date" id="pickDate" class="date-input" min="' + minIso + '" max="' + maxIso + '" value="' + esc(pickVal) + '" aria-label="يوم الاستلام">' +
      '<div class="date-hint" id="pickHint" role="status">' + (pickVal
        ? '✅ ' + esc(fmtPick(pickVal))
        : 'أقرب ميعاد متاح: ' + esc(fmtPick(minIso)) + (leadHours() ? ' — بيحتاج ' + TotaShared.arNum(leadHours()) + ' ساعة تحضير' : '')) + '</div>';
    h += '<div class="opt-label">كود خصم</div><div style="display:flex;gap:8px">' +
      '<input id="codeInput" placeholder="اكتب الكود هنا" style="flex:1;border:1px solid #F3DEE8;border-radius:12px;padding:11px 12px;font-family:inherit;font-size:14px">' +
      '<button class="size-btn" id="codeBtn" style="padding:0 16px">تطبيق</button></div><div id="codeMsg" style="font-size:12.5px;margin-top:6px;color:#8C6A79">' +
      (ui.codePercent ? '✅ كود ' + esc(ui.code) + ' — خصم إضافي ' + ui.codePercent + '%' : '') + '</div>';
    h += '<div class="total-row"><span>الإجمالي</span><b id="pdTotal">' + money(total) + '</b></div>';
    var st = stockOf(p);
    if (st === 0) {
      h += '<div class="sold-note">😔 الصنف ده غير متوفر دلوقتي — كلمنا على واتساب ونقولك امتى يرجع.</div>' +
        '<button class="btn btn-wa" id="orderBtn" disabled style="opacity:.55;cursor:not-allowed">غير متوفر</button>';
    } else {
      if (st !== null && st <= 3) h += '<div class="stock-low">آخر ' + st + ' قطع متاحة</div>';
      h += '<a class="btn btn-wa" id="orderBtn" href="' + esc(orderHrefFor(p)) + '">اطلب على واتساب</a>' +
        trustLineHTML() +
        '<button class="btn btn-ghost" id="addCartBtn" style="margin-top:10px">أضف للسلة 🛒</button>' +
        '<div id="addCartMsg" class="add-cart-msg" role="status" aria-live="polite"></div>';
    }
    if (setOn('custom_on')) h += '<a class="btn btn-ghost" href="#/custom" style="margin-top:10px">🎨 عايز تصميم خاص؟ ابعتلنا صورتك</a>';
    h += '<button class="btn btn-ghost" id="shareBtn" style="margin-top:10px">شارك الصنف ↗</button>' +
      '<button class="btn btn-ghost" id="cardBtn" style="margin-top:10px">اعمل كارت وشاركه 🖼️</button><div id="cardMsg"></div>';
    h += '<a class="btn btn-ghost" style="margin-top:10px" href="https://wa.me/' + waNum() + '" target="_blank" rel="noopener">كلمني على واتساب</a>';
    h += '</div></div>';

    h += '<section class="reviews" id="reviewsBox"><div class="section-head"><h2 class="section-title"><span class="dot"></span>تقييمات العملاء</h2></div><div id="reviewsList">جاري التحميل…</div>' +
      '<form class="rv-form" id="rvForm"><div class="field"><label>اسمك</label><input name="name" maxlength="60" required placeholder="مثال: منى"></div>' +
      '<div class="field"><label>تقييمك</label><div class="star-pick" id="starPick">' +
      [5, 4, 3, 2, 1].map(function (n) { return '<button type="button" data-star="' + n + '">★</button>'; }).join('') +
      '</div><input type="hidden" name="rating" value="5"></div>' +
      '<div class="field"><label>تعليقك</label><textarea name="comment" rows="3" maxlength="400" placeholder="إيه رأيك في الصنف؟"></textarea></div>' +
      '<button class="btn btn-primary" type="submit">أرسل التقييم</button>' +
      '<div id="rvMsg" role="status" aria-live="polite"></div></form></section>';
    return h;
  }

  function recipeCard(r) {
    return '<a class="recipe-card" href="#/recipe/' + r.id + '">' +
      '<div class="thumb"><img loading="lazy" src="' + esc(r.image || ph(r.title)) + '" alt="' + esc(r.title) + '"></div>' +
      '<div class="recipe-body"><div class="recipe-title">' + esc(r.title) + '</div>' +
      '<div class="recipe-meta">' + (r.category ? '<span>🏷️ ' + esc(r.category) + '</span>' : '') +
      (r.prep_minutes ? '<span>⏱️ ' + r.prep_minutes + ' دقيقة</span>' : '') +
      '<span>👩‍🍳 ' + (r.base_servings || 4) + ' أفراد</span></div></div></a>';
  }

  function viewRecipes() {
    var h = header();
    h += '<section class="section"><div class="section-head"><h2 class="section-title"><span class="dot"></span>وصفات مصرية</h2></div>' +
      '<p style="font-size:13.5px;color:#8C6A79;line-height:1.9;margin-bottom:14px">وصفات بيتي بمقادير بسيطة وخطوات سهلة — حلويات وأكل بيتي ومشروبات.</p>';
    h += state.recipes.length ? '<div class="grid">' + state.recipes.map(recipeCard).join('') + '</div>' : emptyBox('📖', 'الوصفات بتتجهز. هنزلها هنا قريب.');
    h += '</section>';
    return h;
  }

  function viewRecipe(id) {
    var r = state.recipes.filter(function (x) { return x.id === id; })[0];
    if (!r) return header() + emptyBox('🤔', 'الوصفة دي مش موجودة.') + '<div style="text-align:center;margin-top:14px"><a class="back" href="#/recipes">→ كل الوصفات</a></div>';
    var base = Number(r.base_servings) || 4;
    if (!ui.servings) ui.servings = base;
    var factor = ui.servings / base;
    var ings = Array.isArray(r.ingredients) ? r.ingredients : [];
    var steps = Array.isArray(r.steps) ? r.steps : [];
    function qtyOf(ing) {
      if (ing && ing.fixed) return ing.qty ? esc(ing.qty) : '';
      var q = Number(ing.qty);
      if (!isFinite(q) || !q) return ing.qty ? esc(ing.qty) : '';
      var v = q * factor;
      var rounded = Math.round(v * 100) / 100;
      return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(rounded);
    }
    var h = header() + '<a class="back" href="#/recipes">→ كل الوصفات</a>';
    h += '<article class="recipe-detail">';
    h += '<div class="recipe-hero"><img src="' + esc(r.image || ph(r.title)) + '" alt="' + esc(r.title) + '"></div>';
    h += '<h1 class="pd-title">' + esc(r.title) + '</h1>';
    if (r.description) h += '<p class="pd-desc">' + esc(r.description) + '</p>';
    h += '<div class="recipe-meta" style="margin-top:10px">' + (r.category ? '<span>🏷️ ' + esc(r.category) + '</span>' : '') +
      (r.prep_minutes ? '<span>⏱️ ' + r.prep_minutes + ' دقيقة</span>' : '') + '</div>';
    h += '<div class="ing-head"><h2 class="section-title" style="font-size:17px"><span class="dot"></span>المقادير</h2>' +
      '<div class="servings"><button data-serv="-1" aria-label="أقل">−</button><b id="servVal">المقادير على ' + ui.servings + ' أفراد</b><button data-serv="1" aria-label="أكتر">+</button></div></div>';
    h += ings.length ? '<ul class="ing-list" id="ingList">' + ings.map(function (ing) {
      return '<li><span>' + esc(ing.name || '') + '</span><b>' + qtyOf(ing) + ' ' + esc(ing.unit || '') + '</b></li>';
    }).join('') + '</ul>' : emptyBox('🥣', 'المقادير هتتضاف قريب.');
    h += '<div class="ing-head"><h2 class="section-title" style="font-size:17px"><span class="dot"></span>الخطوات</h2></div>';
    h += steps.length ? '<ol class="steps">' + steps.map(function (s) { return '<li>' + esc(typeof s === 'string' ? s : (s.text || '')) + '</li>'; }).join('') + '</ol>' : emptyBox('📝', 'الخطوات هتتضاف قريب.');
    h += '</article>';
    return h;
  }

  function viewAbout() {
    var st = state.settings || {};
    var h = header() + '<a class="back" href="#/home">→ الرئيسية</a>';
    h += '<article class="recipe-detail"><div class="recipe-hero"><img src="assets/logo.jpg" alt="مطبخ توتا"></div>' +
      '<h1 class="pd-title">عن مطبخ توتا</h1>' +
      '<p class="pd-desc">' + esc(st.about_story || 'مطبخ توتا — حلويات بيتي معمولة بإيدينا.') + '</p>';
    h += '<h2 class="section-title" style="font-size:17px;margin-top:18px"><span class="dot"></span>مواعيد العمل</h2>' +
      '<p class="pd-desc">' + esc(st.about_hours || '') + '</p>';
    h += '<h2 class="section-title" style="font-size:17px;margin-top:18px"><span class="dot"></span>التوصيل</h2>' +
      '<p class="pd-desc">' + esc(st.about_delivery || '') + '</p>';
    h += '<a class="btn btn-wa" href="https://wa.me/' + String(st.about_phone || waNum()).replace(/\D/g, '') + '" target="_blank" rel="noopener">كلمني على واتساب</a>';
    h += '</article>';
    return h;
  }

  function scHeader() {
    return '<header class="sc-top">' +
      '<a class="sc-brand" href="#/showcase"><img src="assets/mark.png" alt="">' +
      '<span><span class="sc-brand-name">اعرض شغلك</span><span class="sc-brand-sub">معرض شغل الناس</span></span></a>' +
      '<a class="sc-back" href="#/home">المتجر ←</a></header>';
  }
  function guestWa(g) {
    var n = String(g.phone || '').replace(/\D/g, '');
    if (n.indexOf('0') === 0) n = '2' + n;
    return n;
  }
  function scFeature(g) {
    var imgs = (g.images && g.images.length) ? g.images : [ph(g.name)];
    var ph2 = guestWa(g);
    return '<article class="sc-item"><a class="sc-item-media" href="' + workDetailHref(g.id) + '">' +
      imgs.slice(0, 3).map(function (src) {
        return '<img loading="lazy" src="' + esc(src) + '" alt="' + esc(g.name) + '">';
      }).join('') +
      '</a><div class="sc-item-body"><a class="sc-item-name" href="' + workDetailHref(g.id) + '">' + esc(g.name) +
      (g.created_at ? '<span class="sc-item-date">' + esc(fmtDate(g.created_at)) + '</span>' : '') + '</a>' +
      (g.caption ? '<div class="sc-item-cap">' + esc(g.caption) + '</div>' : '') +
      '<div class="sc-item-actions">' +
      '<a class="sc-item-more" href="' + workDetailHref(g.id) + '">شوف التفاصيل ←</a>' +
      (ph2 ? '<a class="sc-item-cta" href="https://wa.me/' + ph2 + '?text=' + encodeURIComponent('شفت شغلك في معرض مطبخ توتا وعايز أطلب') + '" target="_blank" rel="noopener">كلم صاحب الشغل على واتساب 💬</a>' : '') +
      '</div></div></article>';
  }
  function scTile(g) {
    var img = (g.images && g.images[0]) || ph(g.name);
    var extra = (g.images && g.images.length > 1) ? '<span class="sc-tile-more">+' + (g.images.length - 1) + ' صور</span>' : '';
    return '<a class="sc-tile" href="' + workDetailHref(g.id) + '"><div class="sc-tile-media">' +
      '<img loading="lazy" src="' + esc(img) + '" alt="' + esc(g.name) + '">' + extra + '</div>' +
      '<div class="sc-tile-body"><div class="sc-tile-name">' + esc(g.name) + '</div>' +
      (g.caption ? '<div class="sc-tile-cap">' + esc(g.caption) + '</div>' : '') + '</div></a>';
  }
  function demoBar() {
    return '<div class="sc-demo-bar"><span class="sc-demo-tag">عرض تجريبي</span>' +
      '<span class="sc-demo-txt">الأعمال اللي تحت وهمية للعرض بس — مش حقيقية ومش محفوظة في الموقع، والزوار مش بيشوفوها.</span>' +
      '<a class="sc-demo-link" href="#/showcase">المعرض الحقيقي</a></div>';
  }
  function viewShowcase(demo) {
    var h = scHeader();
    if (demo) h += demoBar();
    var all = workSource(demo);
    var latest = all.slice(0, 3);
    h += '<section class="sc-hero"><div class="sc-kicker">مساحة الضيوف</div>' +
      '<h1>شغل ناس زيك…<br>اعرضه هنا وخلي الكل يشوفه</h1>' +
      '<p>دي مساحة مستقلة جوه مطبخ توتا لكل اللي بيعملوا حلويات أو أكل بيتي. ارفع صور شغلك، احنا بنراجعها، وأول ما تنزل بتظهر هنا باسمك — وأي حد يعجبه شغلك يقدر يكلمك على واتساب.</p>' +
      '<div class="sc-actions"><button class="sc-btn-main" data-scroll="gwSubmit">ارفع شغلك دلوقتي</button>' +
      '<button class="sc-btn-ghost" data-scroll="scGallery">شوف شغل الناس</button></div></section>';

    h += '<section class="sc-section"><div class="sc-head"><h2>أحدث الإضافات</h2>' +
      '<span class="sc-count">' + latest.length + ' من ' + all.length + '</span></div>';
    h += latest.length
      ? '<div class="sc-latest">' + latest.map(scFeature).join('') + '</div>'
      : '<div class="sc-empty"><span class="big">🌿</span>لسه مفيش حد عرض شغله. أول عمل يتنشر هيظهر هنا بالتفصيل — وانت ممكن تكون أول واحد.</div>';
    h += '</section>';

    h += '<section class="sc-section" id="scGallery"><div class="sc-head"><h2>كل الأعمال</h2>' +
      '<span class="sc-count">' + all.length + ' عمل</span></div>';
    h += all.length
      ? '<div class="sc-grid">' + all.map(scTile).join('') + '</div>'
      : '<div class="sc-empty"><span class="big">🖼️</span>المعرض لسه فاضي. أول ما توافق على أعمال جديدة هتلاقيها كلها هنا.</div>';
    h += '</section>';

    h += '<section class="sc-section" id="gwSubmit"><div class="sc-head"><h2>ارفع شغلك</h2></div>' +
      '<form class="sc-form" id="gwForm">' +
      '<div class="field"><label>اسمك *</label><input name="name" maxlength="60" required placeholder="مثال: أم يوسف"></div>' +
      '<div class="field"><label>رقم واتساب</label><input name="phone" inputmode="tel" maxlength="20" placeholder="01xxxxxxxxx"></div>' +
      '<div class="field"><label>وصف قصير لشغلك</label><textarea name="caption" rows="3" maxlength="300" placeholder="بتعملي إيه؟ وحاجات تانية تحبي تقوليها"></textarea></div>' +
      '<div class="field"><label>صور شغلك (١ لـ ٣ صور)</label><input type="file" name="images" accept="image/*" multiple></div>' +
      '<button class="sc-submit" type="submit">ابعت شغلك للمراجعة</button><div id="gwMsg"></div>' +
      '<div class="sc-note">' + (demo
        ? 'ده عرض تجريبي — الفورم هنا للشكل بس ومش بيبعت حاجة.'
        : 'بنراجع كل طلب قبل النشر. اكتب اسمك ورقم واتساب صح عشان الناس تعرف تكلمك.') + '</div></form></section>';
    return h;
  }

  function viewWorkDetail(id) {
    var demo = String(id).indexOf('demo-') === 0;
    var all = workSource(demo);
    var g = all.filter(function (x) { return String(x.id) === String(id); })[0];
    var h = scHeader();
    if (demo) h += demoBar();
    h += '<a class="sc-detail-back" href="' + (demo ? '#/showcase/demo' : '#/showcase') + '">→ رجوع للمعرض</a>';
    if (!g) {
      h += '<section class="sc-section"><div class="sc-empty"><span class="big">🔍</span>' +
        'مش لاقيين العمل ده. يمكن صاحبه شاله أو لسه محتاج موافقة.</div></section>';
      return h;
    }
    var imgs = (g.images && g.images.length) ? g.images : [ph(g.name)];
    var ph2 = guestWa(g);
    h += '<article class="sc-detail">' +
      '<div class="sc-detail-hero"><img src="' + esc(imgs[0]) + '" alt="' + esc(g.name) + '"></div>' +
      (imgs.length > 1 ? '<div class="sc-detail-more">' + imgs.slice(1).map(function (src) {
        return '<img loading="lazy" src="' + esc(src) + '" alt="' + esc(g.name) + '">';
      }).join('') + '</div>' : '') +
      '<div class="sc-detail-body">' +
      '<div class="sc-detail-name">' + esc(g.name) +
      (g.created_at ? '<span class="sc-item-date">' + esc(fmtDate(g.created_at)) + '</span>' : '') + '</div>' +
      (g.caption ? '<p class="sc-detail-cap">' + esc(g.caption) + '</p>' : '') +
      (ph2 ? '<a class="sc-detail-cta" href="https://wa.me/' + ph2 + '?text=' + encodeURIComponent('شفت شغلك في معرض مطبخ توتا وعايز أطلب') + '" target="_blank" rel="noopener">كلم صاحب الشغل على واتساب 💬</a>' : '') +
      '<div class="sc-detail-note">العمل ده اتراجع واتنشر في مساحة الضيوف. الحجز والدفع بينك وبين صاحب الشغل.</div>' +
      '</div></article>';
    return h;
  }

  function cartDateBlock() {
    var minD = earliestPick(), maxD = new Date(minD.getTime() + 30 * 864e5);
    var minIso = isoDate(minD), maxIso = isoDate(maxD);
    var pickVal = (ui.pickDate && ui.pickDate >= minIso) ? ui.pickDate : '';
    return '<div class="opt-label">يوم الاستلام أو التسليم</div>' +
      '<input type="date" id="pickDate" class="date-input" min="' + minIso + '" max="' + maxIso + '" value="' + esc(pickVal) + '" aria-label="يوم الاستلام">' +
      '<div class="date-hint" id="pickHint" role="status">' + (pickVal
        ? '✅ ' + esc(fmtPick(pickVal))
        : 'أقرب ميعاد متاح: ' + esc(fmtPick(minIso)) + (leadHours() ? ' — بيحتاج ' + TotaShared.arNum(leadHours()) + ' ساعة تحضير' : '')) + '</div>';
  }
  function viewCart() {
    var items = cartItems();
    var h = header() + '<a class="back" href="#/home">→ الرئيسية</a>';
    h += '<section class="section"><div class="section-head"><h2 class="section-title"><span class="dot"></span>سلة الطلب</h2>' +
      '<span class="link-more">' + (items.length ? items.length + ' صنف' : 'فاضية') + '</span></div>';
    if (!items.length) {
      h += emptyBox('🛒', 'السلة فاضية. اختار اللي يعجبك من الأصناف وارجع هنا تبعت الطلب مرة واحدة.');
      h += '<div style="text-align:center;margin-top:12px"><a class="back" href="#/categories">→ اتفرج على الأصناف</a></div></section>';
      return h;
    }
    h += '<div class="cart-list">' + items.map(function (it, i) {
      return '<div class="cart-row' + (it.soldout ? ' sold' : '') + '">' +
        '<img src="' + esc(imgOf(it.p)) + '" alt="' + esc(it.p.name) + '">' +
        '<div class="cart-main"><div class="cart-name">' + esc(it.p.name) +
        (it.label ? ' <span class="cart-size">' + esc(it.label) + '</span>' : '') + '</div>' +
        (it.soldout
          ? '<div class="cart-sold">غير متوفر دلوقتي — شيله عشان تكمل</div>'
          : '<div class="cart-unit">' + money(it.unit) + ' للوحدة</div>') +
        '<div class="cart-qty"><button data-cq="-1" data-i="' + it.idx + '" aria-label="أقل">−</button>' +
        '<span>' + it.qty + '</span><button data-cq="1" data-i="' + it.idx + '" aria-label="أكتر">+</button>' +
        '<button class="cart-rm" data-crm="' + it.idx + '">حذف</button></div></div>' +
        '<div class="cart-line">' + money(it.unit * it.qty) + '</div></div>';
    }).join('') + '</div>';
    if (cartCode) {
      h += '<div class="cart-code">🎟️ كود <b dir="ltr">' + esc(cartCode.code) + '</b> — خصم ' + cartCode.percent + '%' +
        ' <button class="cart-rm" id="cartCodeRm">شيل الكود</button></div>';
    }
    h += '<div class="cart-total"><span>الإجمالي</span><b>' + money(cartTotal(items)) + '</b></div>';
    h += cartDateBlock();
    h += '<a class="btn btn-wa" id="cartSend" style="margin-top:14px" href="' + esc(cartHref()) + '">ابعت الطلب على واتساب</a>';
    h += '<div id="cartMsg" role="status" aria-live="polite"></div>';
    h += '<a class="back" href="#/categories" style="display:inline-block;margin-top:14px">→ كمّل تسوق</a></section>';
    return h;
  }

  /* ---------- طلب تصميم خاص ---------- */
  function customTitle() {
    return String(state.settings.custom_title || 'اطلب تصميمك').trim();
  }
  function customIntro() {
    return String(state.settings.custom_intro || 'عندك تصميم أو صورة عاجبتك وعايزها تتعمل؟ ارفع الصورة واكتب ملاحظاتك، وإحنا نبعتلك السعر على واتساب.').trim();
  }
  function viewCustom() {
    var h = header() + '<a class="back" href="#/home">→ الرئيسية</a>';
    h += '<section class="section"><div class="section-head"><h2 class="section-title"><span class="dot"></span>' + esc(customTitle()) + '</h2></div>';
    h += '<p class="cx-intro">' + esc(customIntro()) + '</p>';
    h += '<form class="cx-form" id="cxForm" novalidate>' +
      '<div class="field"><label for="cxName">اسمك</label><input id="cxName" name="name" maxlength="60" placeholder="مثال: منى"></div>' +
      '<div class="field"><label for="cxPhone">رقم واتساب</label><input id="cxPhone" name="phone" type="tel" inputmode="tel" maxlength="20" placeholder="01xxxxxxxxx" dir="ltr"></div>' +
      '<div class="field"><label>صورة التصميم</label>' +
        '<div class="cx-drop" id="cxDrop" role="button" tabindex="0" aria-label="ارفع صورة التصميم">' +
          '<input type="file" id="cxFile" accept="image/*" hidden>' +
          '<div class="cx-drop-in" id="cxDropIn"><span class="cx-big">🖼️</span><b>ارفع صورة التصميم</b><span class="cx-sub">صوّر التصميم بالموبايل أو اختار صورة من المعرض</span></div>' +
          '<img id="cxPreview" alt="الصورة المختارة" hidden>' +
          '<button type="button" class="cx-clear" id="cxClear" hidden aria-label="شيل الصورة">×</button>' +
        '</div>' +
        '<div class="cx-bar" id="cxBar" hidden><i id="cxBarFill"></i></div>' +
        '<div class="cx-up" id="cxUp" role="status" aria-live="polite"></div>' +
      '</div>' +
      '<div class="field"><label for="cxNotes">ملاحظات (اختياري)</label><textarea id="cxNotes" name="notes" rows="3" maxlength="600" placeholder="الحجم، المناسبة، الألوان، التاريخ اللي محتاجه…"></textarea></div>' +
      '<button class="btn btn-primary" type="submit" id="cxSubmit">ابعت الطلب</button>' +
      '<div class="cx-hint">مفيش دفع أونلاين — بنرد عليك على واتساب بالسعر والتفاصيل.</div>' +
      '<div id="cxMsg" class="cx-msg" role="status" aria-live="polite"></div>' +
      '</form></section>';
    return h;
  }
  function customDone(name) {
    var box = document.getElementById('cxForm');
    if (!box) return;
    var wa = waNum();
    var card = document.createElement('div');
    card.className = 'cx-ok';
    card.innerHTML = '<div class="cx-ok-ico">✅</div><h3>وصلنا طلبك</h3>' +
      '<p>هنبص على التصميم ونبعتلك السعر على واتساب في أقرب وقت. لو حابب تتابع، كلمنا على واتساب.</p>' +
      '<a class="btn btn-wa" href="https://wa.me/' + wa + '?text=' + encodeURIComponent('بعتلك طلب تصميم خاص' + (name ? ' باسم ' + name : '')) + '">تابع على واتساب</a>' +
      '<a class="back" href="#/home" style="display:inline-block;margin-top:12px">→ رجوع للرئيسية</a>';
    box.parentNode.replaceChild(card, box);
  }
  function compressImg(file, maxPx) {
    return new Promise(function (resolve) {
      if (!/^image\//.test(file.type) || /gif|svg/i.test(file.type)) { resolve(file); return; }
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        try {
          var scale = Math.min(1, maxPx / Math.max(img.width, img.height));
          var c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(img.width * scale));
          c.height = Math.max(1, Math.round(img.height * scale));
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          c.toBlob(function (blob) { URL.revokeObjectURL(url); resolve(blob || file); }, 'image/jpeg', 0.85);
        } catch (e) { URL.revokeObjectURL(url); resolve(file); }
      };
      img.onerror = function () { URL.revokeObjectURL(url); resolve(file); };
      img.src = url;
    });
  }
  /* رفع صورة التصميم بنسبة تقدم — بيشتغل حتى على نت ضعيف */
  function uploadDesignImage(file, onProgress) {
    return compressImg(file, 1400).then(function (body) {
      var path = 'guest/design/' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.jpg';
      var endpoint = cfg.SUPABASE_URL + '/storage/v1/object/media/' + path;
      return new Promise(function (resolve, reject) {
        var x = new XMLHttpRequest();
        x.open('POST', endpoint, true);
        x.setRequestHeader('apikey', cfg.SUPABASE_ANON_KEY);
        x.setRequestHeader('Authorization', 'Bearer ' + cfg.SUPABASE_ANON_KEY);
        x.setRequestHeader('Content-Type', 'image/jpeg');
        x.setRequestHeader('x-upsert', 'false');
        if (x.upload) x.upload.onprogress = function (e) {
          if (e.lengthComputable && onProgress) onProgress(Math.max(1, Math.round(e.loaded / e.total * 100)));
        };
        x.onload = function () {
          if (x.status >= 200 && x.status < 300) resolve(cfg.SUPABASE_URL + '/storage/v1/object/public/media/' + path);
          else reject(new Error('upload ' + x.status));
        };
        x.onerror = function () { reject(new Error('network')); };
        x.send(body);
      });
    });
  }
  function bindCustom() {
    var form = document.getElementById('cxForm');
    if (!form) return;
    var drop = document.getElementById('cxDrop');
    var fileIn = document.getElementById('cxFile');
    var preview = document.getElementById('cxPreview');
    var dropIn = document.getElementById('cxDropIn');
    var clearBtn = document.getElementById('cxClear');
    var bar = document.getElementById('cxBar');
    var fill = document.getElementById('cxBarFill');
    var upMsg = document.getElementById('cxUp');
    var msg = document.getElementById('cxMsg');
    var submit = document.getElementById('cxSubmit');
    var picked = null;
    function pick(f) {
      if (!f) return;
      if (!/^image\//.test(f.type)) { upMsg.textContent = 'الملف لازم يكون صورة.'; return; }
      if (f.size > 12 * 1024 * 1024) { upMsg.textContent = 'الصورة كبيرة جدًا — اختار صورة أصغر.'; return; }
      picked = f;
      upMsg.textContent = '';
      preview.src = URL.createObjectURL(f);
      preview.hidden = false;
      dropIn.hidden = true;
      clearBtn.hidden = false;
    }
    drop.addEventListener('click', function (e) {
      if (e.target === clearBtn) return;
      fileIn.click();
    });
    drop.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileIn.click(); }
    });
    fileIn.addEventListener('change', function () { pick(this.files && this.files[0]); });
    clearBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      picked = null; fileIn.value = '';
      preview.hidden = true; preview.removeAttribute('src');
      dropIn.hidden = false; clearBtn.hidden = true; upMsg.textContent = '';
    });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (submit.disabled) return;
      var name = (document.getElementById('cxName').value || '').trim();
      var phone = (document.getElementById('cxPhone').value || '').trim();
      var notes = (document.getElementById('cxNotes').value || '').trim();
      if (name.length < 2) { msg.className = 'cx-msg err'; msg.textContent = 'اكتب اسمك الأول.'; return; }
      if (phone.replace(/\D/g, '').length < 8) { msg.className = 'cx-msg err'; msg.textContent = 'اكتب رقم واتساب صح.'; return; }
      if (!picked) { msg.className = 'cx-msg err'; msg.textContent = 'ارفع صورة التصميم الأول.'; return; }
      submit.disabled = true;
      submit.textContent = 'بنرفع الصورة…';
      msg.className = 'cx-msg'; msg.textContent = '';
      bar.hidden = false; fill.style.width = '0%';
      uploadDesignImage(picked, function (pct) {
        fill.style.width = pct + '%';
        upMsg.textContent = 'بيتم الرفع… ' + TotaShared.arNum(pct) + '٪';
      }).then(function (imageUrl) {
        submit.textContent = 'بنبعت الطلب…';
        return fetch(cfg.SUPABASE_URL + '/rest/v1/design_requests', {
          method: 'POST',
          headers: {
            apikey: cfg.SUPABASE_ANON_KEY,
            Authorization: 'Bearer ' + cfg.SUPABASE_ANON_KEY,
            'Content-Type': 'application/json',
            Prefer: 'return=minimal'
          },
          body: JSON.stringify({ name: name, phone: phone, notes: notes || null, image_url: imageUrl })
        }).then(function (res) {
          if (!res.ok) throw new Error('insert ' + res.status);
          customDone(name);
        });
      }).catch(function () {
        submit.disabled = false;
        submit.textContent = 'ابعت الطلب';
        bar.hidden = true; fill.style.width = '0%';
        upMsg.textContent = '';
        msg.className = 'cx-msg err';
        msg.textContent = 'مش عارفين نرفع الصورة دلوقتي — اتأكد من النت وجرب تاني.';
      });
    });
  }

  function viewWorks() {
    var h = header();
    h += '<section class="section"><div class="section-head"><h2 class="section-title"><span class="dot"></span>آخر أعمالي</h2></div>' +
      '<p style="font-size:13.5px;color:#8C6A79;line-height:1.9;margin-bottom:14px">صور من شغل مطبخ توتا — عشان تشوف الشكل قبل ما تطلب.</p>';
    h += state.works.length ? '<div class="works-grid">' + state.works.map(function (w) {
      return '<div class="work-item"><img loading="lazy" src="' + esc(w.image) + '" alt="' + esc(w.caption || '') + '">' +
        (w.caption ? '<div class="work-cap">' + esc(w.caption) + '</div>' : '') + '</div>';
    }).join('') + '</div>' : emptyBox('📸', 'لسه مفيش صور. أول ما ترفعها من لوحة التحكم هتظهر هنا.');
    h += '</section>';
    return h;
  }

  /* ---------- behaviour ---------- */
  function currentRoute() {
    var raw = (location.hash || '#/home').replace(/^#\/?/, '');
    var parts = raw.split('/');
    var path = parts[0] || 'home';
    var id = parts[1] || '';
    var sub = parts[2] || '';
    /* العرض التجريبي بيشتغل على المسار #/showcase/demo أو ?demo=1#/showcase */
    if (path === 'showcase' && (id === '' || id === 'demo') && /[?&]demo=1/.test(location.search)) id = 'demo';
    return { path: path, id: id, sub: sub };
  }
  function isDemoRoute(r) { return r.path === 'showcase' && r.id === 'demo'; }
  /* مصدر الأعمال: بيانات العرض التجريبي أو الأعمال الحقيقية المنشورة */
  function workSource(demo) {
    if (demo) return (window.TOTA_DEMO && window.TOTA_DEMO.works) || [];
    return state.guests || [];
  }
  function workDetailHref(id) { return '#/showcase/w/' + encodeURIComponent(String(id)); }

  /* شاشة الخطأ: بدل ما الصفحة تفضل معلّقة، بنقول إيه اللي حصل وندي زرار «حاول تاني» */
  function viewError() {
    return '<div class="err-wrap">' +
      '<img src="assets/logo.png" alt="مطبخ توتا" class="boot-logo">' +
      '<h2 class="err-title">المنيو مش راضي يفتح</h2>' +
      '<p class="err-msg">' + esc(state.error || 'حصلت مشكلة في التحميل') + '</p>' +
      '<button type="button" class="btn-primary err-retry" id="errRetry">حاول تاني</button>' +
      '<a class="err-wa" href="https://wa.me/' + esc(cfg.WHATSAPP || '') + '">أو اطلب على واتساب</a>' +
      '</div>';
  }

  function render() {
    var r = currentRoute();
    var html = '';
    if (!state.ready) {
      html = '<div class="boot-skel">' +
        '<div class="skel skel-line"></div>' +
        '<div class="skel skel-hero"></div>' +
        '<div class="skel-grid">' +
        '<div class="skel"></div><div class="skel"></div><div class="skel"></div><div class="skel"></div>' +
        '</div>' +
        '<div class="skel-note">بنجهز المنيو…</div></div>';
    } else if (state.error && !state.products.length) html = viewError();
    else if (r.path === 'category') html = viewCategory(r.id);
    else if (r.path === 'product') html = viewProduct(r.id);
    else if (r.path === 'categories') html = viewCategories();
    else if (r.path === 'recipes') html = viewRecipes();
    else if (r.path === 'recipe') html = viewRecipe(r.id);
    else if (r.path === 'works') html = viewWorks();
    else if (r.path === 'about') html = viewAbout();
    else if (r.path === 'showcase') html = (r.id === 'w') ? viewWorkDetail(r.sub) : viewShowcase(r.id === 'demo');
    else if (r.path === 'cart') html = viewCart();
    else if (r.path === 'custom') html = viewCustom();
    else html = viewHome();

    app.innerHTML = html;
    TotaShared.enhanceDates(app);
    tuneWaTargets();
    showPwaBar();
    syncCartBadge();
    document.body.classList.toggle('theme-showcase', r.path === 'showcase');
    var nav = { home: 'home', categories: 'categories', category: 'categories', product: 'categories', works: 'works', recipes: 'recipes', recipe: 'recipes', about: 'home', showcase: 'showcase', cart: 'categories', custom: 'home' }[r.path] || 'home';
    Array.prototype.forEach.call(document.querySelectorAll('.bottomnav a'), function (a) {
      var on = a.getAttribute('data-nav') === nav;
      a.classList.toggle('on', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    revealInit();
    document.title = ({ home: 'مطبخ توتا | حلويات بيتي ووصفات مصرية', recipes: 'وصفات مصرية | مطبخ توتا', works: 'آخر أعمالي | مطبخ توتا', categories: 'الأصناف | مطبخ توتا', showcase: 'اعرض شغلك | مطبخ توتا', cart: 'سلة الطلب | مطبخ توتا', custom: 'اطلب تصميمك | مطبخ توتا' })[r.path] || 'مطبخ توتا';
    if (r.path === 'showcase' && r.id === 'w') document.title = 'شغل في معرض مطبخ توتا | مطبخ توتا';
    bind(r);
    if (r.path === 'custom') bindCustom();
    if (state.ready && state.error && !state.products.length) {
      var rb = document.getElementById('errRetry');
      if (rb) rb.addEventListener('click', function () {
        rb.disabled = true; rb.textContent = 'بنحاول تاني…';
        state.error = null; state.ready = false;
        render();
        loadAll().then(function () { render(); });
      });
    }
  }

  /* long-press on the store logo opens the admin login (same tab) */
  (function () {
    var HOLD = 900, touchTimer = null, mouseTimer = null, sx = 0, sy = 0, fired = false;
    function brandOf(t) { return t && t.closest ? t.closest('.brand') : null; }
    function unhint() {
      var b = document.querySelector('.brand');
      if (b) b.classList.remove('holding');
    }
    function cancel() {
      if (touchTimer) { clearTimeout(touchTimer); touchTimer = null; }
      if (mouseTimer) { clearTimeout(mouseTimer); mouseTimer = null; }
      unhint();
    }
    function go() {
      fired = true;
      cancel();
      location.href = 'admin.html';
    }
    document.addEventListener('touchstart', function (e) {
      var b = brandOf(e.target);
      if (!b || !e.touches || !e.touches.length) return;
      sx = e.touches[0].clientX; sy = e.touches[0].clientY; fired = false;
      b.classList.add('holding');
      touchTimer = setTimeout(go, HOLD);
    }, { passive: true });
    document.addEventListener('touchmove', function (e) {
      if (!touchTimer || !e.touches || !e.touches.length) return;
      if (Math.abs(e.touches[0].clientX - sx) > 12 || Math.abs(e.touches[0].clientY - sy) > 12) cancel();
    }, { passive: true });
    document.addEventListener('touchend', function () { cancel(); });
    document.addEventListener('touchcancel', cancel);
    document.addEventListener('contextmenu', function (e) {
      if (brandOf(e.target)) e.preventDefault();
    });
    document.addEventListener('mousedown', function (e) {
      var b = brandOf(e.target);
      if (!b) return;
      sx = e.clientX; sy = e.clientY;
      b.classList.add('holding');
      mouseTimer = setTimeout(go, HOLD);
    });
    document.addEventListener('mousemove', function (e) {
      if (!mouseTimer) return;
      if (Math.abs(e.clientX - sx) > 12 || Math.abs(e.clientY - sy) > 12) cancel();
    });
    document.addEventListener('mouseup', cancel);
  })();

  function jumpTo(id) {
    var el = document.getElementById(id);
    if (!el) return;
    var y = el.getBoundingClientRect().top + (window.pageYOffset || document.documentElement.scrollTop) - 8;
    try { window.scrollTo({ top: y, behavior: 'smooth' }); } catch (e) { window.scrollTo(0, y); }
    setTimeout(function () {
      if (Math.abs((window.pageYOffset || 0) - y) > 40) window.scrollTo(0, y);
    }, 420);
    var f = el.querySelector('input:not([type=hidden]),textarea,select');
    if (f) setTimeout(function () { try { f.focus({ preventScroll: true }); } catch (e) { f.focus(); } }, 480);
  }
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('[data-scroll]') : null;
    if (!b) return;
    e.preventDefault();
    jumpTo(b.getAttribute('data-scroll'));
  }, true);

  function bind(r) {
    var q = document.getElementById('q');
    if (q) {
      q.addEventListener('input', function () {
        state.search = this.value;
        var box = document.querySelector('#app');
        var scrollY = window.scrollY;
        render();
        window.scrollTo(0, scrollY);
        var nq = document.getElementById('q');
        if (nq) { nq.focus(); nq.setSelectionRange(nq.value.length, nq.value.length); }
        logSearch(state.search.trim(), document.querySelectorAll('#app .card').length);
      });
    }
    if (r.path === 'showcase') {
      var gw = document.getElementById('gwForm');
      if (gw) gw.addEventListener('submit', function (e) {
        e.preventDefault();
        var msg = document.getElementById('gwMsg');
        if (isDemoRoute(r)) { msg.innerHTML = '<div class="notice">ده عرض تجريبي — الفورم هنا للشكل بس ومش بيبعت حاجة.</div>'; return; }
        var name = (gw.name.value || '').trim();
        if (name.length < 2) { msg.innerHTML = '<div class="notice err">اكتب اسمك.</div>'; return; }
        var files = Array.prototype.slice.call(gw.images.files || []).slice(0, 3);
        if (!files.length) { msg.innerHTML = '<div class="notice err">اختار صورة واحدة على الأقل.</div>'; return; }
        var bad = files.filter(function (f) { return !/^image\//.test(f.type) || f.size > 5 * 1024 * 1024; });
        if (bad.length) { msg.innerHTML = '<div class="notice err">كل صورة لازم تكون صورة (JPG/PNG) وحجمها أقل من 5 ميجا.</div>'; return; }
        var sendBtn = gw.querySelector('button[type=submit]');
        if (sendBtn) sendBtn.disabled = true;
        msg.innerHTML = '<div class="notice">بنرفع الصور…</div>';
        var urls = [];
        var chain = Promise.resolve();
        files.forEach(function (f) {
          chain = chain.then(function () {
            var ext = (f.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '');
            var path = 'guest/' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.' + ext;
            return shrinkImage(f, 1600).then(function (body) {
              return sb.storage.from('media').upload(path, body, { contentType: body.type || f.type, cacheControl: '31536000' });
            }).then(function (res) {
              if (res.error) throw res.error;
              urls.push(sb.storage.from('media').getPublicUrl(path).data.publicUrl);
            });
          });
        });
        chain.then(function () {
          return sb.from('guest_works').insert({
            name: name,
            phone: (gw.phone.value || '').trim(),
            caption: (gw.caption.value || '').trim(),
            images: urls,
            status: 'pending'
          });
        }).then(function (res) {
          if (sendBtn) sendBtn.disabled = false;
          if (res && res.error) { msg.innerHTML = '<div class="notice err">معلش، مابعتش. جرّب تاني.</div>'; return; }
          gw.reset();
          msg.innerHTML = '<div class="notice ok">وصلنا شغلك 🙏 هنراجعه وأول ما نوافق هيظهر في المتجر.</div>';
        }).catch(function () {
          if (sendBtn) sendBtn.disabled = false;
          msg.innerHTML = '<div class="notice err">معلش، مابعتناش. جرّب تاني.</div>';
        });
      });
      return;
    }
    if (r.path === 'recipe') {
      Array.prototype.forEach.call(document.querySelectorAll('[data-serv]'), function (b) {
        b.addEventListener('click', function () {
          var y = window.scrollY;
          ui.servings = Math.max(1, Math.min(50, ui.servings + Number(this.getAttribute('data-serv'))));
          render();
          window.scrollTo(0, y);
        });
      });
      return;
    }
    if (r.path === 'cart') {
      bindDatePicker();
      Array.prototype.forEach.call(document.querySelectorAll('[data-cq]'), function (b) {
        b.addEventListener('click', function () {
          var i = Number(this.getAttribute('data-i'));
          var it = cart[i];
          if (!it) return;
          it.qty = Math.max(1, Math.min(99, (Number(it.qty) || 1) + Number(this.getAttribute('data-cq'))));
          saveCart();
          render();
        });
      });
      Array.prototype.forEach.call(document.querySelectorAll('[data-crm]'), function (b) {
        b.addEventListener('click', function () {
          cart.splice(Number(this.getAttribute('data-crm')), 1);
          saveCart();
          render();
        });
      });
      var sendBtn = document.getElementById('cartSend');
      if (sendBtn) sendBtn.addEventListener('click', function (e) {
        var items = cartItems();
        if (!items.length || items.some(function (i) { return i.soldout; }) || !ui.pickDate) { e.preventDefault(); sendCart(); return; }
        if (cartCode) sb.rpc('use_code', { p_code: cartCode.code }).then(function () {}, function () {});
        if (this.tagName === 'BUTTON') { e.preventDefault(); sendCart(); }
      });
      var codeRm = document.getElementById('cartCodeRm');
      if (codeRm) codeRm.addEventListener('click', function () { saveCartCode(null); render(); });
      return;
    }
    if (r.path !== 'product') return;
    var p = state.products.filter(function (x) { return x.id === r.id; })[0];
    if (!p) return;
    logProductView(p.id);

    Array.prototype.forEach.call(document.querySelectorAll('[data-thumb]'), function (t) {
      t.addEventListener('click', function () {
        ui.gal = Number(this.getAttribute('data-thumb'));
        refreshProduct(p);
      });
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-gal]'), function (b) {
      b.addEventListener('click', function () {
        var imgs = (p.images && p.images.length) ? p.images : [ph(p.name)];
        ui.gal = (ui.gal + Number(this.getAttribute('data-gal')) + imgs.length) % imgs.length;
        refreshProduct(p);
      });
    });
    /* سوايب بالصباع على الموبايل */
    var galMain = document.querySelector('.gallery-main');
    var galImgs = (p.images && p.images.length) ? p.images : [];
    if (galMain && galImgs.length > 1) {
      var gx = 0, gy = 0, swiping = false;
      galMain.addEventListener('touchstart', function (e) {
        if (!e.touches || !e.touches.length) return;
        gx = e.touches[0].clientX; gy = e.touches[0].clientY; swiping = false;
      }, { passive: true });
      galMain.addEventListener('touchmove', function (e) {
        if (!e.touches || !e.touches.length || !gx) return;
        var dx = e.touches[0].clientX - gx, dy = e.touches[0].clientY - gy;
        if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy)) swiping = true;
      }, { passive: true });
      galMain.addEventListener('touchend', function (e) {
        if (!swiping) { gx = 0; return; }
        var t = (e.changedTouches && e.changedTouches[0]) ? e.changedTouches[0].clientX : gx;
        var dx = t - gx;
        gx = 0; swiping = false;
        if (Math.abs(dx) < 40) return;
        ui.gal = (ui.gal + (dx < 0 ? 1 : -1) + galImgs.length) % galImgs.length;
        refreshProduct(p);
      }, { passive: true });
    }
    Array.prototype.forEach.call(document.querySelectorAll('[data-size]'), function (b) {
      b.addEventListener('click', function () { ui.size = Number(this.getAttribute('data-size')); refreshProduct(p); });
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-qty]'), function (b) {
      b.addEventListener('click', function () {
        ui.qty = Math.max(1, Math.min(99, ui.qty + Number(this.getAttribute('data-qty'))));
        refreshProduct(p);
      });
    });
    var calcInput = document.getElementById('calcPeople');
    if (calcInput) {
      calcInput.addEventListener('input', function () {
        var out = document.getElementById('calcOut');
        if (out) out.textContent = calcLine(this.value, p);
      });
      var calcUse = document.getElementById('calcUse');
      if (calcUse) calcUse.addEventListener('click', function () {
        var q2 = calcQty(calcInput.value, p);
        ui.qty = q2;
        refreshProduct(p);
        var msg = document.getElementById('addCartMsg');
        if (msg) msg.innerHTML = '<div class="notice ok">الكمية بقت ' + TotaShared.arNum(q2) + ' — تقدر تضيفها للسلة.</div>';
      });
    }
    bindDatePicker();
    var addCartBtn = document.getElementById('addCartBtn');
    if (addCartBtn) addCartBtn.addEventListener('click', function () {
      var msg = document.getElementById('addCartMsg');
      var txt = addToCart(p);
      if (msg) msg.innerHTML = '<div class="notice ok">' + txt + ' <a href="#/cart" style="font-weight:800;text-decoration:underline">شوف السلة</a></div>';
    });
    var codeBtn = document.getElementById('codeBtn');
    if (codeBtn) codeBtn.addEventListener('click', function () {
      var v = (document.getElementById('codeInput').value || '').trim();
      var msg = document.getElementById('codeMsg');
      if (!v) { msg.textContent = 'اكتب الكود الأول'; return; }
      msg.textContent = 'بنتأكد من الكود…';
      sb.rpc('check_code', { p_code: v }).then(function (res) {
        var row = (res.data && res.data[0]) || null;
        if (res.error || !row) { msg.textContent = 'مش عارفين نتأكد من الكود دلوقتي'; return; }
        if (!row.ok) {
          msg.textContent = '❌ ' + (row.reason || 'الكود مش شغال') + (ui.codePercent ? ' — كود ' + ui.code + ' لسه شغال' : '');
          return;
        }
        ui.code = row.code; ui.codePercent = row.percent;
        saveCartCode({ code: row.code, percent: row.percent });
        refreshProduct(p);
        msg.textContent = '✅ كود ' + row.code + ' — خصم إضافي ' + row.percent + '%';
      });
    });

    var orderBtn = document.getElementById('orderBtn');
    if (orderBtn) orderBtn.addEventListener('click', function (e) {
      if (stockOf(p) === 0) { e.preventDefault(); return; }
      if (!ui.pickDate) { e.preventDefault(); needDate(); return; }
      if (ui.codePercent && ui.code) sb.rpc('use_code', { p_code: ui.code }).then(function () {}, function () {});
      if (this.tagName === 'BUTTON') { e.preventDefault(); openWhatsApp(orderTextFor(p)); }
    });
    var shareBtn = document.getElementById('shareBtn');
    if (shareBtn) shareBtn.addEventListener('click', function () { shareProduct(p); });
    var cardBtn = document.getElementById('cardBtn');
    if (cardBtn) cardBtn.addEventListener('click', function () { cardBtn.disabled = true; cardBtn.textContent = 'بنعمل الكارت…'; shareCard(p).then(function () { cardBtn.disabled = false; cardBtn.textContent = 'اعمل كارت وشاركه 🖼️'; }); });

    loadReviews(p.id);
    var form = document.getElementById('rvForm');
    if (form) {
      var pick = document.getElementById('starPick');
      if (pick) {
        Array.prototype.forEach.call(pick.querySelectorAll('button'), function (b) {
          b.addEventListener('click', function () {
            var n = Number(this.getAttribute('data-star'));
            form.rating.value = n;
            Array.prototype.forEach.call(pick.querySelectorAll('button'), function (x) {
              x.classList.toggle('on', Number(x.getAttribute('data-star')) <= n);
            });
          });
        });
        Array.prototype.forEach.call(pick.querySelectorAll('button'), function (x) { x.classList.add('on'); });
      }
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var msg = document.getElementById('rvMsg');
        var data = {
          product_id: p.id,
          name: (form.name.value || '').trim().slice(0, 60),
          rating: Number(form.rating.value) || 5,
          comment: (form.comment.value || '').trim().slice(0, 400),
          is_approved: false
        };
        if (!data.name) { msg.innerHTML = '<div class="notice err">اكتب اسمك الأول.</div>'; return; }
        var rvBtn = form.querySelector('button[type=submit]');
        if (rvBtn) rvBtn.disabled = true;
        msg.innerHTML = '<div class="notice">بنرسل…</div>';
        sb.from('reviews').insert(data).then(function (res) {
          if (rvBtn) rvBtn.disabled = false;
          if (res.error) {
            msg.innerHTML = '<div class="notice err">معلش، التقييم مابعتش. جرّب تاني.</div>';
            return;
          }
          form.reset();
          msg.innerHTML = '<div class="notice ok">شكرًا! تقييمك هيظهر بعد المراجعة 🙏</div>';
        });
      });
    }
  }

  function loadReviews(productId) {
    var box = document.getElementById('reviewsList');
    if (!box) return;
    sb.from('reviews').select('*').eq('product_id', productId).eq('is_approved', true).order('created_at', { ascending: false }).then(function (res) {
      if (!box.isConnected) return;
      if (res.error) { box.innerHTML = '<div class="empty">التقييمات مش متاحة دلوقتي.</div>'; return; }
      var list = res.data || [];
      if (!list.length) { box.innerHTML = '<div class="empty"><span class="big">⭐</span>لسه مفيش تقييمات للصنف ده. كن أول واحد يقيّمه.</div>'; return; }
      box.innerHTML = list.map(function (rv) {
        return '<div class="review"><div class="review-head"><span>' + esc(rv.name) + '</span>' + stars(Number(rv.rating) || 5) + '</div>' +
          (rv.comment ? '<div class="review-body">' + esc(rv.comment) + '</div>' : '') +
          (rv.image_url ? '<a class="review-shot" href="' + esc(rv.image_url) + '" target="_blank" rel="noopener" title="افتح الصورة بالحجم الكامل"><img src="' + esc(rv.image_url) + '" alt="صورة من المحادثة" loading="lazy"></a>' : '') +
          '<div class="review-date">' + esc(fmtDate(rv.created_at)) + '</div></div>';
      }).join('');
    });
  }


  function productUrl(p) {
    return (cfg.SITE_URL || location.origin + location.pathname) + '#/product/' + p.id;
  }
  /* ---------- كارت مشاركة بصورة ---------- */
  function loadImg(src) {
    return new Promise(function (resolve, reject) {
      var im = new Image();
      im.crossOrigin = 'anonymous';
      im.onload = function () { resolve(im); };
      im.onerror = reject;
      im.src = src;
    });
  }
  /* ---------- كارت مشاركة بصورة ---------- */
  function cardRoundRect(x, X, Y, w, h, r) {
    x.beginPath();
    if (x.roundRect) { x.roundRect(X, Y, w, h, r); return; }
    x.moveTo(X + r, Y);
    x.arcTo(X + w, Y, X + w, Y + h, r);
    x.arcTo(X + w, Y + h, X, Y + h, r);
    x.arcTo(X, Y + h, X, Y, r);
    x.arcTo(X, Y, X + w, Y, r);
    x.closePath();
  }
  function cardDots(x, X, Y, w, h, r, color, alpha, gap, rad) {
    x.save();
    cardRoundRect(x, X, Y, w, h, r);
    x.clip();
    x.globalAlpha = alpha;
    x.fillStyle = color;
    for (var yy = Y + 14, row = 0; yy < Y + h + 14; yy += gap, row++) {
      for (var xx = X + (row % 2 ? gap / 2 : 8); xx < X + w + 14; xx += gap) {
        x.beginPath();
        x.arc(xx, yy, rad, 0, Math.PI * 2);
        x.fill();
      }
    }
    x.restore();
  }
  function cardWrap(x, text, maxW, font) {
    x.font = font;
    var words = String(text == null ? '' : text).split(/\s+/).filter(Boolean);
    var lines = [], cur = '';
    words.forEach(function (wd) {
      var t = cur ? cur + ' ' + wd : wd;
      if (x.measureText(t).width <= maxW || !cur) { cur = t; return; }
      lines.push(cur);
      cur = wd;
    });
    if (cur) lines.push(cur);
    return lines.length ? lines : [''];
  }
  function cardEllipsis(x, text, maxW, font) {
    x.font = font;
    var t = String(text || '');
    if (x.measureText(t).width <= maxW) return t;
    while (t.length > 1 && x.measureText(t + '…').width > maxW) t = t.slice(0, -1);
    return t + '…';
  }
  function buildShareCard(p) {
    var W = 1080, H = 1350;
    var cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    var x = cv.getContext('2d');
    var d = discountOf(p);
    var price = d ? d.now : Number(p.price) || 0;
    var imgs = (p.images && p.images.length) ? p.images : [];
    var BURG = '#8B0F3D', INK = '#3D0A20', MUTED = '#8C6A79', HOT = '#B5164E';
    var F = 'Cairo, "Segoe UI", Arial, sans-serif';

    var jobs = [
      loadImg('assets/mark.png').catch(function () { return null; }),
      loadImg('assets/logo.png').catch(function () { return null; })
    ];
    if (imgs.length) jobs.push(loadImg(absUrl(imgs[0])).catch(function () { return null; }));

    return Promise.all(jobs).then(function (loaded) {
      var mark = loaded[0], logo = loaded[1], photo = loaded[2] || null;
      var fonts = (document.fonts && document.fonts.load) ? Promise.all([
        document.fonts.load('800 66px Cairo', 'مطبخ توتا'),
        document.fonts.load('900 96px Cairo', '٠١٢٣٤٥٦٧٨٩'),
        document.fonts.load('600 28px Cairo', 'مطبخ توتا')
      ]).catch(function () { }) : Promise.resolve();
      return fonts.then(function () { return { mark: mark, logo: logo, photo: photo }; });
    }).then(function (L) {
      var mark = L.mark, logo = L.logo, photo = L.photo;

      /* الخلفية: تدرّج كريمي + بقع وردية + نقش نقط */
      var bg = x.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#FFFBFD');
      bg.addColorStop(0.55, '#FDF1F7');
      bg.addColorStop(1, '#FBE6F0');
      x.fillStyle = bg;
      x.fillRect(0, 0, W, H);
      var blob1 = x.createRadialGradient(W, 0, 0, W, 0, 640);
      blob1.addColorStop(0, 'rgba(251,217,232,.9)');
      blob1.addColorStop(1, 'rgba(251,217,232,0)');
      x.fillStyle = blob1;
      x.fillRect(0, 0, W, 720);
      var blob2 = x.createRadialGradient(0, H, 0, 0, H, 600);
      blob2.addColorStop(0, 'rgba(250,214,230,.9)');
      blob2.addColorStop(1, 'rgba(250,214,230,0)');
      x.fillStyle = blob2;
      x.fillRect(0, H - 680, W, 680);
      x.save();
      x.globalAlpha = 0.30;
      x.fillStyle = '#F3C4D9';
      for (var yy = 0, row = 0; yy < H + 52; yy += 52, row++) {
        for (var xx = (row % 2 ? 26 : 0); xx < W + 52; xx += 52) {
          x.beginPath();
          x.arc(xx, yy, 3.0, 0, Math.PI * 2);
          x.fill();
        }
      }
      x.restore();

      /* الترويسة: اللوجو + اسم المحل */
      var lr = 56, lcx = W - 70 - lr, lcy = 108;
      x.save();
      x.beginPath();
      x.arc(lcx, lcy, lr + 7, 0, Math.PI * 2);
      x.fillStyle = '#fff';
      x.fill();
      x.beginPath();
      x.arc(lcx, lcy, lr, 0, Math.PI * 2);
      x.clip();
      if (mark) x.drawImage(mark, lcx - lr, lcy - lr, lr * 2, lr * 2);
      else { x.fillStyle = BURG; x.fillRect(lcx - lr, lcy - lr, lr * 2, lr * 2); }
      x.restore();
      x.direction = 'rtl';
      x.textAlign = 'right';
      var headX = lcx - lr - 24;
      x.fillStyle = BURG;
      x.font = '800 46px ' + F;
      x.fillText('مطبخ توتا', headX, 96);
      x.fillStyle = MUTED;
      x.font = '600 26px ' + F;
      x.fillText('حلويات بيتي ووصفات مصرية', headX, 142);

      /* مكان صورة الصنف */
      var FX = 70, FY = 196, FW = W - 140, FH = 596;
      x.save();
      x.shadowColor = 'rgba(139,15,61,.20)';
      x.shadowBlur = 42;
      x.shadowOffsetY = 16;
      x.fillStyle = '#fff';
      cardRoundRect(x, FX, FY, FW, FH, 40);
      x.fill();
      x.restore();
      var ix = FX + 14, iy = FY + 14, iw = FW - 28, ih = FH - 28, ir = 28;
      x.save();
      cardRoundRect(x, ix, iy, iw, ih, ir);
      x.clip();
      if (photo) {
        var sc = Math.max(iw / photo.width, ih / photo.height);
        var dw = photo.width * sc, dh = photo.height * sc;
        x.drawImage(photo, ix + (iw - dw) / 2, iy + (ih - dh) / 2, dw, dh);
      } else {
        var pg = x.createLinearGradient(ix, iy, ix, iy + ih);
        pg.addColorStop(0, '#FBE0EC');
        pg.addColorStop(1, '#FFF7FA');
        x.fillStyle = pg;
        x.fillRect(ix, iy, iw, ih);
        cardDots(x, ix, iy, iw, ih, 0, '#EFB4CE', 0.42, 52, 4.6);
        var wm = logo || mark;
        var wcx = ix + iw / 2, wcy = iy + ih / 2 - 30, ws = 250, wr = ws / 2 + 12;
        if (wm) {
          x.save();
          x.beginPath();
          x.arc(wcx, wcy, wr, 0, Math.PI * 2);
          x.fillStyle = '#fff';
          x.fill();
          x.beginPath();
          x.arc(wcx, wcy, ws / 2, 0, Math.PI * 2);
          x.clip();
          x.drawImage(wm, wcx - ws / 2, wcy - ws / 2, ws, ws);
          x.restore();
        }
        x.direction = 'rtl';
        x.textAlign = 'center';
        x.fillStyle = '#A9748C';
        x.font = '700 32px ' + F;
        x.fillText('حلويات بيتي على ذوقك', wcx, wcy + wr + 58);
      }
      x.restore();

      /* بطاقة الاسم والسعر */
      var CY = 826, CH = 300, padX = 46;
      x.save();
      x.shadowColor = 'rgba(139,15,61,.14)';
      x.shadowBlur = 34;
      x.shadowOffsetY = 12;
      x.fillStyle = '#fff';
      cardRoundRect(x, FX, CY, FW, CH, 36);
      x.fill();
      x.restore();
      var rightX = W - 70 - padX, leftX = 70 + padX;
      var nameFont = '800 66px ' + F;
      var nameLines = cardWrap(x, p.name, FW - padX * 2, nameFont).slice(0, 2);
      nameLines[nameLines.length - 1] = cardEllipsis(x, nameLines[nameLines.length - 1], FW - padX * 2, nameFont);
      x.direction = 'rtl';
      x.textAlign = 'right';
      x.fillStyle = INK;
      x.font = nameFont;
      var nameY = nameLines.length > 1 ? CY + 88 : CY + 112;
      nameLines.forEach(function (ln, i) { x.fillText(ln, rightX, nameY + i * 74); });

      if (d) {
        x.save();
        x.fillStyle = BURG;
        cardRoundRect(x, leftX, CY + 42, 190, 58, 29);
        x.fill();
        x.fillStyle = '#fff';
        x.font = '800 29px ' + F;
        x.direction = 'rtl';
        x.textAlign = 'center';
        x.fillText('خصم ' + d.pct + '%', leftX + 95, CY + 82);
        x.restore();
        x.fillStyle = MUTED;
        x.font = '600 30px ' + F;
        x.direction = 'rtl';
        x.textAlign = 'left';
        x.fillText('بدل ' + money(d.base), leftX, CY + 146);
      }

      x.direction = 'rtl';
      x.textAlign = 'right';
      var priceY = CY + CH - 56;
      x.fillStyle = HOT;
      x.font = '900 96px ' + F;
      x.fillText(money(price), rightX, priceY);

      var unitWord = /كيلو|كجم|كيلوجرام|قطعة|قطعه|علبة|علبه|باكت|حبة|حبه|لتر|كوب/.test(String(p.unit || '')) ? String(p.unit).trim() : '';
      if (unitWord) {
        x.fillStyle = MUTED;
        x.font = '600 32px ' + F;
        x.textAlign = 'left';
        x.fillText('السعر / ' + unitWord, leftX, priceY - 6);
      }

      /* زر واتساب + سطر المحل */
      var pillW = 720, pillH = 96, pillX = (W - pillW) / 2, pillY = 1186;
      x.save();
      x.shadowColor = 'rgba(139,15,61,.28)';
      x.shadowBlur = 26;
      x.shadowOffsetY = 10;
      x.fillStyle = BURG;
      cardRoundRect(x, pillX, pillY, pillW, pillH, 48);
      x.fill();
      x.restore();
      x.fillStyle = '#fff';
      x.font = '800 38px ' + F;
      x.direction = 'rtl';
      x.textAlign = 'center';
      x.fillText('اطلب على واتساب 01142307953', W / 2, pillY + 63);
      x.fillStyle = MUTED;
      x.font = '600 28px ' + F;
      x.fillText('مطبخ توتا — حلويات بيتي ووصفات مصرية', W / 2, 1326);

      return new Promise(function (res) {
        cv.toBlob(function (b) { res(b); }, 'image/png', 0.95);
      });
    });
  }
  function showCardPreview(url, name) {
    var old = document.getElementById('cardModal');
    if (old) old.remove();
    var d = document.createElement('div');
    d.id = 'cardModal';
    d.className = 'card-modal';
    d.innerHTML = '<div class="card-modal-in"><img src="' + url + '" alt="كارت ' + esc(name) + '">' +
      '<div class="card-modal-actions"><a class="btn btn-primary" download="tota-' + encodeURIComponent(name) + '.png" href="' + url + '">تنزيل الكارت</a>' +
      '<button class="btn btn-ghost" id="cardClose">إغلاق</button></div>' +
      '<div class="card-hint">دوس مطوّل على الصورة في الموبايل تحفظها، أو استخدم «تنزيل الكارت».</div></div>';
    document.body.appendChild(d);
    d.addEventListener('click', function (e) { if (e.target === d) d.remove(); });
    document.getElementById('cardClose').addEventListener('click', function () { d.remove(); });
  }
  function shareCard(p) {
    buildShareCard(p).then(function (blob) {
      if (!blob) throw new Error('no blob');
      var file = new File([blob], 'tota-' + p.id.slice(0, 6) + '.png', { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        navigator.share({ files: [file], text: p.name + ' من مطبخ توتا', title: p.name }).catch(function () {
          showCardPreview(URL.createObjectURL(blob), p.name);
        });
        return;
      }
      showCardPreview(URL.createObjectURL(blob), p.name);
    }).catch(function () {
      var msg = document.getElementById('cardMsg');
      if (msg) msg.innerHTML = '<div class="notice err">معلش، الكارت مطلعش. جرّب تاني.</div>';
    });
  }

  function shareProduct(p) {
    var d = discountOf(p);
    var price = d ? d.now : Number(p.price) || 0;
    var text = p.name + ' من مطبخ توتا — ' + money(price) + (p.unit ? ' / ' + p.unit : '');
    var url = productUrl(p);
    var img = (p.images && p.images[0]) ? absUrl(p.images[0]) : '';
    if (img && navigator.canShare && window.File) {
      fetch(img, { mode: 'cors' }).then(function (r) { return r.blob(); }).then(function (blob) {
        var file = new File([blob], 'tota.jpg', { type: blob.type || 'image/jpeg' });
        if (navigator.canShare({ files: [file] })) {
          navigator.share({ files: [file], text: text + '\n' + url, title: p.name }).catch(function () { openShareLink(text, url); });
          return;
        }
        openShareLink(text, url);
      }).catch(function () { openShareLink(text, url); });
      return;
    }
    if (navigator.share) {
      navigator.share({ title: p.name, text: text, url: url }).catch(function () { openShareLink(text, url); });
      return;
    }
    openShareLink(text, url);
  }
  function openShareLink(text, url) {
    var wa = 'https://wa.me/?text=' + encodeURIComponent(text + '\n' + url);
    window.open(wa, '_blank');
  }

  function tuneWaTargets() {
    Array.prototype.forEach.call(document.querySelectorAll('#orderBtn,#cartSend'), function (a) {
      if (a.tagName !== 'A') return;
      if (isPhone()) a.removeAttribute('target');
      else { a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noopener'); }
    });
  }
  function sizeKg(p) {
    var sizes = sizesOf(p);
    if (sizes.length) {
      var lab = String(sizes[Math.min(ui.size, sizes.length - 1)].label || '');
      var m = lab.match(/([0-9]+(?:[.,][0-9]+)?)/);
      if (m && /كيلو/.test(lab)) return Number(String(m[1]).replace(',', '.')) || 1;
      if (m) return 0;
      return /كيلو/.test(String(p.unit || '')) ? 1 : 0;
    }
    return /كيلو/.test(String(p.unit || '')) ? 1 : 0;
  }
  function gramsPerPerson() {
    return Math.max(50, Math.min(500, Number(state.settings.grams_per_person) || 150));
  }
  function calcQty(people, p) {
    var need = (Math.max(1, Number(people) || 1) * gramsPerPerson()) / 1000;
    var per = sizeKg(p) || 1;
    return Math.max(1, Math.min(99, Math.ceil(need / per)));
  }
  function calcWord(people, p) {
    var n = calcQty(people, p);
    if (!sizesOf(p).length) return TotaShared.arNum(n) + ' كيلو';
    if (n === 1) return 'قطعة واحدة';
    if (n === 2) return 'قطعتين';
    if (n <= 10) return TotaShared.arNum(n) + ' قطع';
    return TotaShared.arNum(n) + ' قطعة';
  }
  function calcLine(people, p) { return 'حوالي ' + calcWord(people, p); }
  function homeReviews() {
    if (!setOn('home_reviews_on')) return [];
    var all = (state.reviews || []).filter(function (r) { return !(r.is_manual && !setOn('manual_reviews_on')); });
    if (!all.length) return [];
    var picked = String(state.settings.home_review_ids || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean);
    if (picked.length) {
      var sel = all.filter(function (r) { return picked.indexOf(r.id) > -1; });
      if (sel.length) return sel.slice(0, 3);
    }
    return all.slice(0, 3);
  }
  function trustLineHTML() {
    if (!setOn('trust_line_on')) return '';
    var txt = String(state.settings.trust_line_text || DEFAULT_TRUST);
    return txt.split('\n').map(function (line) {
      line = line.trim();
      return line ? '<div class="trust-line">✅ ' + esc(line) + '</div>' : '';
    }).join('');
  }
  function refreshSendLinks() {
    tuneWaTargets();
    var a = document.getElementById('orderBtn');
    var r = currentRoute();
    if (a && a.tagName === 'A' && r.path === 'product') {
      var p = state.products.filter(function (x) { return x.id === r.id; })[0];
      if (p) a.setAttribute('href', orderHrefFor(p));
    }
    var c = document.getElementById('cartSend');
    if (c && c.tagName === 'A') c.setAttribute('href', cartHref());
  }
  function refreshProduct(p) {
    var imgs = (p.images && p.images.length) ? p.images : [ph(p.name)];
    if (ui.gal >= imgs.length) ui.gal = 0;
    var sizes = Array.isArray(p.sizes) ? p.sizes.filter(function (s) { return s && (s.label || s.price); }) : [];
    var d = discountOf(p);
    var idx = sizes.length ? Math.min(ui.size, sizes.length - 1) : -1;
    var basePrice = sizes.length ? Number(sizes[idx].price) || 0 : Number(p.price) || 0;
    var unit = sizes.length ? (sizes[idx].label || p.unit || '') : (p.unit || '');
    var unitPrice = d ? Math.round(basePrice * (100 - d.pct)) / 100 : basePrice;
    if (ui.codePercent) unitPrice = Math.round(unitPrice * (100 - ui.codePercent)) / 100;
    var gi = document.getElementById('galImg');
    if (gi && gi.getAttribute('src') !== imgs[ui.gal]) gi.setAttribute('src', imgs[ui.gal]);
    Array.prototype.forEach.call(document.querySelectorAll('[data-thumb]'), function (t) {
      t.classList.toggle('on', Number(t.getAttribute('data-thumb')) === ui.gal);
    });
    Array.prototype.forEach.call(document.querySelectorAll('.gal-dots i'), function (dot, i) { dot.classList.toggle('on', i === ui.gal); });
    Array.prototype.forEach.call(document.querySelectorAll('[data-size]'), function (b) {
      b.classList.toggle('on', Number(b.getAttribute('data-size')) === ui.size);
    });
    var q = document.getElementById('qtyVal'); if (q) q.textContent = ui.qty;
    var pr = document.getElementById('pdPrice');
    if (pr) {
      if (pr.textContent !== money(unitPrice)) {
        pr.textContent = money(unitPrice);
        pr.classList.remove('price-in'); void pr.offsetWidth; pr.classList.add('price-in');
      }
    }
    var un = document.getElementById('pdUnit'); if (un) un.textContent = unit + (sizes.length ? '' : ' — السعر للوحدة');
    var tt = document.getElementById('pdTotal'); if (tt) tt.textContent = money(unitPrice * ui.qty);
    var co = document.getElementById('calcOut'), cp = document.getElementById('calcPeople');
    if (co && cp) co.textContent = calcLine(cp.value, p);
    refreshSendLinks();
  }
  function bindDatePicker() {
    var el = document.getElementById('pickDate');
    if (!el) return;
    el.addEventListener('change', function () {
      ui.pickDate = this.value;
      var hint = document.getElementById('pickHint');
      if (hint) {
        hint.classList.remove('err');
        hint.textContent = this.value ? '✅ ' + fmtPick(this.value) : 'اختار يوم الاستلام';
      }
      refreshSendLinks();
    });
  }
  function cartTextFor(items) {
    var lines = ['طلب من مطبخ توتا 🧁'];
    items.forEach(function (it, i) {
      lines.push((i + 1) + ') ' + it.p.name + (it.label ? ' — ' + it.label : '') +
        ' × ' + it.qty + ' = ' + money(it.unit * it.qty));
    });
    if (cartCode) lines.push('كود خصم: ' + cartCode.code + ' (خصم ' + cartCode.percent + '%)');
    lines.push('الإجمالي: ' + money(cartTotal(items)));
    if (ui.pickDate) lines.push('يوم الاستلام: ' + fmtPick(ui.pickDate));
    lines.push('لينك المتجر: ' + (cfg.SITE_URL || location.origin + location.pathname));
    return lines.join('\n');
  }
  function cartHref() { return waUrl(cartTextFor(cartItems())); }
  function sendCart() {
    var box = document.getElementById('cartMsg');
    function say(t, err) { if (box) box.innerHTML = '<div class="notice' + (err ? ' err' : '') + '">' + t + '</div>'; }
    var items = cartItems();
    if (!items.length) { say('السلة فاضية.', true); return; }
    if (items.some(function (i) { return i.soldout; })) { say('فيه صنف غير متوفر في السلة — شيله الأول عشان تكمل.', true); return; }
    if (!ui.pickDate) { needDate(); return; }
    say('بنفتح واتساب…');
    if (cartCode) sb.rpc('use_code', { p_code: cartCode.code }).then(function () {}, function () {});
    openWhatsApp(cartTextFor(items));
  }
  function needDate() {
    var hint = document.getElementById('pickHint');
    if (hint) {
      hint.textContent = 'اختار يوم الاستلام الأول قبل ما تبعت الطلب';
      hint.classList.add('err');
      hint.scrollIntoView({ block: 'center' });
    }
  }
  function orderTextFor(p) {
    var sizes = Array.isArray(p.sizes) ? p.sizes.filter(function (s) { return s && (s.label || s.price); }) : [];
    var chosen = sizes.length ? sizes[Math.min(ui.size, sizes.length - 1)] : null;
    var base = chosen ? Number(chosen.price) || 0 : Number(p.price) || 0;
    var d = discountOf(p);
    var unit = d ? Math.round(base * (100 - d.pct)) / 100 : base;
    if (ui.codePercent) unit = Math.round(unit * (100 - ui.codePercent)) / 100;
    var total = unit * ui.qty;
    var img = (p.images && p.images[0]) ? absUrl(p.images[0]) : '';
    var lines = [
      'طلب من مطبخ توتا 🧁',
      'الصنف: ' + p.name,
      chosen ? 'الحجم: ' + (chosen.label || '') : null,
      'الكمية: ' + ui.qty,
      ui.pickDate ? 'يوم الاستلام: ' + fmtPick(ui.pickDate) : null,
      'السعر: ' + money(unit) + (ui.qty > 1 ? ' × ' + ui.qty + ' = ' + money(total) : ''),
      d ? 'عليه خصم ' + d.pct + '%' : null,
      ui.codePercent ? 'كود خصم: ' + ui.code + ' (خصم ' + ui.codePercent + '%)' : null,
      img ? 'صورة الصنف: ' + img : null,
      'لينك الصنف: ' + productUrl(p)
    ].filter(Boolean);
    return lines.join('\n');
  }
  function orderHrefFor(p) { return waUrl(orderTextFor(p)); }
  function orderOnWhatsApp(p) {
    if (stockOf(p) === 0) return;
    if (!ui.pickDate) { needDate(); return; }
    if (ui.codePercent && ui.code) sb.rpc('use_code', { p_code: ui.code }).then(function () {}, function () {});
    openWhatsApp(orderTextFor(p));
  }

  function isPhone() {
    return /Android|iPhone|iPad|iPod|Windows Phone|Mobile/i.test(navigator.userAgent);
  }

  /* يفتح تطبيق واتساب مباشرة على الموبايل، ولو التطبيق مش موجود يروح على wa.me */
  function waUrl(text) {
    return 'https://wa.me/' + waNum() + '?text=' + encodeURIComponent(text);
  }
  /* wa.me بيفتح التطبيق لوحده على الموبايل — لينك مباشر بدل سكيم whatsapp:// اللي بيتحظر في متصفحات كتير */
  function openWhatsApp(text) {
    var web = waUrl(text);
    var w = null;
    try { w = window.open(web, '_blank'); } catch (e) {}
    if (!w) location.href = web;
  }

  /* ---------- analytics ---------- */
  function oncePerSession(key) {
    try {
      if (sessionStorage.getItem(key)) return false;
      sessionStorage.setItem(key, '1');
      return true;
    } catch (e) { return true; }
  }
  function logVisit() {
    if (!oncePerSession('tota_visit')) return;
    sb.rpc('log_visit').then(function () {}, function () {});
  }
  function logProductView(id) {
    if (!id || !oncePerSession('tota_pv_' + id)) return;
    sb.rpc('log_product_view', { p_product: id }).then(function () {}, function () {});
  }
  var searchTimer = null;
  function logSearch(term, count) {
    if (!term || term.length < 2) return;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(function () {
      sb.rpc('log_search', { p_term: term, p_results: count }).then(function () {}, function () {});
    }, 1200);
  }

  /* ---------- تثبيت المتجر كتطبيق ---------- */
  var installPrompt = null;
  function inAppBrowser() {
    return /FBAN|FBAV|FB_IAB|Instagram|Line\/|WhatsApp|Twitter|Snapchat|TikTok|MicroMessenger|GSA\//i.test(navigator.userAgent);
  }
  function isStandalone() {
    return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  }
  function pwaHidden() {
    try { return Number(localStorage.getItem('tota_pwa_hide') || 0) > Date.now(); } catch (e) { return false; }
  }
  function showPwaBar() {
    if (!installPrompt || !setOn('pwa_on') || inAppBrowser() || isStandalone() || pwaHidden()) return;
    if (document.getElementById('pwaBar')) return;
    var bar = document.createElement('div');
    bar.id = 'pwaBar';
    bar.className = 'pwa-bar';
    bar.innerHTML = '<div class="pwa-text">' + esc(String(state.settings.pwa_text || DEFAULT_PWA)) + '</div>' +
      '<button class="pwa-install btn btn-primary" type="button">ثبّت</button>' +
      '<button class="pwa-close" type="button" aria-label="إغلاق">×</button>';
    document.body.appendChild(bar);
    bar.querySelector('.pwa-install').addEventListener('click', function () {
      if (!installPrompt) return;
      try { installPrompt.prompt(); } catch (e) {}
      var p = installPrompt;
      installPrompt = null;
      if (p.userChoice && p.userChoice.then) p.userChoice.then(function () { bar.remove(); }, function () { bar.remove(); });
      else bar.remove();
    });
    bar.querySelector('.pwa-close').addEventListener('click', function () {
      try { localStorage.setItem('tota_pwa_hide', String(Date.now() + 14 * 864e5)); } catch (e) {}
      bar.remove();
    });
  }
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    installPrompt = e;
    showPwaBar();
  });
  window.addEventListener('appinstalled', function () {
    installPrompt = null;
    var b = document.getElementById('pwaBar');
    if (b) b.remove();
  });

  /* ---------- start ---------- */
  window.addEventListener('hashchange', function () {
    ui.gal = 0; ui.size = 0; ui.qty = 1; ui.servings = 0;
    window.scrollTo(0, 0);
    render();
  });

  document.getElementById('waFloat').addEventListener('click', function (e) {
    e.preventDefault();
    var r = currentRoute();
    if (r.path === 'product') {
      var p = state.products.filter(function (x) { return x.id === r.id; })[0];
      if (p) { orderOnWhatsApp(p); return; }
    }
    openWhatsApp('أهلاً مطبخ توتا 👋 عايز أستفسر عن الطلبات');
  });

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(function () {});
    });
  }

  /* ---------- تحديث مباشر من قاعدة البيانات ---------- */
  var lastSync = 0;
  function syncData() {
    var y = window.pageYOffset || 0;
    lastSync = Date.now();
    loadAll().then(function () {
      render();
      window.scrollTo(0, y);
    });
  }
  function softSync() {
    if (Date.now() - lastSync < 6000) return;
    var a = document.activeElement;
    var app = document.getElementById('app');
    if (a && app && app.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return;
    syncData();
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) softSync(); });
  window.addEventListener('focus', softSync);
  setInterval(function () { if (!document.hidden) softSync(); }, 45000);
  try {
    sb.channel('tota-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, softSync)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'categories' }, softSync)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'works' }, softSync)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'guest_works' }, softSync)
      .subscribe();
  } catch (e) {}

  /* التشغيل: أي خطأ هنا بيطلع شاشة عربية بدل ما الشاشة تفضل على «لحظة واحدة…» */
  try {
    render();
    if (window.__totaBootOk) window.__totaBootOk();
    try { logVisit(); } catch (e) {}
    loadAll().then(function () {
      var r = currentRoute();
      if (r.path === 'recipe') ui.servings = (state.recipes.filter(function (x) { return x.id === r.id; })[0] || {}).base_servings || 4;
      render();
    });
  } catch (e) {
    if (window.__totaBootFail) window.__totaBootFail('حصلت مشكلة في تشغيل الصفحة. جرب تحدّثها.');
  }
})();
