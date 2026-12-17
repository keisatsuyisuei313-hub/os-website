alter table public.profiles
  add column phone_number text,
  add column delivery_address text;

alter table public.orders
  add column phone_number text,
  add column delivery_address text;

update public.orders as orders
set phone_number = profiles.phone_number,
    delivery_address = profiles.delivery_address
from public.profiles as profiles
where orders.user_id = profiles.id
  and orders.phone_number is null;

notify pgrst, 'reload schema';
