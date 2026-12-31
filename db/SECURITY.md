# قاعدة الأمان لمشروع مطبخ توتا (Supabase)

دي القاعدة الثابتة لأي جدول أو bucket جديد على المشروع `xyfjyimwfrqiotqoghzk`. ممنوع أي استثناء من غير قرار صريح من صاحب المشروع.

## 1. الكتابة للمالك بس
- كل جدول فيه بيانات المتجر لازم يكون فيه دالة `public.is_owner()` (موجودة في `db/setup.sql`) وهي اللي بتتحقق من `auth.uid() = '<admin uid>'`.
- سياسات الكتابة (INSERT / UPDATE / DELETE / ALL) تكون دايمًا:
  `to authenticated using (public.is_owner()) with check (public.is_owner())`
- ممنوع نهائيًا أي سياسة كتابة بالشكل `to authenticated using (true) with check (true)`.
- سياسات القراءة للمستخدم المسجل تكون `using (public.is_owner())` كمان، إلا لو فيه سبب مكتوب هنا.

## 2. القراءة العامة (anon) مسموحة بالقدر اللي المتجر محتاجه بس
- `categories`, `products`, `works`, `recipes`: `using (is_active)`.
- `reviews`: قراءة `is_approved`، وإدخال عام بشرط `is_approved = false` وطول الاسم والتقييم.
- `guest_works`: قراءة `status = 'approved'`، وإدخال عام بشرط `status = 'pending'` وطول الاسم.
- `settings`: قراءة عامة (بيانات المتجر اللي بتظهر في الصفحة).
- `site_visits`, `product_views`, `search_logs`, `discount_codes`: مفيش قراءة عامة. الكتابة بتتم عن طريق دوال `security definer` فقط.

## 3. التخزين (bucket `media`)
- قراءة الملفات نفسها عامة عن طريق الرابط العام (`/object/public/media/...`) لأن الـ bucket عام — ده مش محتاج سياسة قراءة.
- مفيش سياسة قراءة (SELECT) للـ anon على `storage.objects` خالص، عشان محدش يقدر يعمل list لكل الملفات اللي في الـ bucket. القراءة في الجداول للمالك بس: `media_read_owner` = `to authenticated using (bucket_id = 'media' and public.is_owner())`.
- إدخال عام مسموح في مجلد `guest/` فقط (رفع أعمال الضيوف).
- إدخال/تعديل/حذف للمالك بس: `bucket_id = 'media' and public.is_owner()`.
- ممنوع حذف صفوف من `storage.objects` بالـ SQL مباشرة (Supabase بيمنعها)؛ الحذف من لوحة التخزين أو Storage API.

## 4. التسجيل
- تسجيل المستخدمين الجدد مقفول (`Allow new users to sign up` = off). الحساب الوحيد هو حساب الأدمن.
- تأكيد الإيميل مفعّل زي ما هو.
- أي مستخدم جديد لازم يتعمل يدويًا من لوحة Supabase، ويتشال بعد الاختبار.

## 5. قبل أي نشر
- أي جدول/دالة/bucket جديد يتراجع على القواعد دي قبل ما يترفع.
- اختبار سريع: قراءة anon شغالة، كتابة anon مرفوضة، كتابة مالك مسموحة.

## 6. ملفات قاعدة البيانات
- `db/setup.sql`: مرآة كاملة للمشروع الحقيقي — الجداول والأعمدة والقيود والسياسات والدوال والـ triggers والصلاحيات والـ bucket. آمن إنه يتنفذ تاني، ومفيهوش أي بيانات تجريبية.
- **تنبيه أمني:** كل الدوال `security definer` في المشروع (زي `use_code` و `log_visit` و `check_code`) صلاحية تنفيذها مفتوحة لـ `PUBLIC` افتراضيًا في Postgres، يعني أي حد يقدر يناديها. ده الوضع الحالي اللي التطبيق شغال بيه. أي إعادة بناء لازم تراجع التنفيذ ده، وتقفل `revoke execute ... from public` للدوال اللي مش المفروض تتنادى من الـ anon.
- `db/seed.sql`: البيانات التجريبية بس، وبتتحط لو الجداول فاضية. متشغّلوش على مشروع فيه أصناف حقيقية إلا لو قصدت تصفيرها (فيه سطر truncate معلّق للغرض ده).
