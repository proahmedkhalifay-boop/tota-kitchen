const sql = "select polname, polcmd, pg_get_expr(polwithcheck, polrelid) as chk from pg_policy where polrelid = 'public.reviews'::regclass;\n";
const m = window.monaco.editor.getModels()[0];
m.setValue(sql);
return m.getValue().length;