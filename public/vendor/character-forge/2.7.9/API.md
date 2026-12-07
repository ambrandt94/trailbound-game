# Character Forge runtime 2.7.9 (api 2)

> **2.7.9: crowd recipes** (`CF.recipeFromSeed(seed, {race, bodyType, role, gender, age})`; see "Crowd recipes (2.7.9)" below): a deterministic seed -> recipe generator for settlement NPCs. Everything else is byte-identical to 2.7.8.

> **2.7.2: layer priority + occlusion** (`CF.setLayerOcclusion`, `CF.setItemPriority`, recipe `outfit[slot].priority`; see "Layer priority and occlusion" below): kit mesh pieces under a higher layer tuck under it, outer layers never grow; same recipes and clips as 2.7.1.
>
> **2.7.1: slot hover highlight** (`body.highlightSlot` / `clearHighlight`, `CF.setHighlightStyle`; see "Slot highlight" below); same recipes, meshes, clips and pixels as 2.7.0 while nothing is highlighted.
>
> **2.7.0: colours, slot metadata and outfit presets** (see "Colours, slots and outfit presets" below); same rig, meshes, clips and pixels as 2.6.0 for recipes without `colors`.
>
> **2.6.0: v2 skeleton only.** cf-humanoid-29 (29 skin joints, same names/hierarchy as every 2.x) with the v2 joint positions (shoulders, elbows, knees, ankles, neck moved to anatomical pivots). Releases <= 2.5.1 are deprecated; see CHANGELOG.md.

```js
import * as THREE from 'three';                       // peer dependency, >=0.187 <0.190 (tested 0.187.0)
import CF from './character-forge/2.7.1/cf-runtime.mjs';
await CF.init({ THREE, baseUrl: '/character-forge/2.7.1/' });   // optional: fetch, createCanvas|canvasFactory, decodeImage, policy, bundle (CF_API_MISMATCH check), privateAnimBaseUrl, animationSet, platform
const recipe = CF.randomRecipe(1234, { race: 'dwarf', role: 'smith', tier: 'town' });
const body = await CF.build(recipe, { texSize: 256, signal });   // sliced: yields every ~6 ms (budgetMs), sync-equivalent result
scene.add(body.object3D); body.play('Walk');           // per frame: body.mixer.update(dt)
const { recipe: r2 } = CF.equip(recipe, 'torso_mid', 'calico_vest', { variant: 'indigo' });
await body.setRecipe(r2);                              // painted change: uniform/atlas only (~0.1-5 ms)
```

## Core (DOM-free, no three, no Math.random)
Import and these run in Node with no `document` / `window`: `init`, `catalog`, `races`, `options`, `describe`, `checkEdit`, `edit`, `equip`, `unequip`, `dye`, `hideTable`,
`randomRecipe(seed, {race, races, bodyType, role, style, tier, richness, outfit})`, `generate(seed, profileEntry)` (v1-shaped, game profile entries),
`defaultRecipe`, `blankRecipe`, `normalize`, `validateRecipe`, `validateProfile`, `recipeHash` (16 hex, sha256 of canonical JSON), `migrate(v1|v2)`, `setPolicy`/`getPolicy`.

- `checkEdit(recipe, patch)` / `edit(recipe, patch)` keys: the recipe fields (`race bodyType bodyAmt tone marks hair hairColor fade beard beardColor ears snout horns hornSize hornDye wings eyes brows iris browColor eyeOffset style seed body expression outfit dye`) plus aliases **`skin` / `skinTone` → `tone`** and **`hairStyle` → `hair`** (noted in `warnings`). Any other key is an **error** (`checkEdit` → `ok:false`, `errors[{path,msg}]`; `edit` throws `CF_EDIT_REJECTED`); an alias that disagrees with its field in the same patch is an error; `format`/`v`/`generatorVersion` are accepted only unchanged; `name` is rejected (normalized recipes do not store it). 2.1.0 ignored unknown keys with a warning.
- Race ids: `human wood_elf dark_elf great_elf mousefolk tiefling halfling gnome dwarf goliath firbolg orc goblin kobold imp pixie dragonborn`.
  v1 `elf`, `djinn`, `elder`, `thug` do not exist in v2; `policy.missingRaces` maps them (default elf→wood_elf, djinn/elder/thug→human, with a migrate note).
- Roles: player, wanderer, villager, guard, merchant, smith, mage, ranger, innkeeper (+ profile style aliases pioneer, villager_man/woman, soldier, miner, scholar). Tiers hamlet..capital = richness .15..9.
- Recipe v2: see `recipe.schema.json`. Painted pairs (socks) use `'left/right'` variants (`'grey/darned'`).
- Wardrobe results: `{recipe, displaced[], hidden[], warnings[]}`. Race cuts are warnings (`cut`), `denied` is an error. Wings show through cloaks (`policy.wingsUnderCloak`).

## Bodies
`CF.build(recipe, {budgetMs, texSize, signal, trace})` → `{object3D, mixer, clips, info, play(name,{fade,timeScale}), setTimeScale, socket(name), setRecipe(next, {budgetMs, signal, trace}), dispose}`.
- Feet at y=0, +Z forward, 1 unit = 1 m (chibi scale: human 0.946 m; per race `catalog().races[id].heightM`, `strideM`, `walkDuration`).
- Clips (2.2.1, `policy.locomotion: 'full'`, the default): `Idle`, `Walk`, `Run` are fully animated mocap with every rig bone keyed: `KI_*` when the private KI pack is in `animationSet`, otherwise CC0 Quaternius (public-safe, `assets/packs/quaternius_anims.glb`, loaded automatically). The CF-authored clips stay as `CF_Idle`, `CF_Walk`. `clip.userData.locomotion` = `'ki' | 'quaternius'`. `locomotion: 'cf'` restores the 2.2.0 behaviour below.
- Clips (2.2.0 / `locomotion: 'cf'`): `Idle`, `Walk` always (CF-authored); pixie/imp also `Hover`, `FlyMove` (wing flap baked as tracks). 2.5.1: `Hover` is a procedural hover (imp bat flap 2 Hz, pixie flutter 8 Hz, wing morphs, legs dangling) and is the default clip for winged characters (`policy.flyerIdle: 'idle'` to opt out). With `policy.animationSet: 'cf+cc0'`: `Run Attack1H Magic PickUp Cheer` (Quaternius, CC0).
  With `'cf+ki'` / `'cf+cc0+ki'`: `KI_Idle KI_Walk KI_Run KI_Attack1H KI_Magic KI_PickUp KI_Cheer` from the **private** Kevin Iglesias pack (see below; HumanF clips for `fem`, HumanM for `neutral`/`masc`; race Idle tail sway layered in). `clip.userData.license` names the source of every clip.
- Sockets (Object3D children of bones, follow animation): `hand_l hand_r` (0.55 × hand length), `back` (Chest, back surface), `belt` (Hips), `head` (crown).
- `setRecipe` paths: `painted` (painted garments/dye/procedural colours: uniforms + cached atlas, synchronous), `layers` (mesh layers, hair, face, sliders) and `rebuild` (race/model change): a fresh Character is built in slices off to the side and swapped in at the end (no half-built frame; the current clip and its time carry over). Returns `{path, ms, maxStepMs, steps, trace}`.
- **Sliced build (2.1.0):** the Character build is cooperative: it runs in steps of about `budgetMs` (default **6 ms**) and yields to the event loop between steps (MessageChannel task), so frames keep rendering while a body builds. `budgetMs: 0` or `Infinity` = one synchronous step (2.0.0 behaviour). Builds are queued one at a time; results are identical to the unsliced build (same goldens). `info.steps`, `info.maxStepMs`, `info.workMs` (sum of steps), `info.maxStepAt`; `{trace: true}` adds `info.trace` ([ms, fromSite, toSite] per step).
- Not sliced: the first engine start (module evaluate + face / hair tables, one ~80-170 ms task once per page: call `CF.preload([...])` behind a loading screen) and GLB parsing (three's GLTFLoader, async).
- Memory (2.1.0): bodies of the same model share index / uv / skin weights / rest attributes (only position + normal are per body; rest normals shared unless the chest reshape is on); downscaled skin maps are cached per palette; wardrobe and hair maps are 8-bit palette indices + small colour ramps. Disposing a body never frees shared buffers' CPU data (three re-uploads on next use).
- `build` honours `signal` (AbortError) between steps.
- `CF.setLighting({mode, sunDir:[x,y,z], dir, yaw, pattern, space:'texel'|'screen', edge, strength, hue})` is global (shared shader uniforms). `mode`: `'current' | 'tb' | 'flat'`; `'pixel'` is a documented alias of `'tb'` (same shader) and the result says so (`aliases: ['mode: pixel -> tb']`, `mode: 'tb'`). `sunColor` is **rejected** (the v2 shader has no light colour: use `hue` in tb mode or tint your scene), as are unknown keys / modes / malformed values: error `code: 'CF_LIGHTING'`.
- `CF.freeCpuGeometry === false`: CPU geometry is kept; bodies survive renderer disposal.
- Assets: `CF.assetsFor(recipes)` lists exactly the lazy files `build` fetches; `CF.preload(recipes|raceIds|fileIds, {signal})`.

## Headless / injected platform (Node, workers, tests)
Only `build` / `setRecipe` need a canvas and an image decoder; pass them instead of relying on DOM globals (`document`, `Image`, `createImageBitmap`, `self` are never required when a platform is given):
```js
import { createCanvas, loadImage } from '@napi-rs/canvas';   // any canvas with getContext('2d') + getImageData/putImageData/drawImage
await CF.init({ THREE, baseUrl: '', platform: {
  createCanvas: () => createCanvas(1, 1),                                   // resized by the runtime
  createImageBitmap: async (blob) => loadImage(Buffer.from(await blob.arrayBuffer())),   // or decodeImage: async (b64png) => drawable
  fetch: async (url) => new Response(await readFile(new URL(url, distDir))) } });
```
- Keys: `createCanvas`, `createImageBitmap(blob, opts)`, `decodeImage(b64png)` (either decoder is enough; the other is derived), `fetch`, `document` (`{createElement('canvas')}`). Unknown keys throw. Top-level `createCanvas` / `decodeImage` / `document` / `fetch` still work (2.0 shape).
- With a platform decoder (or when the page has no `createImageBitmap` / `self`), GLB textures are decoded through it (no `blob:` URLs). Missing pieces throw `CF_PLATFORM` at build time.
- Tested: `test/node_headless/build_test.mjs` (Node 24, no DOM globals, @napi-rs/canvas): 6 races + painted / layers `setRecipe`; tris, recipe hash and vertex checksums equal the Chrome build (`test/node_parity.html`).

## Policy (defaults are neutral placeholders until decided)
`animationSet`: `'cf' | 'cf+cc0' | 'cf+ki' | 'cf+cc0+ki'` (anything else throws).
`{ animationSet: 'cf', flyerIdle: 'hover', migration: 'regenerate', missingRaces: {elf:'wood_elf', djinn:'human', elder:'human', thug:'human'}, tieflingPlayable: true, regalia: 'kits', regaliaMinRichness: .85, adoption: 'runtime-first', wingsUnderCloak: 'show', locomotion: 'full' }`

## Migration from 1.2.x
`CF.migrate(v1)` → `{recipe, lossy: true, notes[]}`: race (renamed / mapped), gender→bodyType, nearest skin tone, nearest hair colour, eye colour if in the v2 iris set, seed and style carried; hair style, face, sliders (24→3) and outfit (69 garments → v2 kit by style) are regenerated from the seed. `migrate(v2)` is identity (`lossy:false`).

## Kits (2.2.0): registering slots, garments, races and clips
Additive in 2.2.0: every 2.1.x recipe, `recipeHash`, `randomRecipe` / `generate` result and golden is unchanged, and seeded generation never picks kit content.
```js
await CF.init({ THREE, baseUrl: '/cf/2.2.0/' });
const res = await CF.loadKit('/kits/blitzball/blitzball.cfkit.json');   // or a manifest object + { baseUrl }; assets resolve relative to the manifest
// res = { namespace, version, slots, garments, races, clips, warnings }
let r = CF.normalize(CF.blankRecipe('orc'));
r = CF.equip(r, 'legs', 'blitzball/boardshorts').recipe;                 // kit ids are '<namespace>/<id>'
r = CF.dye(r, 'blitzball/boardshorts', 'team', '#1e5bd8').recipe;        // tint dye: painted change, no rebuild
const b = await CF.build(r); b.play('Swim');                             // kit clips join the clip list (Idle, Walk, ..., Swim, Tread)
```
- `CF.loadKit(urlOrManifest, { baseUrl, namespace, signal, preload })` validates and registers a **`cf-kit/1`** manifest (a superset of Blitzball's `wardrobe.json` `cf-swimwear/1`: add `format`, `namespace`, `version`). Invalid → throws `CF_KIT_INVALID` (`err.errors[{path,msg}]`); fetch failure → `CF_KIT_FETCH`; ids owned by another loaded kit → `CF_KIT_CONFLICT`. Loading the same namespace again replaces it. `preload: true` fetches the meshes / textures / clips now; otherwise `build` fetches them (and `assetsFor` lists them).
- `CF.validateKit(manifest)` → `{ ok, errors, warnings }` (no registration). `CF.unloadKit(namespace)`. `CF.registry()` → `{ format, rig, kits, slots, garments, races, clips }` (kit content only).
- `CF.registerSlot(def, {namespace})`, `CF.registerGarment(def, {namespace, baseUrl})`, `CF.registerRace(def, {namespace})`, `CF.registerClip(def, {namespace, baseUrl})`: one-entry kits (`def.id` = `'ns/id'`, or a local id + `{namespace}`); they merge into a loaded kit of that namespace.
- **Garments** (`garments.<id>`): `kind: 'mesh'` GLB (`file`, optional `nodes`, `segments: {name: node}`) skinned to **cf-humanoid-29** and bound by bone name; `slot` (builtin or kit slot), `band` / `layer` (under < base < mid < armor < outer), `variants`, `texture`, `mask`, `dye: [{ region, kind: 'tint', default, mask }]` (legacy `material: 'TeamTint'` = one `team` region), `hides`, `hiddenBy`, `displaces`, `races: '*' | [ids]`, `fit: { mode: 'auto' | 'hug' | 'keep', hugMm: 8, minGapMm: 2, weights: 'surface' | 'garment' }`, `shellOffsetM`.
- **Overrides:** a kit may replace a builtin garment with `override: true` under the builtin id; it must keep the builtin slot and variant ids. Overrides do not add a `kits` entry to recipes (they are a deployment choice, not recipe content). Builtin slots cannot be overridden; builtin `Idle` / `Walk` clips only with `override: true`.
- **Hides as data:** `body:<region>` (only body triangles the garment really covers, in that region: `pelvis torso neck thigh_L/R shin_L/R foot_L/R upperarm_L/R forearm_L/R hand_L/R covered`), `slot:<slotId>` (drops the painted piece in that slot, e.g. `slot:smallclothes`), `<garmentId>`, `<garmentId>:<segment>`, `horns`, `wings`; `hiddenBy` is the reverse.
- **Autofit:** garments are authored on human / neutral (`authoredOn`) and fitted at build time to every race, body type and body slider: joint retarget, tight vertices snapped to the body at their authored offset, loose parts (flares, hems) carried by harmonic interpolation, a gap guard, skin weights from the body under each vertex, and covered body triangles hidden. `body.info.kit` reports per garment `{ id, layer, anchors, minGapMm, maxGapMm, guardMaxMm, bodyTrisHidden, fitMs, coverMs }`. The fit runs once per build on the main thread (not sliced): about 50-200 ms per garment (Node, this box); bodies of the same race / body type / garment are not cached yet.
- **Known limits (2.2.0 autofit):** rest pose: no garment inside the body on any race / body type / slider extreme tested (one 0.9 mm exception, see the Blitzball audit). In animation the fitted garment follows the body's own skinning (no cloth simulation), so deep flexion creases (Tread's knee / hip flex, Swim's chest stretch) push a few mm of garment under the skin, as they do on Blitzball's own authored swimmer. There is no child body in v2 (the smallest bodies are the small races and the body sliders at -1).
- **Tint:** `dye` kind `tint` multiplies the texture by the colour where the mask is white (`diffuse = mix(tex, tex × tint, mask.r)`); without a mask the whole garment is tinted. Changing a tint is a painted change (uniform only).
- **Races (minimal):** `races.<id> = { base, label, tones, defaults, playable, heightScale }` registers an alias of a builtin cf-humanoid-29 race (same body; tone subset by index; default features). Aliases appear in `CF.races()` / `options` and builtin garment availability follows the base race; they are never picked by seeded generation. Custom race models are not supported in cf-kit/1.
- **Clips:** `clips.<Name> = { file | tracks, loop, license }` in CF clip JSON (`{ name, duration, tracks: [{ name, type, times, values }] }`, quaternion tracks as-is, `Root` / `Trans` position tracks relative to the race rest pose and scaled per race). Licensed (KI) content is refused in kits.
- **Recipes:** stay `v: 2`. A recipe that uses kit content carries `kits: [{ namespace, version }]` (written only when non-empty, derived on `normalize` from the namespaced race / garments / dyes it uses). Building or `setRecipe` with a kit that is not loaded throws `CF_KIT_MISSING` (`err.code`, `err.errors[{path,msg,code}]`; `normalize` / `validateRecipe` report the same as errors with `code`); a loaded kit with a different major version gives the warning `CF_KIT_VERSION`.

## Pixel lighting (2.3.1)
`CF.setLighting({ mode: 'tb' })` (alias `'pixel'`) gives the whole body the Trailbound dithered pixel lighting: skin, hair and parts on the clothing texel grid, and shells and kit garments on their UV atlas. `'flat'` shows albedo only, and `'current'` (the default) is unchanged.

## Wardrobe sets and per-app access (2.3.0)
Every garment has **tags** `{ sets: string[], slot, style: string[] }`. Builtin garments get theirs from `wardrobe_tags.json` (made from Character Forge's `wardrobe_sets.json`). Kit garments use the manifest's `garments[].tags`. Set labels come from the manifest's top-level `sets`. A garment can be in several sets, and sets never limit mix and match: any allowed garment combines with any other.

| Set | Label | Builtin + kit garments |
|---|---|---|
| `blitzball/swimwear` | Swimwear | 4 (kit `blitzball` 1.1.0: onepiece, trunks, boardshorts, boardshorts_asym) |
| `trailbound/basics` | Basics | 6 |
| `trailbound/homestead` | Homestead | 9 |
| `trailbound/western` | Western | 8 |
| `trailbound/adventurer` | Adventurer | 9 |
| `trailbound/armor` | Armor | 3 (light: baldric, bracers, gloves; plate not built yet) |

- `CF.sets({ race?, all? })` returns `[{ id, label, note, kit, count, garments, allowed }]` in display order. It lists only sets that have an accessible garment; `all: true` also lists empty or denied ones.
- `CF.garmentTags(id)`, `CF.garmentAllowed(id)`, `CF.kitAllowed(namespace)`. `catalog().garments[*].tags` and `options().slots[*].garments[*].tags` are filled in.
- **Access** is an allowlist. The default (`null`) allows everything the app loads, and 2.2.1 behaviour is unchanged: same goldens, 0 px parity.
  - Set it with `CF.init({ access })`, `CF.init({ accessUrl })`, `CF.setAccess(obj | null)` or `await CF.loadAccess(url | obj)`. Read it back with `CF.getAccess()`.
  - Format `cf-access/1`: `{ "format": "cf-access/1", "app": "trailbound", "sets": ["trailbound/*"], "kits": [], "untagged": true }`.
  - Patterns are `'*'`, an exact set id, or `'<ns>/*'`.
  - `sets: null` means any set. `kits: null` means any loaded kit; `[]` means no kits.
  - `untagged` (default true) allows garments with no tags.
- **What access does:**
  - Denied garments disappear from `catalog()`, `options()`, `sets()` and `randomRecipe` / `generate` picks. With access set, the seeded stream can differ; with the default, it is identical.
  - `equip` of a denied garment throws `CF_ACCESS_DENIED`.
  - `loadKit` of a denied kit namespace throws `CF_ACCESS_DENIED`.
  - `normalize` / `validateRecipe` / `build` drop a denied garment from a recipe with a `CF_ACCESS_DENIED` warning, so a shared recipe still builds.
- Examples:
  - Trailbound: `CF.init({ THREE, baseUrl, access: { app: 'trailbound', sets: ['trailbound/*'], kits: [] } })`.
  - Blitzball: `{ app: 'blitzball', sets: ['blitzball/swimwear'], kits: ['blitzball'] }`.
  - Character Forge (the editor): no access, so everything is available.

## Private animation pack (Kevin Iglesias, licensed: never in the public bundle)
The KI clips are licensed content: they are **not** in `dist/`, `assets.json`, `bundle.json` or the licence manifest's file list. The game serves the pack privately (`ki_manifest.json` + `KI_HumanM_anims.glb` + `KI_HumanF_anims.glb`, format `cf-anim-pack/1`) and registers it:
```js
await CF.init({ THREE, baseUrl: '/cf/2.2.0/', privateAnimBaseUrl: '/private/ki/', animationSet: 'cf+ki' });   // register + switch policy in one call
// or a loader (auth headers, asset bundles, Electron fs ...): name is 'ki_manifest.json' or a file the manifest lists
CF.registerAnimSet('ki', async (name, { signal }) => fetch('/private/ki/' + name, { credentials: 'include', signal }));   // may return Response | ArrayBuffer | Uint8Array
CF.setPolicy({ animationSet: 'cf+ki' });   // or 'cf+cc0+ki' (needed after registerAnimSet unless init got animationSet)
const b = await CF.build(recipe); b.play('KI_Cheer');
CF.animSets();   // { ki: { registered, loaded, clips } }
```
- **Registering a pack does not switch the policy.** `privateAnimBaseUrl` / `registerAnimSet` only make the pack available; KI clips appear once `policy.animationSet` is `'cf+ki'` or `'cf+cc0+ki'` (init option `animationSet`, `policy.animationSet`, or `CF.setPolicy`). `init` returns `notes[]` when a pack is registered but the policy leaves it off.
- `registerAnimSet(name: 'ki', urlOrLoader)`: a string is the pack folder URL (or the manifest URL); files are fetched from it with `init({fetch})` / global fetch. The manifest's `sha256` is checked when `crypto.subtle` exists.
- Building with a `+ki` policy and no registered pack throws `CF_ANIMSET_MISSING`.
- Known issue (from the KI retarget checks): long hair is rigid on Head, so `long_straight` sinks into the shoulders in KI clips (built-in clips are fine).

## Body frames (2.4.0)
- Recipe `body.mu` (Build, skinny .. bulky) and `body.fat` (Weight, lean .. heavy); optional, absent = 0 (old body, same hash). `CF.normalize` clamps them to the race range and warns; zero values are dropped from the recipe.
- `CF.options(race).frame` = `{ mu: [min, max], fat: [min, max], h: [min, max] }`. Ranges: human mu -1..1.5 fat -1..1.5; elves mu -1..1 (great elf 1.2) fat -1..0.8; halfling mu -0.8..1 fat -0.8..3.2 h -1..0.6; gnome mu -0.8..1 fat -0.8..1.8 h -1..0.6; dwarf mu -0.5..2 fat -0.6..2 h -0.8..0.6; goliath mu -0.6..2 fat -0.6..1.6; firbolg mu -0.6..2 fat -0.6..2; orc mu -1..2 fat -0.8..1.6; goblin mu -1..1 fat -0.8..1.5; tiefling / dragonborn mu -1..1.8 fat -0.8..1.4; kobold / mousefolk / imp / pixie mu -0.8..0.8 fat -0.8..1.2. The h range is advisory (the UI uses it); `body.h` itself still accepts -1..1 on every race.
- A frame change rebuilds the body (like h / b / s); kit garments are re-fitted with the body's frame deltas transferred first.


## Colours, slots and outfit presets (2.7.0)
Everything below is pure (DOM-free, Node-safe) except the `body.*` calls. Colours live in the recipe (`recipe.colors`, only written when non-empty, so every 2.6.0 recipe keeps its hash).

```js
await CF.loadBundledKit('traveler');                     // also 'plate'; CF.bundledKits() lists them (kits/<ns>/ inside the bundle)
CF.listSlotGroups();   // [{ id:'head', label:'Head', order, anchor:{ bone:'Head', bones, mixamo:['Neck','Head'] }, slots:[...] }, torso, arms_hands, legs_feet, back_carried]
CF.listSlots({ race: 'dwarf', withGarments: true });     // every slot (builtin + loaded kits) with label, group, order, layerOrder, paired, pairWith, side, kind, anchor, garments
CF.listMaterials({ group: 'cloth' });                    // [{ id, label, group, groupLabel, swatch:'#rrggbb', steps:[5 hex dark->light] }]   (106 ramps / 10 groups; includeFixed adds 3)
CF.listPresets();                                        // Default, Natural, Indigo, Madder, Olive, Charcoal: { id, label, swatch, swatches:{pool:hex}, ramps:{pool:rampId} }
let { recipe } = CF.applyOutfitPreset(CF.defaultRecipe('human', 'masc'), 'scout');   // wagoneer | handler | scout | driver | cook | guard (CF.listOutfitPresets(); available = kits loaded)
recipe = CF.setItemColor(recipe, 'torso_inner', { rgb: '#b03a2e' }).recipe;          // or { preset: 'Indigo' } | { ramp: 'cf_leather_tan' } | null (back to authored)
recipe = CF.setItemColor(recipe, 'hand_l', { rgb: '#d8c8a0' }).recipe;               // paired: hand_r gets it too; { split: true } colours only this side
recipe = CF.setItemColor(recipe, 'outer', { ramp: 'cf_oilskin_dark' }, { channel: 'trim' }).recipe;   // one material channel of a kit garment
CF.getItemColor(recipe, 'outer');   // { slot, garment, spec, pair, linked, channels:[{ id, label, primary, pools, default, value, steps, swatch, source }] }
const body = await CF.build(recipe); await body.setItemColor('legs', { preset: 'Olive' });   // live: 'painted' path, ~0.4-3 ms, no re-fit
const save = CF.serialize(body.recipe); const { recipe: back } = CF.deserialize(save);       // canonical JSON; also loads 2.0-2.6 and v1 (migrated) recipes
```

**Colour specs.** `{ preset }` maps each material pool (cloth, hide, metal, fur, ...) to that preset's ramp; `{ ramp }` is any `listMaterials()` id; `{ rgb: '#rrggbb' }` builds a ramp around the picked colour in OKLab: step 2 is exactly the picked colour, the other steps keep the garment's own ramp lightness offsets, chroma ratios and part of its hue drift, so shading, highlights and the pixel / dither look are kept (it is never a flat fill). Synthesized ramps are named `x_<rrggbb>_<baseRamp>`. `null` clears the slot. `'Default'` = the garment's authored colours (normalizes away).
- **What a main colour hits.** Painted pieces (shirt, trousers, vest, belt, socks...): the cloth regions (buttons / buckles keep their ramp). Procedural pieces (boots, bracers, strap, hood, ...): colour only (flat procedural colour, as designed). Kit garments: textures tinted by `dye`, or kits with material maps (traveler kit) re-composed per channel; a main `rgb` / `ramp` replaces the **primary** channels and keeps other channel overrides, a `preset` replaces all of them, `{ channel }` sets one channel.
- **Paired slots** (`paired: true`: arm_l/r, hand_l/r, shin_l/r, ...) share one colour by default (`slots` in the result lists both); `{ split: true }` gives this side its own colour. A single painted piece that covers both sides (socks, gloves drawn on the body) has one colour.
- **Errors.** Bad specs throw `CF_COLOR` (`#rrggbb expected`, unknown ramp / preset / slot / channel); colours for empty slots are dropped with a warning; equip keeps the slot colour (channel overrides are dropped when the garment changes); unequip drops it.
- **Slot metadata** comes from the runtime (builtin slots) or the kit manifest `slots.<id>.meta` = `{ label, group, order, layerOrder, paired, anchor: { bone, bones } }` (bones are cf-humanoid-29 names; `anchor.mixamo` gives the Mixamo equivalents, e.g. Chest -> Spine2, Hand_L -> LeftHand). Kit slots without `meta` get a derived entry (`derived: true`) from region / band. `body.anchor(slotOrGroup)` returns the actual bones on a built body (highlight the region in a creator screen).
- **Headwear rule.** A kit hat / helm in a head slot hides hair, hood, horns and ears (same rule as the Forge page); a closed helm (garment `tags.face` not `'open'`) also hides beard and snout. Recipes keep their hair / beard choices; they come back when the hat is removed.
- **Outfit presets** (Trailbound traveler roles: wagoneer, handler, scout, driver, cook, guard) need the traveler kit (`available: false` until it is loaded; `applyOutfitPreset` throws `CF_KIT_MISSING`). `{ keep: ['feet'] }` keeps the listed slots (and their colours) from the input recipe.

## Layer priority and occlusion (2.7.2)
Every worn piece has a **priority** (higher covers lower). Kit mesh pieces: `recipe.outfit[slot].priority` (0..10) > the kit manifest's optional `garment.priority` > `garment.layer` (0 skin, 1 shirt / trousers, 2 coat, 3 scarf, 4 cloak). Engine shells use their layer (coat skirt 2).
When a kit piece is worn under a higher-priority layer, the runtime (after the fit) culls the piece's triangles that are fully covered and tucks the still-visible edge band 1.5 mm under the outer layer; the outer layer is **never** pushed out. Parts that are not covered (an open coat front, below a shorter hem) are unchanged.
```js
CF.setLayerOcclusion('auto');                      // default; 'off' = 2.7.1 output, 'debug' = no change + wire overlays (magenta cull, cyan tuck)
let r = CF.setItemPriority(recipe, 'legs', 3);     // put these shorts OVER the coat (no occlusion against it); null = default
CF.getItemPriority(r, 'legs');                     // { slot, id, priority: 3, default: 1, override: true }
const body = await CF.build(r); body.info.kit[0].occlusion;   // { id, priority, mode, culledTris, tuckedVerts, maxTuckMm, ... }
```
Options (`CF.occlusionDefaults()`): `gapMm` 1.5 (depth under the occluder), `floorMm` 0.8 (closest to the body), `reachMm` 70, `beyondMm` 30 (occluder at most this far past the vertex), `deep` 1 (rings of covered neighbours needed to cull), `falloffMm` 20 (tuck fades over this distance into the open part), `minCos` 0.25 (ray vs occluder facing), `minShare` 0.15 (skin-weight overlap: the occluder must ride the same bones, so a hand beside the hip is never covered by the belt), `polygonOffset` 1. Settings are global and apply to bodies built afterwards.

## Voice: Banjo source (2.7.7)
Engine 1.2.6 (owned by Voice Forge). Same API, controls, seeds and barks as 2.7.3. The default sound is now **banjo**: each character gets a seed-locked set of 4-10 warm recorded vocal clips (chosen by race / size / age / gender); `speak(text)` walks the Classic syllables and plays a short slice of those clips per syllable, with Classic pitch contour and punctuation pauses. Barks (laugh, hmm, sigh, gasp, cheer ...) are full recorded takes pitched to the character. `handle.onSyllable` fires once per syllable, so lip sync works as before.
- `recipe.voice.source`: `'banjo'` (default, not written), `'organic'` (the 1.1.0 grain sound) or `'synth'` (the 2.7.3 sound, bit-identical). Existing recipes keep their hash.
- Banks ship next to `cf-runtime.mjs`: `cf_voice_bank.bin` (core grains + tables, fetched from `baseUrl`), `cf_voice_clips.bin` (banjo clips, appended; fetched next to the module) and `cf_voice_clips.js` (the same clips as a base64 ES module, the fallback when a .bin fetch is blocked, e.g. behind an auth proxy). Node / before the first speak: `CF.voice.loadBank(coreBytes)` then `CF.voice.appendBank(clipsBytes)`. Without the clips, banjo falls back to the organic grains.
- Lip sync (engine 1.2.6): `CF.voice.visemeForSyllable(e)` -> `{ frame: 'A'|'E'|'O'|'M', open, holdMs, closeMs }` and `CF.voice.makeMouthDriver(handle, (frame, open) => ...)` -> `{ stop() }`; syllable events also carry `vowel` and `gain`. Banks: `fetchBank(url, { clipsURL })` resolves the clips next to the bank URL (`resolveBankAssets`).
- Licences: LICENSES.md section "Voice bank" (public domain + CC0 only).

## Voice (2.7.3)
Procedural gibberish voices (Animal Crossing / Banjo style babble), presentation only. WebAudio synthesis, no samples: Rosenberg glottal pulse (jitter, shimmer and period doubling for rasp) + seeded noise into a Klatt-style formant cascade with a nasal pole / zero; consonant bursts, frication and clicks. Text becomes syllables from the race's culture pool, deterministic per (seed, race, word): the same word always babbles the same, and the same text + seed + params + sample rate gives bit-identical audio.
```js
const h = body.speak('Halt! Who goes there?', { mood: 'mad', volume: 'shout' });   // or CF.voiceFor(recipe).speak(...)
h.onSyllable(e => mouth(e.open));          // lip sync: e.v vowel, e.open 0..1, e.dur s
h.setLive({ rasp: .8, breath: .6 });       // real time, mid-line: hurt / out of breath (smoothed ~30 ms)
await h.done; h.stop();
body.bark('laugh');                         // laugh chuckle giggle grunt sigh hm hmm gasp yawn hic cheer; per-character signature from the seed
recipe = CF.setVoice(recipe, { gravel: .6, accent: 'guttural' });   // recipe.voice = overrides; CF.setVoice(recipe, null) = derived again
CF.voice.renderWav(CF.voiceParams(recipe), 'Hello', { bark: undefined });   // pure JS (Node too); CF.voice.renderOffline(...) -> AudioBuffer (OfflineAudioContext)
```
- **Params** (`CF.voice.PARAMS`): gender (masc..fem), age (child..elder), size (formant resonance from the race scale x height; separate from pitch), mass, pitch (st), speed, expressive (monotone..sing-song), rhythm, pauses, gravel (clean..gravelly), nasal (open..nasal), breathy (firm..breathy), rich (haughty), street (-1 proper .. +1 street), confidence, lisp, stutter, clicks, drunk (slur, pitch drift, hiccups), tired, cold (teeth chatter); choices race (voice culture), accent (none rolled lilt drawl clipped guttural hiss sing), mood (neutral happy sad mad scared), volume (neutral shout whisper), delivery (conversational monologue play crier). Live only: rasp, breath.
- **speak options** = any param for this line only, plus `onSyllable`, `onEnd`, `liveAt: [{ t, rasp, breath }]` (scripted live changes, also offline). Inline barks in text: `*laugh*`, `*sigh*`, `haha`, `hm?`.
- **Recipe:** `recipe.voice` = `{ v: 1, seed?, ...overrides }` on top of the voice derived from race / body type / height / build (absent = derived; old recipes unchanged, same hash). Validated by normalize (bad values are reported and dropped); `edit({ voice: { key: null } })` removes one override, `{ voice: null }` all.
- **Audio:** AudioContext created on the first speak (or `CF.voice.init()` from a user gesture); AudioWorklet (Blob module), ScriptProcessor fallback. Output peak < 0.96 (soft limiter).

## Slot highlight (2.7.1)
For wardrobe / creator screens: hovering a slot row lights the piece that slot dresses on the preview. One look everywhere (the Forge page uses the same module, `src/highlight.js`): a stepped, faceted rim / fresnel glow (3 pixel-art steps, ordered-dither band at each step, soft fill, slow pulse) added over the piece, plus a screen-space outline (inverted hull, 2 px) around its silhouette. The piece's own material is never changed (no recolour).

```js
body.highlightSlot('outer');                  // slot id (builtin or kit: 'traveler/pack'), on = true by default
body.highlightSlot('torso');                  // slot group (head | torso | arms_hands | legs_feet | back_carried) = every slot in it
body.highlightSlot(['legs', 'feet']);         // or an array; returns { slots, meshes, body, overlays, ms }
body.highlightSlot('hand_l');                 // paired slot: hand_l + hand_r light together ...
body.highlightSlot('hand_l', true, { split: true });   // ... unless split (default: split automatically when the two sides wear different garments or colours)
body.highlightSlot('legs', false);            // remove one; { only: true } replaces the selection
body.clearHighlight();                        // mouse-out: removes every overlay of this body (nothing left in the scene)
body.highlighted;                             // current slot ids
CF.setHighlightStyle({ color: '#7fd4ff', outlineColor: '#e8fbff', pulse: 0 });   // shared by every body, live; { reset: true } = defaults
CF.getHighlightStyle(); CF.highlightDefaults();
body.warmHighlight(renderer, camera);         // optional: compile the highlight shaders before the first hover (~5-10 ms once)
```

- **Style options** (`CF.highlightDefaults()`): `color` '#ffd36e' (glow), `rim` 1 (rim strength), `rimPower` 2 (higher = only grazing facets), `steps` 3 (light levels), `fill` 0.12 (flat lift over the whole piece), `dither` 0.35 (0..1 width of the 4x4 ordered-dither band at each step edge; 0 / false = crisp steps), `edge` 0.9 (1 px inner edge of body-painted pieces), `outline` 2 (px; 0 = no outline), `outlineColor` '#ffbf3f', `outlineAlpha` 0.95, `pulse` 0.3 (0..1 depth of the brightness pulse), `speed` 0.8 (pulses per second). Unknown keys or bad values throw `CF_HIGHLIGHT`. Callable before `CF.init` (kept and applied when the first body is highlighted).
- **What lights up.** Kit garments (`traveler/*`, `plate/*`, any `CF.loadKit` piece) and engine shells (hood / hooded cloak, scarf, coat skirt, belt buckle / pouch, wardrobe-tool props) get a rim + outline overlay that shares the piece's geometry and skeleton. Pieces **painted on the body** (painted shirt / trousers / vest / socks / belt and the procedural top, bottom, boots, gloves / bracers, strap) light exactly the body texels that slot shows (same atlas cells and layering as the body shader: a vest over the shirt is the vest's, a belt over the trousers is the belt's), with a 1 px inner edge where the piece meets skin or another piece and the outline along the body silhouette there.
- **Cheap.** No rebuild, no refit, no texture or material change on the character: highlighting a kit piece adds 2 meshes (0.05-0.3 ms), a body-painted piece 2 meshes + one 512x272 byte mask texture (0.4-0.9 ms). Each highlighted mesh costs 2 extra draw calls (rim + outline, same triangle count as the piece). The rim / outline materials are shared by every body (6 programs total, compiled on first use or by `warmHighlight`); a body-painted highlight adds 2 materials for that body (same programs) and is freed on clear.
- **Lifecycle.** The highlight follows the body through `setRecipe` / `setItemColor` / `applyColorPreset` (recolours keep the same overlays; equip / unequip / rebuilds re-attach to the new pieces; a slot that becomes empty simply has nothing to light). `dispose()` clears it. Works with every `setLighting` mode (the pixel-light sweep skips highlight materials).
- **Animation.** The pulse reads the clock in the overlay's `onBeforeRender`, so it moves only while your app renders frames; set `pulse: 0` for a static highlight in on-demand renderers.
- **Limits.** The outline is a silhouette outline: open hems (poncho / cloak bottom edge) get the rim but no outline line, and pieces fully hidden behind others show nothing (depth-tested). Body-painted pieces under a kit garment that hides those body triangles have nothing visible to light. Painted pieces need the body's wardrobe maps (always loaded for a built body).

## Creator poses (2.7.8)
Four looping idle poses for the character-creator backdrops, built into every humanoid body's `body.clips` (play with `body.play(name)` or `mixer.clipAction(body.clips[name])`; loop, crossfade 0.4 s from `Idle` like any clip). CF-authored (procedural), public, no KI.

| clip | loop | scene | notes |
|---|---|---|---|
| `P_Creator_CampWarmHands` | 3.2 s | trailhead camp | chest turned ~40 deg toward the fire (character right / screen left), palms toward the fire, head to camera; events `shrug` 1.2 s, `fingerFlex` 1.45 s |
| `P_Creator_ShopMirrorCheck` | 4.0 s | outfitter shop | head toward the mirror (character left), left hand tugs the collar (`collarTug` 1.2 s), right hand on the belt, weight shift |
| `P_Creator_MeadowWaystoneLean` | 4.5 s | meadow | leans to the character's RIGHT (screen left, where the stone is), right hand rests on the waystone top, left hand on hip, one glance shift (`glanceShift` 2.8 s) |
| `P_Creator_GroveFireflyMoon` | 5.0 s | moonlit grove | head up to the moon, left palm up with a firefly socket at the fingertip (`Hand_L`, hand-local offset [0, .105, 0] rig units x S); two fireflies per loop: `fireflyLand` 0.45 / 2.95, `fireflyFlicker` 1.55 / 4.05, `fireflyLiftOff` 2.15 / 4.65 |

`CF.creatorPoses()` returns `{ names, loaded, error, clips: { [name]: { duration, loop, fps, events: {t, name}[], meta } } }`. `meta.anchor` (meadow clip) = Root-relative wrist / fingertip target of the resting hand in human rig units (multiply by the race scale); `meta.contact` names the socket bone. Props (fire, mirror, stone, firefly) are NOT in the clips: place them in the game. Facial expression and finger flex are not in the clips (mitten hands: the wrist flicks instead). The data is the file `assets/clips/creator_poses.json` (`cf-clip-pack/1`), so a game that streams assets can load it with the other clips (`CF.assetsFor` lists it).

## Crowd recipes (2.7.9)
`CF.recipeFromSeed(seed, opts?)` returns a plain, normalized recipe (`recipeHash`, `build`, `serialize` all work). Pure and DOM-free: no `Math.random`, no globals, no dependence on policy, access, loaded kits or call order. Spec **`cf-crowd/1`** is frozen: the same `(seed, opts)` gives the same picks in every run, JS engine and runtime version; a different look will arrive as spec 2 (`opts.v`), never as a change to 1.

```js
const r = CF.recipeFromSeed('npc:camp/12');                                   // anyone: race, body type, age, role all drawn from the seed
const g = CF.recipeFromSeed(4711, { race: 'dwarf', role: 'guard', gender: 'f', age: 'elder' });
const { recipe, meta } = CF.crowd.describe(4711, { race: 'orc' });            // meta: race bodyType gender age role sets pickHash
const body = await CF.build(r);                                               // builtin garments only: no CF.loadKit needed
```
- **Options** (all optional; unknown keys throw `CF_CROWD`): `race` (17 builtin ids, kit ids `wood dark great mouse dragon` accepted), `bodyType` (`neutral|masc|fem`, the mesh), `gender` (`m|f|n`, aliases `male female man woman masc fem neutral nb nonbinary other`; sets the body type when none is given; if both are given the body type wins for the mesh and `meta.gender` keeps the gender), `role` (14 roles below + aliases), `age` (`child young adult elder`), `v` (spec, only 1). An option you pass is exactly what the seed would otherwise have drawn: passing the drawn value changes nothing, and overriding one option never shifts the other draws of the same stream.
- **Seed**: finite number, string or bigint; `5`, `'5'` and `5n` are the same seed. `recipe.seed` keeps the value you gave.
- **Races**: all 17 (`CF.crowd.races()`), settlement mix 30% human, ~9% each wood elf / halfling / dwarf, down to 1% imp; **body types** neutral 6% / masc 47% / fem 47% when drawn; **age** child 7 / young 22 / adult 57 / elder 14 %.
- **Roles** (`CF.crowd.roles()`): villager, farmer, laborer, merchant, innkeeper, smith, guard, noble, scholar, mage, ranger, traveler, beggar, child. Aliases: peasant, commoner, townsfolk -> villager; farmhand -> farmer; miner, porter, worker -> laborer; trader, shopkeeper -> merchant; tavernkeeper -> innkeeper; blacksmith -> smith; soldier, watch, watchman -> guard; lord, lady, aristocrat -> noble; sage -> scholar; wizard -> mage; hunter -> ranger; wanderer, adventurer, pilgrim -> traveler; vagrant -> beggar; kid -> child. `age: 'child'` always wears the child wardrobe (role reported as `child`) and `role: 'child'` forces age child; a drawn child never gets an explicit role.
- **Wardrobe**: each role draws slot by slot (socks, shirt / coat / tunic, legs, feet, vest, belt, baldric, scarf, gloves / bracers, hood / hooded cloak) from the 23 builtin garments with fixed presence rates and variants. `CF.crowd.roleSets(role)` lists the wardrobe sets (`CF.sets`, tags from `wardrobe_tags.json`) a role draws from, theme first: guard = armor + adventurer + western, farmer = homestead + basics, noble = western + homestead, mage / ranger = adventurer + western, beggar / child = basics + homestead, and so on. At least 80% of a role's garments sit in those sets (checked in `test/node_crowd.mjs`). Bodies with Weight (`body.fat`) of 0.6 or more wear the strap instead of the leather belt, because the belt's buckle mesh sinks 7-12 mm into a heavy belly (found by the crowd audit; a fit limit of the buckle, not changed in 2.7.9). Kit garments (traveler, plate, blitzball) are not used in spec 1, so the recipe has no `kits` list. A hood or hooded cloak hides horns (as in the Forge), so the horned races (tiefling, kobold, imp, dragonborn) never wear one in a crowd and pixies wear them at half rate.
- **Colours**: per-race skin tone weights over every catalog tone, hair colour palettes (natural for humans, dyed or fantasy colours for elves, tieflings, gnomes, pixies...; elders go silver / white), iris palettes (glowing irises for dark elves, tieflings, imps), plus a per-race clothing culture (e.g. green for wood elves and firbolgs, rust for dwarves, pastels for pixies) mixed with the role's own palette. Procedural garments get `dye` hex values, painted shirts / vests / trousers a `colors` rgb tint about half the time.
- **Body**: sliders `h b s` plus Build / Weight frame (`body.mu`, `body.fat`) inside each race's frame range, shifted by role (smith / guard heavier, noble / innkeeper wider, beggar lean) and age; children get the lowest `h` (-1 .. -0.75) and a slim frame, but the `h` slider only moves a body about 5%, so `CF.crowd.describe(...).meta.scale` carries the real size: 1 for everyone, 0.70 .. 0.80 for a child (apply it with `body.object3D.scale.setScalar(meta.scale)`; feet stay at y = 0). There is no separate child mesh: a child is the same skeleton, scaled down, slim and in kid clothes.
- **Beards** only on masc (neutral at 30%) bodies of races that can have one (dwarf 88%); **hair** from the 14 builtin styles weighted by body type, age and role (guards short, nobles long, elders grey or bald), dragonborn bald; ears / snouts / horns / wings from the race's own options (imp always horned and winged, pixie butterfly or dragonfly wings). Expressions stay neutral.
- `CF.crowd.describe(seed, opts)` -> `{ recipe, meta }`; `meta.pickHash` is a 16-hex fingerprint of the frozen picks (before `normalize`), stable across runtime versions: store it with an NPC if you want to detect a spec change. `CF.crowd.rng(seed, stream)` exposes the PRNG.
- **PRNG `cf-crowd-prng/1`**: key = `String(seed)`; each named stream (`id`, `body`, `face`, `hair`, `cloth`, `color`) has four 32-bit words `w_i = h32('cf-crowd-prng/1|' + key + '|' + stream + '|' + i)`, `i = 0..3`, where `h32` = FNV-1a over the UTF-16 code units followed by the murmur3 `fmix32` finaliser; the generator is **sfc32** (public domain, 32-bit integer maths only, so bit-identical everywhere) started from those words with 12 warm-up steps. `u32 = next()`, `f = u32 / 2^32` in [0, 1). Every section always makes the same number of draws, so streams never shift. Vectors (`rng(0, '')`, `rng('abc', 'id')`...) are frozen in `test/crowd_golden.json`.
- **Cost**: about 0.15 ms per recipe in Node (20 000 recipes = 3 s); building the body is the cost, not the recipe.
- **Errors**: `CF_CROWD` for unknown options / race / role / gender / age / body type / spec version / bad seed type.
