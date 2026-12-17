alter table public.store_settings
  add column currency_unit text not null default 'MMK'
    check (currency_unit in ('MMK', 'USD', 'THB', 'SGD', 'MYR', 'JPY', 'CNY', 'EUR', 'GBP'));
