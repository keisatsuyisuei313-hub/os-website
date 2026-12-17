# Shop mobile app

This Expo React Native app shares the types, stock/payment helpers, image-path helpers, and Supabase client factory in `packages/shared/`. It connects directly to the same Supabase project as the web app. Never put the service-role key in Expo public variables. Images upload directly to the public `shop-images` Supabase Storage bucket; Storage RLS permits writes and deletion only for admins.

## Per-client setup

1. Copy `apps/mobile/.env.example` to `apps/mobile/.env`.
2. Set `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` for the client's project.
3. Enable Email under Supabase Authentication providers. If email confirmation is enabled, add the app callback URI generated from `EXPO_PUBLIC_APP_SCHEME` (for example `myshop://auth/callback`) to Supabase's redirect URL allowlist.
4. Set a unique `EXPO_PUBLIC_APP_SCHEME`, `EXPO_PUBLIC_IOS_BUNDLE_ID`, and `EXPO_PUBLIC_ANDROID_PACKAGE` for each client. Set `EXPO_PUBLIC_STORE_NAME` and `EXPO_PUBLIC_STORE_URL` for build-time branding and Telegram product links. Runtime store name/logo/theme are loaded from `store_settings`.
5. From the repository root, run `npm install`, then `npm run mobile`. Create client builds with that client's environment loaded before running EAS Build.

Users can create an email/password account from the Profile screen. If email confirmation is enabled, the confirmation link returns to the app through its configured scheme; otherwise, the user is signed in immediately.

The Supabase Auth signup trigger creates/updates the matching `profiles` row. Promote the initial shop owner in the Supabase SQL Editor:

```sql
select public.promote_admin_by_email('owner@example.com');
```

Admin image uploads are limited to JPEG, PNG, WebP, or AVIF up to 8 MB. Image removal/replacement, variant deletion, and product deletion remove the corresponding Storage objects before committing the database change. The `shop-images` bucket and its access policies are created by the Supabase migrations; no R2 credentials or image Edge Functions are needed.
