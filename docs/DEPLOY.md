# Deploy Trailbound

Two Cloudflare Pages sites. Both are built on your PC and uploaded with Wrangler. Nothing in GitHub Actions deploys, and the scripts refuse to run in CI or a cloud sandbox.

|                 | Dev                                  | Demo                                  |
| --------------- | ------------------------------------ | ------------------------------------- |
| Site            | https://trailbound-dev.4thtower.com  | https://trailbound.4thtower.com       |
| Pages project   | `trailbound-dev`                     | `trailbound`                          |
| pages.dev       | https://trailbound-dev.pages.dev     | https://trailbound.pages.dev          |
| Who can open it | You, through Cloudflare Access       | Public                                |
| Flavor          | `dev` (Dojo, World Gen, debug tools) | `demo` (those tools are compiled out) |
| Search engines  | `X-Robots-Tag: noindex, nofollow`    | `X-Robots-Tag: noindex, nofollow`     |

`npm run build` and `npm run build:demo` are the demo flavor. `npm run dev` and `npm run build:dev` are the dev flavor. `VITE_BUILD_FLAVOR=dev|demo` overrides that when you need to.

## One-time setup

1. Install Node 22. The deploy scripts call `npx wrangler`, so a global install is optional.
2. Log in:

   ```bash
   npx wrangler login
   ```

3. Create the Pages projects (direct upload, not a Git connection):

   ```bash
   npx wrangler pages project create trailbound-dev --production-branch main
   npx wrangler pages project create trailbound --production-branch main
   ```

   Do not connect either project to GitHub. A connected project would publish from CI, and these scripts are the only deploy path.

4. In the Cloudflare dashboard, attach the custom domains:
   - `trailbound-dev.4thtower.com` on project `trailbound-dev`
   - `trailbound.4thtower.com` on project `trailbound`

5. Cloudflare Zero Trust → Access → Applications. Add one self-hosted application that covers all three dev hosts:
   - `trailbound-dev.4thtower.com`
   - `trailbound-dev.pages.dev`
   - `*.trailbound-dev.pages.dev` (preview URLs)

   Policy: Allow, include only your email (`ambrandt94@gmail.com`). Do not put Access on `trailbound.4thtower.com` or `trailbound.pages.dev`.

   Do this before the first dev deploy if you can. The dev script refuses to upload when `https://trailbound-dev.pages.dev/` returns 200 with no login. A host that does not exist yet is not a 200, so the first upload can proceed; the next one will stop if Access is still off.

6. Kevin Iglesias clips. Both flavors read `VITE_CF_PRIVATE_ANIM_URL` at build time and inline it. Never commit the pack or the URL (`.env` and `.env.*` are gitignored).

   Put the URL in your shell, or in a gitignored `.env`, `.env.local`, `.env.dev`, or `.env.production`:

   ```bash
   # value is the v2 pack, not this placeholder
   export VITE_CF_PRIVATE_ANIM_URL="https://your-host/runtime_v2/private_ki/"
   ```

   Use `runtime_v2/private_ki/` or `runtime_v2/private_ki_mega/` from the Character Forge store. The old-rig packs are deprecated.

   The demo site is public, so the pack host has to answer without a cookie or a token. A public bucket or another token-free host is required. Which host is your choice. If the variable is unset, the demo script warns and the build ships the stock Quaternius clips instead. A set variable is kept. The dev script does not strip it either.

## Each deploy

From the repo root, on your PC:

```powershell
pwsh deploy/cloudflare/deploy-dev.ps1
pwsh deploy/cloudflare/deploy-demo.ps1
```

```bash
./deploy/cloudflare/deploy-dev.sh
./deploy/cloudflare/deploy-demo.sh
```

Each script runs `deploy/cloudflare/guard.mjs`, builds that flavor, and runs `wrangler pages deploy dist --project-name …`. The dev guard checks `https://trailbound-dev.pages.dev/` without following redirects and stops on HTTP 200. The demo guard warns when `VITE_CF_PRIVATE_ANIM_URL` is unset and does not stop when it is set. Neither script prints the URL.

The build copies `deploy/cloudflare/_headers.dev` or `_headers.demo` to `dist/_headers`. Both send `X-Robots-Tag: noindex, nofollow`.

## What the demo build removes

The demo compiler constant `IS_DEMO` / `IS_DEV` drops the dev tools: the Dojo button and `?mode=dojo`, World Gen (including the city-plan overlay, the Regions panel, and role colours), the settings look / controller / debug groups, feel presets, the minigame launcher, Reset look, Copy look JSON, and the map and zone speed sliders. Debug URL flags are ignored (`?mode`, `?town`, `?cf`, `?settlementGen`, `?culture`, `?world`, `?wgslow`, `?roles`, `?debug`, `?hour`, `?crowd`, `?crowdCap`, `?area`, `?players`, `?replay`). `window.__tb*` hooks are not installed. Volume, map skin, HUD prefs, invert look, the creator, the wardrobe, and normal play stay.

`npm run test:demo-dist` greps `dist/assets` after a demo build and fails if those markers are still in the JavaScript or CSS.
