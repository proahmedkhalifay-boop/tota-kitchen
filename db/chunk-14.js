const sql = "delete from public.works;\nselect count(*) as works_left from public.works;\n";
const m = window.monaco.editor.getModels()[0];
m.setValue(sql);
return m.getValue().length;