const sql = "-- صلاحيات الإدخال للزائر (تقييم + أعمال الضيوف)\ngrant insert on public.reviews to anon;\ngrant insert on public.guest_works to anon;\nselect has_table_privilege('anon','public.reviews','INSERT') as rev_insert, has_table_privilege('anon','public.guest_works','INSERT') as gw_insert;\n";
const m = window.monaco.editor.getModels()[0];
m.setValue(sql);
return m.getValue().length;