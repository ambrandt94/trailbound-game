# AGENTS.md

Trailbound is one web game: the overworld map, 3D areas, and later encounters and minigames. G0 is the shell. After every merge, `main` must still run with `npm ci` and `npm run dev`.

## Dependency rule

`src/core` imports nothing outside `src/core`. No DOM, no Three.js, no Preact, no `fetch`, no IndexedDB. Core gets time from an injected clock and does I/O only through `SaveBackend` and `ContentSource`.

`platform`, `render`, `audio`, `input`, and `ui` may import `core` and their own folder, plus packages. They do not import each other.

Only `src/app` wires those layers together.

This is enforced twice:

1. `src/core/tsconfig.json` sets `lib` to `ES2022` and includes no DOM types, so `window`, `document`, or `indexedDB` in core fails `npm run typecheck`.
2. ESLint `boundaries/dependencies` in `eslint.config.js` fails CI when an import crosses a layer, including a `three` import from core.

`tests/core/dependency-rule.test.ts` is the deliberate check. It fails if either enforcement stops catching a bad import. Do not weaken the test or the rule to get a green build.

## File owners

- `src/input/touch/` — **touch-controls agent** (Alex's separate agent; the same one that owns the controller touch pad). Other agents only wire `attachTouchControls` from `src/app`. Do not change the pad implementation.
- `public/vendor/character-forge/` — written only by `tools/sync-character-bundle.mjs`. Never hand-edit vendored files.
- `src/render/characters/backends/v2.ts` — the only file that imports `cf-runtime.mjs` or calls `CF.*`. `forge.ts` is the game-facing seam (`?cf=0` disables the runtime in dev builds; any other `?cf=` value, including a missing one, loads Character Forge 2.6.0). Other agents ask `getPlayerBody()` / `tickPlayerBody()` (see `src/render/characters/README.md`). Do not import the runtime anywhere else. Kevin Iglesias clips (`KI_`, `Kevin`, `ki_manifest.json`) and the value of `VITE_CF_PRIVATE_ANIM_URL` must never be committed. Animation policy stays `cf` unless that variable is set at build time. Dev and demo builds both read it. On 2.6.0 the unset policy plays full-body Quaternius Idle, Walk, and Run, retargeted to the v2 skeleton. Winged races stand in Hover unless a caller plays `Idle`. The env var is the only way a build loads the KI pack, and it must point at the v2-rig pack (Character Forge store `runtime_v2/private_ki/` or `private_ki_mega/`), never the deprecated old-rig copy. The demo's pack host must be fetchable with no token.
- Other agents may edit the rest of the repo, inside the dependency rule.

## Assets

Commit only derived runtime assets (GLB, PNG, KTX2, JSON, OGG). Never commit `.unitypackage`, `.fbx`, `.blend`, `.psd`, or any file over 10 MB. `npm run assets:guard` fails the check when one shows up. Source art stays in local folders, not in git.

## Branches and pull requests

- Branch names look like `cursor/g<N>-<slug>`.
- One slice per PR. The author does not merge; Alex reviews and merges.
- Every PR description has a **How to see it** block: the exact commands, the URL, what to click or press, and screenshots.
- `npm run check` and `npm run build` pass before the PR is ready.
- Do not leave `main` unable to boot.

## Saves, hosting, Electron

No server APIs. Vite `base` is `./`, so built asset URLs stay relative. No CDN scripts; Three.js comes from npm. Do not put game saves in `localStorage` or cookies. The settings mix may use `platform/settings`. IndexedDB is the web save backend (`tb-save-<slot>`).

Cloudflare Pages deploys are manual from Alex's PC (`docs/DEPLOY.md`). Do not deploy from CI or a sandbox. Electron and the filesystem backend are G5. `npm run build` is the demo flavor. `npm run dev` and `npm run build:dev` are the dev flavor.

## Stack

Node 22, Vite, TypeScript (`strict`, `noUncheckedIndexedAccess`), `three` pinned to an exact version, Preact and `@preact/signals`, Vitest. Scripts are cross-platform Node, not shell.
