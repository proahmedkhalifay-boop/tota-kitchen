const sql = "delete from auth.users where email = 'probe9f2k@gmail.com';\nselect count(*) as users_left from auth.users;\n";
const m = window.monaco.editor.getModels()[0];
m.setValue(sql);
return m.getValue().length;