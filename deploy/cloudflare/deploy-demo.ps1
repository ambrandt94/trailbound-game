# Deploy the demo flavor to Cloudflare Pages project trailbound.
# Run this on your PC. A set VITE_CF_PRIVATE_ANIM_URL is kept (Kevin Iglesias
# clips). The guard only warns when that variable is unset.
$ErrorActionPreference = 'Stop'
$Root = Resolve-Path (Join-Path $PSScriptRoot '../..')
Set-Location $Root

node (Join-Path $PSScriptRoot 'guard.mjs') --flavor demo
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$env:VITE_BUILD_FLAVOR = 'demo'
npm run build:demo
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

npx --yes wrangler pages deploy dist --project-name trailbound --commit-dirty=true
exit $LASTEXITCODE
