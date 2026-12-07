# Player avatar hook

`forge.ts` is the game-facing character API. `backends/v2.ts` imports the Character Forge 2.7.9 runtime. There is no v1 runtime. With no `?cf=` param the game loads 2.7.9. `?cf=2` (also `v2` / `cf2`) does the same, and so do the retired `?cf=1` values. `?cf=0` skips the runtime. If init or preload fails, the player gets the placeholder pawn.

Animation policy stays `cf`. 2.7.9's default locomotion is `full`, so Idle, Walk, and Run are the CC0 Quaternius clips shipped in the runtime, retargeted to the v2 skeleton. `policy.flyerIdle` stays the runtime default `hover`. A winged race (pixie, imp) stands in `Hover`. Walk and Run stay on the ground. The dojo is a ground fight, so it presents `Idle` even for a winged body. The creator's idle toggle plays `Hover` for a winged race and `Idle` for everyone else. The map uses the same rule through `forgePresentation`. A dev build with `VITE_CF_PRIVATE_ANIM_URL` set loads the game clip pack once and plays `KI_Idle01`, `KI_Walk01_Forward`, and `KI_Run01_Forward` through `pack.play` when those slots are used. The demo build leaves that path out. Do not commit the pack or the URL. The pack is uploaded only to the dev site, behind Access.

The area controller (the port into `src/render/area`) should not import Character Forge. After the player confirms a look, the committed body is available here:

```ts
import { getPlayerBody, tickPlayerBody } from '../characters';

// once, when a body appears
const body = getPlayerBody();
if (body && body.object3D.parent !== scene) {
  scene.add(body.object3D);
  placeholderPawn.visible = false;
}

// every frame, in place of spinning the capsule
const body = getPlayerBody();
if (body) {
  body.object3D.position.set(pose.x, 0, pose.z);
  body.object3D.rotation.y = pose.yaw;
  body.present({ clip: moving ? 'Walk' : 'Idle', timeScale, fade: 0.16 });
  tickPlayerBody(dt);
} else {
  placeholderPawn.visible = true;
}
```

`getPlayerBody()` is null until a look is confirmed or a continue warms the saved recipe. After `?cf=0` or a Forge failure it is still a body: `source === 'placeholder'` (a lit capsule pawn, not a block). Do not dispose the body from the area; the creator replaces it on the next confirm. The saved `player.avatar.recipe` is the opaque Forge recipe, so a rebuild of that object matches the creator. Schema 5 records `player.avatar.engine`. A look confirmed under the runtime is `cf2`. A schema 4 save copies that recipe into `legacyRecipe`, tags `engine: 'cf1'`, and still builds. Loading a `cf1` avatar migrates a copy in memory and does not rewrite the save. Confirming that look stores `engine: 'cf2'` and keeps the old recipe on `legacyRecipe`. Saves whose `cfPin` is 1.x, 2.2.1, 2.6.0, or 2.7.0 are re-pinned to 2.7.9 on load. Item colours live on the recipe and are kept. Every body, in town and on the road, uses one uniform scale: 1.4 divided by the human height. Races keep their lineup, and the scale is not Y-only.

Pixies and imps hover while standing. `forgePresentation` asks for `Hover` at rest and `Walk` once they move. Ground Run is left off for flyers. Other races use `Idle` at rest and `Run` once they are moving faster than a walk. `play` is the hard cut the creator uses.

Set the area renderer to `outputColorSpace = SRGBColorSpace` (the shell already does). Forge atlases are sRGB and nearest-filtered.

## Crowd bodies

`crowd-bodies.ts` gives the town crowd (`area/ct/crowd.js`) Character Forge people. `installCrowdCharacters()` (called by `town-session.js`) registers `window.TBCharacters.planCrowd` and `crowdProvider`. Each member's look comes from `core/people/crowd-looks.ts`: the place's crowd block (seed, role mix, culture, tier) and the member index pick race, body type, CF role, and richness, so a person looks the same on every visit. `generateCrowdRecipe` / `buildCrowdAvatar` in `forge.ts` turn that into a body (128 px textures, 6 ms build slices).

Detail by distance from the player: the nearest `fullCount` (32) members inside `fullRadius` (36 m) are full skinned bodies playing Idle / Walk (Hover for winged races); everyone else crowd.js draws is an impostor, an 8-direction snapshot of that person's own body captured at the camera pitch into one 2048² atlas and drawn as one instanced billboard. Until a member's own body is built, the impostor of someone with the same race, body type, and role stands in, then a peg. Built bodies stay in an LRU (1.5 × fullCount + 8) so walking back does not rebuild. Builds run one at a time, nearest first, full bodies before impostors. Active crowd bodies are capped per settlement tier (`CROWD_CAP_BY_TIER`: hamlet 24, village 72, town 140, city 180, capital 220); the census can be larger and the rest are parked. `?cf=0` keeps the pegs.

Dev builds have a Crowd panel (F8, or click the corner readout): Character Forge on/off (pegs), full-body count and radius, mid tier (impostor / peg / hidden), half-rate animation past rank N, shadows, the per-tier caps, and a perf readout (fps, draw calls, full / impostor / peg counts, builds). Values and pins persist in `localStorage` (`tb.devpanel.crowd.v1`). The panel is `render/debug/tuning-panel.ts`, a reusable module.
