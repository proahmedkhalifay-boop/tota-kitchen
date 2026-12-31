-- تنضيف بيانات الاختبار قبل التسليم
delete from public.search_logs;
delete from public.product_views;
delete from public.site_visits;
delete from public.discount_codes where code = 'TOTA10';
delete from public.guest_works where name = 'أم يوسف';
select (select count(*) from public.search_logs) as searches,
       (select count(*) from public.product_views) as views,
       (select count(*) from public.site_visits) as visits,
       (select count(*) from public.discount_codes) as codes,
       (select count(*) from public.guest_works) as guests,
       (select count(*) from public.reviews) as reviews,
       (select count(*) from public.products) as products;
