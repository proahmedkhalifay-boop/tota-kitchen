create or replace function public.top_products(p_limit int default 6)
returns table(product_id uuid, views int)
language sql security definer set search_path = public as $$
  select pv.product_id, sum(pv.views)::int as views
  from public.product_views pv
  group by pv.product_id
  order by 2 desc
  limit greatest(1, least(coalesce(p_limit, 6), 20));
$$;
grant execute on function public.top_products(int) to anon, authenticated;
select proname from pg_proc where proname in ('top_products','log_visit','log_search','log_product_view');
