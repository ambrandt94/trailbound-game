# Deploy the demo flavor to Cloudflare Pages project trailbound.
# Run this on your PC. The private animation pack is dev-only: this script
# refuses when TB_PRIVATE_PACK or VITE_CF_PRIVATE_ANIM_URL is set.
$ErrorActionPreference = 'Stop'
$Root = Resolve-Path (Join-Path $PSScriptRoot '../..')
Set-Location $Root

if ($env:TB_PRIVATE_PACK -or $env:VITE_CF_PRIVATE_ANIM_URL) {
  [Console]::Error.WriteLine('Refusing to deploy the demo: TB_PRIVATE_PACK and VITE_CF_PRIVATE_ANIM_URL stay off the public site.')
  exit 1
}

node (Join-Path $PSScriptRoot 'guard.mjs') --flavor demo
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$env:VITE_BUILD_FLAVOR = 'demo'
npm run build:demo
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

npx --yes wrangler pages deploy dist --project-name trailbound --commit-dirty=true
exit $LASTEXITCODE
