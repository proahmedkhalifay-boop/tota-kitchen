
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
-- مفيش بيانات تجريبية في الملف ده عن قصد: setup.sql آمن إنه يتنفذ تاني على المشروع
-- الحقيقي من غير ما يمسح أي صنف أو قسم. البيانات التجريبية في db/seed.sql.
