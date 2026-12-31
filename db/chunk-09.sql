update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now()) where email = 'admin@totakitchen.app';
select email, email_confirmed_at is not null as confirmed, encrypted_password is not null as has_pw, length(encrypted_password) as pwlen from auth.users where email = 'admin@totakitchen.app';
