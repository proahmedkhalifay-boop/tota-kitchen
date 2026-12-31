-- =========================================================
--  مطبخ توتا — قاعدة البيانات (Supabase / Postgres)
--
--  الملف ده متولّد من كتالوج المشروع الحقيقي (pg_class / pg_attribute /
--  pg_constraint / pg_policies / pg_proc / pg_trigger)، وهو مرآة للوضع
--  اللي كان قايم يوم ٣١ ديسمبر ٢٠٢٦.
--
--  ⚠️ مهم: الملف ده مااتنفذش لا على المشروع الحقيقي ولا على أي مشروع تاني
--  من ساعة ما اتولّد. صحته مبنية على إنه متولّد من الكتالوج + مطابقته ليه
--  بند بند، مش على تجربة تشغيل. لو هتعيد بناء المشروع من الصفر، جرّبه على
--  مشروع تجريبي الأول.
--
--  آمن إنه يتنفذ تاني على المشروع الحالي: كل أمر مكتوب بشكل idempotent
--  (if not exists / if exists أو داخل بلوك بيتأكد الأول)، ومفيهوش أي بيانات
--  (لا أصناف ولا أقسام). البيانات التجريبية في db/seed.sql.
-- =========================================================
create extension if not exists pgcrypto;
create extension if not exists "uuid-ossp";

-- التسلسلات
create sequence if not exists public.search_logs_id_seq;

-- ============ الجداول ============
create table if not exists public.categories (
  id uuid default gen_random_uuid() not null,
  name text not null,
  icon text default '🍰'::text,
  sort_order integer default 0 not null,
  is_active boolean default true not null,
  created_at timestamp with time zone default now() not null,
  is_special boolean default false not null
);

create table if not exists public.design_requests (
  id uuid default gen_random_uuid() not null,
  name text not null,
  phone text not null,
  notes text,
  image_url text,
  status text default 'new'::text not null,
  price text,
  created_at timestamp with time zone default now() not null
);

create table if not exists public.discount_codes (
  id uuid default gen_random_uuid() not null,
  code text not null,
  percent integer not null,
  expires_at timestamp with time zone,
  max_uses integer,
  used_count integer default 0 not null,
  is_active boolean default true not null,
  created_at timestamp with time zone default now() not null
);

create table if not exists public.guest_works (
  id uuid default gen_random_uuid() not null,
  name text not null,
  phone text,
  caption text,
  images text[] default '{}'::text[] not null,
  status text default 'pending'::text not null,
  created_at timestamp with time zone default now() not null
);

create table if not exists public.product_views (
  product_id uuid not null,
  day date not null,
  views integer default 1 not null
);

create table if not exists public.products (
  id uuid default gen_random_uuid() not null,
  category_id uuid,
  name text not null,
  description text,
  price numeric(10,2) default 0 not null,
  unit text default 'كيلو'::text,
  sizes jsonb default '[]'::jsonb not null,
  images text[] default '{}'::text[] not null,
  discount_percent integer default 0 not null,
  discount_ends_at timestamp with time zone,
  is_featured boolean default false not null,
  is_active boolean default true not null,
  sort_order integer default 0 not null,
  created_at timestamp with time zone default now() not null,
  stock_qty integer
);

create table if not exists public.recipes (
  id uuid default gen_random_uuid() not null,
  title text not null,
  category text,
  description text,
  image text,
  base_servings integer default 4 not null,
  prep_minutes integer,
  ingredients jsonb default '[]'::jsonb not null,
  steps jsonb default '[]'::jsonb not null,
  tip text,
  is_active boolean default true not null,
  sort_order integer default 0 not null,
  created_at timestamp with time zone default now() not null
);

create table if not exists public.reviews (
  id uuid default gen_random_uuid() not null,
  product_id uuid,
  name text not null,
  rating integer default 5 not null,
  comment text,
  is_approved boolean default false not null,
  created_at timestamp with time zone default now() not null,
  image_url text,
  is_manual boolean default false not null
);

create table if not exists public.search_logs (
  id bigint default nextval('search_logs_id_seq'::regclass) not null,
  term text not null,
  results_count integer default 0 not null,
  created_at timestamp with time zone default now() not null
);

create table if not exists public.settings (
  key text not null,
  value text
);

create table if not exists public.site_visits (
  day date not null,
  visits integer default 1 not null
);

create table if not exists public.works (
  id uuid default gen_random_uuid() not null,
  image text not null,
  caption text,
  sort_order integer default 0 not null,
  is_active boolean default true not null,
  created_at timestamp with time zone default now() not null
);

alter sequence public.search_logs_id_seq owned by public.search_logs.id;

-- ============ القيود (مفاتيح وقيود تحقق) ============
do $setup$
begin
  if not exists (select 1 from pg_constraint where conname = 'categories_pkey' and conrelid = 'public.categories'::regclass) then
    alter table public.categories add constraint categories_pkey PRIMARY KEY (id);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'design_requests_pkey' and conrelid = 'public.design_requests'::regclass) then
    alter table public.design_requests add constraint design_requests_pkey PRIMARY KEY (id);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'dr_name_len' and conrelid = 'public.design_requests'::regclass) then
    alter table public.design_requests add constraint dr_name_len CHECK (((char_length(name) >= 1) AND (char_length(name) <= 60)));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'dr_notes_len' and conrelid = 'public.design_requests'::regclass) then
    alter table public.design_requests add constraint dr_notes_len CHECK ((char_length(COALESCE(notes, ''::text)) <= 800));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'dr_phone_len' and conrelid = 'public.design_requests'::regclass) then
    alter table public.design_requests add constraint dr_phone_len CHECK (((char_length(phone) >= 6) AND (char_length(phone) <= 20)));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'dr_url_ok' and conrelid = 'public.design_requests'::regclass) then
    alter table public.design_requests add constraint dr_url_ok CHECK (((image_url IS NULL) OR (image_url ~~ 'https://xyfjyimwfrqiotqoghzk.supabase.co/storage/v1/object/public/media/guest/design/%'::text)));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'discount_codes_code_key' and conrelid = 'public.discount_codes'::regclass) then
    alter table public.discount_codes add constraint discount_codes_code_key UNIQUE (code);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'discount_codes_percent_check' and conrelid = 'public.discount_codes'::regclass) then
    alter table public.discount_codes add constraint discount_codes_percent_check CHECK (((percent >= 1) AND (percent <= 90)));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'discount_codes_pkey' and conrelid = 'public.discount_codes'::regclass) then
    alter table public.discount_codes add constraint discount_codes_pkey PRIMARY KEY (id);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'guest_works_pkey' and conrelid = 'public.guest_works'::regclass) then
    alter table public.guest_works add constraint guest_works_pkey PRIMARY KEY (id);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'guest_works_status_check' and conrelid = 'public.guest_works'::regclass) then
    alter table public.guest_works add constraint guest_works_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text])));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'gw_caption_len' and conrelid = 'public.guest_works'::regclass) then
    alter table public.guest_works add constraint gw_caption_len CHECK (((caption IS NULL) OR (char_length(caption) <= 300)));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'gw_images_len' and conrelid = 'public.guest_works'::regclass) then
    alter table public.guest_works add constraint gw_images_len CHECK (((COALESCE(array_length(images, 1), 0) >= 1) AND (COALESCE(array_length(images, 1), 0) <= 3)));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'gw_name_len' and conrelid = 'public.guest_works'::regclass) then
    alter table public.guest_works add constraint gw_name_len CHECK (((char_length(btrim(name)) >= 2) AND (char_length(btrim(name)) <= 60)));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'gw_phone_len' and conrelid = 'public.guest_works'::regclass) then
    alter table public.guest_works add constraint gw_phone_len CHECK (((phone IS NULL) OR (char_length(phone) <= 20)));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'gw_status_chk' and conrelid = 'public.guest_works'::regclass) then
    alter table public.guest_works add constraint gw_status_chk CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text])));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'product_views_pkey' and conrelid = 'public.product_views'::regclass) then
    alter table public.product_views add constraint product_views_pkey PRIMARY KEY (product_id, day);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'product_views_product_id_fkey' and conrelid = 'public.product_views'::regclass) then
    alter table public.product_views add constraint product_views_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'prod_stock_chk' and conrelid = 'public.products'::regclass) then
    alter table public.products add constraint prod_stock_chk CHECK (((stock_qty IS NULL) OR (stock_qty >= 0)));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'products_category_id_fkey' and conrelid = 'public.products'::regclass) then
    alter table public.products add constraint products_category_id_fkey FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'products_pkey' and conrelid = 'public.products'::regclass) then
    alter table public.products add constraint products_pkey PRIMARY KEY (id);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'recipes_pkey' and conrelid = 'public.recipes'::regclass) then
    alter table public.recipes add constraint recipes_pkey PRIMARY KEY (id);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'reviews_pkey' and conrelid = 'public.reviews'::regclass) then
    alter table public.reviews add constraint reviews_pkey PRIMARY KEY (id);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'reviews_product_id_fkey' and conrelid = 'public.reviews'::regclass) then
    alter table public.reviews add constraint reviews_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'reviews_rating_check' and conrelid = 'public.reviews'::regclass) then
    alter table public.reviews add constraint reviews_rating_check CHECK (((rating >= 1) AND (rating <= 5)));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'rv_comment_len' and conrelid = 'public.reviews'::regclass) then
    alter table public.reviews add constraint rv_comment_len CHECK (((comment IS NULL) OR (char_length(comment) <= 400)));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'rv_name_len' and conrelid = 'public.reviews'::regclass) then
    alter table public.reviews add constraint rv_name_len CHECK (((char_length(btrim(name)) >= 1) AND (char_length(btrim(name)) <= 60)));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'search_logs_pkey' and conrelid = 'public.search_logs'::regclass) then
    alter table public.search_logs add constraint search_logs_pkey PRIMARY KEY (id);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'settings_pkey' and conrelid = 'public.settings'::regclass) then
    alter table public.settings add constraint settings_pkey PRIMARY KEY (key);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'site_visits_pkey' and conrelid = 'public.site_visits'::regclass) then
    alter table public.site_visits add constraint site_visits_pkey PRIMARY KEY (day);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'works_pkey' and conrelid = 'public.works'::regclass) then
    alter table public.works add constraint works_pkey PRIMARY KEY (id);
  end if;
end
$setup$;

-- ============ تفعيل RLS على كل الجداول ============
alter table public.categories enable row level security;
alter table public.design_requests enable row level security;
alter table public.discount_codes enable row level security;
alter table public.guest_works enable row level security;
alter table public.product_views enable row level security;
alter table public.products enable row level security;
alter table public.recipes enable row level security;
alter table public.reviews enable row level security;
alter table public.search_logs enable row level security;
alter table public.settings enable row level security;
alter table public.site_visits enable row level security;
alter table public.works enable row level security;

-- ============ سياسات RLS ============
drop policy if exists cat_read_anon on public.categories;
create policy cat_read_anon on public.categories as permissive for select to anon using (is_active);
drop policy if exists cat_read_auth on public.categories;
create policy cat_read_auth on public.categories as permissive for select to authenticated using (is_owner());
drop policy if exists cat_write_auth on public.categories;
create policy cat_write_auth on public.categories as permissive for all to authenticated using (is_owner()) with check (is_owner());
drop policy if exists dr_owner_delete on public.design_requests;
create policy dr_owner_delete on public.design_requests as permissive for delete to authenticated using (is_owner());
drop policy if exists dr_owner_read on public.design_requests;
create policy dr_owner_read on public.design_requests as permissive for select to authenticated using (is_owner());
drop policy if exists dr_owner_update on public.design_requests;
create policy dr_owner_update on public.design_requests as permissive for update to authenticated using (is_owner()) with check (is_owner());
drop policy if exists dr_public_insert on public.design_requests;
create policy dr_public_insert on public.design_requests as permissive for insert to anon,authenticated with check (((status = 'new'::text) AND (price IS NULL)));
drop policy if exists dc_write_auth on public.discount_codes;
create policy dc_write_auth on public.discount_codes as permissive for all to authenticated using (is_owner()) with check (is_owner());
drop policy if exists gw_insert_anon on public.guest_works;
create policy gw_insert_anon on public.guest_works as permissive for insert to anon with check (((status = 'pending'::text) AND ((char_length(name) >= 2) AND (char_length(name) <= 60))));
drop policy if exists gw_read_anon on public.guest_works;
create policy gw_read_anon on public.guest_works as permissive for select to anon using ((status = 'approved'::text));
drop policy if exists gw_read_auth on public.guest_works;
create policy gw_read_auth on public.guest_works as permissive for select to authenticated using (is_owner());
drop policy if exists gw_write_auth on public.guest_works;
create policy gw_write_auth on public.guest_works as permissive for all to authenticated using (is_owner()) with check (is_owner());
drop policy if exists pv_write_auth on public.product_views;
create policy pv_write_auth on public.product_views as permissive for all to authenticated using (is_owner()) with check (is_owner());
drop policy if exists prod_read_anon on public.products;
create policy prod_read_anon on public.products as permissive for select to anon using (is_active);
drop policy if exists prod_read_auth on public.products;
create policy prod_read_auth on public.products as permissive for select to authenticated using (is_owner());
drop policy if exists prod_write_auth on public.products;
create policy prod_write_auth on public.products as permissive for all to authenticated using (is_owner()) with check (is_owner());
drop policy if exists rec_read_anon on public.recipes;
create policy rec_read_anon on public.recipes as permissive for select to anon using (is_active);
drop policy if exists rec_read_auth on public.recipes;
create policy rec_read_auth on public.recipes as permissive for select to authenticated using (is_owner());
drop policy if exists rec_write_auth on public.recipes;
create policy rec_write_auth on public.recipes as permissive for all to authenticated using (is_owner()) with check (is_owner());
drop policy if exists rev_insert_anon on public.reviews;
create policy rev_insert_anon on public.reviews as permissive for insert to anon with check (((is_approved = false) AND ((rating >= 1) AND (rating <= 5)) AND ((char_length(name) >= 1) AND (char_length(name) <= 60))));
drop policy if exists rev_read_anon on public.reviews;
create policy rev_read_anon on public.reviews as permissive for select to anon using (is_approved);
drop policy if exists rev_read_auth on public.reviews;
create policy rev_read_auth on public.reviews as permissive for select to authenticated using (is_owner());
drop policy if exists rev_write_auth on public.reviews;
create policy rev_write_auth on public.reviews as permissive for all to authenticated using (is_owner()) with check (is_owner());
drop policy if exists sl_write_auth on public.search_logs;
create policy sl_write_auth on public.search_logs as permissive for all to authenticated using (is_owner()) with check (is_owner());
drop policy if exists st_read_anon on public.settings;
create policy st_read_anon on public.settings as permissive for select to anon,authenticated using (true);
drop policy if exists st_write_auth on public.settings;
create policy st_write_auth on public.settings as permissive for all to authenticated using (is_owner()) with check (is_owner());
drop policy if exists sv_write_auth on public.site_visits;
create policy sv_write_auth on public.site_visits as permissive for all to authenticated using (is_owner()) with check (is_owner());
drop policy if exists work_read_anon on public.works;
create policy work_read_anon on public.works as permissive for select to anon using (is_active);
drop policy if exists work_read_auth on public.works;
create policy work_read_auth on public.works as permissive for select to authenticated using (is_owner());
drop policy if exists work_write_auth on public.works;
create policy work_write_auth on public.works as permissive for all to authenticated using (is_owner()) with check (is_owner());

-- ============ الدوال ============
CREATE OR REPLACE FUNCTION public.check_code(p_code text)
 RETURNS TABLE(code text, percent integer, ok boolean, reason text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r public.discount_codes;
begin
 select * into r from public.discount_codes where upper(discount_codes.code) = upper(trim(p_code)) limit 1;
 if r.id is null then return query select p_code, 0, false, 'الكود مش موجود'; return; end if;
 if not r.is_active then return query select r.code, 0, false, 'الكود متوقف'; return; end if;
 if r.expires_at is not null and r.expires_at < now() then return query select r.code, 0, false, 'الكود انتهت مدته'; return; end if;
 if r.max_uses is not null and r.used_count >= r.max_uses then return query select r.code, 0, false, 'الكود خلص عدد مراته'; return; end if;
 return query select r.code, r.percent, true, 'تمام';
end;
$function$;

CREATE OR REPLACE FUNCTION public.guest_rate_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare n int;
begin
 if new.phone is null or btrim(new.phone) = '' then return new; end if;
 select count(*) into n from public.guest_works
 where phone = new.phone and created_at > now() - interval '1 hour';
 if n >= 3 then
 raise exception 'too_many_requests' using errcode = 'P0001';
 end if;
 return new;
end $function$;

CREATE OR REPLACE FUNCTION public.is_owner()
 RETURNS boolean
 LANGUAGE sql
 STABLE
AS $function$
 select auth.uid() = '45f86ad5-bb81-481f-bcaf-90ef8e6618b5'::uuid
$function$;

CREATE OR REPLACE FUNCTION public.log_product_view(p_product uuid)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 insert into public.product_views(product_id, day, views) values (p_product, current_date, 1)
 on conflict (product_id, day) do update set views = public.product_views.views + 1;
$function$;

CREATE OR REPLACE FUNCTION public.log_search(p_term text, p_results integer)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 insert into public.search_logs(term, results_count) values (left(p_term, 80), coalesce(p_results, 0));
$function$;

CREATE OR REPLACE FUNCTION public.log_visit()
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 insert into public.site_visits(day, visits) values (current_date, 1)
 on conflict (day) do update set visits = public.site_visits.visits + 1;
$function$;

CREATE OR REPLACE FUNCTION public.review_rate_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare n int;
begin
 select count(*) into n from public.reviews
 where product_id = new.product_id and lower(btrim(name)) = lower(btrim(new.name))
 and created_at > now() - interval '1 hour';
 if n >= 3 then
 raise exception 'too_many_requests' using errcode = 'P0001';
 end if;
 return new;
end $function$;

CREATE OR REPLACE FUNCTION public.top_products(p_limit integer DEFAULT 6)
 RETURNS TABLE(product_id uuid, views integer)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 select pv.product_id, sum(pv.views)::int as views
 from public.product_views pv
 group by pv.product_id
 order by 2 desc
 limit greatest(1, least(coalesce(p_limit, 6), 20));
$function$;

CREATE OR REPLACE FUNCTION public.use_code(p_code text)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 update public.discount_codes set used_count = used_count + 1
 where upper(code) = upper(trim(p_code));
$function$;

-- ============ الـ triggers ============
drop trigger if exists trg_guest_rate on guest_works;
CREATE TRIGGER trg_guest_rate BEFORE INSERT ON public.guest_works FOR EACH ROW EXECUTE FUNCTION guest_rate_guard();
drop trigger if exists trg_review_rate on reviews;
CREATE TRIGGER trg_review_rate BEFORE INSERT ON public.reviews FOR EACH ROW EXECUTE FUNCTION review_rate_guard();

-- ============ الصلاحيات على الجداول ============
grant REFERENCES,SELECT,TRIGGER,TRUNCATE on public.categories to anon;
grant DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE on public.categories to authenticated;
grant INSERT,REFERENCES,TRIGGER,TRUNCATE on public.design_requests to anon;
grant DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE on public.design_requests to authenticated;
grant REFERENCES,SELECT,TRIGGER,TRUNCATE on public.discount_codes to anon;
grant DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE on public.discount_codes to authenticated;
grant INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE on public.guest_works to anon;
grant DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE on public.guest_works to authenticated;
grant REFERENCES,TRIGGER,TRUNCATE on public.product_views to anon;
grant DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE on public.product_views to authenticated;
grant REFERENCES,SELECT,TRIGGER,TRUNCATE on public.products to anon;
grant DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE on public.products to authenticated;
grant REFERENCES,SELECT,TRIGGER,TRUNCATE on public.recipes to anon;
grant DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE on public.recipes to authenticated;
grant INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE on public.reviews to anon;
grant DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE on public.reviews to authenticated;
grant REFERENCES,TRIGGER,TRUNCATE on public.search_logs to anon;
grant DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE on public.search_logs to authenticated;
grant REFERENCES,SELECT,TRIGGER,TRUNCATE on public.settings to anon;
grant DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE on public.settings to authenticated;
grant REFERENCES,TRIGGER,TRUNCATE on public.site_visits to anon;
grant DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE on public.site_visits to authenticated;
grant REFERENCES,SELECT,TRIGGER,TRUNCATE on public.works to anon;
grant DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE on public.works to authenticated;

-- ============ التخزين: باكت الصور ============
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', true, 5242880, array['image/jpeg','image/png','image/webp','image/gif'])
on conflict (id) do update set public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- سياسات التخزين (القراءة العامة بتحصل من الرابط العام للـ bucket، فمفيش سياسة SELECT للـ anon)
drop policy if exists media_delete_auth on storage.objects;
create policy media_delete_auth on storage.objects as permissive for delete to authenticated using (((bucket_id = 'media'::text) AND is_owner()));
drop policy if exists media_insert_auth on storage.objects;
create policy media_insert_auth on storage.objects as permissive for insert to authenticated with check (((bucket_id = 'media'::text) AND is_owner()));
drop policy if exists media_insert_design on storage.objects;
create policy media_insert_design on storage.objects as permissive for insert to anon,authenticated with check (((bucket_id = 'media'::text) AND ((storage.foldername(name))[1] = 'guest'::text) AND ((storage.foldername(name))[2] = 'design'::text)));
drop policy if exists media_insert_guest on storage.objects;
create policy media_insert_guest on storage.objects as permissive for insert to anon with check (((bucket_id = 'media'::text) AND ((storage.foldername(name))[1] = 'guest'::text)));
drop policy if exists media_read_owner on storage.objects;
create policy media_read_owner on storage.objects as permissive for select to authenticated using (((bucket_id = 'media'::text) AND is_owner()));
drop policy if exists media_update_auth on storage.objects;
create policy media_update_auth on storage.objects as permissive for update to authenticated using (((bucket_id = 'media'::text) AND is_owner())) with check (((bucket_id = 'media'::text) AND is_owner()));

-- ============ بيانات البداية ============
-- مفيش بيانات هنا عن قصد. البيانات التجريبية في db/seed.sql.
select (select count(*) from public.categories) as cats,
       (select count(*) from public.products) as products,
       (select count(*) from public.recipes) as recipes;
