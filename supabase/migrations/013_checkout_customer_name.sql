alter table public.orders
  add column customer_name text;

update public.orders as orders
set customer_name = profiles.full_name
from public.profiles as profiles
where orders.user_id = profiles.id
  and orders.customer_name is null;

notify pgrst, 'reload schema';
