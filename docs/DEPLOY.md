# Deploy Trailbound

Two Cloudflare Pages sites. Both are built on your PC and uploaded with Wrangler. Nothing in GitHub Actions deploys, and the scripts refuse to run in CI or a cloud sandbox.

|                 | Dev                                  | Demo                                  |
| --------------- | ------------------------------------ | ------------------------------------- |
| Site            | https://trailbound-dev.4thtower.com  | https://trailbound.4thtower.com       |
| Pages project   | `trailbound-dev`                     | `trailbound`                          |
| pages.dev       | https://trailbound-dev.pages.dev     | https://trailbound-9rc.pages.dev      |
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

5. Cloudflare Zero Trust → Access → Applications. Add one self-hosted application named **Trailbound Dev** that covers all three dev hosts:
   - `trailbound-dev.4thtower.com`
   - `trailbound-dev.pages.dev`
   - `*.trailbound-dev.pages.dev` (preview URLs)

   Policy: Allow, include only your email (`ambrandt94@gmail.com`). Do not put Access on the demo hosts (`trailbound.4thtower.com` or `trailbound-9rc.pages.dev`).

   Do this before the first dev deploy if you can. The dev script refuses to upload when `https://trailbound-dev.pages.dev/` returns 200 with no login. A host that does not exist yet is not a 200, so the first upload can proceed; the next one will stop if Access is still off.

6. Private animation pack. This file stays on your PC. It is served only from the dev site, behind the Trailbound Dev Access app. It is never committed, never copied into a demo build, and never uploaded to the public site. `/a/*` is gitignored so a local copy at the repo root is not committed.

   The dev scripts take the path in `TB_PRIVATE_PACK`:

   ```bash
   export TB_PRIVATE_PACK="$HOME/path/cfpack_m1.bin"
   ./deploy/cloudflare/deploy-dev.sh
   ```

   ```powershell
   $env:TB_PRIVATE_PACK = 'C:\path\cfpack_m1.bin'
   pwsh deploy/cloudflare/deploy-dev.ps1
   ```

   When that variable is set, the dev script builds with `VITE_CF_PRIVATE_ANIM_URL=/a/cfpack_m1.bin`, copies the file to `dist/a/cfpack_m1.bin` after the build and before upload, and then checks that an unauthenticated request to `https://trailbound-dev.pages.dev/a/cfpack_m1.bin` returns 302 to Cloudflare Access. Leave `TB_PRIVATE_PACK` unset to deploy the dev site with the stock Quaternius clips.

   The demo scripts exit before the build if `TB_PRIVATE_PACK` or `VITE_CF_PRIVATE_ANIM_URL` is set in the environment. The demo guard also exits if `VITE_CF_PRIVATE_ANIM_URL` is set in a gitignored `.env`, `.env.local`, `.env.production`, or `.env.production.local`. Neither script prints the value of that variable.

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

Each script runs `deploy/cloudflare/guard.mjs`, builds that flavor, and runs `wrangler pages deploy dist --project-name …`. The dev guard checks `https://trailbound-dev.pages.dev/` without following redirects and stops on HTTP 200. The demo guard stops when a private-pack variable is set. Neither script prints `VITE_CF_PRIVATE_ANIM_URL`.

The scripts refuse to run when `CI` is set, when a hosted builder is detected (`GITHUB_ACTIONS` and the other CI variables in the guard), or when the working directory is `/workspace` (a Linux cloud sandbox checkout). `CURSOR_AGENT` is also set by the agent shell on your PC. That shell is allowed to deploy only when you set `TB_DEPLOY_HOST_OK=1` in the environment. The flag does not override `CI`, `GITHUB_ACTIONS`, or a `/workspace` working directory. Do not set it in GitHub Actions or on a cloud sandbox.

The build copies `deploy/cloudflare/_headers.dev` or `_headers.demo` to `dist/_headers`. Both send `X-Robots-Tag: noindex, nofollow`.

## What the demo build removes

The demo compiler constant `IS_DEMO` / `IS_DEV` drops the dev tools: the Dojo button and `?mode=dojo`, World Gen (including the city-plan overlay, the Regions panel, and role colours), the settings look / controller / debug groups, feel presets, the minigame launcher, Reset look, Copy look JSON, and the map and zone speed sliders. Debug URL flags are ignored (`?mode`, `?town`, `?cf`, `?settlementGen`, `?culture`, `?world`, `?wgslow`, `?roles`, `?debug`, `?hour`, `?crowd`, `?crowdCap`, `?area`, `?players`, `?replay`). `window.__tb*` hooks are not installed. Volume, map skin, HUD prefs, invert look, the creator, the wardrobe, and normal play stay.

The private pack loader is on that same path. A demo build does not include `cf-pack-loader.mjs` or the `cfpack` container name. The dev site is the only place the pack is uploaded, and only behind Access.

`npm run test:demo-dist` greps `dist` after a demo build and fails if those markers, the loader, or `cfpack` are still in the JavaScript, CSS, or HTML.
