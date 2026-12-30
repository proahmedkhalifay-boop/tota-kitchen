select polname, polcmd, pg_get_expr(polwithcheck, polrelid) as chk from pg_policy where polrelid = 'public.reviews'::regclass;
