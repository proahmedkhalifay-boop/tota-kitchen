const sql = "select email,\n       created_at,\n       updated_at,\n       last_sign_in_at,\n       email_confirmed_at,\n       (encrypted_password is not null) as has_password,\n       (encrypted_password like '$2%') as bcrypt\nfrom auth.users where email = 'admin@totakitchen.app';\n";
const m = window.monaco.editor.getModels()[0];
m.setValue(sql);
return m.getValue().length;