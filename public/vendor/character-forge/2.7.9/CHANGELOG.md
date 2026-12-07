# Character Forge runtime changelog

## 2.7.9 (api 2, generator 1: same recipes, hashes, meshes, skeleton and clips as 2.7.8; one new function family)
Crowd recipes (Trailbound PM, 2026-12-05, board #272 / CF-29b: settlement crowds, trailbound-game PR #88).
- `CF.recipeFromSeed(seed, { race?, bodyType?, role?, gender?, age?, v? })`: deterministic seed -> recipe, frozen spec `cf-crowd/1` with its own documented PRNG (`cf-crowd-prng/1`: FNV-1a + murmur3 finaliser -> sfc32, named streams, no `Math.random`). All 17 races x 3 body types x 14 roles x 4 ages; builtin garments only (no kits); per-race tone / hair / iris palettes and clothing cultures; roles map to the existing wardrobe sets.
- `CF.crowd`: `version`, `prng`, `races()`, `roles()`, `ages()`, `roleSets(role)`, `describe(seed, opts)` -> `{ recipe, meta }` (`meta.pickHash` = stable fingerprint of the picks, `meta.scale` = 1 or 0.70-0.80 for a child), `rng(seed, stream)`.
- Types in `cf-runtime.d.ts` (`CrowdOpts`, `CrowdMeta`, `Crowd`, `CrowdRng`, ...), API.md "Crowd recipes (2.7.9)", README section. New suite `test/node_crowd.mjs`.
- Nothing else changes: bodies, clips (including the four 2.7.8 creator poses), pixels and every existing recipe hash are identical to 2.7.8. The unapproved Forge work (item states, beards, voice 1.2.7, eyes, hair) is not in this release. `dist/current.json` is not moved (stays 2.6.0).

## 2.7.8 (api 2, generator 1: same recipes, hashes, meshes, skeleton and existing clips as 2.7.7; only four new clips)
Creator backdrop poses (Alex approved via Trailbound PM / Trailbound Artist, 2026-12-04, board #268 / CF-29: one looping idle pose per character-creator backdrop).
- Four new looping idle clips on every humanoid body, named `P_Creator_CampWarmHands` (3.2 s), `P_Creator_ShopMirrorCheck` (4.0 s), `P_Creator_MeadowWaystoneLean` (4.5 s), `P_Creator_GroveFireflyMoon` (5.0 s). Procedural (two-bone IK on the cf-humanoid-29 bind, feet planted, 20 fps, first key == last key, in place), CF-authored, public. No Mixamo / KI data.
- They live in one `cf-clip-pack/1` file, `assets/clips/creator_poses.json` (~253 KB, licence rule in tools/licenses.mjs), loaded lazily with the first body and added to `body.clips` like the kit clips: rotations as baked (one human solve fits every race, the rig is the human rig x S), Trans / Root keys x the race scale, the race Idle tail sway re-timed to the loop, wing flutter for winged races. A failed fetch only leaves the clips out (`CF.creatorPoses().error`).
- `CF.creatorPoses()`: names, loaded flag, per-clip duration + `events` (named times) + `meta` (scene, look direction, contact socket / anchor) for the game's sprites and IK. Props are implied, never attached.
- Blend: the clips start and end in a neutral standing frame; a 0.4 s crossfade from the default Idle was checked numerically on 9 bodies (peak arm-in-body depth <= 1.1% of body height except the imp's hands-to-fire pose, 2.1%).
- `dist/current.json` is not moved (stays 2.6.0).

## 2.7.7 (api 2, generator 1: same recipes, hashes, meshes, skeleton and clips as 2.7.6; only the voice sound changes)
Banjo voices (Alex via Voice Forge, 2026-11-30, board #236 / CF-19c: test a character's voice inside the Forge, drive the mouth from the voice). Engine 1.2.6 by Voice Forge.
- `src/voice.js` = voice/cf_voice_organic.js 1.2.6. Recipe choice `voice.source`: 'banjo' (default, not written) | 'organic' | 'synth' (bit-identical to 2.7.3).
- New files `cf_voice_bank.bin`, `cf_voice_clips.bin`, `cf_voice_clips.js` (public domain + CC0; LICENSES.md). `CF.voice.loadBank` / `appendBank` / `fetchBank` / `getBank` / `bankStatus`.
- `dist/current.json` is not moved (stays 2.6.0).

## 2.7.6 (api 2, generator 1: same recipes, hashes, meshes, skeleton and clips as 2.7.5; only the vest maps and the procedural top shoulder change)
Straps over the shoulder (Alex t363u, 2026-11-30, board #239 follow-up CF-22b: "Angles are good but they don't go over the shoulders ... something about the shoulders that make the straps disappear").
- Cause: on the near-flat shoulder top one atlas row spans ~7 mm sideways, so the neck cut (a fixed number of rows below the neck line) plus the armhole at |x| = 100 mm left almost nothing there: the front straps stopped at the shoulder line and never met the back.
- Painted calico vest (`vest_closed`, `vest_open`): the neck gap is now a surface distance and fades out over the shoulder top (the vest runs up to the neck-weight line, where the shader already paints no cloth); the strap's outer edge eases out from 100 to 115 mm over the shoulder top. Front and back straps now meet in one even band.
- Procedural tops (`top` 1-4): the same over the shoulder top (neckline lifted at the sides up to the neck-weight line; tank straps ease out to 115 mm), so the tank strap crosses the shoulder.
- `dist/current.json` is not moved (stays 2.6.0).

## 2.7.5 (api 2, generator 1: same recipes, hashes, meshes, skeleton and clips as 2.7.4; only the vest maps and the procedural top neckline / tank cut change)
Vest and shirt shoulders (Alex t356u / t357u / t358u, 2026-11-30, board #239: "vests and shirts ... flare outward toward the edge of the shoulder so it ends up looking like bra or other lingerie").
- Painted calico vest (`vest_closed`, `vest_open`): the armhole is now cut in rest space (straight up over the shoulder top at |x| = 100 mm, then hooking in under the arm) instead of an atlas ellipse that ate the shoulder; the vest reaches the neck base with straps of even width over the shoulder, the front edges run near-vertically from the V up into the neck (lapel facing carried up), and the back covers the shoulder blades with a gentle U at the nape.
- Procedural tops (`top` 1-4: tank / tee / tunic / coat): the neckline follows the base of the neck (was a flat cut at y .655 that left the shoulders bare like a boat neck); tee / tunic / coat get a small crew scoop with the collar band along it, the tank gets a scoop neck and straps over the shoulders with the same rest-space armholes. Highlight masks (`body.highlightSlot`) follow the same rule.
- `dist/current.json` is not moved (stays 2.6.0).

## 2.7.4 (api 2, generator 1: same recipes, hashes, meshes, skeleton and clips as 2.7.3; only the body skin texture around the crotch / hips changes)
Crotch and inner-thigh skin clean-up (Alex t354u, 2026-11-30, board #237: "seams cleaned up for the under area of the characters ... completely blank and not consistent with the rest of the body ... it can remain flat, but I would like the skin texture to be consistent").
- The repaint of the old painted shorts on the body texture (`uwTexMask` / `uwClean`) now works per texel instead of per face, also catches the lighter shorts highlights and the role-0 (raw GLB) texels of the palette races, and fills the gutter around the hip islands so the 256 px downscale no longer pulls brown back into the seams (the dark zigzag slivers, the dotted centre line and the dashed waistband / hem rims are gone).
- The cleared area is no longer one flat colour: each texel copies the skin above or below it in the same UV island (a height mirror across the clean edge, never across the crotch onto the other side of the body), so fur, scales, bricks, stone patches and the painted shading continue into the crotch, front and back. No anatomy; the area stays flat. Flat skins (human / elves / dwarves...) only repaint the darker rim texels around the old shorts, so their painted shading is kept.
- Cost: about 0.3-1 s once per body GLB (cached), 0 per rebuild. `dist/current.json` is not moved (stays 2.6.0).

## 2.7.3 (api 2, generator 1: same recipes, hashes, meshes and clips as 2.7.2 for recipes without `voice`)
Procedural character voices (Alex via Trailbound PM, 2026-11-30, board #236: a Voice tab for gibberish babble voices with real-time rasp / breathlessness, delivery styles, drunk / tired / cold states, laughs and barks, a locked voice seed, stored in the recipe, small runtime API).
- **`CF.voice`** (engine: `speak`, `bark`, `renderWav`, `renderOffline`, `PARAMS`, `BARKS`, `deriveVoice`), **`CF.voiceFor(recipe)`**, `CF.voiceParams(recipe)`, `CF.setVoice(recipe, overrides | null)`, **`body.voice`**, `body.speak(text, opts)`, `body.bark(kind, opts)` -> handle `{ stop, setLive({ rasp, breath }), onSyllable, done }`.
- New optional recipe field `voice` (overrides on top of the derived voice). Shared module `src/voice.js` (= character-forge/voice/cf_voice.js, also the Forge's Voice tab). `dist/current.json` is not moved (stays 2.6.0).

## 2.7.2 (api 2, generator 1: same recipes, hashes, skeleton and clips as 2.7.1; mesh-kit pieces under a higher layer now tuck under it)
Layer priority + occlusion (Alex 2026-11-30 t352u: "the board shorts obviously should be under the coat but I don't want the coat ballooning outward to accommodate that"; board #234).
- **Mechanism** (shared module `src/occlude.js`, also used by the Forge page): every worn piece has a priority (kit pieces: `recipe.outfit[slot].priority` > `garment.priority` (new optional kit manifest field, 0..10) > `garment.layer`; engine shells: their layer, coat skirt 2). After the kit fit, each kit piece is tested against every higher-priority surface (coat skirt, hood / cloak, scarf, belt props, other kit pieces): a ray from the body point under each vertex out through it marks it covered when it meets an occluder within reach. Deep-covered triangles are culled; covered vertices still drawn (the band at the occluder's open edges: coat front gap, slits, hem) tuck toward the body to sit 1.5 mm under the occluder, fading over 20 mm into the open part; occluded pieces get a small polygon offset as a depth tiebreak. **Outer layers are never moved** (the coat geometry is identical with or without the shorts). Uncovered parts (open coat front, below a shorter hem) are untouched.
- **API:** `CF.setLayerOcclusion('auto' | 'off' | 'debug' | { mode, gapMm, floorMm, reachMm, beyondMm, deep, falloffMm, minCos, minShare, polygonOffset, reset })`, `CF.getLayerOcclusion()`, `CF.occlusionDefaults()`; `CF.setItemPriority(recipe, slot, n | null)`, `CF.getItemPriority(recipe, slot)`; recipe `outfit[slot].priority` (0..10, validated, schema); `body.info.kit[i].occlusion` report (`culledTris`, `tuckedVerts`, `maxTuckMm`, ...). `debug` changes nothing and adds wire overlays (magenta = would cull, cyan = would tuck); `off` = 2.7.1 output.
- Cost: ~6-8 ms per build with a coat over a kit piece (swiftshader), 0 when nothing of higher priority is worn. `dist/current.json` is not moved (stays 2.6.0).

## 2.7.1 (api 2, generator 1: same recipes, hashes, meshes, skeleton, clips and pixels as 2.7.0 while nothing is highlighted)
Slot hover highlight for wardrobe screens (Alex via Trailbound PM, 2026-11-29, board #231: hovering a slot artistically highlights the piece in it, no recolour, both L/R unless split, clears on mouse-out, same look in the game and the Forge).
- **`body.highlightSlot(slotOrGroup | ids[], on = true, { split, only })`**, **`body.clearHighlight()`**, `body.highlighted`, `body.warmHighlight(renderer, camera)`; **`CF.setHighlightStyle({ color, rim, rimPower, steps, fill, dither, edge, outline, outlineColor, outlineAlpha, pulse, speed, reset })`**, `CF.getHighlightStyle()`, `CF.highlightDefaults()`. Errors: `CF_HIGHLIGHT`.
- Look: stepped faceted rim / fresnel (3 steps, ordered-dither band, soft fill, slow pulse) + 2 px inverted-hull outline; body-painted pieces (painted wardrobe and procedural top / bottom / boots / gloves / strap) light only the body texels that slot shows, with a 1 px inner edge.
- Cheap and clean: overlays share the piece geometry + skeleton and one set of shared materials; no rebuild / refit / material change; clear removes everything (scene object count and GPU textures back to before). Follows the body through setRecipe (recolour, equip, rebuild).
- Shared module `src/highlight.js` (also used by the Forge page). `dist/current.json` is not moved (stays 2.6.0).

## 2.7.0 (api 2, generator 1: same recipes, hashes, meshes, skeleton, clips and pixels as 2.6.0 for recipes without `colors`)
Wardrobe colours and slot grouping for creator screens (Alex 2026-11-29 t341u: "allow for some preset colors as well as rgb selection for each item ... one long list of slots isn't great. There should be some indication of where on the body, and sensible grouping").
- **Colours per item:** new optional recipe field `colors` (`{ slot: { preset } | { ramp } | { rgb } (+ channels) }`), `CF.setItemColor` / `getItemColor` / `applyColorPreset`, `body.setItemColor` / `applyColorPreset` (live, cheap 'painted' path). RGB picks are re-shaded ramps (OKLab, shading and pixel look kept). Paired L/R slots linked by default, `{ split: true }` optional.
- **Material library:** the Forge `cf-materials/1` library (106 ramps in 10 groups + 3 fixed) and the 6 dye presets (Default, Natural, Indigo, Madder, Olive, Charcoal): `CF.listMaterials` / `listMaterialGroups` / `listPresets` / `rampColors` (id, label, group, swatch hex, steps).
- **Slot metadata:** every builtin slot and the bundled kit slots carry label, group (Head, Torso, Arms & Hands, Legs & Feet, Back & Carried), display order, layer order, paired flag and an anchor bone (cf names + Mixamo equivalents): `CF.listSlots` / `listSlotGroups` / `slotInfo`, `body.anchor`. Kits can declare `slots.<id>.meta` (validated); otherwise it is derived.
- **Outfit presets:** the six Trailbound traveler roles (wagoneer, handler, scout, driver, cook, guard) as `CF.listOutfitPresets` / `applyOutfitPreset` (outfit + role colours).
- **Bundled kits:** `kits/traveler` (0.2.1, Hat / Pack / Bedroll slots, material maps) and `kits/plate` (1.1.0) ship inside the bundle with slot metadata (`CF.bundledKits`, `CF.loadBundledKit`); kit GLBs / textures are byte-identical to the source kits.
- **Save / load:** `CF.serialize` (canonical JSON) / `CF.deserialize` (2.0-2.7 and v1 recipes). 2.6.0 recipes load unchanged (same normalized recipe and hash).
- **Fixes:** live recolour of a painted piece (`setRecipe` 'painted' path) now updates the wardrobe palette (2.6.0 kept the old colours until the next rebuild); kit headwear hides hair / ears / horns (and beard / snout for closed helms) like the Forge page (2.6.0 let hair poke through plate helms).
- `dist/current.json` is not moved (stays 2.6.0).

## 2.6.0 (api 2, generator 1: same recipes, hashes, meshes, skeleton, clips and pixels as 2.5.1): v2 skeleton is the only rig; new default
Clean release (Alex 2026-11-27 t318u, board CF-10: "Let's work those new skeletons into trailbound game, blitzball, and throughout character forge. We don't need any remnant of the old skeleton").
- **`dist/current.json` now points at 2.6.0** (it stayed on 2.1.1 through 2.2.0-2.5.1). Games that follow current.json get the v2 skeleton; games that vendor a fixed version move when they re-sync (see the migration packs).
- Ships only v2-rig content: the 14 body models (17 races, masc/fem) with the Fable/Claude v2 cf-humanoid-29 joints and weights, v2-retargeted Quaternius / KayKit packs, the CF clips and the procedural `Hover` (`policy.flyerIdle: 'hover' | 'idle'`, default `'hover'`). Same 29 joint names, hierarchy and rest rotations as every 2.x release; joint rest **positions** differ from <= 2.4.2 (UpperArm ~54 mm up / ~28 mm in, Clavicle ~20 mm up/out, Head pivot ~25 mm up, Knee ~6 mm forward, Foot ~18 mm up, LowerArm ~3 mm).
- Private KI packs (never bundled): the store folders `private_ki/` and `private_ki_mega/` now hold the **v2-rig** retargets (were `private_ki_v2rig/`, `private_ki_mega_v2rig/`, removed). The old-rig KI packs are archived off the default paths (store `private_ki_oldrig_DEPRECATED/`, `private_ki_mega_oldrig_DEPRECATED/`) only until the games have migrated.
- Internal data that is not a rig and stays: model mesh extras `cf_rigv2.legacy` / `legacy_bodytypes` (reference joint positions the race / body-type / frame shape rules are written against, so every rest shape is unchanged) and the `_CF_J0` / `_CF_W0` vertex attributes (body-region masks for shapes and kit body hiding). Bones bind and animate only at the v2 joints.
- **Deprecated / superseded:** every earlier runtime (2.1.0, 2.1.1, 2.2.0, 2.2.1, 2.3.0, 2.3.1, 2.4.0, 2.4.1, 2.4.2 = old skeleton; 2.5.0, 2.5.1 = v2 skeleton, superseded by 2.6.0 with identical output). Old-skeleton versions still pinned by a game (Blitzball 2.2.0, Trailbound 2.2.1) stay in the store until that game has moved to 2.6.0, then they are deleted; see `dist/DEPRECATED.md`.

## 2.5.1 (api 2, generator 1: same recipes, hashes, meshes and skeleton as 2.5.0; flyer default clip changes)
Flyer hover (Alex 2026-11-27 t316u/t317u, board CF-9: "animate the pixies and imps so their default is the hovering with wings flapping"; imp = slower bat flap, pixie = faster pixie wings).
- `Hover` is rebuilt procedurally (src/hover.js, CF-authored, 2.5 s seamless loop, every one of the 29 bones keyed plus the wing parts): body lifted ~55 mm (feet off the ground), bob and drift synced to the wing beat, legs hanging relaxed with knee bend and lagging follow-through, arms relaxed, head counter-tilt, tail sway.
- Wing style follows the wing part: bat wings (imp default) flap at **2 Hz** with a 55% downstroke, membrane folding on the upstroke and opening on the downstroke, wrist/finger lag and follow-through; insect / leaf wings (pixie default) flutter at **8 Hz**, small amplitude, figure-8 tip path and stroke twist. The wing meshes get 3 procedural morph targets (`fan`, `tuck`, `billow`) driven by the clip; wire overlays follow.
- Characters with visible wings (pixie, imp, or any recipe with a wing part) now start in `Hover`, and `play()` with no name plays `Hover` for them. New `policy.flyerIdle: 'hover' | 'idle'` (default `'hover'`); `'idle'` restores the 2.5.0 behaviour (start in `Idle`). Other clips (`Idle`, `Walk`, `FlyMove`, packs) are unchanged and still selectable; `Walk` stays grounded. `clips.Hover.userData.hover` = `{ style, hz, ... }`.
- Games pinned to an older version are not affected. `dist/current.json` is not moved (stays 2.1.1).

## 2.5.0 (api 2, generator 1: same recipes and hashes as 2.4.2; rest-pose shapes unchanged; new skeleton joint positions and skin weights; animated poses change)
v2 rig rollout (Alex 2026-11-27 t315u, board CF-3: "Claude fixed the arms! ... implement this skeleton for everything"). **Supersedes the 2.4.2 RSWT weights.**
- All 14 body models (17 races, masc and fem body types) use the Fable/Claude v2 cf-humanoid-29 rig: the shoulder, elbow, knee, ankle and neck pivots move to anatomical spots (UpperArm ~54 mm up / ~28 mm in, Clavicle ~20 mm up/out, Head pivot ~25 mm up, Knee ~6 mm forward, Foot ~18 mm up, LowerArm ~3 mm), with new skin weights solved for that skeleton. Arms out, arms overhead, jumping jacks and wide-stance poses no longer pinch or collapse the shoulder and hip.
- Same joint names, same hierarchy, same 29 skin joints, no helper bones, same rest rotations, <= 4 influences, same mesh and triangle counts. Existing clips (rotation tracks + Root position) play unchanged; limbs now rotate about the new pivots.
- Rest look is unchanged: every race / body-type / frame / head-scale shape rule keeps the 2.4.x joint positions (carried in the model GLB mesh extras `cf_rigv2.legacy` / `legacy_bodytypes`); only the bones bind at the v2 joints. Per body the moved limb joints are placed by landmark transfer (local affine fit of the body within 5 cm, as the reference tool), the head pivot by the old trunk rule, so ears / snouts / horns sockets and hair stay where they were.
- Garments (wardrobe shells, hoods / cloaks, layer-fit pieces, kit garments such as Blitzball swimwear) take their skinning from the body, so they follow the new weights; kit garment retargeting uses the same shape joints as 2.4.2 (identical fit at rest).
- Model GLBs ~0.3 KB larger each (legacy joints in extras). Original weights still ride along as `_CF_J0` / `_CF_W0` (region sorting only).
- Bundled clip packs (Quaternius / KayKit anim packs) are re-retargeted onto the v2 skeleton: arms aim along the new shoulder -> elbow -> wrist segments, foot IK uses the new ankle. The private KI packs have v2 copies in the store (`private_ki_v2rig`, `private_ki_mega_v2rig`, need runtime >= 2.5.0); the original KI packs stay for <= 2.4.2. KI caveat: the higher, wider ankle makes wide side-steps / full-extension frames miss the source foot spot by a few mm more (mean +0.9 mm), foot sliding is lower.
- Games pinned to an older version (e.g. Blitzball) are not affected until they move their pin; their clips keep working on 2.5.0 (same joint names, rotation-only tracks) but arm/leg poses look different, so re-check hand / foot contacts (grips, footplants) before switching. `dist/current.json` is not moved (stays 2.1.1).

## 2.4.2 (api 2, generator 1: same recipes and hashes as 2.4.1; rest-pose shapes unchanged; animated poses change at the shoulders and hips)
Skin-weights rollout (Alex 2026-11-26 t306u, board CF-3):
- All 14 body models (17 races, masc and fem body types) get smoother shoulder (Clavicle -> UpperArm) and hip (Pelvis -> Thigh) skin weights from a robust skin-weights inpainting pass (biharmonic, Abdrashitov et al. 2023). The arm / thigh blend zone is about half as wide as before (shoulder ~112 -> ~52 mm, hip ~120 -> ~63 mm), so raised arms and lifted legs no longer pinch or notch the shoulder and groin.
- Same rig (cf-humanoid-29), same clips, same mesh and rest pose. The original weights ride along in the GLBs as `_CF_J0` / `_CF_W0` and are used only to sort body regions for the race / body-type / frame shapes and kit body hiding, so every shape and fit is the same as 2.4.1 at rest.
- Garments, kit swimwear and hair use the new weights through the body, so they follow the smoother shoulders and hips.
- Model GLBs are ~118 KB larger each (original weights kept). `dist/current.json` is not moved (stays 2.1.1).

## 2.4.1 (api 2, generator 1: same recipes, hashes and goldens as 2.4.0 except halfling body.fat > 2 and the dwarf / gnome / goblin default noses)
Frames and noses follow-up (Alex 2026-11-26 t306u):
- Halfling Weight range is now `fat: [-0.8, 3.2]` (was up to 2). Past 2 the belly stops pushing straight out and the body widens instead: rounder belly that rises into the chest, wider hips and waist, fuller cheeks and jaw. Every other race keeps its range, and shapes up to fat 2 are unchanged.
- Bigger noses: dwarf `nose_dw_bulb` and gnome `nose_gn_bulb3` bulbs are larger and sit lower over the moustache (same 116 triangles). Goblin `nose_gb_droop` is longer and droops further to a point (164 triangles + 42 brow). The `nose_gb_hook` option is unchanged.
- `dist/current.json` is not moved (stays 2.1.1).

## 2.4.0 (api 2, generator 1: same recipes, hashes and goldens as 2.3.1 for recipes without body.mu / body.fat; dwarf / gnome / goblin default noses changed)
Body frames (Alex 2026-11-26: "a watered down version of body sliders ... make some choices about frame and size within the limits of your race"; "a skinny guy vs a big bulky guy, a fat hobbit vs a more normal hobbit, a huge hulking orc vs a smaller more slender one"):
- Recipe `body.mu` (Build: skinny .. bulky / muscular: shoulders, chest, back, arm / neck / thigh thickness) and `body.fat` (Weight: lean .. heavy: belly, hips / seat, limbs, neck, face fullness). Optional; absent or 0 = the old body exactly (recipe hashes and goldens unchanged). `body.h` stays the height slider.
- Real shape deformation of the shared cf-humanoid base (the same deform code as h / b / s, extra x / z offsets), not a uniform scale and no per-race meshes. Skeleton joints widen through the limb shift only (no new bones, same clips).
- Per-race limits: `CF.options(race).frame = { mu: [min, max], fat: [min, max], h: [min, max] }` (also exported tables `FRAME`, `frameRange(race)` in core). Big frames: dwarf / goliath / firbolg / orc (Build up to 2); round: halfling (Weight up to 2), gnome 1.8, dwarf 2. Out-of-range values are clamped with a warning (`body.mu` / `body.fat`). Kit races use the default range.
- Garments follow: drop-in GLB garments and tails ride the same deform, wardrobe shells / layer-fit pieces / belt props are built on the deformed surface, and kit garments (e.g. Blitzball swimwear) get the body's frame deltas transferred onto them before autofit (nearest-vertex morph-delta transfer).
- `randomRecipe` / `generate` are unchanged (no frame values) so seeded output is identical to 2.3.1.
Noses (Alex 2026-11-26 refs): new defaults dwarf `nose_dw_bulb` (big round bulb over the moustache, wide nostrils), gnome `nose_gn_bulb3` (same shape, gnome size), goblin `nose_gb_droop` (long hooked nose drooping to a point, deeper brow swell, nasolabial creases). `nose_gb_hook` stays as an option, de-beaked (shorter, blunter tip). Previous defaults stay selectable. Recipes with `snout: 'auto'` on those three races render the new nose.
- `dist/current.json` is not moved (stays 2.1.1).

## 2.3.1 (api 2, generator 1: same recipes, hashes and goldens as 2.3.0; default 'current' lighting renders 0 px different)
Consistent pixel shading (Alex 2026-11-25: "the face has polygons changing colors very noticeably and I want the pixel shading to be consistent"):
- `setLighting({ mode: 'tb' | 'pixel' | 'flat' })` lights every mesh of a body, not only the skin. Hair, beard, ears, snouts, horns, tails, wardrobe shells and kit garments (e.g. Blitzball swimwear) get the same Trailbound dithered pixel lighting. In 2.3.0 they stayed on plain three.js lighting (hair and parts unlit).
- Skin, hair and parts are lit on the object-space clothing texel grid with smooth normals. Hair has no UVs, and before this fix its lighting was stuck on one texel, so each triangle got a single flat shade. Shells and kit garments keep their own UV atlas grid. Program cache keys are `|tb2` / `|tb2|og`.
- Switching to tb / flat also re-lights bodies that are already built. Builds in the default 'current' mode are untouched.

## 2.3.0 (api 2, generator 1: same recipes, hashes and goldens as 2.2.1; default access renders 0 px different)
Wardrobe sets and per-app access (Alex 2026-11-25: "a tab for swimsuits, and trailbound categories of clothing ... access to all and the ability to mix and match completely, within character forge. Obviously individual apps will have varying access"):
- Garment **tags** `{ sets, slot, style }` on every builtin garment (`src/wardrobe_tags.json`) and on kit garments (`cf-kit` manifest `garments[].tags`, labels in the top-level `sets`). The Blitzball kit 1.1.0 tags its 4 garments `blitzball/swimwear`.
- `CF.sets()`, `CF.garmentTags()`, `CF.garmentAllowed()`, `CF.kitAllowed()`; `tags` in `catalog()` / `options()`.
- **Access allowlist** (`cf-access/1`): `CF.init({ access | accessUrl })`, `CF.setAccess`, `CF.getAccess`, `CF.loadAccess`. The default is everything. Denied garments are filtered from catalog / options / sets / random picks; `equip` and `loadKit` throw `CF_ACCESS_DENIED`; recipes drop denied garments with a warning.
- `init()` result has `access`. Bundle has a `wardrobe` block. `dist/current.json` is not moved (stays 2.1.1).

## 2.2.1 (api 2, generator 1: same recipes, hashes and goldens as 2.2.0)
Full-body locomotion (Alex 2026-11-25: "make sure we use the one that uses the animation fully"):
- New `policy.locomotion: 'full'` (default). `body.clips.Idle / Walk / Run` are mocap with relaxed arms, clavicles, neck and spine in motion: `KI_Idle / KI_Walk / KI_Run` when the private KI pack is registered and `animationSet` includes `ki`, otherwise CC0 Quaternius `Idle / Walk / Run` (public bundle, loaded automatically). Before, `Idle` keyed only Chest/Head and held the arms frozen in the A-pose bind (44 deg below horizontal), which read as a stiff T/A-pose in games.
- Every skeleton bone a locomotion clip leaves unkeyed (Pelvis in KI and Quaternius) gets a rest key, so crossfades never mix toward the bind pose.
- The CF-authored clips stay available as `CF_Idle` / `CF_Walk`. `policy.locomotion: 'cf'` restores 2.2.0 exactly. Flyer `Hover` / `FlyMove` unchanged; kit clips with `override` still win.
- KI stays private: nothing licensed is added to the dist.

## 2.2.0 (api 2, generator 1: same recipes, hashes, goldens and random generation as 2.1.x)
Registration API (kits), for Blitzball (three r180 → the >=0.187 <0.190 pin) and later games:
- **Kits:** `CF.loadKit(url | manifest)`, `CF.validateKit`, `CF.unloadKit`, `CF.registry()`, `CF.registerSlot`, `CF.registerGarment`, `CF.registerRace` (alias of a builtin human-like race), `CF.registerClip`. Manifest format `cf-kit/1` (superset of the Blitzball `wardrobe.json`), validated; ids namespaced `<namespace>/<id>`; errors `CF_KIT_INVALID`, `CF_KIT_CONFLICT`, `CF_KIT_FETCH`.
- **Mesh garments** skinned to cf-humanoid-29 bound by bone name, **autofit** to every race, body type and body slider (retarget + surface snap + gap guard + body-surface skin weights + covered-body hiding), lazy chunk `kitmesh-*.mjs` (no cost when no kit is used). `body.info.kit` = fit report.
- **Overrides:** kits may replace builtin garments (`override: true`, same slot and variant ids).
- **Hides as data** (`body:<region>`, `slot:<slot>`, `<garment>`, `<garment>:<segment>`, `horns`, `wings`, `hiddenBy`).
- **Tint dye** kind `tint` with optional mask (team colours); painted change.
- **Kit clips** (CF clip JSON, relative root motion); KI / licensed content refused in kits.
- **Recipes** stay v2; optional `kits: [{ namespace, version }]` (only when used); `CF_KIT_MISSING` when building without the kit; `CF_KIT_VERSION` warning.
- Schema: namespaced race / slot / garment ids and the `kits` property.
- `dist/current.json` is not moved by the 2.2.0 build (games opt in per project).

## 2.1.1 (api 2, generator 1: same recipes, goldens and pixels as 2.1.0)
Fixes from the Trailbound game integration (trailbound-game PR #45, `?cf=2`):
- **edit / checkEdit keys:** `skin` / `skinTone` are aliases of `tone`, `hairStyle` of `hair` (noted in warnings). Unknown keys are now errors (`checkEdit` ok:false with `errors[{path,msg}]` listing the known keys; `edit` throws `CF_EDIT_REJECTED`) instead of being ignored. Alias/field conflicts and edits of `format`/`v`/`generatorVersion`/`name` are errors.
- **setLighting:** validated. `mode` is `'current' | 'tb' | 'flat'`; `'pixel'` stays a documented alias of `'tb'` and the result reports it (`aliases: ['mode: pixel -> tb']`). `sunColor` (no light colour in the v2 shader), unknown keys, unknown modes and malformed values throw `CF_LIGHTING`.
- **init({ animationSet }):** new option (= `setPolicy({animationSet})`). Registering a private pack (`privateAnimBaseUrl` / `registerAnimSet`) does **not** switch the policy; `init` returns `animSets` and a `notes[]` warning when a pack is registered but off.
- **init({ platform }):** `{ createCanvas, createImageBitmap | decodeImage, fetch, document }` replaces every DOM global the build used (`document`, `Image.decode`, `createImageBitmap`, `self`/`blob:` URLs in GLB texture loading). Headless Node builds work with no DOM globals (tested with @napi-rs/canvas; same tris / hashes / vertex checksums as Chrome). Unknown platform keys throw; missing pieces throw `CF_PLATFORM`.
- Node: the sliced build's MessageChannel keeps the process alive only while a step is pending (2.1.0 could exit mid-build in a script with nothing else pending).

## 2.1.0
Sliced / cooperative build (`budgetMs` default 6), stable `Body.mixer`, crowd memory roughly halved, private KI animation packs (`registerAnimSet`, `privateAnimBaseUrl`, `cf+ki` / `cf+cc0+ki`), Meshy bodies cleared.

## 2.0.0
Character Forge v2 runtime (api 2).
