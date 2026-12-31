select email,
       created_at,
       updated_at,
       last_sign_in_at,
       email_confirmed_at,
       (encrypted_password is not null) as has_password,
       (encrypted_password like '$2%') as bcrypt
from auth.users where email = 'admin@totakitchen.app';
