# Deploy the dev flavor to Cloudflare Pages project trailbound-dev.
# Run this on your PC. It refuses CI, sandboxes, and a pages.dev host that
# answers 200 with no Cloudflare Access login.
$ErrorActionPreference = 'Stop'
$Root = Resolve-Path (Join-Path $PSScriptRoot '../..')
Set-Location $Root

node (Join-Path $PSScriptRoot 'guard.mjs') --flavor dev
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$env:VITE_BUILD_FLAVOR = 'dev'
npm run build:dev
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

npx --yes wrangler pages deploy dist --project-name trailbound-dev --commit-dirty=true
exit $LASTEXITCODE
