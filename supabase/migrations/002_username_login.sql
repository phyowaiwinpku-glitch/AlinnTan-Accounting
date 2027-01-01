insert into public.profiles (id, email, display_name, role)
select id, email, 'KoPhyo974', 'admin'
from auth.users
where email = 'kophyo974@gmail.com'
on conflict (id) do update
set email = excluded.email,
    display_name = 'KoPhyo974',
    role = 'admin';
