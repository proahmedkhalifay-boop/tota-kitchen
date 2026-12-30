-- صلاحيات الإدخال للزائر (تقييم + أعمال الضيوف)
grant insert on public.reviews to anon;
grant insert on public.guest_works to anon;
select has_table_privilege('anon','public.reviews','INSERT') as rev_insert, has_table_privilege('anon','public.guest_works','INSERT') as gw_insert;
