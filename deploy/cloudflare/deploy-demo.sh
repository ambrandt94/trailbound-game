#!/usr/bin/env bash
# Deploy the demo flavor to Cloudflare Pages project trailbound.
# Run this on your PC. The private animation pack is dev-only: this script
# refuses when TB_PRIVATE_PACK or VITE_CF_PRIVATE_ANIM_URL is set.
set -euo pipefail
cd "$(dirname "$0")/../.."

if [[ -n "${TB_PRIVATE_PACK:-}" || -n "${VITE_CF_PRIVATE_ANIM_URL:-}" ]]; then
  echo "Refusing to deploy the demo: TB_PRIVATE_PACK and VITE_CF_PRIVATE_ANIM_URL stay off the public site." >&2
  exit 1
fi

node deploy/cloudflare/guard.mjs --flavor demo

export VITE_BUILD_FLAVOR=demo
npm run build:demo

npx --yes wrangler pages deploy dist --project-name trailbound --commit-dirty=true
