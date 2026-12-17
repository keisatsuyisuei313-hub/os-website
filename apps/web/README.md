# Shop web app

This is the storefront, profile, and admin app for the small-shop template. It uses the public Supabase URL and anon key in the browser; never put a service-role key in a `VITE_` variable.

## Local development

1. Copy `.env.example` to `.env` in `apps/web/`.
2. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
3. From the repository root, run `npm install` and `npm run dev`.

Enable Email under Supabase Authentication providers. If email confirmation is enabled, allowlist the local web URL (for example `http://localhost:5173/profile`) as a redirect URL. Users can create accounts from the profile page. Promote the shop owner with:

```sql
select public.promote_admin_by_email('owner@example.com');
```

Product and logo images use the public `shop-images` Supabase Storage bucket. Migration `002_supabase_storage.sql` creates the bucket with an 8 MB limit and image MIME-type restrictions; RLS allows public reads and admin-only uploads, updates, and deletes. The app writes object paths to the database and deletes replaced/removed files before saving the related database changes. No R2 credentials or image Edge Functions are required.

## Production and PWA branding

Build with `npm run build`. For the live, shop-branded PWA manifest, deploy `apps/web/` as a Cloudflare Pages project so `functions/manifest.webmanifest.ts` serves `/manifest.webmanifest`. Add `SUPABASE_URL` and `SUPABASE_ANON_KEY` as Cloudflare Pages runtime variables. The static manifest in `public/` is a local/fallback manifest; the Pages function reads current branding from `store_settings` and uses the public Storage bucket for the logo.

Set the Supabase Auth site URL and redirect allowlist to the deployed storefront origin and `${origin}/profile`. Admin routes remain protected by the profile role and Supabase RLS.
