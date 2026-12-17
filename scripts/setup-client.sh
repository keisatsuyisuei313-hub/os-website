#!/usr/bin/env bash
set -euo pipefail

usage() {
  printf 'Usage: %s <supabase-project-ref>\n' "$0" >&2
}

if [[ $# -ne 1 || -z "$1" ]]; then
  usage
  exit 2
fi

project_ref="$1"
if [[ ! "$project_ref" =~ ^[a-zA-Z0-9-]+$ ]]; then
  printf 'Invalid Supabase project ref: %s\n' "$project_ref" >&2
  exit 2
fi

if ! command -v supabase >/dev/null 2>&1; then
  printf 'Supabase CLI is required. Install it from https://supabase.com/docs/guides/cli\n' >&2
  exit 1
fi

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$repo_root"

supabase link --project-ref "$project_ref"
supabase db push --remote="$project_ref"

cat <<'EOF'

Client project linked, migrations pushed, and the public shop-images bucket is ready.
No R2 credentials or image Edge Functions are required.

Promote the shop owner in the Supabase SQL Editor (also allowlists future signups):
  select public.promote_admin_by_email('owner@example.com');

If the legacy R2 image functions were previously deployed, remove them with:
  supabase functions delete delete-r2-image --yes
  supabase functions delete upload-r2-image --yes
EOF
