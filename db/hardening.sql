-- =========================================================
--  مطبخ توتا — تشديد الأمان والحدود (شغّله مرة واحدة، آمن يتكرر)
--  بيكمّل setup.sql: حدود التخزين، قيود البيانات، وحد أدنى لمعدل الإرسال.
-- =========================================================

-- 1) حدود رفع الملفات: 5 ميجا كحد أقصى وصور بس
update storage.buckets
   set file_size_limit = 5242880,
       allowed_mime_types = array['image/jpeg','image/png','image/webp','image/gif']
 where id = 'media';

-- 2) قيود على بيانات الضيوف
alter table public.guest_works drop constraint if exists gw_name_len;
alter table public.guest_works add  constraint gw_name_len check (char_length(btrim(name)) between 2 and 60);
alter table public.guest_works drop constraint if exists gw_caption_len;
alter table public.guest_works add  constraint gw_caption_len check (caption is null or char_length(caption) <= 300);
alter table public.guest_works drop constraint if exists gw_phone_len;
alter table public.guest_works add  constraint gw_phone_len check (phone is null or char_length(phone) <= 20);
alter table public.guest_works drop constraint if exists gw_images_len;
alter table public.guest_works add  constraint gw_images_len check (coalesce(array_length(images, 1), 0) between 1 and 3);
alter table public.guest_works drop constraint if exists gw_status_chk;
alter table public.guest_works add  constraint gw_status_chk check (status in ('pending','approved','rejected'));

-- 3) قيود على التقييمات
alter table public.reviews drop constraint if exists rv_name_len;
alter table public.reviews add  constraint rv_name_len check (char_length(btrim(name)) between 1 and 60);
alter table public.reviews drop constraint if exists rv_comment_len;
alter table public.reviews add  constraint rv_comment_len check (comment is null or char_length(comment) <= 400);

-- 4) حد أدنى لمعدل الإرسال: نفس رقم الواتساب ما يبعتش أكتر من 3 أعمال في الساعة
create or replace function public.guest_rate_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if new.phone is null or btrim(new.phone) = '' then return new; end if;
  select count(*) into n from public.guest_works
   where phone = new.phone and created_at > now() - interval '1 hour';
  if n >= 3 then
    raise exception 'too_many_requests' using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists trg_guest_rate on public.guest_works;
create trigger trg_guest_rate before insert on public.guest_works
for each row execute function public.guest_rate_guard();

-- 5) نفس الحكاية للتقييمات: 3 تقييمات في الساعة لنفس الاسم على نفس الصنف
create or replace function public.review_rate_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  select count(*) into n from public.reviews
   where product_id = new.product_id and lower(btrim(name)) = lower(btrim(new.name))
     and created_at > now() - interval '1 hour';
  if n >= 3 then
    raise exception 'too_many_requests' using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists trg_review_rate on public.reviews;
create trigger trg_review_rate before insert on public.reviews
for each row execute function public.review_rate_guard();
