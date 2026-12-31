/* لوحة تحكم مطبخ توتا */
(function () {
  'use strict';
  var cfg = window.TOTA_CONFIG || {};
  /* تخزين الجلسة: localStorage لو «تذكرني» مفعّل، وإلا sessionStorage (بتنتهي مع إغلاق المتصفح) */
  var rememberStore = {
    getItem: function (k) {
      var useLocal = true;
      try { useLocal = localStorage.getItem('tota_remember') !== '0'; } catch (e) {}
      var v = useLocal ? localStorage.getItem(k) : sessionStorage.getItem(k);
      if (v == null) v = sessionStorage.getItem(k) || localStorage.getItem(k);
      return v;
    },
    setItem: function (k, v) {
      var useLocal = true;
      try { useLocal = localStorage.getItem('tota_remember') !== '0'; } catch (e) {}
      (useLocal ? localStorage : sessionStorage).setItem(k, v);
    },
    removeItem: function (k) {
      try { localStorage.removeItem(k); } catch (e) {}
      try { sessionStorage.removeItem(k); } catch (e) {}
    }
  };
  if (!window.supabase || !window.supabase.createClient) {
    if (window.__totaBootFail) window.__totaBootFail('مكتبة قاعدة البيانات مش متحمّلة. اتأكد من النت وجرب تاني.');
    return;
  }
  var sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, {
    auth: { storage: rememberStore, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
  });
  var root = document.getElementById('admin');
  var S = { session: null, ready: false, tab: 'products', editing: null, busy: false, toast: null };
  var D = { categories: [], products: [], recipes: [], works: [], reviews: [], guests: [], settings: {}, codes: [], visits: [], views: [], searches: [], design: [] };
  var DEFAULT_TRUST = 'مفيش دفع أونلاين — بتتكلم معانا على واتساب ونتفق على كل التفاصيل قبل ما نبدأ';
  var DEFAULT_PWA = 'ثبّت مطبخ توتا على شاشتك واطلب في ثانية';
  function on(key) { var v = D.settings[key]; return v == null || v === '' ? true : String(v) !== '0'; }

  var esc = TotaShared.esc;
  var money = TotaShared.money;
  function showToast(msg, isErr) {
    if (!isErr) window.__totaDirty = false;
    var old = document.querySelector('.toast');
    if (old) old.remove();
    var t = document.createElement('div');
    t.className = 'toast' + (isErr ? ' err' : '');
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(function () { if (t.isConnected) t.remove(); }, 3200);
  }
  function catName(id) {
    var c = D.categories.filter(function (x) { return x.id === id; })[0];
    return c ? c.name : 'بدون قسم';
  }
  function ph(text) {
    var t = String(text || 'مطبخ توتا').slice(0, 12);
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" fill="#FDEAF3"/>' +
      '<text x="100" y="110" font-family="Cairo,Arial" font-size="20" fill="#8B0F3D" text-anchor="middle">' + esc(t) + '</text></svg>';
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  /* ---------- auth ---------- */
  function boot() {
    if (!S.ready) return;
    if (!S.session) { root.innerHTML = loginHTML(); return; }
    loadAll().then(render);
  }

  function loginHTML() {
    return '<div class="login-wrap"><img src="assets/logo.png" alt="مطبخ توتا">' +
      '<h1>لوحة تحكم مطبخ توتا</h1><p>ادخل باسم المستخدم وكلمة السر</p>' +
      '<form id="loginForm"><div class="field"><label>اسم المستخدم</label><input name="username" autocomplete="username" required placeholder="admin"></div>' +
      '<div class="field"><label>كلمة السر</label><div class="pw-wrap"><input name="password" id="loginPw" type="password" autocomplete="current-password" required><button type="button" class="pw-eye" data-act="toggle-pw" aria-label="إظهار كلمة السر">👁</button></div></div>' +
      '<label class="switch" style="margin:2px 0 14px"><input type="checkbox" name="remember" id="rememberMe" checked> تذكرني (تفضل داخل على الجهاز ده)</label>' +
      '<button class="btn btn-primary" type="submit">دخول</button><div id="loginMsg"></div></form>' +
      '<p style="font-size:12.5px;color:#8C6A79;text-align:center;margin-top:12px">نسيت كلمة السر؟ كلم الدعم عشان يعيد تعيينها لك.</p>' +
      '<p style="margin-top:14px"><a href="index.html" style="color:#8B0F3D;font-size:13px;font-weight:700">← رجوع للمتجر</a></p></div>';
  }

  function signIn(username, password) {
    var email = username.indexOf('@') > -1 ? username : (username + '@totakitchen.app');
    return sb.auth.signInWithPassword({ email: email, password: password });
  }

  /* ---------- data ---------- */
  function loadAll() {
    return Promise.all([
      sb.from('categories').select('*').order('sort_order', { ascending: true }),
      sb.from('products').select('*').order('sort_order', { ascending: true }).order('created_at', { ascending: false }),
      sb.from('recipes').select('*').order('sort_order', { ascending: true }),
      sb.from('works').select('*').order('sort_order', { ascending: true }).order('created_at', { ascending: false }),
      sb.from('reviews').select('*').order('created_at', { ascending: false }),
      sb.from('guest_works').select('*').order('created_at', { ascending: false }),
      sb.from('settings').select('key,value'),
      sb.from('discount_codes').select('*').order('created_at', { ascending: false }),
      sb.from('site_visits').select('*').order('day', { ascending: false }).limit(60),
      sb.from('product_views').select('*').limit(3000),
      sb.from('search_logs').select('*').order('created_at', { ascending: false }).limit(100),
      sb.from('design_requests').select('*').order('created_at', { ascending: false })
    ]).then(function (r) {
      var err = r.map(function (x) { return x.error; }).filter(Boolean)[0];
      if (err) showToast('مشكلة في تحميل البيانات: ' + (err.message || ''), true);
      D.categories = r[0].data || [];
      D.products = r[1].data || [];
      D.recipes = r[2].data || [];
      D.works = r[3].data || [];
      D.reviews = r[4].data || [];
      D.guests = r[5].data || [];
      D.settings = {};
      (r[6].data || []).forEach(function (row) { D.settings[row.key] = row.value; });
      D.codes = r[7].data || [];
      D.visits = r[8].data || [];
      D.views = r[9].data || [];
      D.searches = r[10].data || [];
      D.design = r[11].data || [];
    });
  }

  /* ---------- shell ---------- */
  function render() {
    if (!S.session) { root.innerHTML = loginHTML(); return; }
    var h = '<div class="adm-shell"><div class="adm-top"><img src="assets/logo.png" alt="">' +
      '<div><div class="t1">مطبخ توتا</div><div class="t2">لوحة التحكم</div></div>' +
      '<div class="sp">' +
      '<button class="btn-sm gear" data-act="tab" data-tab="settings" title="الإعدادات" aria-label="الإعدادات">⚙ <span class="gear-txt">الإعدادات</span></button>' +
      '<a class="btn-sm" href="index.html">المتجر</a>' +
      '<button class="btn-sm danger" data-act="signout">خروج</button></div></div>';
    var newReq = (D.design || []).filter(function (r) { return r.status === 'new'; }).length;
    var tabs = [['products', 'الأصناف'], ['categories', 'الأقسام'], ['recipes', 'الوصفات'], ['works', 'أعمالي'], ['custom', 'طلبات التصميم' + (newReq ? ' (' + newReq + ')' : '')], ['reviews', 'التقييمات'], ['guests', 'اعرض شغلك'], ['stats', 'الإحصائيات'], ['settings', 'الإعدادات']];
    h += '<div class="tabs no-print">' + tabs.map(function (t) {
      return '<button data-act="tab" data-tab="' + t[0] + '" class="' + (S.tab === t[0] ? 'on' : '') + '">' + t[1] + '</button>';
    }).join('') + '</div>';
    h += '<div id="tabBody">' + tabHTML() + '</div></div>';
    root.innerHTML = h;
    TotaShared.enhanceDates(root);
  }

  function tabHTML() {
    if (S.editing && S.editing.type === 'product') return productFormHTML();
    if (S.editing && S.editing.type === 'category') return categoryFormHTML();
    if (S.editing && S.editing.type === 'recipe') return recipeFormHTML();
    if (S.tab === 'categories') return categoriesHTML();
    if (S.tab === 'recipes') return recipesHTML();
    if (S.tab === 'works') return worksHTML();
    if (S.tab === 'custom') return customHTML();
    if (S.tab === 'reviews') return reviewsHTML();
    if (S.tab === 'guests') return guestsHTML();
    if (S.tab === 'stats') return statsHTML();
    if (S.tab === 'settings') return settingsHTML();
    return productsHTML();
  }

  function refreshTab() {
    var box = document.getElementById('tabBody');
    if (box) box.innerHTML = tabHTML();
  }

  /* ---------- products ---------- */
  function productsHTML() {
    var pend = D.reviews.filter(function (r) { return !r.is_approved; }).length;
    var h = '<div class="stats">' +
      '<div class="stat"><b>' + D.products.length + '</b><span>صنف</span></div>' +
      '<div class="stat"><b>' + D.categories.length + '</b><span>قسم</span></div>' +
      '<div class="stat"><b>' + D.recipes.length + '</b><span>وصفة</span></div>' +
      '<div class="stat"><b>' + pend + '</b><span>تقييم مستني موافقة</span></div></div>';
    h += '<div class="panel"><div class="row" style="justify-content:space-between"><h2 style="margin:0">الأصناف</h2>' +
      '<button class="btn-sm primary" data-act="new-product">+ إضافة صنف</button></div>';
    h += D.products.length ? '<div style="margin-top:10px">' + D.products.map(function (p, i) {
      var img = (p.images && p.images[0]) ? p.images[0] : ph(p.name);
      var disc = Number(p.discount_percent) || 0;
      return '<div class="list-item"><img src="' + esc(img) + '" alt="">' +
        '<div class="li-main"><div class="li-name">' + esc(p.name) + '</div>' +
        '<div class="li-sub">' + esc(catName(p.category_id)) + ' · ' + money(p.price) + ' · ' + esc(p.unit || '') + '</div>' +
        '<div style="margin-top:4px;display:flex;gap:5px;flex-wrap:wrap">' +
        (p.is_active ? '<span class="pill">ظاهر</span>' : '<span class="pill off">مخفي</span>') +
        (p.is_featured ? '<span class="pill gold">مميز</span>' : '') +
        (disc ? '<span class="pill gold">خصم ' + disc + '%</span>' : '') +
        (p.stock_qty === 0 ? '<span class="pill off">نفدت</span>' : (p.stock_qty != null ? '<span class="pill">' + p.stock_qty + ' متاح</span>' : '')) +
        '</div></div>' +
        '<div class="li-actions">' +
        '<button class="btn-sm" data-act="move" data-kind="products" data-id="' + p.id + '" data-dir="-1" ' + (i === 0 ? 'disabled' : '') + '>▲</button>' +
        '<button class="btn-sm" data-act="move" data-kind="products" data-id="' + p.id + '" data-dir="1" ' + (i === D.products.length - 1 ? 'disabled' : '') + '>▼</button>' +
        '<button class="btn-sm" data-act="toggle" data-field="is_featured" data-id="' + p.id + '" data-val="' + (p.is_featured ? '0' : '1') + '">' + (p.is_featured ? 'شيل التمييز' : 'مميز') + '</button>' +
        '<button class="btn-sm" data-act="toggle" data-field="is_active" data-id="' + p.id + '" data-val="' + (p.is_active ? '0' : '1') + '">' + (p.is_active ? 'إخفاء' : 'إظهار') + '</button>' +
        '<button class="btn-sm primary" data-act="edit-product" data-id="' + p.id + '">تعديل</button>' +
        '<button class="btn-sm danger" data-act="del" data-kind="products" data-id="' + p.id + '">حذف</button>' +
        '</div></div>';
    }).join('') + '</div>' : '<div class="empty" style="margin-top:12px"><span class="big">🍰</span>لسه مفيش أصناف. ابدأ بإضافة صنف.</div>';
    h += '</div>';
    return h;
  }

  function productFormHTML() {
    var p = S.editing.data || {};
    var imgs = p.images || [];
    var sizes = Array.isArray(p.sizes) ? p.sizes : [];
    var h = '<div class="panel"><div class="row" style="justify-content:space-between"><h2 style="margin:0">' + (p.id ? 'تعديل صنف' : 'صنف جديد') + '</h2>' +
      '<button class="btn-sm" data-act="cancel">← رجوع</button></div>';
    h += '<div class="field"><label>اسم الصنف *</label><input name="name" value="' + esc(p.name || '') + '" placeholder="مثال: تورت شوكولاتة"></div>';
    h += '<div class="grid2"><div class="field"><label>القسم</label><select name="category_id"><option value="">بدون قسم</option>' +
      D.categories.map(function (c) { return '<option value="' + c.id + '"' + (p.category_id === c.id ? ' selected' : '') + '>' + esc(c.name) + '</option>'; }).join('') +
      '</select></div><div class="field"><label>الوحدة</label><input name="unit" value="' + esc(p.unit || 'كيلو') + '" placeholder="كيلو / حبة / علبة"></div></div>';
    h += '<div class="field"><label>الوصف</label><textarea name="description" rows="3" placeholder="وصف قصير للصنف">' + esc(p.description || '') + '</textarea></div>';
    h += '<div class="grid3"><div class="field"><label>السعر (ج.م) *</label><input name="price" type="number" step="0.01" min="0" value="' + esc(p.price != null ? p.price : '') + '"></div>' +
      '<div class="field"><label>نسبة الخصم %</label><input name="discount_percent" type="number" min="0" max="90" step="1" value="' + esc(p.discount_percent || 0) + '"><div class="hint">سيبه 0 لو مفيش خصم</div></div>' +
      '<div class="field"><label>الخصم لحد يوم</label><input name="discount_ends_at" type="date" value="' + esc(p.discount_ends_at ? String(p.discount_ends_at).slice(0, 10) : '') + '"><div class="hint">بعد التاريخ ده الخصم يختفي لوحده</div></div></div>';
    h += '<div class="field" style="max-width:260px"><label>الكمية المتاحة</label><input name="stock_qty" type="number" min="0" step="1" value="' + esc(p.stock_qty == null ? '' : p.stock_qty) + '">' +
      '<div class="hint">سيبها فاضية = غير محدود. لو 0، الصنف يظهر «غير متوفر» والعميل ما يقدرش يطلب.</div></div>';
    h += '<h3>الأحجام والأسعار (اختياري)</h3><div id="sizesBox">' +
      sizes.map(function (s) { return sizeRowHTML(s); }).join('') + '</div>' +
      '<button class="btn-sm" data-act="add-size" type="button">+ إضافة حجم</button>' +
      '<div class="hint" style="margin-top:6px">لو ضفت أحجام، السعر الأساسي فوق بيبقى للمقاس الأول.</div>';
    h += '<h3>الصور</h3><div class="row"><input type="file" id="imgInput" accept="image/*" multiple style="font-size:13px">' +
      '<span class="hint" id="imgStatus">أول صورة هي الصورة الرئيسية — تقدر ترفع أكتر من صورة.</span></div>' +
      '<div class="imgs" id="imgsBox">' + imgsHTML(imgs) + '</div>';
    h += '<div class="row" style="margin-top:16px;gap:18px">' +
      '<label class="switch"><input type="checkbox" name="is_active" ' + (p.id ? (p.is_active ? 'checked' : '') : 'checked') + '> ظاهر للعميل</label>' +
      '<label class="switch"><input type="checkbox" name="is_featured" ' + (p.is_featured ? 'checked' : '') + '> صنف مميز في الرئيسية</label></div>';
    h += '<div class="row" style="margin-top:16px"><button class="btn btn-primary" data-act="save-product" style="max-width:240px">حفظ الصنف</button>' +
      '<button class="btn btn-ghost" data-act="cancel" style="max-width:160px">إلغاء</button></div>';
    h += '</div>';
    return h;
  }

  function sizeRowHTML(s) {
    s = s || {};
    return '<div class="rep-row sz-row"><input class="sz-label" placeholder="اسم الحجم (وسط)" value="' + esc(s.label || '') + '">' +
      '<input class="sz-price" type="number" step="0.01" placeholder="السعر" value="' + esc(s.price != null ? s.price : '') + '">' +
      '<button type="button" data-act="rm-size">×</button></div>';
  }

  function collectProduct() {
    var box = document.getElementById('tabBody');
    var p = S.editing.data || {};
    function v(sel) { var e = box.querySelector(sel); return e ? e.value.trim() : ''; }
    var sizes = Array.prototype.map.call(box.querySelectorAll('.sz-row'), function (r) {
      return { label: r.querySelector('.sz-label').value.trim(), price: Number(r.querySelector('.sz-price').value) || 0 };
    }).filter(function (s) { return s.label || s.price; });
    var dateVal = v('[name="discount_ends_at"]');
    return {
      name: v('[name="name"]'),
      category_id: v('[name="category_id"]') || null,
      description: v('[name="description"]'),
      price: Number(v('[name="price"]')) || 0,
      unit: v('[name="unit"]') || 'كيلو',
      discount_percent: Math.max(0, Math.min(90, Number(v('[name="discount_percent"]')) || 0)),
      discount_ends_at: dateVal ? new Date(dateVal + 'T23:59:59').toISOString() : null,
      sizes: sizes,
      stock_qty: (function () { var raw = v('[name="stock_qty"]'); return raw === '' ? null : Math.max(0, Number(raw) || 0); })(),
      images: p.images || [],
      is_active: !!box.querySelector('[name="is_active"]').checked,
      is_featured: !!box.querySelector('[name="is_featured"]').checked,
      sort_order: p.sort_order != null ? p.sort_order : 0
    };
  }

  function saveProduct() {
    var payload = collectProduct();
    if (!payload.name) { showToast('اكتب اسم الصنف', true); return; }
    var p = S.editing.data || {};
    var q = p.id ? sb.from('products').update(payload).eq('id', p.id) : sb.from('products').insert(payload);
    q.then(function (res) {
      if (res.error) { showToast('مشكلة في الحفظ: ' + (res.error.message || ''), true); return; }
      showToast(p.id ? 'تم تعديل الصنف ✓' : 'تمت إضافة الصنف ✓');
      S.editing = null;
      loadAll().then(function () { render(); });
    });
  }

  /* ---------- categories ---------- */
  function categoriesHTML() {
    var h = '<div class="panel"><div class="row" style="justify-content:space-between"><h2 style="margin:0">الأقسام</h2>' +
      '<button class="btn-sm primary" data-act="new-category">+ إضافة قسم</button></div>';
    h += D.categories.length ? '<div style="margin-top:10px">' + D.categories.map(function (c, i) {
      var n = D.products.filter(function (p) { return p.category_id === c.id; }).length;
      return '<div class="list-item"><div style="width:44px;height:44px;border-radius:12px;background:#FDEAF3;display:grid;place-items:center;font-size:22px">' + esc(c.icon || '🍰') + '</div>' +
        '<div class="li-main"><div class="li-name">' + esc(c.name) + '</div><div class="li-sub">' + n + ' صنف · ' + (c.is_active ? 'ظاهر' : 'مخفي') + (c.is_special ? ' · قسم مميز' : '') + '</div></div>' +
        '<div class="li-actions">' +
        '<button class="btn-sm" data-act="move" data-kind="categories" data-id="' + c.id + '" data-dir="-1" ' + (i === 0 ? 'disabled' : '') + '>▲</button>' +
        '<button class="btn-sm" data-act="move" data-kind="categories" data-id="' + c.id + '" data-dir="1" ' + (i === D.categories.length - 1 ? 'disabled' : '') + '>▼</button>' +
        '<button class="btn-sm primary" data-act="edit-category" data-id="' + c.id + '">تعديل</button>' +
        '<button class="btn-sm danger" data-act="del" data-kind="categories" data-id="' + c.id + '">حذف</button></div></div>';
    }).join('') + '</div>' : '<div class="empty" style="margin-top:12px"><span class="big">🧁</span>لسه مفيش أقسام.</div>';
    h += '</div>';
    return h;
  }

  function categoryFormHTML() {
    var c = S.editing.data || {};
    return '<div class="panel"><div class="row" style="justify-content:space-between"><h2 style="margin:0">' + (c.id ? 'تعديل قسم' : 'قسم جديد') + '</h2>' +
      '<button class="btn-sm" data-act="cancel">← رجوع</button></div>' +
      '<div class="grid2"><div class="field"><label>اسم القسم *</label><input name="name" value="' + esc(c.name || '') + '" placeholder="تورت وجاتوهات"></div>' +
      '<div class="field"><label>الإيموجي / الأيقونة</label><input name="icon" value="' + esc(c.icon || '🍰') + '" maxlength="4" placeholder="🍰"></div></div>' +
      '<label class="switch" style="margin-bottom:8px"><input type="checkbox" name="is_active" ' + (c.id ? (c.is_active ? 'checked' : '') : 'checked') + '> ظاهر للعميل</label>' +
      '<label class="switch" style="margin-bottom:14px"><input type="checkbox" name="is_special" ' + (c.is_special ? 'checked' : '') + '> قسم مميز (يظهر في «بوكسات ومناسبات» في الرئيسية)</label>' +
      '<div class="row"><button class="btn btn-primary" data-act="save-category" style="max-width:240px">حفظ القسم</button></div></div>';
  }

  function saveCategory() {
    var box = document.getElementById('tabBody');
    var c = S.editing.data || {};
    var payload = {
      name: box.querySelector('[name="name"]').value.trim(),
      icon: box.querySelector('[name="icon"]').value.trim() || '🍰',
      is_active: box.querySelector('[name="is_active"]').checked,
      is_special: !!(box.querySelector('[name="is_special"]') || {}).checked,
      sort_order: c.sort_order != null ? c.sort_order : D.categories.length
    };
    if (!payload.name) { showToast('اكتب اسم القسم', true); return; }
    var q = c.id ? sb.from('categories').update(payload).eq('id', c.id) : sb.from('categories').insert(payload);
    q.then(function (res) {
      if (res.error) { showToast('مشكلة في الحفظ: ' + (res.error.message || ''), true); return; }
      showToast(c.id ? 'تم تعديل القسم ✓' : 'تمت إضافة القسم ✓');
      S.editing = null;
      loadAll().then(function () { render(); });
    });
  }

  /* ---------- recipes ---------- */
  function recipesHTML() {
    var h = '<div class="panel"><div class="row" style="justify-content:space-between"><h2 style="margin:0">الوصفات</h2>' +
      '<button class="btn-sm primary" data-act="new-recipe">+ إضافة وصفة</button></div>';
    h += D.recipes.length ? '<div style="margin-top:10px">' + D.recipes.map(function (r, i) {
      return '<div class="list-item"><img src="' + esc(r.image || ph(r.title)) + '" alt="">' +
        '<div class="li-main"><div class="li-name">' + esc(r.title) + '</div>' +
        '<div class="li-sub">' + esc(r.category || 'بدون تصنيف') + ' · ' + (r.base_servings || 4) + ' أفراد · ' + (Array.isArray(r.ingredients) ? r.ingredients.length : 0) + ' مكوّن</div>' +
        '<div style="margin-top:4px">' + (r.is_active ? '<span class="pill">ظاهرة</span>' : '<span class="pill off">مخفية</span>') + '</div></div>' +
        '<div class="li-actions">' +
        '<button class="btn-sm" data-act="move" data-kind="recipes" data-id="' + r.id + '" data-dir="-1" ' + (i === 0 ? 'disabled' : '') + '>▲</button>' +
        '<button class="btn-sm" data-act="move" data-kind="recipes" data-id="' + r.id + '" data-dir="1" ' + (i === D.recipes.length - 1 ? 'disabled' : '') + '>▼</button>' +
        '<button class="btn-sm primary" data-act="edit-recipe" data-id="' + r.id + '">تعديل</button>' +
        '<button class="btn-sm danger" data-act="del" data-kind="recipes" data-id="' + r.id + '">حذف</button></div></div>';
    }).join('') + '</div>' : '<div class="empty" style="margin-top:12px"><span class="big">📖</span>لسه مفيش وصفات.</div>';
    h += '</div>';
    return h;
  }

  function recipeFormHTML() {
    var r = S.editing.data || {};
    var ings = Array.isArray(r.ingredients) ? r.ingredients : [];
    var steps = Array.isArray(r.steps) ? r.steps : [];
    var h = '<div class="panel"><div class="row" style="justify-content:space-between"><h2 style="margin:0">' + (r.id ? 'تعديل وصفة' : 'وصفة جديدة') + '</h2>' +
      '<button class="btn-sm" data-act="cancel">← رجوع</button></div>';
    h += '<div class="field"><label>اسم الوصفة *</label><input name="title" value="' + esc(r.title || '') + '" placeholder="مثال: بسبوسة بالقشطة"></div>';
    h += '<div class="grid3"><div class="field"><label>التصنيف</label><input name="category" value="' + esc(r.category || '') + '" placeholder="حلويات / أكل بيتي / مشروبات"></div>' +
      '<div class="field"><label>المقادير تكفي كام فرد</label><input name="base_servings" type="number" min="1" value="' + esc(r.base_servings || 4) + '"></div>' +
      '<div class="field"><label>وقت التحضير (دقيقة)</label><input name="prep_minutes" type="number" min="0" value="' + esc(r.prep_minutes || '') + '"></div></div>';
    h += '<div class="field"><label>وصف قصير</label><textarea name="description" rows="2">' + esc(r.description || '') + '</textarea></div>';
    h += '<h3>صورة الوصفة</h3><div class="row"><input type="file" id="recipeImgInput" accept="image/*" style="font-size:13px"><span class="hint" id="recipeImgStatus"></span></div>' +
      '<div class="imgs" id="recipeImgBox">' + (r.image ? '<div class="im"><img src="' + esc(r.image) + '"><button data-act="rm-recipe-img">×</button></div>' : '') + '</div>';
    h += '<h3>المقادير</h3><div id="ingsBox">' + ings.map(function (g) { return ingRowHTML(g); }).join('') + '</div>' +
      '<button class="btn-sm" data-act="add-ing" type="button">+ إضافة مكوّن</button>';
    h += '<h3>الخطوات</h3><div id="stepsBox">' + steps.map(function (s) { return stepRowHTML(s); }).join('') + '</div>' +
      '<button class="btn-sm" data-act="add-step" type="button">+ إضافة خطوة</button>';
    h += '<div class="row" style="margin-top:16px"><label class="switch"><input type="checkbox" name="is_active" ' + (r.id ? (r.is_active ? 'checked' : '') : 'checked') + '> ظاهرة للعميل</label></div>';
    h += '<div class="row" style="margin-top:14px"><button class="btn btn-primary" data-act="save-recipe" style="max-width:240px">حفظ الوصفة</button>' +
      '<button class="btn btn-ghost" data-act="cancel" style="max-width:160px">إلغاء</button></div></div>';
    return h;
  }

  function ingRowHTML(g) {
    g = g || {};
    return '<div class="rep-row ing-row"><input class="ing-name" placeholder="اسم المكوّن" value="' + esc(g.name || '') + '">' +
      '<input class="ing-qty" placeholder="الكمية" value="' + esc(g.qty != null ? g.qty : '') + '" style="max-width:90px">' +
      '<input class="ing-unit" placeholder="الوحدة" value="' + esc(g.unit || '') + '" style="max-width:90px">' +
      '<button type="button" data-act="rm-ing">×</button></div>';
  }
  function stepRowHTML(s) {
    var t = typeof s === 'string' ? s : (s && s.text) || '';
    return '<div class="rep-row step-row"><input class="step-text" placeholder="اكتب الخطوة" value="' + esc(t) + '">' +
      '<button type="button" data-act="rm-step">×</button></div>';
  }

  function collectRecipe() {
    var box = document.getElementById('tabBody');
    var r = S.editing.data || {};
    function v(sel) { var e = box.querySelector(sel); return e ? e.value.trim() : ''; }
    var ings = Array.prototype.map.call(box.querySelectorAll('.ing-row'), function (row) {
      return { name: row.querySelector('.ing-name').value.trim(), qty: row.querySelector('.ing-qty').value.trim(), unit: row.querySelector('.ing-unit').value.trim() };
    }).filter(function (g) { return g.name; });
    var steps = Array.prototype.map.call(box.querySelectorAll('.step-row'), function (row) {
      return row.querySelector('.step-text').value.trim();
    }).filter(Boolean);
    return {
      title: v('[name="title"]'),
      category: v('[name="category"]'),
      description: v('[name="description"]'),
      base_servings: Number(v('[name="base_servings"]')) || 4,
      prep_minutes: Number(v('[name="prep_minutes"]')) || null,
      ingredients: ings,
      steps: steps,
      image: r.image || null,
      is_active: !!box.querySelector('[name="is_active"]').checked,
      sort_order: r.sort_order != null ? r.sort_order : D.recipes.length
    };
  }

  function saveRecipe() {
    var payload = collectRecipe();
    if (!payload.title) { showToast('اكتب اسم الوصفة', true); return; }
    var r = S.editing.data || {};
    var q = r.id ? sb.from('recipes').update(payload).eq('id', r.id) : sb.from('recipes').insert(payload);
    q.then(function (res) {
      if (res.error) { showToast('مشكلة في الحفظ: ' + (res.error.message || ''), true); return; }
      showToast(r.id ? 'تم تعديل الوصفة ✓' : 'تمت إضافة الوصفة ✓');
      S.editing = null;
      loadAll().then(function () { render(); });
    });
  }

  /* ---------- works ---------- */
  function worksHTML() {
    var h = '<div class="panel"><h2>أعمالي (صور شغلك)</h2>' +
      '<div class="row"><input type="file" id="workInput" accept="image/*" multiple style="font-size:13px">' +
      '<input id="workCaption" placeholder="تعليق على الصور (اختياري)" style="flex:1 1 180px;border:1px solid #F3DEE8;border-radius:12px;padding:10px;font-family:inherit">' +
      '<button class="btn-sm primary" data-act="upload-works">ارفع الصور</button></div>' +
      '<div class="hint" style="margin-top:6px">الصور دي بتظهر في الرئيسية وفي صفحة «آخر أعمالي».</div>';
    h += D.works.length ? '<div class="imgs" style="margin-top:14px">' + D.works.map(function (w) {
      return '<div class="im" style="width:104px;height:104px"><img src="' + esc(w.image) + '">' +
        '<button data-act="del" data-kind="works" data-id="' + w.id + '" title="حذف">×</button></div>';
    }).join('') + '</div>' : '<div class="empty" style="margin-top:14px"><span class="big">📸</span>لسه مفيش صور.</div>';
    h += '</div>';
    return h;
  }

  /* ---------- طلبات التصميم الخاص ---------- */
  function customHTML() {
    var list = D.design || [];
    var h = '<div class="panel"><h2>طلبات التصميم الخاص</h2>' +
      '<div class="hint" style="margin-bottom:12px">كل طلب جاي من صفحة «' + esc(D.settings.custom_title || 'اطلب تصميمك') + '» في المتجر، ومعاه صورة التصميم ورقم العميل. السعر انت اللي بتحدده — مفيش أي سعر بيتحسب لوحده.</div>';
    h += list.length ? list.map(function (r) {
      var wa = String(r.phone || '').replace(/\D/g, '');
      if (wa.indexOf('0') === 0) wa = '2' + wa;
      var msg = encodeURIComponent('أهلاً ' + (r.name || '') + '، بخصوص طلب التصميم بتاعك في مطبخ توتا');
      return '<div class="cx-req' + (r.status === 'new' ? ' new' : '') + '">' +
        '<a class="cx-req-img" href="' + esc(r.image_url || '') + '" target="_blank" rel="noopener" title="افتح الصورة بالحجم الكامل">' +
          (r.image_url ? '<img src="' + esc(r.image_url) + '" alt="">' : '<span>🖼️</span>') + '</a>' +
        '<div class="cx-req-body">' +
          '<div class="cx-req-top"><b>' + esc(r.name || 'بدون اسم') + '</b>' +
            (r.status === 'new' ? '<span class="cx-tag">جديد</span>' : '<span class="cx-tag done">اترد عليه</span>') + '</div>' +
          '<div class="cx-req-meta"><a href="https://wa.me/' + wa + '?text=' + msg + '" target="_blank" rel="noopener" dir="ltr">' + esc(r.phone || '') + '</a></div>' +
          (r.notes ? '<div class="cx-req-notes">' + esc(r.notes) + '</div>' : '') +
          '<div class="cx-req-date">' + esc(new Date(r.created_at).toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' })) + '</div>' +
          '<div class="cx-req-acts">' +
            '<input class="cx-price" id="cxPrice-' + r.id + '" placeholder="السعر اللي قلته" value="' + esc(r.price || '') + '">' +
            '<button class="btn-sm primary" data-act="cx-price" data-id="' + r.id + '">حفظ السعر</button>' +
            (r.status === 'new' ? '<button class="btn-sm" data-act="cx-done" data-id="' + r.id + '">اترد عليه ✓</button>'
              : '<button class="btn-sm" data-act="cx-new" data-id="' + r.id + '">رجّعه جديد</button>') +
            '<button class="btn-sm danger" data-act="del" data-kind="design_requests" data-id="' + r.id + '">حذف</button>' +
          '</div>' +
        '</div></div>';
    }).join('') : '<div class="empty"><span class="big">🎨</span>لسه مفيش طلبات تصميم.</div>';
    h += '</div>';
    return h;
  }

  /* ---------- reviews ---------- */
  function homeIds() {
    return String(D.settings.home_review_ids || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean);
  }
  function isHome(id) { return homeIds().indexOf(id) > -1; }
  function reviewsHTML() {
    var pend = D.reviews.filter(function (r) { return !r.is_approved; });
    var ok = D.reviews.filter(function (r) { return r.is_approved; });
    function row(r, approved) {
      var p = D.products.filter(function (x) { return x.id === r.product_id; })[0];
      return '<div class="list-item"><div class="li-main"><div class="li-name">' + esc(r.name) + ' — ' + '★'.repeat(Number(r.rating) || 5) +
        (r.is_manual ? ' <span class="tag-manual">من عندك</span>' : '') + '</div>' +
        '<div class="li-sub">' + esc(p ? p.name : (r.product_id ? 'صنف محذوف' : 'من غير صنف · الرئيسية')) + ' · ' + new Date(r.created_at).toLocaleDateString('ar-EG') + '</div>' +
        (r.comment ? '<div style="font-size:13px;color:#5C3247;margin-top:4px">' + esc(r.comment) + '</div>' : '') +
        (r.image_url ? '<a href="' + esc(r.image_url) + '" target="_blank" rel="noopener" title="افتح الصورة بالحجم الكامل"><img class="li-shot" src="' + esc(r.image_url) + '" alt=""></a>' : '') +
        '</div>' +
        '<div class="li-actions">' +
        '<button class="btn-sm" data-act="rv-edit" data-id="' + r.id + '">تعديل</button>' +
        (approved ? '<button class="btn-sm' + (isHome(r.id) ? ' primary' : '') + '" data-act="home-rev" data-id="' + r.id + '">' + (isHome(r.id) ? 'في الرئيسية ✓' : 'خليه في الرئيسية') + '</button>' : '') +
        (approved ? '<button class="btn-sm" data-act="review-set" data-id="' + r.id + '" data-val="0">إخفاء</button>'
          : '<button class="btn-sm primary" data-act="review-set" data-id="' + r.id + '" data-val="1">موافقة</button>') +
        '<button class="btn-sm danger" data-act="del" data-kind="reviews" data-id="' + r.id + '">حذف</button></div></div>';
    }
    var h = addRevForm();
    h += '<div class="hint" style="margin:0 0 12px">قسم «آراء العملاء» في الرئيسية بيظهر لوحده أول ما يبقى فيه رأي معتمد واحد. وتقدر تختار أنهي آراء تظهر فيه من تاب «الإعدادات».</div>';
    h += '<div class="panel"><h2>تقييمات مستنية موافقة (' + pend.length + ')</h2>' +
      (pend.length ? pend.map(function (r) { return row(r, false); }).join('') : '<div class="empty"><span class="big">✅</span>مفيش تقييمات مستنية.</div>') + '</div>';
    h += '<div class="panel"><h2>تقييمات ظاهرة (' + ok.length + ')</h2>' +
      (ok.length ? ok.map(function (r) { return row(r, true); }).join('') : '<div class="empty">مفيش تقييمات ظاهرة.</div>') + '</div>';
    return h;
  }

  /* ---------- إضافة رأي من عند الأدمن ---------- */
  var RV = { blob: null, preview: null, cleared: false };
  function addRevForm() {
    var e = S.revEdit || {};
    var opts = '<option value="">من غير صنف (تظهر في الرئيسية)</option>' + D.products.map(function (p) {
      return '<option value="' + p.id + '"' + (e.product_id === p.id ? ' selected' : '') + '>' + esc(p.name) + '</option>';
    }).join('');
    var stars = '';
    for (var i = 5; i >= 1; i--) {
      stars += '<option value="' + i + '"' + ((Number(e.rating) || 5) === i ? ' selected' : '') + '>' + i + ' نجوم</option>';
    }
    var thumb = '';
    var src = RV.preview || (RV.cleared ? '' : (e.image_url || ''));
    if (src) thumb = '<img class="rv-thumb" src="' + esc(src) + '" alt=""> <button class="btn-sm danger" data-act="rv-clear-img">شيل الصورة</button>';
    return '<div class="panel"><h2>' + (e.id ? 'تعديل رأي' : 'أضف رأي بنفسك') + '</h2>' +
      '<div class="hint" style="margin-bottom:12px">اكتب رأي العميل زي ما قاله بالظبط، ولو معاك سكرين من المحادثة ارفعه. الصورة بتظهر في الموقع كاملة، والزائر يدوس عليها يشوفها بحجمها.</div>' +
      '<div class="field"><label>اسم العميل</label><input id="rvName" maxlength="40" value="' + esc(e.name || '') + '"></div>' +
      '<div class="field"><label>التقييم</label><select id="rvStars">' + stars + '</select></div>' +
      '<div class="field"><label>الكلام</label><textarea id="rvText" rows="3" maxlength="400">' + esc(e.comment || '') + '</textarea></div>' +
      '<div class="field"><label>الصنف (اختياري)</label><select id="rvProd">' + opts + '</select></div>' +
      '<div class="field"><label>سكرين المحادثة (اختياري)</label>' +
        '<label class="rv-upload"><span class="rv-upload-btn">📷 ارفع صورة</span>' +
          '<input type="file" id="rvFile" class="rv-file" accept="image/*" title="ارفع صورة"></label>' +
        '<div class="rv-thumb-box" id="rvThumbBox">' + thumb + '</div>' +
      '</div>' +
      '<div class="rv-form-actions">' +
        '<button class="btn btn-primary" data-act="save-review" style="max-width:220px">' + (e.id ? 'حفظ التعديل' : 'حفظ الرأي') + '</button>' +
        (e.id ? '<button class="btn btn-ghost" data-act="rv-cancel" style="max-width:150px">إلغاء</button>' : '') +
      '</div></div>';
  }

  /* محرر الصورة: طمس الأرقام أو اقتطاع جزء قبل الحفظ */
  function openRvEditor(file) {
    var url = URL.createObjectURL(file);
    var img = new Image();
    img.onload = function () {
      var old = document.getElementById('rvEditor');
      if (old) old.remove();
      var base = document.createElement('canvas');
      var maxW = 900;
      var sc = Math.min(1, maxW / img.width);
      base.width = Math.round(img.width * sc);
      base.height = Math.round(img.height * sc);
      var bx = base.getContext('2d');
      bx.drawImage(img, 0, 0, base.width, base.height);
      var viewW = Math.min(520, base.width);
      var viewH = Math.round(base.height * viewW / base.width);

      var d = document.createElement('div');
      d.id = 'rvEditor';
      d.className = 'rv-modal';
      d.innerHTML = '<div class="rv-modal-in">' +
        '<div class="rv-modal-head">ظبط الصورة قبل الحفظ</div>' +
        '<div class="hint" style="margin:0 0 10px">' +
        (on('review_cover_phone') ? 'لو فيه أرقام تليفون أو أسماء باينة، اسحب بإيدك على المكان واختار «طمّس المكان» عشان بيانات العميل متبانش. ' : '') +
        'تقدر كمان تقتطع جزء معين بس.</div>' +
        '<div class="rv-canvas-wrap" style="width:' + viewW + 'px;height:' + viewH + 'px">' +
          '<canvas id="rvCanvas" width="' + viewW + '" height="' + viewH + '"></canvas>' +
        '</div>' +
        '<div class="rv-tools">' +
          '<button class="btn-sm" data-rv="pixel">طمّس المكان</button>' +
          '<button class="btn-sm" data-rv="crop">اقتطع للمكان ده</button>' +
          '<button class="btn-sm" data-rv="reset">رجّع الأصل</button>' +
        '</div>' +
        '<div class="rv-actions">' +
          '<button class="btn btn-primary" data-rv="use">استخدم الصورة</button>' +
          '<button class="btn btn-ghost" data-rv="cancel">إلغاء</button>' +
        '</div></div>';
      document.body.appendChild(d);

      var cv = d.querySelector('#rvCanvas');
      var cx = cv.getContext('2d');
      var sel = null, drag = null;
      function ratio() { return base.width / cv.width; }
      function paint() {
        cx.clearRect(0, 0, cv.width, cv.height);
        cx.drawImage(base, 0, 0, cv.width, cv.height);
        if (sel) {
          cx.save();
          cx.strokeStyle = '#8B0F3D';
          cx.lineWidth = 2;
          cx.setLineDash([6, 4]);
          cx.strokeRect(sel.x, sel.y, sel.w, sel.h);
          cx.fillStyle = 'rgba(139,15,61,.14)';
          cx.fillRect(sel.x, sel.y, sel.w, sel.h);
          cx.restore();
        }
      }
      function pos(ev) {
        var r = cv.getBoundingClientRect();
        var t = ev.touches ? ev.touches[0] : ev;
        return { x: Math.max(0, Math.min(cv.width, t.clientX - r.left)), y: Math.max(0, Math.min(cv.height, t.clientY - r.top)) };
      }
      function down(ev) { ev.preventDefault(); var p = pos(ev); drag = p; sel = { x: p.x, y: p.y, w: 0, h: 0 }; paint(); }
      function move(ev) {
        if (!drag) return;
        ev.preventDefault();
        var p = pos(ev);
        sel = { x: Math.min(drag.x, p.x), y: Math.min(drag.y, p.y), w: Math.abs(p.x - drag.x), h: Math.abs(p.y - drag.y) };
        paint();
      }
      function up() { drag = null; }
      cv.addEventListener('mousedown', down);
      cv.addEventListener('mousemove', move);
      window.addEventListener('mouseup', up);
      cv.addEventListener('touchstart', down, { passive: false });
      cv.addEventListener('touchmove', move, { passive: false });
      cv.addEventListener('touchend', up);
      paint();

      function selInBase() {
        if (!sel || sel.w < 6 || sel.h < 6) return null;
        var k = ratio();
        return { x: Math.round(sel.x * k), y: Math.round(sel.y * k), w: Math.round(sel.w * k), h: Math.round(sel.h * k) };
      }
      d.addEventListener('click', function (ev) {
        var b = ev.target.closest('[data-rv]');
        if (!b) return;
        var a = b.getAttribute('data-rv');
        if (a === 'cancel') { d.remove(); URL.revokeObjectURL(url); return; }
        if (a === 'reset') {
          base.width = Math.round(img.width * sc);
          base.height = Math.round(img.height * sc);
          bx.drawImage(img, 0, 0, base.width, base.height);
          sel = null; paint();
          return;
        }
        if (a === 'use' || a === 'cancel') { /* مش محتاجين تحديد */ }
        var box = (a === 'pixel' || a === 'crop') ? selInBase() : null;
        if ((a === 'pixel' || a === 'crop') && !box) { showToast('اسحب الأول على المكان اللي عايزه', true); return; }
        if (a === 'pixel') {
          var tmp = document.createElement('canvas');
          var bs = 14;
          tmp.width = Math.max(1, Math.round(box.w / bs));
          tmp.height = Math.max(1, Math.round(box.h / bs));
          tmp.getContext('2d').drawImage(base, box.x, box.y, box.w, box.h, 0, 0, tmp.width, tmp.height);
          bx.save();
          bx.imageSmoothingEnabled = false;
          bx.drawImage(tmp, 0, 0, tmp.width, tmp.height, box.x, box.y, box.w, box.h);
          bx.restore();
          sel = null; paint();
          showToast('تم طمس المكان ✓');
          return;
        }
        if (a === 'crop') {
          var nc = document.createElement('canvas');
          nc.width = box.w; nc.height = box.h;
          nc.getContext('2d').drawImage(base, box.x, box.y, box.w, box.h, 0, 0, box.w, box.h);
          base.width = box.w; base.height = box.h;
          bx.drawImage(nc, 0, 0);
          var nw = Math.min(520, base.width);
          cv.width = nw; cv.height = Math.round(base.height * nw / base.width);
          var wrap = d.querySelector('.rv-canvas-wrap');
          wrap.style.width = cv.width + 'px';
          wrap.style.height = cv.height + 'px';
          sel = null; paint();
          showToast('تم الاقتطاع ✓');
          return;
        }
        if (a === 'use') {
          base.toBlob(function (blob) {
            if (!blob) { showToast('مشكلة في الصورة', true); return; }
            RV.blob = blob;
            RV.cleared = false;
            if (RV.preview) URL.revokeObjectURL(RV.preview);
            RV.preview = URL.createObjectURL(blob);
            var box2 = document.getElementById('rvThumbBox');
            if (box2) box2.innerHTML = '<img class="rv-thumb" src="' + RV.preview + '" alt=""> <button class="btn-sm danger" data-act="rv-clear-img">شيل الصورة</button>';
            d.remove();
            URL.revokeObjectURL(url);
            showToast('الصورة جاهزة، دوس حفظ ✓');
          }, 'image/jpeg', 0.9);
        }
      });
    };
    img.onerror = function () { showToast('مش عارف أقرا الصورة دي', true); URL.revokeObjectURL(url); };
    img.src = url;
  }

  /* ---------- guests ---------- */
  function guestsHTML() {
    var pend = D.guests.filter(function (g) { return g.status === 'pending'; });
    var appr = D.guests.filter(function (g) { return g.status === 'approved'; });
    var rej = D.guests.filter(function (g) { return g.status === 'rejected'; });
    function card(g, kind) {
      var img = (g.images && g.images[0]) || '';
      var phone = String(g.phone || '').replace(/\D/g, '');
      return '<div class="list-item"><img src="' + esc(img) + '" alt="">' +
        '<div class="li-main"><div class="li-name">' + esc(g.name) + (phone ? ' · <span dir="ltr">' + esc(phone) + '</span>' : '') + '</div>' +
        (g.caption ? '<div class="li-sub">' + esc(g.caption) + '</div>' : '') +
        '<div class="li-sub">' + new Date(g.created_at).toLocaleDateString('ar-EG') + ' · ' + (g.images || []).length + ' صورة</div></div>' +
        '<div class="li-actions">' +
        (kind !== 'approved' ? '<button class="btn-sm primary" data-act="guest-set" data-id="' + g.id + '" data-val="approved">موافقة</button>' : '') +
        (kind !== 'rejected' ? '<button class="btn-sm" data-act="guest-set" data-id="' + g.id + '" data-val="rejected">رفض</button>' : '') +
        '<button class="btn-sm danger" data-act="del" data-kind="guest_works" data-id="' + g.id + '">حذف</button></div></div>';
    }
    var h = '<div class="panel"><h2>مستني موافقة (' + pend.length + ')</h2>' +
      (pend.length ? pend.map(function (g) { return card(g, 'pending'); }).join('') : '<div class="empty"><span class="big">📥</span>مفيش طلبات جديدة.</div>') + '</div>';
    h += '<div class="panel"><h2>معروض في المتجر (' + appr.length + ')</h2>' +
      (appr.length ? appr.map(function (g) { return card(g, 'approved'); }).join('') : '<div class="empty">مفيش أعمال معروضة.</div>') + '</div>';
    if (rej.length) h += '<div class="panel"><h2>مرفوض (' + rej.length + ')</h2>' + rej.map(function (g) { return card(g, 'rejected'); }).join('') + '</div>';
    return h;
  }

  /* ---------- stats ---------- */
  function statsHTML() {
    var today = new Date().toISOString().slice(0, 10);
    function sumVisits(days) {
      var from = new Date(Date.now() - (days - 1) * 864e5).toISOString().slice(0, 10);
      return D.visits.filter(function (v) { return v.day >= from; }).reduce(function (a, v) { return a + (v.visits || 0); }, 0);
    }
    var viewsTotal = D.views.reduce(function (a, v) { return a + (v.views || 0); }, 0);
    var byProduct = {};
    D.views.forEach(function (v) { byProduct[v.product_id] = (byProduct[v.product_id] || 0) + (v.views || 0); });
    var topIds = Object.keys(byProduct).sort(function (a, b) { return byProduct[b] - byProduct[a]; }).slice(0, 8);
    var h = '<div class="stats">' +
      '<div class="stat"><b>' + sumVisits(1) + '</b><span>زيارة النهاردة</span></div>' +
      '<div class="stat"><b>' + sumVisits(7) + '</b><span>آخر ٧ أيام</span></div>' +
      '<div class="stat"><b>' + sumVisits(30) + '</b><span>آخر ٣٠ يوم</span></div>' +
      '<div class="stat"><b>' + viewsTotal + '</b><span>مشاهدة صنف</span></div></div>';
    h += '<div class="panel"><h2>أكتر الأصناف اتشافاً</h2>' +
      (topIds.length ? '<div>' + topIds.map(function (id) {
        var p = D.products.filter(function (x) { return x.id === id; })[0];
        return '<div class="list-item"><div class="li-main"><div class="li-name">' + esc(p ? p.name : 'صنف محذوف') + '</div>' +
          '<div class="li-sub">' + byProduct[id] + ' مشاهدة</div></div></div>';
      }).join('') + '</div>' : '<div class="empty">لسه مفيش مشاهدات.</div>') + '</div>';
    h += '<div class="panel"><h2>الناس بحثت على إيه</h2>' +
      (D.searches.length ? '<div>' + D.searches.slice(0, 40).map(function (q) {
        var zero = !q.results_count;
        return '<div class="list-item"><div class="li-main"><div class="li-name">' + esc(q.term) + '</div>' +
          '<div class="li-sub">' + new Date(q.created_at).toLocaleDateString('ar-EG') + (zero ? ' · <b style="color:#A3154A">مفيش نتيجة</b>' : ' · ' + q.results_count + ' نتيجة') + '</div></div>' +
          '<div class="li-actions"><button class="btn-sm primary" data-act="add-from-search" data-term="' + esc(q.term) + '">ضيف صنف</button></div></div>';
      }).join('') + '</div>' : '<div class="empty">لسه محدش بحث.</div>') + '</div>';
    return h;
  }

  /* ---------- settings ---------- */
  function settingsHTML() {
    var url = cfg.SITE_URL || location.origin + location.pathname.replace('admin.html', '');
    return '<div class="panel"><h2>رمز QR للمتجر</h2>' +
      '<p class="hint" style="margin-bottom:12px">اطبع الكارت وحطه في المحل أو على البوكسات — العميل يصوره فيفتح المتجر على طول.</p>' +
      '<div class="qr-card"><div class="qn">مطبخ توتا</div><img src="assets/qr.png" alt="QR">' +
      '<div class="qu">' + esc(url) + '</div></div>' +
      '<div class="row no-print" style="justify-content:center;margin-top:14px">' +
      '<button class="btn-sm primary" data-act="print">اطبع الكارت</button>' +
      '<a class="btn-sm" href="' + esc(url) + '">افتح المتجر</a></div></div>' +
      '<div class="panel"><h2>بيانات المتجر</h2>' +
      '<div class="field"><label>رقم واتساب</label><input value="' + esc(cfg.WHATSAPP || '') + '" readonly></div>' +
      '<div class="field"><label>حساب الدخول</label><input value="' + esc(S.session && S.session.user ? S.session.user.email : '') + '" readonly></div>' +
      '<div class="hint">لتغيير رقم الواتساب أو اللينك: من ملف <code>js/config.js</code> في الريبو.</div></div>' +
      '<div class="panel"><h2>صفحة «عن توتا»</h2>' +
      '<div class="field"><label>القصة</label><textarea name="about_story" rows="3">' + esc(D.settings.about_story || '') + '</textarea></div>' +
      '<div class="field"><label>مواعيد العمل</label><input name="about_hours" value="' + esc(D.settings.about_hours || '') + '"></div>' +
      '<div class="field"><label>التوصيل والمناطق</label><input name="about_delivery" value="' + esc(D.settings.about_delivery || '') + '"></div>' +
      '<div class="field"><label>رقم واتساب الصفحة</label><input name="about_phone" value="' + esc(D.settings.about_phone || '') + '" dir="ltr"></div>' +
      '<button class="btn btn-primary" data-act="save-about" style="max-width:220px">حفظ الصفحة</button></div>' +
      '<div class="panel"><h2>إعدادات المتجر</h2>' +
      '<div class="hint" style="margin-bottom:10px">أي حاجة هنا بتتحفظ وتظهر للعميل فورًا من غير أي رفع ملفات.</div>' +
      '<label class="switch" style="margin-bottom:8px"><input type="checkbox" id="trustOn" ' + (on('trust_line_on') ? 'checked' : '') + '> سطر الثقة تحت زرار الطلب</label>' +
      '<div class="field"><label>نص سطر الثقة (كل سطر لوحده)</label><textarea id="trustText" rows="2">' + esc(D.settings.trust_line_text || DEFAULT_TRUST) + '</textarea></div>' +
      '<label class="switch" style="margin:14px 0 8px"><input type="checkbox" id="couponOn" ' + (on('coupon_on') ? 'checked' : '') + '> بانر الكوبون في الرئيسية</label>' +
      '<div class="field"><label>نص البانر</label><input id="couponText" value="' + esc(D.settings.coupon_banner_text || '') + '" placeholder="🎁 كوبون أول طلب: TOTA10 — خصم ١٠٪"></div>' +
      '<label class="switch" style="margin:14px 0 8px"><input type="checkbox" id="homeRevOn" ' + (on('home_reviews_on') ? 'checked' : '') + '> قسم آراء العملاء في الرئيسية</label>' +
      '<label class="switch" style="margin:6px 0"><input type="checkbox" id="manualRevOn" ' + (on('manual_reviews_on') ? 'checked' : '') + '> الآراء اللي بضيفها بنفسي تظهر في الموقع</label>' +
      '<label class="switch" style="margin:6px 0 8px"><input type="checkbox" id="coverPhone" ' + (on('review_cover_phone') ? 'checked' : '') + '> طمس أرقام التليفون في سكرين المحادثات (تنبيه قبل الحفظ)</label>' +
      '<div class="hint">يظهر تلقائيًا أول ما يبقى فيه رأي معتمد واحد. تختار أنهي آراء تظهر من تاب «التقييمات».</div>' +
      '<label class="switch" style="margin:14px 0 8px"><input type="checkbox" id="calcOn" ' + (on('calc_on') ? 'checked' : '') + '> حاسبة الكمية للمناسبات</label>' +
      '<div class="grid2"><div class="field"><label>حصة الفرد (بالجرام)</label><input id="calcGrams" type="number" min="50" max="500" step="10" value="' + esc(Number(D.settings.grams_per_person) || 150) + '"><div class="hint">١٥٠ جرام للفرد = حوالي ٦ أفراد لكل كيلو.</div></div>' +
      '<div class="field"><label>عدد الأفراد الافتراضي</label><input id="calcPeople" type="number" min="1" max="500" value="' + esc(Number(D.settings.calc_default_people) || 20) + '"></div></div>' +
      '<label class="switch" style="margin:14px 0 8px"><input type="checkbox" id="pwaOn" ' + (on('pwa_on') ? 'checked' : '') + '> بانر «ثبّت المتجر كتطبيق»</label>' +
      '<div class="field"><label>نص البانر</label><input id="pwaText" value="' + esc(D.settings.pwa_text || DEFAULT_PWA) + '"></div>' +
      '<button class="btn btn-primary" data-act="save-shop" style="max-width:220px;margin-top:8px">حفظ إعدادات المتجر</button></div>' +
      '<div class="panel"><h2>طلب تصميم خاص</h2>' +
      '<div class="hint" style="margin-bottom:10px">العميل يرفع صورة التصميم اللي عاجبه وتوصلك في تاب «طلبات التصميم» مع رقمه وصورته — وانت تحدد السعر وترد عليه على واتساب. مفيش أي سعر بيتحسب لوحده.</div>' +
      '<label class="switch"><input type="checkbox" id="cxOn" ' + (on('custom_on') ? 'checked' : '') + '> فعّل «اطلب تصميمك» في المتجر</label>' +
      '<div class="field"><label>عنوان الصفحة</label><input id="cxTitle" value="' + esc(D.settings.custom_title || 'اطلب تصميمك') + '"></div>' +
      '<div class="field"><label>الجملة التوضيحية</label><textarea id="cxIntro" rows="2">' + esc(D.settings.custom_intro || 'عندك تصميم أو صورة عاجبتك وعايزها تتعمل؟ ارفع الصورة واكتب ملاحظاتك، وإحنا نبعتلك السعر على واتساب.') + '</textarea></div>' +
      '<button class="btn btn-primary" data-act="save-custom" style="max-width:220px">حفظ الإعدادات</button></div>' +
      '<div class="panel"><h2>الطلبات</h2>' +
      '<div class="field" style="max-width:260px"><label>أقل مدة تحضير (بالساعات)</label>' +
      '<input id="leadHours" type="number" min="0" max="720" step="1" value="' + esc(Number(D.settings.lead_hours) >= 0 && D.settings.lead_hours != null ? D.settings.lead_hours : 24) + '">' +
      '<div class="hint">العميل مش هيقدر يختار يوم قبل المدة دي. 24 = يختار من بكرة. 0 = يقدر يطلب نفس اليوم.</div></div>' +
      '<button class="btn btn-primary" data-act="save-orders" style="max-width:220px">حفظ إعدادات الطلبات</button></div>' +
      '<div class="panel"><h2>تغيير كلمة السر</h2>' +
      '<div class="grid3"><div class="field"><label>كلمة السر الجديدة</label><div class="pw-wrap"><input type="password" id="pwNew" autocomplete="new-password"><button type="button" class="pw-eye" data-act="toggle-pw" data-target="pwNew" aria-label="إظهار كلمة السر">👁</button></div></div>' +
      '<div class="field"><label>تأكيد كلمة السر</label><div class="pw-wrap"><input type="password" id="pwNew2" autocomplete="new-password"><button type="button" class="pw-eye" data-act="toggle-pw" data-target="pwNew2" aria-label="إظهار كلمة السر">👁</button></div></div>' +
      '<div class="field" style="display:flex;align-items:flex-end"><button class="btn-sm primary" data-act="change-pw" style="width:100%;padding:12px">حفظ كلمة السر</button></div></div>' +
      '<div id="pwMsg"></div>' +
      '<div class="hint">٨ حروف على الأقل. لو نسيت كلمة السر، تواصل مع الدعم لإعادة تعيينها.</div></div>' +
      '<div class="panel"><h2>أكواد الخصم</h2>' +
      '<div class="row" style="align-items:flex-end"><div class="field grow" style="margin:0"><label>الكود</label><input id="codeNew" placeholder="TOTA10" style="text-transform:uppercase"></div>' +
      '<div class="field" style="margin:0;max-width:110px"><label>النسبة %</label><input id="codePct" type="number" min="1" max="90" value="10"></div>' +
      '<div class="field" style="margin:0;max-width:200px"><label>ينتهي في</label><input id="codeEnd" type="date"></div>' +
      '<div class="field" style="margin:0;max-width:110px"><label>أقصى استخدام</label><input id="codeMax" type="number" min="1" placeholder="بدون"></div>' +
      '<button class="btn-sm primary" data-act="add-code">إضافة كود</button></div>' +
      (D.codes.length ? '<div style="margin-top:12px">' + D.codes.map(function (c) {
        return '<div class="list-item"><div class="li-main"><div class="li-name" dir="ltr">' + esc(c.code) + ' — ' + c.percent + '%</div>' +
          '<div class="li-sub">استُخدم ' + c.used_count + (c.max_uses ? ' من ' + c.max_uses : '') + (c.expires_at ? ' · ينتهي ' + new Date(c.expires_at).toLocaleDateString('ar-EG') : '') + (c.is_active ? '' : ' · متوقف') + '</div></div>' +
          '<div class="li-actions"><button class="btn-sm danger" data-act="del" data-kind="discount_codes" data-id="' + c.id + '">حذف</button></div></div>';
      }).join('') + '</div>' : '<div class="empty" style="margin-top:10px">مفيش أكواد.</div>') + '</div>';
  }

  /* ---------- uploads ---------- */
  /* المسار الداخلي للملف من رابطه العام — عشان نقدر نمسحه من التخزين */
  function storagePath(url) {
    var m = String(url || '').match(/\/object\/public\/media\/(.+)$/);
    return m ? decodeURIComponent(m[1]) : null;
  }
  function removeStorage(urls) {
    var paths = (urls || []).map(storagePath).filter(Boolean);
    if (!paths.length) return Promise.resolve();
    return sb.storage.from('media').remove(paths).catch(function () {});
  }
  /* يصغّر الصورة قبل الرفع */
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
          }, 'image/jpeg', 0.88);
        } catch (e) { URL.revokeObjectURL(url); resolve(file); }
      };
      img.onerror = function () { URL.revokeObjectURL(url); resolve(file); };
      img.src = url;
    });
  }
  function uploadImage(file) {
    if (!/^image\//.test(file.type)) return Promise.reject(new Error('الملف لازم يكون صورة'));
    if (file.size > 5 * 1024 * 1024) return Promise.reject(new Error('الصورة أكبر من 5 ميجا'));
    var ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '');
    var path = 'media/' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.' + ext;
    return shrinkImage(file, 1800).then(function (body) {
      return sb.storage.from('media').upload(path, body, { contentType: body.type || file.type, cacheControl: '31536000', upsert: false });
    }).then(function (res) {
      if (res.error) throw res.error;
      var pub = sb.storage.from('media').getPublicUrl(path);
      return pub.data.publicUrl;
    });
  }

  /* ---------- actions ---------- */
  function handleClick(e) {
    var el = e.target.closest('[data-act]');
    if (!el) return;
    var act = el.getAttribute('data-act');
    if (act === 'toggle-pw') {
      var inp = document.getElementById(el.getAttribute('data-target') || 'loginPw');
      if (!inp) return;
      inp.type = inp.type === 'password' ? 'text' : 'password';
      el.textContent = inp.type === 'password' ? '👁' : '🙈';
      return;
    }
    if (act === 'tab') { S.tab = el.getAttribute('data-tab'); S.editing = null; render(); return; }
    if (act === 'signout') { sb.auth.signOut().then(function () { S.session = null; render(); }); return; }
    if (act === 'new-product') { S.editing = { type: 'product', data: { images: [], sizes: [], is_active: true, sort_order: D.products.length } }; refreshTab(); return; }
    if (act === 'edit-product') {
      var p = D.products.filter(function (x) { return x.id === el.getAttribute('data-id'); })[0];
      S.editing = { type: 'product', data: Object.assign({}, p) }; refreshTab(); return;
    }
    if (act === 'save-product') { saveProduct(); return; }
    if (act === 'cancel') { S.editing = null; render(); return; }
    if (act === 'add-size') { document.getElementById('sizesBox').insertAdjacentHTML('beforeend', sizeRowHTML({})); return; }
    if (act === 'rm-size') { el.closest('.sz-row').remove(); return; }
    if (act === 'cover-img') {
      var ci = Number(el.getAttribute('data-i'));
      var arr = (S.editing.data.images || []).slice();
      var picked = arr.splice(ci, 1)[0];
      if (picked) arr.unshift(picked);
      S.editing.data.images = arr;
      refreshImgs(); return;
    }
    if (act === 'mv-img') {
      var mi = Number(el.getAttribute('data-i'));
      var dir = Number(el.getAttribute('data-dir'));
      var list = (S.editing.data.images || []).slice();
      var to = mi + dir;
      if (to >= 0 && to < list.length) {
        var tmp = list[mi]; list[mi] = list[to]; list[to] = tmp;
        S.editing.data.images = list;
        refreshImgs();
      }
      return;
    }
    if (act === 'rm-img') {
      var i = Number(el.getAttribute('data-i'));
      var gone = (S.editing.data.images || [])[i];
      S.editing.data.images = (S.editing.data.images || []).filter(function (_, k) { return k !== i; });
      refreshImgs();
      removeStorage([gone]); return;
    }
    if (act === 'new-category') { S.editing = { type: 'category', data: { sort_order: D.categories.length } }; refreshTab(); return; }
    if (act === 'edit-category') {
      var c = D.categories.filter(function (x) { return x.id === el.getAttribute('data-id'); })[0];
      S.editing = { type: 'category', data: Object.assign({}, c) }; refreshTab(); return;
    }
    if (act === 'save-category') { saveCategory(); return; }
    if (act === 'new-recipe') { S.editing = { type: 'recipe', data: { ingredients: [], steps: [], is_active: true } }; refreshTab(); return; }
    if (act === 'edit-recipe') {
      var r = D.recipes.filter(function (x) { return x.id === el.getAttribute('data-id'); })[0];
      S.editing = { type: 'recipe', data: Object.assign({}, r) }; refreshTab(); return;
    }
    if (act === 'save-recipe') { saveRecipe(); return; }
    if (act === 'add-ing') { document.getElementById('ingsBox').insertAdjacentHTML('beforeend', ingRowHTML({})); return; }
    if (act === 'rm-ing') { el.closest('.ing-row').remove(); return; }
    if (act === 'add-step') { document.getElementById('stepsBox').insertAdjacentHTML('beforeend', stepRowHTML('')); return; }
    if (act === 'rm-step') { el.closest('.step-row').remove(); return; }
    if (act === 'rm-recipe-img') { S.editing.data.image = null; document.getElementById('recipeImgBox').innerHTML = ''; return; }
    if (act === 'upload-works') { uploadWorks(); return; }
    if (act === 'print') { window.print(); return; }
    if (act === 'toggle') {
      var payload = {};
      payload[el.getAttribute('data-field')] = el.getAttribute('data-val') === '1';
      sb.from('products').update(payload).eq('id', el.getAttribute('data-id')).then(function (res) {
        if (res.error) { showToast('مشكلة: ' + res.error.message, true); return; }
        loadAll().then(render);
      });
      return;
    }
    if (act === 'guest-set') {
      sb.from('guest_works').update({ status: el.getAttribute('data-val') }).eq('id', el.getAttribute('data-id')).then(function (res) {
        if (res.error) { showToast('مشكلة: ' + res.error.message, true); return; }
        showToast(el.getAttribute('data-val') === 'approved' ? 'تمت الموافقة ✓' : 'تم الرفض');
        loadAll().then(render);
      });
      return;
    }
    if (act === 'add-from-search') {
      S.editing = { type: 'product', data: { name: el.getAttribute('data-term'), images: [], sizes: [], is_active: true, sort_order: D.products.length } };
      S.tab = 'products'; refreshTab(); return;
    }
    if (act === 'save-about') {
      var box = document.getElementById('tabBody');
      var pairs = ['about_story', 'about_hours', 'about_delivery', 'about_phone'].map(function (k) {
        return { key: k, value: box.querySelector('[name="' + k + '"]').value };
      });
      sb.from('settings').upsert(pairs).then(function (res) {
        if (res.error) { showToast('مشكلة: ' + res.error.message, true); return; }
        showToast('تم حفظ صفحة «عن توتا» ✓');
        loadAll().then(render);
      });
      return;
    }
    if (act === 'home-rev') {
      var rid = el.getAttribute('data-id');
      var ids = homeIds();
      var at = ids.indexOf(rid);
      if (at > -1) ids.splice(at, 1); else ids.push(rid);
      sb.from('settings').upsert([{ key: 'home_review_ids', value: ids.join(',') }]).then(function (res) {
        if (res.error) { showToast('مشكلة: ' + res.error.message, true); return; }
        showToast(ids.length ? 'تم التحديث ✓' : 'اتشال من الرئيسية');
        loadAll().then(render);
      });
      return;
    }
    if (act === 'save-shop') {
      var sbx = document.getElementById('tabBody');
      function val(id) { var e = document.getElementById(id); return e ? e.value : ''; }
      function chk(id) { var e = document.getElementById(id); return e && e.checked ? '1' : '0'; }
      var grams = Math.max(50, Math.min(500, Number(val('calcGrams')) || 150));
      var pairs = [
        { key: 'trust_line_on', value: chk('trustOn') },
        { key: 'trust_line_text', value: val('trustText').trim() || DEFAULT_TRUST },
        { key: 'coupon_on', value: chk('couponOn') },
        { key: 'coupon_banner_text', value: val('couponText').trim() },
        { key: 'home_reviews_on', value: chk('homeRevOn') },
        { key: 'manual_reviews_on', value: chk('manualRevOn') },
        { key: 'review_cover_phone', value: chk('coverPhone') },
        { key: 'calc_on', value: chk('calcOn') },
        { key: 'grams_per_person', value: String(grams) },
        { key: 'calc_default_people', value: String(Math.max(1, Math.min(500, Number(val('calcPeople')) || 20))) },
        { key: 'pwa_on', value: chk('pwaOn') },
        { key: 'pwa_text', value: val('pwaText').trim() || DEFAULT_PWA }
      ];
      sb.from('settings').upsert(pairs).then(function (res) {
        if (res.error) { showToast('مشكلة: ' + res.error.message, true); return; }
        showToast('تم حفظ إعدادات المتجر ✓');
        loadAll().then(render);
      });
      return;
    }
    if (act === 'save-orders') {
      var lhEl = document.getElementById('leadHours');
      var lh = Math.max(0, Math.min(720, Number(lhEl && lhEl.value) || 0));
      sb.from('settings').upsert([{ key: 'lead_hours', value: String(lh) }]).then(function (res) {
        if (res.error) { showToast('مشكلة: ' + res.error.message, true); return; }
        showToast('تم حفظ إعدادات الطلبات ✓');
        loadAll().then(render);
      });
      return;
    }
    if (act === 'change-pw') {
      var p1 = (document.getElementById('pwNew').value || '');
      var p2 = (document.getElementById('pwNew2').value || '');
      var msgBox = document.getElementById('pwMsg');
      function say(txt, ok) {
        if (!msgBox) return;
        msgBox.innerHTML = '<div class="notice ' + (ok ? 'ok' : 'err') + '">' + txt + '</div>';
        msgBox.scrollIntoView({ block: 'nearest' });
      }
      if (!p1) { say('اكتب كلمة السر الجديدة الأول.', false); return; }
      if (p1.length < 8) { say('كلمة السر لازم ٨ حروف على الأقل (انت كتبت ' + p1.length + ').', false); return; }
      if (p1 !== p2) { say('كلمتين السر مش زي بعض — اكتبهم تاني بالظبط.', false); return; }
      say('بنحفظ…', true);
      sb.auth.updateUser({ password: p1 }).then(function (res) {
        if (res.error) {
          say('ماحصلش تغيير: ' + (res.error.message || 'حاول تاني'), false);
          return;
        }
        document.getElementById('pwNew').value = '';
        document.getElementById('pwNew2').value = '';
        say('✅ تم تغيير كلمة السر — الكلمة الجديدة فعّالة من دلوقتي. استخدمها في الدخول المرة الجاية.', true);
      });
      return;
    }
    if (act === 'add-code') {
      var code = (document.getElementById('codeNew').value || '').trim().toUpperCase();
      var pct = Number(document.getElementById('codePct').value) || 0;
      var end = document.getElementById('codeEnd').value;
      var maxU = Number(document.getElementById('codeMax').value) || null;
      if (!code || pct < 1) { showToast('اكتب الكود والنسبة', true); return; }
      sb.from('discount_codes').insert({
        code: code, percent: pct, is_active: true,
        expires_at: end ? new Date(end + 'T23:59:59').toISOString() : null,
        max_uses: maxU
      }).then(function (res) {
        if (res.error) { showToast('مشكلة: ' + (res.error.message || ''), true); return; }
        showToast('تمت إضافة الكود ✓');
        loadAll().then(render);
      });
      return;
    }
    if (act === 'review-set') {
      sb.from('reviews').update({ is_approved: el.getAttribute('data-val') === '1' }).eq('id', el.getAttribute('data-id')).then(function (res) {
        if (res.error) { showToast('مشكلة: ' + res.error.message, true); return; }
        showToast('تم التحديث ✓');
        loadAll().then(render);
      });
      return;
    }
    if (act === 'move') {
      var kind = el.getAttribute('data-kind');
      var list = D[kind].slice();
      var idx = list.findIndex(function (x) { return x.id === el.getAttribute('data-id'); });
      var j = idx + Number(el.getAttribute('data-dir'));
      if (idx < 0 || j < 0 || j >= list.length) return;
      var a = list[idx], b = list[j];
      Promise.all([
        sb.from(kind).update({ sort_order: j }).eq('id', a.id),
        sb.from(kind).update({ sort_order: idx }).eq('id', b.id)
      ]).then(function () { loadAll().then(render); });
      return;
    }
    if (act === 'cx-price') {
      var cpid = el.getAttribute('data-id');
      var cpin = document.getElementById('cxPrice-' + cpid);
      sb.from('design_requests').update({ price: (cpin ? cpin.value.trim() : '') || null }).eq('id', cpid).then(function (res) {
        if (res.error) { showToast('مشكلة: ' + res.error.message, true); return; }
        showToast('تم حفظ السعر ✓');
        loadAll().then(render);
      });
      return;
    }
    if (act === 'cx-done' || act === 'cx-new') {
      var csid = el.getAttribute('data-id');
      sb.from('design_requests').update({ status: act === 'cx-done' ? 'done' : 'new' }).eq('id', csid).then(function (res) {
        if (res.error) { showToast('مشكلة: ' + res.error.message, true); return; }
        loadAll().then(render);
      });
      return;
    }
    if (act === 'save-custom') {
      function cval(id) { var e = document.getElementById(id); return e ? e.value : ''; }
      var cpairs = [
        { key: 'custom_on', value: document.getElementById('cxOn') && document.getElementById('cxOn').checked ? '1' : '0' },
        { key: 'custom_title', value: cval('cxTitle').trim() || 'اطلب تصميمك' },
        { key: 'custom_intro', value: cval('cxIntro').trim() }
      ];
      sb.from('settings').upsert(cpairs).then(function (res) {
        if (res.error) { showToast('مشكلة: ' + res.error.message, true); return; }
        showToast('تم حفظ إعدادات طلب التصميم ✓');
        loadAll().then(render);
      });
      return;
    }
    if (act === 'rv-edit') {
      var rid = el.getAttribute('data-id');
      var rev = D.reviews.filter(function (r) { return r.id === rid; })[0];
      if (!rev) return;
      S.revEdit = rev;
      RV = { blob: null, preview: null, cleared: false };
      render();
      window.scrollTo(0, 0);
      return;
    }
    if (act === 'rv-cancel') {
      S.revEdit = null;
      RV = { blob: null, preview: null, cleared: false };
      render();
      return;
    }
    if (act === 'rv-clear-img') {
      RV.blob = null;
      if (RV.preview) { URL.revokeObjectURL(RV.preview); RV.preview = null; }
      RV.cleared = true;
      var tb = document.getElementById('rvThumbBox');
      if (tb) tb.innerHTML = '<div class="li-sub">مفيش صورة</div>';
      return;
    }
    if (act === 'save-review') {
      var rvName = (document.getElementById('rvName') || {}).value || '';
      var rvText = (document.getElementById('rvText') || {}).value || '';
      var rvStars = Number((document.getElementById('rvStars') || {}).value) || 5;
      var rvProd = (document.getElementById('rvProd') || {}).value || null;
      rvName = rvName.trim().slice(0, 40);
      rvText = rvText.trim().slice(0, 400);
      var editing = S.revEdit && S.revEdit.id;
      var oldImg = editing ? (S.revEdit.image_url || null) : null;
      if (!rvName) { showToast('اكتب اسم العميل الأول', true); return; }
      if (!rvText && !RV.blob && !oldImg) { showToast('اكتب الرأي أو ارفع صورة', true); return; }
      el.disabled = true;
      el.textContent = 'بنحفظ…';
      var job;
      if (RV.blob) {
        var f = new File([RV.blob], 'review-' + Date.now() + '.jpg', { type: RV.blob.type || 'image/jpeg' });
        job = uploadImage(f).then(function (u) {
          if (oldImg && oldImg !== u) removeStorage([oldImg]);
          return u;
        });
      } else {
        job = Promise.resolve(RV.cleared ? null : oldImg);
      }
      job.then(function (imgUrl) {
        var payload = { name: rvName, rating: Math.max(1, Math.min(5, rvStars)), comment: rvText || null, product_id: rvProd, image_url: imgUrl || null };
        if (editing) {
          return sb.from('reviews').update(payload).eq('id', editing);
        }
        payload.is_approved = true;
        payload.is_manual = true;
        return sb.from('reviews').insert(payload);
      }).then(function (res) {
        if (res && res.error) { el.disabled = false; el.textContent = editing ? 'حفظ التعديل' : 'حفظ الرأي'; showToast('مشكلة: ' + res.error.message, true); return; }
        showToast(editing ? 'تم تعديل الرأي ✓' : 'تم حفظ الرأي ✓');
        S.revEdit = null;
        RV = { blob: null, preview: null, cleared: false };
        loadAll().then(render);
      }).catch(function (err) {
        el.disabled = false;
        el.textContent = editing ? 'حفظ التعديل' : 'حفظ الرأي';
        showToast('فشل: ' + (err && err.message ? err.message : 'حاول تاني'), true);
      });
      return;
    }
    if (act === 'del') {
      var kind2 = el.getAttribute('data-kind');
      var id = el.getAttribute('data-id');
      var labels = { products: 'الصنف', categories: 'القسم', recipes: 'الوصفة', works: 'الصورة', reviews: 'التقييم', guest_works: 'العمل', discount_codes: 'الكود', design_requests: 'طلب التصميم' };
      if (!window.confirm('متأكد من حذف ' + (labels[kind2] || 'العنصر') + '؟')) return;
      var doomed = kind2 === 'works' ? (D.works.filter(function (w) { return w.id === id; })[0] || {}).image
        : (kind2 === 'design_requests' ? (D.design.filter(function (w) { return w.id === id; })[0] || {}).image_url
        : (kind2 === 'reviews' ? (D.reviews.filter(function (w) { return w.id === id; })[0] || {}).image_url : null));
      sb.from(kind2).delete().eq('id', id).then(function (res) {
        if (res.error) { showToast('مشكلة في الحذف: ' + res.error.message, true); return; }
        showToast('تم الحذف');
        removeStorage([doomed]);
        loadAll().then(render);
      });
      return;
    }
  }

  function imgsHTML(imgs) {
    imgs = imgs || [];
    return imgs.map(function (src, i) {
      return '<div class="im' + (i === 0 ? ' cover' : '') + '">' +
        '<img src="' + esc(src) + '" alt="">' +
        (i === 0 ? '<span class="im-cover">الغلاف</span>' : '') +
        '<button data-act="rm-img" data-i="' + i + '" title="حذف الصورة">×</button>' +
        '<div class="im-tools">' +
          (i > 0 ? '<button data-act="cover-img" data-i="' + i + '" title="خليها الغلاف">★</button>' : '') +
          (i > 0 ? '<button data-act="mv-img" data-i="' + i + '" data-dir="-1" title="قدّم صورة">→</button>' : '') +
          (i < imgs.length - 1 ? '<button data-act="mv-img" data-i="' + i + '" data-dir="1" title="أخّر صورة">←</button>' : '') +
        '</div></div>';
    }).join('');
  }

  function refreshImgs() {
    var box = document.getElementById('imgsBox');
    if (!box) return;
    box.innerHTML = imgsHTML((S.editing.data && S.editing.data.images) || []);
  }

  function handleChange(e) {
    var t = e.target;
    if (t.id === 'imgInput') {
      var files = Array.prototype.slice.call(t.files || []);
      if (!files.length) return;
      var status = document.getElementById('imgStatus');
      S.editing.data.images = S.editing.data.images || [];
      var chain = Promise.resolve();
      files.forEach(function (f) {
        chain = chain.then(function () {
          if (status) status.textContent = 'بنرفع ' + f.name + '…';
          return uploadImage(f).then(function (url) { S.editing.data.images.push(url); refreshImgs(); })
            .catch(function (err) { showToast('فشل رفع صورة: ' + (err.message || ''), true); });
        });
      });
      chain.then(function () { if (status) status.textContent = 'تم رفع ' + files.length + ' صورة ✓'; t.value = ''; });
      return;
    }
    if (t.id === 'rvFile') {
      var rf = (t.files || [])[0];
      if (!rf) return;
      if (!/^image\//.test(rf.type)) { showToast('الملف لازم يكون صورة', true); t.value = ''; return; }
      openRvEditor(rf);
      t.value = '';
      return;
    }
    if (t.id === 'recipeImgInput') {
      var f = (t.files || [])[0];
      if (!f) return;
      var st = document.getElementById('recipeImgStatus');
      if (st) st.textContent = 'بنرفع…';
      uploadImage(f).then(function (url) {
        S.editing.data.image = url;
        document.getElementById('recipeImgBox').innerHTML = '<div class="im"><img src="' + esc(url) + '"><button data-act="rm-recipe-img">×</button></div>';
        if (st) st.textContent = 'تم ✓';
      }).catch(function (err) { if (st) st.textContent = 'فشل: ' + (err.message || ''); });
      return;
    }
  }

  function uploadWorks() {
    var input = document.getElementById('workInput');
    var capEl = document.getElementById('workCaption');
    var files = Array.prototype.slice.call((input && input.files) || []);
    if (!files.length) { showToast('اختار صور الأول', true); return; }
    var caption = capEl ? capEl.value.trim() : '';
    var chain = Promise.resolve();
    var done = 0;
    files.forEach(function (f) {
      chain = chain.then(function () {
        return uploadImage(f).then(function (url) {
          return sb.from('works').insert({ image: url, caption: caption, is_active: true, sort_order: D.works.length + done });
        }).then(function () { done++; });
      }).catch(function (err) { showToast('فشل رفع صورة: ' + (err.message || ''), true); });
    });
    chain.then(function () {
      showToast('تم رفع ' + done + ' صورة ✓');
      if (input) input.value = '';
      if (capEl) capEl.value = '';
      loadAll().then(render);
    });
  }

  function handleSubmit(e) {
    if (e.target.id === 'loginForm') {
      e.preventDefault();
      var f = e.target;
      var msg = document.getElementById('loginMsg');
      var rem = document.getElementById('rememberMe');
      try { localStorage.setItem('tota_remember', rem && rem.checked ? '1' : '0'); } catch (err) {}
      msg.innerHTML = '<div class="notice">بندخل…</div>';
      signIn(f.username.value.trim(), (f.password.value || '').trim()).then(function (res) {
        if (res.error) {
          msg.innerHTML = '<div class="notice err">اسم المستخدم أو كلمة السر غلط.</div>';
          return;
        }
        S.session = res.data.session;
        loadAll().then(render);
      });
    }
  }

  root.addEventListener('input', function () { window.__totaDirty = true; });
  root.addEventListener('click', handleClick);
  root.addEventListener('change', handleChange);
  root.addEventListener('submit', handleSubmit);

  /* لو الجلسة علّقت في الشبكة بنفتح شاشة الدخول بدل ما الشاشة تفضل معلّقة */
  var sessionGuard = new Promise(function (resolve) {
    setTimeout(function () { resolve({ data: { session: null }, timedOut: true }); }, 12000);
  });
  Promise.race([sb.auth.getSession(), sessionGuard]).then(function (res) {
    S.session = (res && res.data) ? res.data.session : null;
    S.ready = true;
    boot();
    if (window.__totaBootOk) window.__totaBootOk();
  }).catch(function () {
    S.session = null; S.ready = true;
    boot();
    if (window.__totaBootOk) window.__totaBootOk();
  });
  sb.auth.onAuthStateChange(function (_evt, session) {
    S.session = session;
    if (S.ready) boot();
  });
})();
