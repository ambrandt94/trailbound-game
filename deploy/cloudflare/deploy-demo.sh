#!/usr/bin/env bash
# Deploy the demo flavor to Cloudflare Pages project trailbound.
# Run this on your PC. A set VITE_CF_PRIVATE_ANIM_URL is kept (Kevin Iglesias
# clips). The guard only warns when that variable is unset.
set -euo pipefail
cd "$(dirname "$0")/../.."

node deploy/cloudflare/guard.mjs --flavor demo

export VITE_BUILD_FLAVOR=demo
npm run build:demo

npx --yes wrangler pages deploy dist --project-name trailbound --commit-dirty=true
