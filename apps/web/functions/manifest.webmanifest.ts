interface ManifestEnvironment {
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
}

interface PagesContext {
  env: ManifestEnvironment;
}

interface StoreManifestSettings {
  store_name: string;
  logo_url: string | null;
  accent_color: string;
}

function publicImageUrl(value: string | null, supabaseUrl: string): string {
  if (!value) return "/icon.svg";
  if (/^https?:\/\//i.test(value)) return value;
  return `${supabaseUrl.replace(/\/+$/, "")}/storage/v1/object/public/shop-images/${value
    .split("/")
    .map(encodeURIComponent)
    .join("/")}`;
}

export async function onRequestGet({ env }: PagesContext): Promise<Response> {
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) {
    return new Response("Supabase manifest configuration is missing", { status: 500 });
  }

  const response = await fetch(
    `${env.SUPABASE_URL.replace(/\/+$/, "")}/rest/v1/store_settings?select=store_name,logo_url,accent_color&limit=1`,
    {
      headers: {
        apikey: env.SUPABASE_ANON_KEY,
        Authorization: `Bearer ${env.SUPABASE_ANON_KEY}`,
      },
    },
  );
  if (!response.ok) {
    return new Response("Could not load store branding", { status: 502 });
  }

  const settings = await response.json() as StoreManifestSettings[];
  const store = settings[0];
  if (!store) return new Response("Store settings are not configured", { status: 404 });

  const color = /^#[\da-f]{6}$/i.test(store.accent_color)
    ? store.accent_color
    : "#2563eb";
  const icon = publicImageUrl(store.logo_url, env.SUPABASE_URL);
  const manifest = {
    name: store.store_name,
    short_name: store.store_name.slice(0, 12),
    description: `Shop online at ${store.store_name}.`,
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: color,
    theme_color: color,
    icons: [{ src: icon, sizes: "192x192 512x512", purpose: "any maskable" }],
  };
  return new Response(JSON.stringify(manifest), {
    headers: {
      "Content-Type": "application/manifest+json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
