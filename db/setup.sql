
-- =========================================================
--  مطبخ توتا — قاعدة البيانات (Supabase / Postgres)
-- =========================================================
create extension if not exists pgcrypto;

-- الأقسام
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  icon text default '🍰',
  sort_order int not null default 0,
  is_active boolean not null default true,
  is_special boolean not null default false,
  created_at timestamptz not null default now()
);

-- الأصناف
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  category_id uuid references public.categories(id) on delete set null,
  name text not null,
  description text,
  price numeric(10,2) not null default 0,
  unit text default 'كيلو',
  sizes jsonb not null default '[]'::jsonb,
  images text[] not null default '{}',
  discount_percent int not null default 0,
  stock_qty integer,
  discount_ends_at timestamptz,
  is_featured boolean not null default false,
  is_active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

-- أعمالي (صور الشغل)
create table if not exists public.works (
  id uuid primary key default gen_random_uuid(),
  image text not null,
  caption text,
  sort_order int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- الوصفات
create table if not exists public.recipes (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  category text,
  description text,
  image text,
  base_servings int not null default 4,
  prep_minutes int,
  ingredients jsonb not null default '[]'::jsonb,
  steps jsonb not null default '[]'::jsonb,
  tip text,
  is_active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

-- تقييمات العملاء
create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  product_id uuid references public.products(id) on delete cascade,
  name text not null,
  rating int not null default 5 check (rating between 1 and 5),
  comment text,
  is_approved boolean not null default false,
  created_at timestamptz not null default now()
);

-- ============ الصلاحيات (RLS) ============
alter table public.categories enable row level security;
alter table public.products   enable row level security;
alter table public.works      enable row level security;
alter table public.recipes    enable row level security;
alter table public.reviews    enable row level security;

grant usage on schema public to anon, authenticated;
grant select on public.categories, public.products, public.works, public.recipes, public.reviews to anon;
grant select, insert, update, delete on public.categories, public.products, public.works, public.recipes, public.reviews to authenticated;

-- العميل يقرأ الظاهر بس، الأدمن يقرأ ويكتب كل حاجة
-- =========================================================
--  الأمان: كل الكتابة للمالك بس (auth.uid = صاحب المتجر)
--  ملاحظة: القاعدة دي هي نفسها المطبقة على المشروع الحقيقي — أي جدول جديد يلتزم بها.
-- =========================================================
create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() = '45f86ad5-bb81-481f-bcaf-90ef8e6618b5'::uuid
$$;
grant execute on function public.is_owner() to anon, authenticated;

drop policy if exists cat_read_anon on public.categories;
drop policy if exists cat_read_auth on public.categories;
drop policy if exists cat_write_auth on public.categories;
create policy cat_read_anon on public.categories for select to anon using (is_active);
create policy cat_read_auth on public.categories for select to authenticated using (public.is_owner());
create policy cat_write_auth on public.categories for all to authenticated using (public.is_owner()) with check (public.is_owner());

drop policy if exists prod_read_anon on public.products;
drop policy if exists prod_read_auth on public.products;
drop policy if exists prod_write_auth on public.products;
create policy prod_read_anon on public.products for select to anon using (is_active);
create policy prod_read_auth on public.products for select to authenticated using (public.is_owner());
create policy prod_write_auth on public.products for all to authenticated using (public.is_owner()) with check (public.is_owner());

drop policy if exists work_read_anon on public.works;
drop policy if exists work_read_auth on public.works;
drop policy if exists work_write_auth on public.works;
create policy work_read_anon on public.works for select to anon using (is_active);
create policy work_read_auth on public.works for select to authenticated using (public.is_owner());
create policy work_write_auth on public.works for all to authenticated using (public.is_owner()) with check (public.is_owner());

drop policy if exists rec_read_anon on public.recipes;
drop policy if exists rec_read_auth on public.recipes;
drop policy if exists rec_write_auth on public.recipes;
create policy rec_read_anon on public.recipes for select to anon using (is_active);
create policy rec_read_auth on public.recipes for select to authenticated using (public.is_owner());
create policy rec_write_auth on public.recipes for all to authenticated using (public.is_owner()) with check (public.is_owner());

drop policy if exists rev_read_anon on public.reviews;
drop policy if exists rev_read_auth on public.reviews;
drop policy if exists rev_insert_anon on public.reviews;
drop policy if exists rev_write_auth on public.reviews;
create policy rev_read_anon on public.reviews for select to anon using (is_approved);
create policy rev_read_auth on public.reviews for select to authenticated using (public.is_owner());
create policy rev_insert_anon on public.reviews for insert to anon
  with check (is_approved = false and rating between 1 and 5 and char_length(name) between 1 and 60);
create policy rev_write_auth on public.reviews for all to authenticated using (public.is_owner()) with check (public.is_owner());

-- ============ التخزين: باكت الصور ============
insert into storage.buckets (id, name, public, file_size_limit)
values ('media', 'media', true, 5242880)
on conflict (id) do update set public = true;

drop policy if exists media_read on storage.objects;
drop policy if exists media_insert_guest on storage.objects;
drop policy if exists media_insert_auth on storage.objects;
drop policy if exists media_update_auth on storage.objects;
drop policy if exists media_delete_auth on storage.objects;
-- القراءة العامة بتحصل من الرابط العام للـ bucket، فمفيش سياسة SELECT للـ anon على storage.objects
-- (وجودها بيسمح لأي حد إنه يعمل list لكل الملفات). القراءة للمالك بس.
drop policy if exists media_read_owner on storage.objects;
create policy media_read_owner on storage.objects for select to authenticated using (bucket_id = 'media' and public.is_owner());
drop policy if exists media_insert_guest on storage.objects;
create policy media_insert_guest on storage.objects for insert to anon with check (bucket_id = 'media' and (storage.foldername(name))[1] = 'guest');
create policy media_insert_auth on storage.objects for insert to authenticated with check (bucket_id = 'media' and public.is_owner());
create policy media_update_auth on storage.objects for update to authenticated using (bucket_id = 'media' and public.is_owner());
create policy media_delete_auth on storage.objects for delete to authenticated using (bucket_id = 'media' and public.is_owner());


-- ============ بيانات البداية ============
truncate table public.reviews, public.products, public.works, public.recipes, public.categories cascade;

insert into public.categories (id, name, icon, sort_order, is_active) values ('c1111111-1111-1111-1111-111111111111', 'تورت وجاتوهات', '🎂', 1, true);
insert into public.categories (id, name, icon, sort_order, is_active) values ('c2222222-2222-2222-2222-222222222222', 'كاب كيك', '🧁', 2, true);
insert into public.categories (id, name, icon, sort_order, is_active) values ('c3333333-3333-3333-3333-333333333333', 'حلويات شرقية', '🍯', 3, true);
insert into public.categories (id, name, icon, sort_order, is_active) values ('c4444444-4444-4444-4444-444444444444', 'حلويات غربية', '🍫', 4, true);
insert into public.categories (id, name, icon, sort_order, is_active) values ('c5555555-5555-5555-5555-555555555555', 'بوكسات ومناسبات', '🎁', 5, true);
insert into public.products (name, category_id, description, price, unit, sizes, images, discount_percent, discount_ends_at, is_featured, is_active, sort_order) values ('تورت شوكولاتة', 'c1111111-1111-1111-1111-111111111111', 'تورت شوكولاتة طبقات بكريمة الشوكولاتة الغامقة — مناسب لأعياد الميلاد والمناسبات.', 450, 'كيلو', '[{"label": "وسط (1 كيلو)", "price": 450}, {"label": "كبير (1.5 كيلو)", "price": 700}]'::jsonb, array['assets/recipes/chocolate_cake.jpg','assets/recipes/cheesecake.jpg'], 15, now() + interval '7 days', true, true, 1);
insert into public.products (name, category_id, description, price, unit, sizes, images, discount_percent, discount_ends_at, is_featured, is_active, sort_order) values ('تشيز كيك', 'c1111111-1111-1111-1111-111111111111', 'تشيز كيك بارد بقاعدة بسكويت زبدة وطبقة كريمة ناعمة.', 420, 'كيلو', '"[]"'::jsonb, array['assets/recipes/cheesecake.jpg'], 0, null, true, true, 2);
insert into public.products (name, category_id, description, price, unit, sizes, images, discount_percent, discount_ends_at, is_featured, is_active, sort_order) values ('كوكيز شوكولاتة', 'c4444444-4444-4444-4444-444444444444', 'كوكيز طري بحبيبات الشوكولاتة، مخبوز طازة على الطلب.', 220, 'علبة', '"[]"'::jsonb, array['assets/recipes/cookies.jpg'], 0, null, true, true, 3);
insert into public.products (name, category_id, description, price, unit, sizes, images, discount_percent, discount_ends_at, is_featured, is_active, sort_order) values ('كنافة بالمكسرات', 'c3333333-3333-3333-3333-333333333333', 'كنافة ناعمة بالسمن البلدي ومحشية مكسرات، ومعاها شربات خفيف.', 320, 'كيلو', '"[]"'::jsonb, array['assets/recipes/kunafa.jpg'], 0, null, false, true, 4);
insert into public.products (name, category_id, description, price, unit, sizes, images, discount_percent, discount_ends_at, is_featured, is_active, sort_order) values ('بسبوسة بالقشطة', 'c3333333-3333-3333-3333-333333333333', 'بسبوسة سميد طرية بالقشطة واللوز، مسقية بالشربات.', 280, 'كيلو', '"[]"'::jsonb, array['assets/recipes/basbousa.jpg'], 0, null, false, true, 5);
insert into public.products (name, category_id, description, price, unit, sizes, images, discount_percent, discount_ends_at, is_featured, is_active, sort_order) values ('قطايف بالجبن', 'c3333333-3333-3333-3333-333333333333', 'قطايف مقرمشة محشية جبنة حلوة ومقليّة طازة.', 300, 'كيلو', '"[]"'::jsonb, array['assets/recipes/qatayef.jpg'], 0, null, false, true, 6);
insert into public.products (name, category_id, description, price, unit, sizes, images, discount_percent, discount_ends_at, is_featured, is_active, sort_order) values ('مهلبية بالمكسرات', 'c4444444-4444-4444-4444-444444444444', 'مهلبية باللبن الطازة ومزينة بالفستق واللوز.', 150, 'علبة', '"[]"'::jsonb, array['assets/recipes/mahalabia.jpg'], 0, null, false, true, 7);
insert into public.products (name, category_id, description, price, unit, sizes, images, discount_percent, discount_ends_at, is_featured, is_active, sort_order) values ('رز بلبن', 'c3333333-3333-3333-3333-333333333333', 'رز بلبن باللبن البقري والقرفة — طبق كلاسيك محبوب.', 140, 'علبة', '"[]"'::jsonb, array['assets/recipes/roz_bel_laban.jpg'], 0, null, false, true, 8);
insert into public.works (image, caption, sort_order, is_active) values ('assets/recipes/chocolate_cake.jpg', 'تورت عيد ميلاد شوكولاتة', 1, true);
insert into public.works (image, caption, sort_order, is_active) values ('assets/recipes/kunafa.jpg', 'كنافة بالمكسرات', 2, true);
insert into public.works (image, caption, sort_order, is_active) values ('assets/recipes/cheesecake.jpg', 'تشيز كيك', 3, true);
insert into public.works (image, caption, sort_order, is_active) values ('assets/recipes/cookies.jpg', 'كوكيز طازة', 4, true);
insert into public.works (image, caption, sort_order, is_active) values ('assets/recipes/basbousa.jpg', 'بسبوسة بالقشطة', 5, true);
insert into public.works (image, caption, sort_order, is_active) values ('assets/recipes/qatayef.jpg', 'قطايف رمضان', 6, true);
insert into public.recipes (title, category, description, image, base_servings, prep_minutes, ingredients, steps, tip, is_active, sort_order) values ('بسبوسة', 'حلويات شرقية', null, 'assets/recipes/basbousa.jpg', 8, 45, '[{"name": "سميد", "qty": 2, "unit": "كوب"}, {"name": "سكر", "qty": 1, "unit": "كوب"}, {"name": "جوز هند ناعم", "qty": 0.5, "unit": "كوب"}, {"name": "زبادي", "qty": 1, "unit": "كوب"}, {"name": "زيت", "qty": 0.5, "unit": "كوب"}, {"name": "بيكنج بودر", "qty": 1, "unit": "معلقة صغيرة"}, {"name": "فانيليا", "qty": 1, "unit": "معلقة صغيرة"}, {"name": "لوز مقشر", "qty": 20, "unit": "حبة"}, {"name": "سكر للشربات", "qty": 1.5, "unit": "كوب"}, {"name": "ماء للشربات", "qty": 1.5, "unit": "كوب"}, {"name": "عصير ليمون", "qty": 1, "unit": "معلقة صغيرة"}]'::jsonb, '["١. حمّي الفرن على ١٨٠ درجة وادهني صينية مربعة بشوية سمنة أو زيت.", "٢. في طبق كبير اخلطي السميد والسكر وجوز الهند والبيكنج بودر والفانيليا بالملعقة.", "٣. ضيفي الزبادي والزيت وقلّبي لحد ما يبقى عندك خليط سميك ومتساوي، من غير ما تضربيه كتير.", "٤. افردي الخليط في الصينية وسطّحيه، وقطّعيه مربعات بالسكينة، وحطّي لوزة على كل مربع.", "٥. ادخلي الصينية الفرن ٣٠ لـ ٣٥ دقيقة لحد ما الوش يبقى ذهبي من فوق.", "٦. وأنتي مستنية، حطي السكر والماء على النار واتركيهم يغلوا ١٠ دقايق، وضيفي عصير الليمون في آخر دقيقة.", "٧. طلّعي البسبوسة من الفرن واسكبي الشربات السخن فوقها وهي لسه سخنة.", "٨. سيبها ترتاح ساعة على الأقل لحد ما تشرب الشربات، وقطّعيها تاني على المربعات اللي عملتيها."]'::jsonb, 'لو عايزاها طرية أكتر، سبيها ليلة كاملة قبل ما تقدّميها، طعمها بيبقى أحلى تاني يوم.', true, 1);
insert into public.recipes (title, category, description, image, base_servings, prep_minutes, ingredients, steps, tip, is_active, sort_order) values ('كنافة', 'حلويات شرقية', null, 'assets/recipes/kunafa.jpg', 10, 50, '[{"name": "كنافة ناعمة (شعر)", "qty": 500, "unit": "جم"}, {"name": "سمنة بلدي", "qty": 150, "unit": "جم"}, {"name": "قشطة بلدي", "qty": 500, "unit": "جم"}, {"name": "سكر للشربات", "qty": 2, "unit": "كوب"}, {"name": "ماء للشربات", "qty": 2, "unit": "كوب"}, {"name": "ماء ورد", "qty": 1, "unit": "معلقة كبيرة"}, {"name": "فستق حلبي مفروم", "qty": 3, "unit": "معلقة كبيرة"}]'::jsonb, '["١. حطي السكر والماء على النار واتركيهم يغلوا ١٠ دقايق، وضيفي ماء الورد وابعديه عن النار.", "٢. فرّتي الكنافة بإيديكي لحد ما تتفتت وتفك من بعضها.", "٣. سيحي السمنة على النار ورشّيها بالتدريج على الكنافة وقلّبي بإيديكي لحد ما تتغطى كلها.", "٤. خدي صينية مفرغة أو صينية متحركة، وحطي نص الكنافة واضغطي عليها كويس.", "٥. وزّعي القشطة فوق الكنافة وسيب ٢ سم من الحواف فاضيين.", "٦. غطّي القشطة بباقي الكنافة واضغطي عليها براحة إيدك.", "٧. ادخليها فرن على ٢٠٠ درجة لمدة ٢٥ لـ ٣٠ دقيقة لحد ما تبقى ذهبية من تحت.", "٨. اقلبيها على طبق التقديم، واسكبي عليها الشربات البارد، ورشّي الفستق."]'::jsonb, 'الشربات لازم يكون بارد والكنافة سخنة، كده بتفضل مقرمشة ومبتِتطرّاش.', true, 2);
insert into public.recipes (title, category, description, image, base_servings, prep_minutes, ingredients, steps, tip, is_active, sort_order) values ('أم علي', 'حلويات شرقية', null, 'assets/recipes/om_ali.jpg', 6, 40, '[{"name": "رقاق أو بف باستري", "qty": 4, "unit": "قطع"}, {"name": "لبن كامل الدسم", "qty": 1, "unit": "لتر"}, {"name": "سكر", "qty": 0.5, "unit": "كوب"}, {"name": "كريمة خفق", "qty": 1, "unit": "كوب"}, {"name": "زبيب", "qty": 3, "unit": "معلقة كبيرة"}, {"name": "مكسرات مفرومة (بندق ولوز)", "qty": 0.5, "unit": "كوب"}, {"name": "جوز هند", "qty": 2, "unit": "معلقة كبيرة"}, {"name": "قرفة", "qty": 0.5, "unit": "معلقة صغيرة"}, {"name": "فانيليا", "qty": 1, "unit": "معلقة صغيرة"}]'::jsonb, '["١. حمّي الفرن على ١٨٠ درجة.", "٢. قطّعي الرقاق أو البف باستري لقطع صغيرة وافرديها في صينية فرن أو في طواجن صغيرة.", "٣. حمّصي الرقاق في الفرن ٥ دقايق لحد ما يبقى مقرمش من غير ما يتحرق.", "٤. حطي اللبن والسكر والكريمة والفانيليا على النار وقلّبي لحد ما يسخنوا من غير ما يغلوا.", "٥. وزّعي الزبيب والمكسرات وجوز الهند على الرقاق، ورشّي شوية قرفة.", "٦. اسكبي خليط اللبن فوق الرقاق وسيبيه ٥ دقايق يتشرّب.", "٧. ادخلي الصينية الفرن ١٥ لـ ٢٠ دقيقة لحد ما الوش يبقى ذهبي.", "٨. شغّلي الشواية دقيقة عشان الوش يكرمل، وبعدين رشّي باقي المكسرات وقدّميها سخنة."]'::jsonb, 'لو مش عندك رقاق، التوست المحمّص أو الكرواسون البايت بيعمل أم علي ممتازة.', true, 3);
insert into public.recipes (title, category, description, image, base_servings, prep_minutes, ingredients, steps, tip, is_active, sort_order) values ('قطايف', 'حلويات شرقية', null, 'assets/recipes/qatayef.jpg', 8, 60, '[{"name": "دقيق", "qty": 2, "unit": "كوب"}, {"name": "سميد ناعم", "qty": 0.5, "unit": "كوب"}, {"name": "لبن رايب أو زبادي مخفوق", "qty": 2.5, "unit": "كوب"}, {"name": "سكر", "qty": 2, "unit": "معلقة كبيرة"}, {"name": "خميرة فورية", "qty": 1, "unit": "معلقة صغيرة"}, {"name": "بيكنج بودر", "qty": 0.5, "unit": "معلقة صغيرة"}, {"name": "مكسرات مفرومة أو قشطة للحشو", "qty": 2, "unit": "كوب"}, {"name": "زيت للتحمير", "qty": 1, "unit": "لتر", "fixed": true}, {"name": "سكر للشربات", "qty": 2, "unit": "كوب"}, {"name": "ماء للشربات", "qty": 1.5, "unit": "كوب"}, {"name": "عصير ليمون", "qty": 1, "unit": "معلقة صغيرة"}]'::jsonb, '["١. اخلطي الدقيق والسميد والسكر والخميرة والبيكنج بودر، وضيفي اللبن بالتدريج وقلّبي لحد ما يبقى خليط سايل زي خليط البان كيك.", "٢. غطّي الخليط وسيبيه يرتاح ٣٠ دقيقة لحد ما يبان فقاقيع على الوش.", "٣. سخّني طاسة تيفال على نار متوسطة وادهنيها بشوية زيت بفوطة.", "٤. اسكبي مغرفة صغيرة وافرديها بحركة دايرة، وسيبيها دقيقة واحدة بس لحد ما تبان الفقاقيع وتنشف من فوق من غير ما تقلبيها.", "٥. شيلها على فوطة نضيفة وغطّيها عشان تفضل طرية، وكمّلي باقي الأقراص.", "٦. اعملي الشربات: اسلقي السكر والماء ١٠ دقايق وضيفي الليمون وسيبيه يبرد.", "٧. اقفلي كل قرص على شكل نص دايرة وحطي جواه مكسرات أو قشطة، واضغطي على الحواف بإيدك.", "٨. حمّري القطايف في زيت سخن لحد ما تبقى ذهبية، وطلّعيها على ورق مطبخ، وبعدين اغمسيها في الشربات البارد وقدّميها."]'::jsonb, 'القرص اللي مش هتستخدميه على طول يتخزن في الفريزر وهو ناشف، وتطلعيه تحشيه وتحمّريه على طول.', true, 4);
insert into public.recipes (title, category, description, image, base_servings, prep_minutes, ingredients, steps, tip, is_active, sort_order) values ('مهلبية', 'حلويات شرقية', null, 'assets/recipes/mahalabia.jpg', 6, 25, '[{"name": "لبن", "qty": 1, "unit": "لتر"}, {"name": "سكر", "qty": 0.75, "unit": "كوب"}, {"name": "نشا", "qty": 5, "unit": "معلقة كبيرة"}, {"name": "فانيليا", "qty": 1, "unit": "معلقة صغيرة"}, {"name": "ماء ورد", "qty": 1, "unit": "معلقة صغيرة"}, {"name": "فستق مفروم للتزيين", "qty": 2, "unit": "معلقة كبيرة"}]'::jsonb, '["١. في كوب صغير، حلّي النشا في كوب من اللبن البارد وقلّبي كويس لحد ما يبقى ناعم من غير كتل.", "٢. حطي باقي اللبن والسكر على نار متوسطة وقلّبي لحد ما السكر يدوب.", "٣. ضيفي خليط النشا بالتدريج وأنتي بتقلّبي بالملعقة الخشب.", "٤. استمري في التقليب على نار هادية لحد ما يبدأ يغلظ، ودقايق قليلة وبعدين اضيفي الفانيليا وماء الورد.", "٥. اسكبي المهلبية في كوبايات تقديم وهي سخنة.", "٦. سيبيها تبرد، وبعدين دخلها التلاجة ساعتين على الأقل.", "٧. رشّي الفستق فوقها قبل التقديم."]'::jsonb, 'قلّبي بالنار الهادية وبس، لو غليت بسرعة النشا بيعمل كتل والطعم بيبقى تقيل.', true, 5);
insert into public.recipes (title, category, description, image, base_servings, prep_minutes, ingredients, steps, tip, is_active, sort_order) values ('رز بلبن', 'حلويات شرقية', null, 'assets/recipes/roz_bel_laban.jpg', 6, 60, '[{"name": "رز مصري", "qty": 0.5, "unit": "كوب"}, {"name": "لبن", "qty": 1.5, "unit": "لتر"}, {"name": "سكر", "qty": 0.5, "unit": "كوب"}, {"name": "نشا", "qty": 1, "unit": "معلقة كبيرة"}, {"name": "فانيليا", "qty": 1, "unit": "معلقة صغيرة"}, {"name": "ماء ورد", "qty": 1, "unit": "معلقة صغيرة"}, {"name": "قرفة للتزيين", "qty": 0.5, "unit": "معلقة صغيرة"}]'::jsonb, '["١. اغسلي الرز وانقعيه في ماء ساعة، وبعدين صفّيه.", "٢. حطي الرز مع كوبين ماء على النار الهادية وقلّبي لحد ما الرز يستوي ويبقى طري.", "٣. ضيفي اللبن والسكر واتركي الخليط يسخن على نار متوسطة مع التقليب المستمر.", "٤. حلّي النشا في ربع كوب لبن بارد وضيفيه للخليط، وقلّبي لحد ما يبتدي يغلظ.", "٥. ضيفي الفانيليا وماء الورد وقلّبي دقيقة كمان.", "٦. اسكبي في طواجن أو كوبايات، ورشّي قرفة على الوش.", "٧. سيبيه يبرد ودخّليه التلاجة ٣ ساعات على الأقل، وبعدها يقدم بارد."]'::jsonb, 'لو حبيت شكله المحمر، دخّلي الطواجن شواية الفرن دقيقتين قبل التقديم مباشرة.', true, 6);
insert into public.recipes (title, category, description, image, base_servings, prep_minutes, ingredients, steps, tip, is_active, sort_order) values ('كيك شوكولاتة', 'حلويات غربية', null, 'assets/recipes/chocolate_cake.jpg', 8, 60, '[{"name": "دقيق", "qty": 2, "unit": "كوب"}, {"name": "كاكاو خام", "qty": 0.75, "unit": "كوب"}, {"name": "سكر", "qty": 1.5, "unit": "كوب"}, {"name": "بيض", "qty": 3, "unit": "حبة"}, {"name": "لبن", "qty": 1, "unit": "كوب"}, {"name": "زيت", "qty": 0.5, "unit": "كوب"}, {"name": "ماء سخن", "qty": 1, "unit": "كوب"}, {"name": "بيكنج بودر", "qty": 2, "unit": "معلقة صغيرة"}, {"name": "بيكنج صودا", "qty": 1, "unit": "معلقة صغيرة"}, {"name": "فانيليا", "qty": 1, "unit": "معلقة صغيرة"}, {"name": "رشة ملح", "qty": 1, "unit": "رشة", "fixed": true}]'::jsonb, '["١. حمّي الفرن على ١٨٠ درجة وادهني قالبين دائريين أو قالب واحد كبير بالزيت ورشّي دقيق.", "٢. نخلّي الدقيق والكاكاو والبيكنج بودر والبيكنج صودا والملح في طبق.", "٣. في طبق تاني اخفقي البيض والسكر بالمضرب ٣ دقايق لحد ما اللون يفتح، وضيفي الزيت واللبن والفانيليا.", "٤. ضيفي الخليط الجاف على الخليط السايل على مراحل وقلّبي بلطف.", "٥. ضيفي الماء السخن في الآخر وقلّبي شوية، الخليط هيبقى سايل شوية وده طبيعي.", "٦. اسكبي في القالب وادخلي الفرن ٣٠ لـ ٣٥ دقيقة، واختبرى بعود خشب في النص.", "٧. سيبيه ١٠ دقايق في القالب وبعدين اقلبيه على شبكة لحد ما يبرد تمامًا قبل التقطيع."]'::jsonb, 'الماء السخن هو السر في كيك شوكولاتة طري وغني، متخافيش من سيولة الخليط.', true, 7);
insert into public.recipes (title, category, description, image, base_servings, prep_minutes, ingredients, steps, tip, is_active, sort_order) values ('تشيز كيك', 'حلويات غربية', null, 'assets/recipes/cheesecake.jpg', 10, 100, '[{"name": "بسكويت سادة مطحون", "qty": 250, "unit": "جم"}, {"name": "زبدة مذابة", "qty": 100, "unit": "جم"}, {"name": "جبنة كريمي", "qty": 500, "unit": "جم"}, {"name": "سكر", "qty": 0.75, "unit": "كوب"}, {"name": "بيض", "qty": 3, "unit": "حبة"}, {"name": "كريمة خفق", "qty": 1, "unit": "كوب"}, {"name": "فانيليا", "qty": 1, "unit": "معلقة صغيرة"}, {"name": "عصير ليمون", "qty": 1, "unit": "معلقة كبيرة"}]'::jsonb, '["١. حمّي الفرن على ١٦٠ درجة.", "٢. اخلطي البسكويت المطحون مع الزبدة المذابة واضغطي الخليط في قاع صينية متحركة الحواف.", "٣. دخّلي القاعدة الفرن ١٠ دقايق وطلّعيها تسيب.", "٤. اخفقي الجبنة مع السكر لحد ما تبقى ناعمة، وضيفي البيض واحدة واحدة والفانيليا وعصير الليمون.", "٥. ضيفي الكريمة بالراحة وقلّبي بملعقة سيليكون من غير ما تدخّلي هوا كتير.", "٦. اسكبي الخليط فوق القاعدة وادخلي الفرن ٤٥ دقيقة، لما الحواف تتماسك والنص يفضل فيه رعشة خفيفة يبقى استوى.", "٧. طفّي الفرن وسيب الباب مفتوح شوية ١٥ دقيقة، ده بيمنع التشقق.", "٨. سيبيه يبرد ودخّليه التلاجة ٤ ساعات على الأقل، وقطّعيه بسكينة مغموسة في ماء سخن."]'::jsonb, 'كل المكونات تكون في حرارة الغرفة قبل ما تبدأي، الجبنة الباردة بتعمل كتل.', true, 8);
insert into public.recipes (title, category, description, image, base_servings, prep_minutes, ingredients, steps, tip, is_active, sort_order) values ('كوكيز', 'حلويات غربية', null, 'assets/recipes/cookies.jpg', 10, 40, '[{"name": "دقيق", "qty": 2, "unit": "كوب"}, {"name": "زبدة لينة", "qty": 150, "unit": "جم"}, {"name": "سكر بني", "qty": 0.75, "unit": "كوب"}, {"name": "سكر أبيض", "qty": 0.25, "unit": "كوب"}, {"name": "بيض", "qty": 1, "unit": "حبة"}, {"name": "شوكولاتة قطع", "qty": 1, "unit": "كوب"}, {"name": "بيكنج صودا", "qty": 1, "unit": "معلقة صغيرة"}, {"name": "فانيليا", "qty": 1, "unit": "معلقة صغيرة"}, {"name": "رشة ملح", "qty": 1, "unit": "رشة", "fixed": true}]'::jsonb, '["١. اخفقي الزبدة اللينة مع السكر البني والأبيض ٣ دقايق لحد ما يبقوا كريميين.", "٢. ضيفي البيضة والفانيليا واخفقي دقيقة.", "٣. ضيفي الدقيق والبيكنج صودا والملح وقلّبي بالملعقة لحد ما يتجانس.", "٤. ضيفي قطع الشوكولاتة وقلّبي شوية بس.", "٥. غطّي العجين ودخّليه التلاجة ٣٠ دقيقة، ده بيمنع الكوكيز إنها تفرش زيادة في الفرن.", "٦. حمّي الفرن على ١٨٠ درجة، واعملي كور بحجم معلقة كبيرة وباعدي بينهم في الصينية.", "٧. اخبزي ١٠ لـ ١٢ دقيقة لحد ما الحواف تبقى ذهبية والنص يبقى لسه طري.", "٨. سيبيهم ٥ دقايق في الصينية قبل ما تنقليهم على شبكة، هيكملوا استواء."]'::jsonb, 'طلّعيها من الفرن قبل ما تتخيلي إنها استوت، سخانة الصينية بتكمّل التسوية وتبقى طرية من جوه.', true, 9);
insert into public.recipes (title, category, description, image, base_servings, prep_minutes, ingredients, steps, tip, is_active, sort_order) values ('كشري', 'أكل بيتي', null, 'assets/recipes/koshary.jpg', 6, 75, '[{"name": "رز مصري", "qty": 2, "unit": "كوب"}, {"name": "مكرونة صغيرة (شعرية أو بيني)", "qty": 250, "unit": "جم"}, {"name": "عدس بني", "qty": 1, "unit": "كوب"}, {"name": "حمص مسلوق", "qty": 1, "unit": "كوب"}, {"name": "بصل مقطّع حلقات", "qty": 4, "unit": "حبة"}, {"name": "زيت للتحمير", "qty": 1, "unit": "لتر", "fixed": true}, {"name": "صلصة طماطم", "qty": 2, "unit": "كوب"}, {"name": "ثوم مفروم", "qty": 6, "unit": "فص"}, {"name": "كمون", "qty": 1, "unit": "معلقة كبيرة"}, {"name": "شطة", "qty": 1, "unit": "معلقة صغيرة"}, {"name": "خل وليمون", "qty": 4, "unit": "معلقة كبيرة"}, {"name": "ملح", "qty": 1, "unit": "معلقة صغيرة"}]'::jsonb, '["١. اغسلي العدس وانقعيه نص ساعة، وبعدين اسلقيه في ماء بملح لحد ما يبقى طري من غير ما يتفتت.", "٢. اسلقي المكرونة في ماء مملح وصفّيها، واسلقي الرز بنفس الطريقة.", "٣. حمّري حلقات البصل في زيت سخن لحد ما تبقى بني غامق ومقرمشة، وطلّعيها على ورق مطبخ واحتفظي بشوية من الزيت.", "٤. اعملي الصلصة: شوّحي الثوم في شوية زيت البصل، ضيفي صلصة الطماطم والكمون والشطة والملح، وسيبيها على نار هادية ١٥ دقيقة.", "٥. حطّي العدس والرز والمكرونة في طبق التقديم على شكل طبقات.", "٦. وزّعي الحمص والصلصة فوقهم، ورشّي البصل المحمّر.", "٧. اخلطي الخل والليمون والثوم في طبق صغير عشان الدقة، وقدّميها جنب الكشري."]'::jsonb, 'حمّري البصل على دفعتين، دفعة للطبخ ودفعة تتقدم طازة ومقرمشة فوق الطبق.', true, 10);
insert into public.recipes (title, category, description, image, base_servings, prep_minutes, ingredients, steps, tip, is_active, sort_order) values ('مسقعة', 'أكل بيتي', null, 'assets/recipes/moussaka.jpg', 6, 60, '[{"name": "باذنجان رومي كبير", "qty": 3, "unit": "حبة"}, {"name": "لحمة مفرومة", "qty": 500, "unit": "جم"}, {"name": "بصل مفروم", "qty": 2, "unit": "حبة"}, {"name": "صلصة طماطم", "qty": 2, "unit": "كوب"}, {"name": "فلفل أخضر", "qty": 2, "unit": "حبة"}, {"name": "ثوم مفروم", "qty": 4, "unit": "فص"}, {"name": "زيت", "qty": 0.5, "unit": "كوب"}, {"name": "ملح وفلفل", "qty": 1, "unit": "معلقة صغيرة"}, {"name": "كمون", "qty": 0.5, "unit": "معلقة صغيرة"}]'::jsonb, '["١. قطّعي الباذنجان حلقات سمكها ١ سم، ورشّي عليه ملح وسيبيه ٢٠ دقيقة وبعدين جففيه بمنديل.", "٢. شوّحي الباذنجان في شوية زيت على النار أو ادهنيه وادخليه الفرن ١٥ دقيقة لحد ما يلين.", "٣. في طاسة تانية شوّحي البصل والثوم، ضيفي اللحمة المفرومة وقلّبي لحد ما لونها يتغير.", "٤. ضيفي الفلفل الأخضر والصلصة والملح والفلفل والكمون، وسيبيها ١٠ دقايق.", "٥. في صينية رصّي طبقة باذنجان، وبعدها خليط اللحمة، وبعدها طبقة باذنجان تانية.", "٦. اسكبي باقي الصلصة فوق الوش.", "٧. ادخلي الصينية فرن على ١٨٠ درجة ٢٥ لـ ٣٠ دقيقة لحد ما الوش يبقى ذهبي، وقدّميها سخنة مع رز أو عيش."]'::jsonb, 'تمليح الباذنجان ورشّه بمنديل قبل التحمير بيمنع إنه يشرب زيت كتير.', true, 11);
insert into public.recipes (title, category, description, image, base_servings, prep_minutes, ingredients, steps, tip, is_active, sort_order) values ('فتة', 'أكل بيتي', null, 'assets/recipes/fattah.jpg', 6, 60, '[{"name": "رز مصري", "qty": 2, "unit": "كوب"}, {"name": "لحمة مسلوقة أو مشوية", "qty": 700, "unit": "جم"}, {"name": "عيش بلدي قديم", "qty": 2, "unit": "رغيف"}, {"name": "صلصة طماطم", "qty": 2, "unit": "كوب"}, {"name": "ثوم مفروم", "qty": 8, "unit": "فص"}, {"name": "خل", "qty": 2, "unit": "معلقة كبيرة"}, {"name": "زيت", "qty": 4, "unit": "معلقة كبيرة"}, {"name": "كمون", "qty": 1, "unit": "معلقة صغيرة"}, {"name": "ملح وفلفل", "qty": 1, "unit": "معلقة صغيرة"}]'::jsonb, '["١. اسلقي اللحمة مع بصل وورق لورا لحد ما تلين، واحتفظي بشوية من الشوربة.", "٢. اسلقي الرز في شوربة اللحمة بدل الماء عشان ياخد الطعم.", "٣. قطّعي العيش البلدي مكعبات وحمّريه في الفرن أو في شوية زيت لحد ما يبقى مقرمش.", "٤. اعملي الصلصة: شوّحي الثوم في الزيت لحد ما ريحته تطلع، ضيفي صلصة الطماطم والكمون والملح والفلفل، وسيبيها ١٠ دقايق.", "٥. رطّبي العيش بشوية شوربة ساخنة ومن غير ما يغرق.", "٦. رصّي في الطبق العيش وبعدين الرز وفوقهم اللحمة.", "٧. اسكبي الصلصة السخنة فوق الطبق ورشّي الخل، وقلّبي شوية قبل التقديم."]'::jsonb, 'خلطة الثوم والخل في الآخر هي اللي بتخلي الفتة بطعمها الأصلي، متسيبهاش على النار كتير عشان الريحة متبقاش حريفة.', true, 12);
insert into public.recipes (title, category, description, image, base_servings, prep_minutes, ingredients, steps, tip, is_active, sort_order) values ('شكشوكة', 'أكل بيتي', null, 'assets/recipes/shakshuka.jpg', 3, 25, '[{"name": "طماطم مقطّعة مكعبات", "qty": 5, "unit": "حبة"}, {"name": "بصل مفروم", "qty": 1, "unit": "حبة"}, {"name": "فلفل أخضر مقطّع", "qty": 2, "unit": "حبة"}, {"name": "ثوم مفروم", "qty": 3, "unit": "فص"}, {"name": "بيض", "qty": 4, "unit": "حبة"}, {"name": "زيت", "qty": 2, "unit": "معلقة كبيرة"}, {"name": "كمون وشطة", "qty": 0.5, "unit": "معلقة صغيرة"}, {"name": "ملح وفلفل", "qty": 0.5, "unit": "معلقة صغيرة"}]'::jsonb, '["١. شوّحي البصل في الزيت على نار متوسطة لحد ما يبقى شفاف.", "٢. ضيفي الفلفل الأخضر والثوم وقلّبي دقيقة، وبعدين ضيفي الطماطم والكمون والشطة والملح والفلفل.", "٣. غطّي الطاسة وسيبيها ١٠ دقايق لحد ما الطماطم تتبخّر وتطلع صلصة غليظة.", "٤. اعمل حفر صغيرة بالملعقة في الصلصة واكسري بيضة في كل حفرة.", "٥. رشّي ملح وفلفل على البيض وغطّي الطاسة ٥ دقايق، لحد ما البياض يتماسك والصفار يبقى لسه طري.", "٦. قدّميها في الطاسة نفسها مع عيش بلدي سخن."]'::jsonb, 'لو البيض عجبك سايل أكتر، طفّي النار قبل ٥ دقايق وسيبها بالغطا، الحرارة بتكمّل الشغل.', true, 13);
insert into public.recipes (title, category, description, image, base_servings, prep_minutes, ingredients, steps, tip, is_active, sort_order) values ('محشي', 'أكل بيتي', null, 'assets/recipes/mahshi.jpg', 6, 120, '[{"name": "ورق عنب", "qty": 500, "unit": "جم"}, {"name": "كوسة متوسطة", "qty": 6, "unit": "حبة"}, {"name": "فلفل أخضر صغير", "qty": 4, "unit": "حبة"}, {"name": "رز مصري", "qty": 2, "unit": "كوب"}, {"name": "لحمة مفرومة", "qty": 300, "unit": "جم"}, {"name": "بصل مفروم ناعم", "qty": 2, "unit": "حبة"}, {"name": "عصير طماطم", "qty": 2, "unit": "كوب"}, {"name": "نعناع مجفف", "qty": 1, "unit": "معلقة كبيرة"}, {"name": "شبت وبقدونس مفروم", "qty": 0.5, "unit": "كوب"}, {"name": "زيت", "qty": 0.5, "unit": "كوب"}, {"name": "ملح وفلفل وكمون", "qty": 1, "unit": "معلقة صغيرة"}, {"name": "عظام لحم أو شرائح بصل للقاع", "qty": 6, "unit": "قطعة"}]'::jsonb, '["١. اغسلي ورق العنب واسلقيه في ماء مغلي دقيقتين، وصفّيه في مصفاة.", "٢. اخلطي الرز مع اللحمة المفرومة والبصل والنعناع والشبت والبقدونس والزيت والملح والفلفل والكمون.", "٣. افرشي ورق العنب على وشه اللامع، وحطي شوية حشو صغيرة في الأول، واطوي الحواف ولفّيه بإحكام.", "٤. فرّغي الكوسة والفلفل بالحواديت أو المخرطة واغسليهم من جوه، وحشّيهم لنصهم مش لآخرهم عشان الرز ينتفخ.", "٥. رصّي شرائح بصل أو عظام لحم في قاع الحلة عشان المحشي ميلزقش.", "٦. رصّي المحشي بالطول وفوقه طبق مقلوب عشان يثبت، وبعدين اسكبي عصير الطماطم المملح وماء لحد ما يغطيه.", "٧. اسكبي شوية زيت على الوش، وحطي الحلة على نار عالية لحد ما تغلي، وبعدين هدّي النار وغطّيها ساعة لحد ما الرز يستوي.", "٨. سيبيه ١٠ دقايق بعيد عن النار، واقلبي الحلة على صينية التقديم."]'::jsonb, 'خلي الحشو مشحّم شوية برز أكتر من اللحمة، المحشي اللي فيه رز كتير هو اللي بيطلع على أصوله.', true, 14);
insert into public.recipes (title, category, description, image, base_servings, prep_minutes, ingredients, steps, tip, is_active, sort_order) values ('ملوخية', 'أكل بيتي', null, 'assets/recipes/molokhia.jpg', 4, 45, '[{"name": "ملوخية مفرومة (طازة أو مجمدة)", "qty": 500, "unit": "جم"}, {"name": "شوربة فراخ أو لحم", "qty": 6, "unit": "كوب"}, {"name": "ثوم مفروم", "qty": 8, "unit": "فص"}, {"name": "كزبرة جافة", "qty": 1, "unit": "معلقة كبيرة"}, {"name": "سمنة أو زيت", "qty": 3, "unit": "معلقة كبيرة"}, {"name": "عصير ليمون", "qty": 1, "unit": "حبة"}, {"name": "ملح وفلفل", "qty": 1, "unit": "معلقة صغيرة"}, {"name": "فراخ أو لحم للتقديم", "qty": 4, "unit": "قطعة"}]'::jsonb, '["١. سخّني الشوربة في حلة، ولما تغلي ضيفي الملوخية بالتدريج وأنتي بتقلّبي.", "٢. خليها على نار هادية جدًا ومتغطيهاش كامل، ولو رغت اطفي النار وقلّبي بسرعة أو ضيفي شوية شوربة باردة.", "٣. اعملي التقلية: سخّني السمنة وحمّري الثوم المفروم مع الكزبرة الجافة لحد ما يبقى ذهبي وريحته تطلع.", "٤. اسكبي التقلية في الملوخية وهي على النار، وقلّبي وسيبيها ١٠ دقايق على نار هادية.", "٥. ضيفي الملح والفلفل وعصير الليمون في الآخر وقلّبي.", "٦. قدّميها مع الرز والفراخ المحمرة، والطبق جنبه بصلة وليمون."]'::jsonb, 'التقلية بالثوم والكزبرة هي روح الملوخية، اعملها في آخر لحظة قبل التقديم وريحتها تفضل عالية.', true, 15);
insert into public.recipes (title, category, description, image, base_servings, prep_minutes, ingredients, steps, tip, is_active, sort_order) values ('بطاطس بالفراخ', 'أكل بيتي', null, 'assets/recipes/chicken_potato.jpg', 4, 70, '[{"name": "فراخ (أوراك أو صدور)", "qty": 1, "unit": "كيلو"}, {"name": "بطاطس مقطّعة أصابع سميكة", "qty": 1, "unit": "كيلو"}, {"name": "بصل مقطّع شرائح", "qty": 2, "unit": "حبة"}, {"name": "ثوم مفروم", "qty": 5, "unit": "فص"}, {"name": "زبادي", "qty": 0.5, "unit": "كوب"}, {"name": "عصير ليمون", "qty": 2, "unit": "معلقة كبيرة"}, {"name": "زيت", "qty": 4, "unit": "معلقة كبيرة"}, {"name": "بابريكا وكمون وكاري", "qty": 1, "unit": "معلقة كبيرة"}, {"name": "ملح وفلفل", "qty": 1, "unit": "معلقة صغيرة"}]'::jsonb, '["١. اخلطي الزبادي والليمون والثوم والزيت والبابريكا والكمون والكاري والملح والفلفل لعمل التتبيلة.", "٢. غطّي الفراخ بالتتبيلة وسيبها في التلاجة ساعة على الأقل، والأفضل ليلة.", "٣. حمّي الفرن على ٢٠٠ درجة.", "٤. حطي شرائح البصل في قاع صينية، ورصّي الفراخ فوقها، ووزّعي البطاطس حواليها.", "٥. ادهني البطاطس بشوية زيت ورشّي عليها ملح وفلفل وبابريكا.", "٦. غطّي الصينية بورق فويل وادخليها الفرن ٣٠ دقيقة.", "٧. شيل الفويل وارجع الصينية الفرن ٢٠ دقيقة لحد ما الفراخ والبطاطس يتحمّروا من فوق.", "٨. سيبها ٥ دقايق قبل التقديم، وقدّميها مع سلطة أو رز."]'::jsonb, 'قطّعي البطاطس بنفس الحجم عشان تستوي مع بعضها، ولو رفيعة أوي هتحترق قبل الفراخ.', true, 16);
insert into public.recipes (title, category, description, image, base_servings, prep_minutes, ingredients, steps, tip, is_active, sort_order) values ('عرقسوس', 'مشروبات', null, 'assets/recipes/erq_sous.jpg', 4, 20, '[{"name": "جذور عرقسوس مقطّعة", "qty": 50, "unit": "جم"}, {"name": "ماء", "qty": 1, "unit": "لتر"}, {"name": "سكر", "qty": 0.5, "unit": "كوب"}, {"name": "ماء ورد", "qty": 1, "unit": "معلقة صغيرة"}, {"name": "مكعبات تلج", "qty": 10, "unit": "مكعب"}]'::jsonb, '["١. اغسلي جذور العرقسوس كويس وشيل أي تراب.", "٢. حطي العرقسوس في ماء بارد وسيبيه منقوع ١٢ ساعة أو ليلة كاملة، متغليش الماء عشان الطعم ميبقاش مرّ.", "٣. بعد النقع صفّي المنقوع بمصفاة ناعمة أو شاش، واضغطي على الجذور بملعقة عشان تطلع كل الخلاصة.", "٤. ضيفي السكر وماء الورد وقلّبي لحد ما يدوب.", "٥. دخّلي الخلاط عشان يبقى فيه رغوة خفيفة على الوش لو حبيت.", "٦. قدّميه بارد مع مكعبات تلج، وممكن تزودي ليمون لو حبيت طعم مختلف."]'::jsonb, 'استخدم ماء بارد في النقع وبس، الغلي بيخلي طعم العرقسوس مرّ وبيقلل الرغوة.', true, 17);
insert into public.recipes (title, category, description, image, base_servings, prep_minutes, ingredients, steps, tip, is_active, sort_order) values ('تمر هندي', 'مشروبات', null, 'assets/recipes/tamarind.jpg', 6, 25, '[{"name": "تمر هندي (معجون أو أقراص)", "qty": 250, "unit": "جم"}, {"name": "ماء", "qty": 2, "unit": "لتر"}, {"name": "سكر", "qty": 1, "unit": "كوب"}, {"name": "عصير ليمون", "qty": 2, "unit": "حبة"}, {"name": "مكعبات تلج", "qty": 12, "unit": "مكعب"}]'::jsonb, '["١. حطي التمر هندي في ماء ساخن (مش مغلي) وسيبيه منقوع ٤ ساعات أو ليلة.", "٢. افركي التمر هندي بإيديكي أو بالملعقة عشان يتفك من النوى.", "٣. صفّي الخليط من خلال مصفاة ناعمة مرتين لحد ما يبقى سايل من غير أي قطع.", "٤. ضيفي السكر وعصير الليمون وقلّبي لحد ما يدوبوا، وذوّقي وزوّدي سكر لو محتاج.", "٥. دخّليه التلاجة ساعتين على الأقل، وقدّميه بارد مع تلج وليمون على الحافة."]'::jsonb, 'الصفّي مرتين هو اللي بيدّي التمر هندي قوامه الحلو، متستعجليش عليه.', true, 18);
insert into public.recipes (title, category, description, image, base_servings, prep_minutes, ingredients, steps, tip, is_active, sort_order) values ('سحلب', 'مشروبات', null, 'assets/recipes/sahlab.jpg', 2, 15, '[{"name": "لبن", "qty": 2, "unit": "كوب"}, {"name": "سكر", "qty": 2, "unit": "معلقة كبيرة"}, {"name": "نشا", "qty": 1, "unit": "معلقة كبيرة"}, {"name": "سحلب بودرة", "qty": 2, "unit": "معلقة كبيرة"}, {"name": "فانيليا", "qty": 0.5, "unit": "معلقة صغيرة"}, {"name": "قرفة وجوز هند ومكسرات للتزيين", "qty": 2, "unit": "معلقة كبيرة"}]'::jsonb, '["١. في كوب صغير حلّي النشا والسحلب البودرة في نص كوب لبن بارد.", "٢. سخّني باقي اللبن مع السكر على نار متوسطة لحد ما يسخن من غير ما يغلي.", "٣. ضيفي خليط النشا بالتدريج وأنتي بتقلّبي بمضرب سلك.", "٤. استمري في التقليب ٣ لـ ٥ دقايق لحد ما السحلب يغلظ ويبقى زي الكريم.", "٥. ضيفي الفانيليا وقلّبي، واسكبي في كوبايات.", "٦. رشّي قرفة وجوز هند ومكسرات على الوش وقدّميه سخن."]'::jsonb, 'قلّبي بمضرب سلك مش بملعقة، ده اللي بيمنع الكتل ويدي السحلب قوامه الناعم.', true, 19);
insert into public.recipes (title, category, description, image, base_servings, prep_minutes, ingredients, steps, tip, is_active, sort_order) values ('كركديه', 'مشروبات', null, 'assets/recipes/karkade.jpg', 4, 20, '[{"name": "أوراق كركديه مجففة", "qty": 1, "unit": "كوب"}, {"name": "ماء", "qty": 1, "unit": "لتر"}, {"name": "سكر", "qty": 0.5, "unit": "كوب"}, {"name": "عصير ليمون", "qty": 1, "unit": "معلقة صغيرة"}, {"name": "مكعبات تلج", "qty": 8, "unit": "مكعب"}]'::jsonb, '["١. اغسلي أوراق الكركديه سريعًا بماء بارد عشان تتخلصي من التراب.", "٢. حطي الأوراق في ماء مغلي وغطّي الكوباية أو الحلة وسيبيها ١٠ دقايق للتحلية الحمراء.", "٣. صفّي المنقوع، ولو حبيت لونه أغمق سيب الأوراق تاني ٥ دقايق.", "٤. ضيفي السكر وقلّبي لحد ما يدوب، وبعدها نقطة ليمون عشان اللون يثبت.", "٥. سيبيه يبرد وقدّميه بارد مع تلج، أو سخن في الشتا."]'::jsonb, 'الليمون بيخلي لون الكركديه أحمر ثابت، ومتسيبيهوش على النار عشان الطعم ميبقاش قابض.', true, 20);

select (select count(*) from public.categories) as cats, (select count(*) from public.products) as products, (select count(*) from public.works) as works, (select count(*) from public.recipes) as recipes;