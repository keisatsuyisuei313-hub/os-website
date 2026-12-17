alter table public.store_settings
  add column theme_preset text not null default 'linen'
    check (theme_preset in ('linen', 'sage', 'rose')),
  add column font_preset text not null default 'classic'
    check (font_preset in ('classic', 'modern', 'editorial')),
  add column allow_dark_mode boolean not null default false,
  add column dark_theme_preset text not null default 'midnight'
    check (dark_theme_preset in ('midnight', 'forest', 'plum'));
