# Deploy the dev flavor to Cloudflare Pages project trailbound-dev.
# Run this on your PC. It refuses CI, a /workspace checkout, and a pages.dev
# host that answers 200 with no Cloudflare Access login.
# An agent shell sets CURSOR_AGENT. That shell may deploy only when
# TB_DEPLOY_HOST_OK=1 is set. The flag does not override CI or /workspace.
#
# Optional: $env:TB_PRIVATE_PACK = 'C:\path\cfpack_m1.bin'
# When set, the build inlines VITE_CF_PRIVATE_ANIM_URL=/a/cfpack_m1.bin, the
# file is copied to dist/a/cfpack_m1.bin after the build, and the uploaded
# URL must return 302 to Access. The pack never goes on the demo site.
$ErrorActionPreference = 'Stop'
$Root = Resolve-Path (Join-Path $PSScriptRoot '../..')
Set-Location $Root

node (Join-Path $PSScriptRoot 'guard.mjs') --flavor dev
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

if ($env:TB_PRIVATE_PACK) {
  if (-not (Test-Path -LiteralPath $env:TB_PRIVATE_PACK -PathType Leaf)) {
    [Console]::Error.WriteLine('TB_PRIVATE_PACK is not a file.')
    exit 1
  }
  $env:VITE_CF_PRIVATE_ANIM_URL = '/a/cfpack_m1.bin'
}

$env:VITE_BUILD_FLAVOR = 'dev'
npm run build:dev
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

if ($env:TB_PRIVATE_PACK) {
  $destDir = Join-Path $Root 'dist/a'
  New-Item -ItemType Directory -Force -Path $destDir | Out-Null
  Copy-Item -LiteralPath $env:TB_PRIVATE_PACK -Destination (Join-Path $destDir 'cfpack_m1.bin') -Force
}

npx --yes wrangler pages deploy dist --project-name trailbound-dev --commit-dirty=true
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

if ($env:TB_PRIVATE_PACK) {
  node (Join-Path $PSScriptRoot 'guard.mjs') --check-pack
  exit $LASTEXITCODE
}
exit 0
