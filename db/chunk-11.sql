-- أكواد الخصم + إعدادات الصفحة التعريفية
create table if not exists public.discount_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  percent int not null check (percent between 1 and 90),
  expires_at timestamptz,
  max_uses int,
  used_count int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.discount_codes enable row level security;
drop policy if exists dc_read_anon on public.discount_codes;
drop policy if exists dc_write_auth on public.discount_codes;
create policy dc_write_auth on public.discount_codes for all to authenticated using (true) with check (true);

create or replace function public.check_code(p_code text)
returns table(code text, percent int, ok boolean, reason text)
language plpgsql security definer set search_path = public as $$
declare r public.discount_codes;
begin
  select * into r from public.discount_codes where upper(discount_codes.code) = upper(trim(p_code)) limit 1;
  if r.id is null then return query select p_code, 0, false, 'الكود مش موجود'; return; end if;
  if not r.is_active then return query select r.code, 0, false, 'الكود متوقف'; return; end if;
  if r.expires_at is not null and r.expires_at < now() then return query select r.code, 0, false, 'الكود انتهت مدته'; return; end if;
  if r.max_uses is not null and r.used_count >= r.max_uses then return query select r.code, 0, false, 'الكود خلص عدد مراته'; return; end if;
  return query select r.code, r.percent, true, 'تمام';
end;
$$;
grant execute on function public.check_code(text) to anon, authenticated;

create or replace function public.use_code(p_code text)
returns void language sql security definer set search_path = public as $$
  update public.discount_codes set used_count = used_count + 1
  where upper(code) = upper(trim(p_code));
$$;
grant execute on function public.use_code(text) to anon, authenticated;

create table if not exists public.settings (
  key text primary key,
  value text
);
alter table public.settings enable row level security;
drop policy if exists st_read_anon on public.settings;
drop policy if exists st_write_auth on public.settings;
create policy st_read_anon on public.settings for select to anon, authenticated using (true);
create policy st_write_auth on public.settings for all to authenticated using (true) with check (true);
grant select on public.settings to anon;
grant select, insert, update, delete on public.settings to authenticated;

insert into public.settings(key, value) values
 ('about_story', 'مطبخ توتا بدأ من مطبخ بيت صغير وحب للحلويات. كل حاجة بنعملها بإيدينا وبمكونات نختارها بنفسنا، عشان الطعم يبقى زي ما بنعمله لأهلنا.'),
 ('about_hours', 'كل يوم من ١٠ الصبح لـ ١٠ بالليل — الجمعة من ٢ العصر'),
 ('about_delivery', 'التوصيل داخل القاهرة والجيزة. مناطق تانية بترتيب مسبق على واتساب.'),
 ('about_phone', '201142307953')
on conflict (key) do nothing;

select (select count(*) from public.discount_codes) as codes, (select count(*) from public.settings) as settings;
