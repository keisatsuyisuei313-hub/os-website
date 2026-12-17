create table public.item_code_prefixes (
  prefix text primary key check (prefix <> '' and prefix = btrim(prefix)),
  long_word text not null check (long_word <> '' and long_word = btrim(long_word))
);

alter table public.item_code_prefixes enable row level security;

create policy "Admins can manage item code prefixes"
  on public.item_code_prefixes for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

grant select, insert, update, delete on public.item_code_prefixes to authenticated;
