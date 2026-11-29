#!/usr/bin/env bash
# Deploy the dev flavor to Cloudflare Pages project trailbound-dev.
# Run this on your PC. It refuses CI, sandboxes, and a pages.dev host that
# answers 200 with no Cloudflare Access login.
set -euo pipefail
cd "$(dirname "$0")/../.."

node deploy/cloudflare/guard.mjs --flavor dev

export VITE_BUILD_FLAVOR=dev
npm run build:dev

npx --yes wrangler pages deploy dist --project-name trailbound-dev --commit-dirty=true
