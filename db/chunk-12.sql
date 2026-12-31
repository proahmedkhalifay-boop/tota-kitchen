grant select, insert, update, delete on public.discount_codes to authenticated;
grant select on public.discount_codes to anon;
grant select, insert, update, delete on public.settings to authenticated;
grant select on public.settings to anon;
grant select, insert, update, delete on public.guest_works to authenticated;
grant select, insert, update, delete on public.site_visits to authenticated;
grant select, insert, update, delete on public.product_views to authenticated;
grant select, insert, update, delete on public.search_logs to authenticated;
select has_table_privilege('authenticated','public.discount_codes','INSERT') as dc_ins,
       has_table_privilege('authenticated','public.settings','UPDATE') as st_upd;
