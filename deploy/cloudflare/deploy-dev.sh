#!/usr/bin/env bash
# Deploy the dev flavor to Cloudflare Pages project trailbound-dev.
# Run this on your PC. It refuses CI, a /workspace checkout, and a pages.dev
# host that answers 200 with no Cloudflare Access login.
# An agent shell sets CURSOR_AGENT. That shell may deploy only when
# TB_DEPLOY_HOST_OK=1 is set. The flag does not override CI or /workspace.
#
# Optional: TB_PRIVATE_PACK=/path/to/cfpack_m1.bin
# When set, the build inlines VITE_CF_PRIVATE_ANIM_URL=/a/cfpack_m1.bin, the
# file is copied to dist/a/cfpack_m1.bin after the build, and the uploaded
# URL must return 302 to Access. The pack never goes on the demo site.
set -euo pipefail
cd "$(dirname "$0")/../.."

node deploy/cloudflare/guard.mjs --flavor dev

if [[ -n "${TB_PRIVATE_PACK:-}" ]]; then
  if [[ ! -f "$TB_PRIVATE_PACK" ]]; then
    echo "TB_PRIVATE_PACK is not a file." >&2
    exit 1
  fi
  export VITE_CF_PRIVATE_ANIM_URL=/a/cfpack_m1.bin
fi

export VITE_BUILD_FLAVOR=dev
npm run build:dev

if [[ -n "${TB_PRIVATE_PACK:-}" ]]; then
  mkdir -p dist/a
  cp -- "$TB_PRIVATE_PACK" dist/a/cfpack_m1.bin
fi

npx --yes wrangler pages deploy dist --project-name trailbound-dev --commit-dirty=true

if [[ -n "${TB_PRIVATE_PACK:-}" ]]; then
  node deploy/cloudflare/guard.mjs --check-pack
fi
