# LICENSES: Character Forge runtime 2.7.0

Every shipped file is listed by rule below (machine-readable: `licenses.json`). `tools/licenses.mjs check` fails the build if a file has no rule or if any Kevin Iglesias (KI) clip is present.

## Flagged: licence UNCLEAR

- none (Meshy bases cleared: paid plan, confirmed by Alex 2026-11-20)

## Cleared

- `^assets\/models\/.*\.glb$`: **Meshy paid plan (commercial use) + CF-authored edits**. Body meshes: bases generated with Meshy AI on Alex's paid Meshy plan (confirmed by Alex 2026-11-20, t282u), then remeshed, symmetrised, re-UVed, rigged and skinned by Character Forge (Blender scripts). Embedded Idle / Walk actions are CF-authored (bpy actions in races2..9 build_race*.py). Paid-plan Meshy output: commercial use and inclusion in the game (public repo) cleared by the owner.
- `^assets\/ears\/.*\.glb$`: **Meshy paid plan (commercial use) + CF-authored**. Ear variants, Character Forge ear pipeline (symmetry/ears, ear_add.py); the default elf_long ear comes from the Meshy-derived rig (paid plan, t282u).
- `^assets\/parts\/.*\.glb$`: **CF-authored**. Snouts / horns / wings / noses built procedurally by Character Forge Blender scripts (races2..9 build_race*.py, noses1/2). Generated geometry; palette textures CF-made.
- `^assets\/clips\/.*\.json$`: **CF-authored**. Walk exported from tiefling2260 (races3 build_race3.py procedural action).
- `^assets\/packs\/quaternius_anims\.glb$`: **CC0-1.0**. Quaternius, Universal Animation Library 1 (Standard), https://quaternius.com/packs/universalanimationlibrary.html Optional (policy animationSet "cf+cc0"); retargeted to the CF rig.
- `^assets\/packs\/kaykit_anims\.glb$`: **CC0-1.0**. Kay Lousberg, KayKit Character Animations 1.1, https://kaylousberg.com/game-assets/character-animations Optional; retargeted to the CF rig. Not wired by default.
- `^assets\/shared\/(hair|face|racepal|meta)\.json$`: **CF-authored**. Hair index texture + ramps (hair4), face sheet pixel art (face presets, brows1), race palette role maps, labels. Role maps are painted on the UV layout of the Meshy-derived body; the pixels are CF-made.
- `^assets\/wardrobe\/.*\.png$`: **CF-authored**. Painted wardrobe index maps (wardrobe1 pipeline).
- `^kits\/(traveler|plate)\/.*\.(glb|png|json)$`: **CF-authored**. Bundled kits (2.7.0): traveler wardrobe 0.2.1 (traveler_wardrobe/scripts/make_traveler.py) and plate armor 1.1.0 (plate1/make_plate2.py), procedural Character Forge meshes + textures + material maps. Each manifest carries its own license field. No third-party or KI content.
- `^kits\/materials\.json$|^slot_meta\.json$`: **CF-authored**. Character Forge material library (cf-materials/1: Colour Library + Model Forge shared pools + plate colours) and slot metadata.
- `^(cf-runtime\.mjs|chunks\/.*\.mjs)$`: **CF code + MIT (three.js addons GLTFLoader, SkeletonUtils bundled in the engine chunk)**. Character Forge runtime; three.js examples/jsm addons (c) three.js authors, MIT. three itself is a peer dependency, not bundled.

## Excluded

- Kevin Iglesias animation clips: licensed to Alex (purchased; Unity Asset Store licence lets them be used in the game but not redistributed as raw files). They are NEVER in this public folder or assets.json. They ship separately as a private pack (`ki_manifest.json` + clip files) that the game serves from a private location and registers at runtime: `CF.init({ privateAnimBaseUrl })` or `CF.registerAnimSet('ki', urlOrLoader)`, then `policy.animationSet: 'cf+ki'` or `'cf+cc0+ki'`. Keep the private pack out of the public game repo (gitignore it / fetch it from private storage at build or run time).
- three.js: peer dependency (MIT), not bundled.

## Kits (2.2.0, bundled kits 2.7.0)

- 2.7.0 bundles two CF-authored kits under `kits/` (traveler 0.2.1, plate 1.1.0; procedural Character Forge meshes, textures and material maps, no third-party or KI content). Other kits load from their own URL.
- The registration API (CF.loadKit / registerGarment / registerRace / registerClip) loads third-party kit content at run time from the kit's own URL. Kit files are not part of this folder; each kit manifest carries its own `license`. Kits cannot register licensed (KI) clips.

## MIT notice (three.js addons bundled in chunks/engine_entry-*.mjs)

The MIT License. Copyright © 2010-2026 three.js authors. Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions: The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND.

## File list

### Meshy paid plan (commercial use) + CF-authored edits (14)

- assets/models/bald2040.glb
- assets/models/mouse2248.glb
- assets/models/tiefling2260.glb
- assets/models/halfling2052.glb
- assets/models/gnome2088.glb
- assets/models/dwarf2100.glb
- assets/models/goliath2174.glb
- assets/models/firbolg2162.glb
- assets/models/orc2258.glb
- assets/models/goblin2130.glb
- assets/models/kobold2406.glb
- assets/models/imp2440.glb
- assets/models/pixie2254.glb
- assets/models/dragon2390.glb

### Meshy paid plan (commercial use) + CF-authored (28)

- assets/ears/elf_long.glb
- assets/ears/elf_short.glb
- assets/ears/pointed_small.glb
- assets/ears/human_round.glb
- assets/ears/mouse_round.glb
- assets/ears/dragon_frill.glb
- assets/ears/tf_pointed_small.glb
- assets/ears/tf_elf_short.glb
- assets/ears/hf_round.glb
- assets/ears/hf_leaf.glb
- assets/ears/gn_swept.glb
- assets/ears/gn_tall.glb
- assets/ears/dw_round.glb
- assets/ears/ip_pointed.glb
- assets/ears/ip_long.glb
- assets/ears/px_long.glb
- assets/ears/px_swept.glb
- assets/ears/kb_frill.glb
- assets/ears/kb_fin.glb
- assets/ears/or_pointed.glb
- assets/ears/or_round.glb
- assets/ears/gb_swept.glb
- assets/ears/gb_wide.glb
- assets/ears/gl_round.glb
- assets/ears/gl_pointed.glb
- assets/ears/fb_droop.glb
- assets/ears/fb_long.glb
- assets/ears/dw_lobe.glb

### CF-authored (176)

- assets/parts/snout_mouse.glb
- assets/parts/snout_dragon_long.glb
- assets/parts/snout_dragon_blunt.glb
- assets/parts/horns_dragon_swept.glb
- assets/parts/horns_dragon_short.glb
- assets/parts/horns_tf_upswept.glb
- assets/parts/horns_tf_swept.glb
- assets/parts/horns_tf_ram.glb
- assets/parts/horns_tf_short.glb
- assets/parts/nose_gn_button.glb
- assets/parts/nose_gn_bulb.glb
- assets/parts/nose_gn_pointed.glb
- assets/parts/nose_dw_broad.glb
- assets/parts/nose_dw_round.glb
- assets/parts/horns_ip_swept.glb
- assets/parts/horns_ip_curl.glb
- assets/parts/wings_ip_bat.glb
- assets/parts/wings_px_butterfly.glb
- assets/parts/wings_px_dragonfly.glb
- assets/parts/snout_kb_round.glb
- assets/parts/snout_kb_pointed.glb
- assets/parts/horns_kb_swept.glb
- assets/parts/horns_kb_nubs.glb
- assets/parts/nose_or_tusks.glb
- assets/parts/nose_or_big.glb
- assets/parts/nose_gb_hook.glb
- assets/parts/nose_gb_long.glb
- assets/parts/nose_gl_broad.glb
- assets/parts/nose_gl_flat.glb
- assets/parts/nose_fb_bovine.glb
- assets/parts/nose_fb_soft.glb
- assets/parts/nose_dw_hawk.glb
- assets/parts/nose_gl_big.glb
- assets/parts/nose_dw_big.glb
- assets/parts/nose_or_large.glb
- assets/shared/hair.json
- assets/shared/face.json
- assets/shared/racepal.json
- assets/shared/meta.json
- assets/wardrobe/belt_leather.png
- assets/wardrobe/broadfall_patched.png
- assets/wardrobe/broadfall_plain.png
- assets/wardrobe/broadfall_striped.png
- assets/wardrobe/paint_baldric.png
- assets/wardrobe/shirt_calico.png
- assets/wardrobe/shirt_homespun.png
- assets/wardrobe/smallclothes_drawers.png
- assets/wardrobe/smallclothes_linen.png
- assets/wardrobe/socks_darned.png
- assets/wardrobe/socks_plain.png
- assets/wardrobe/vest_closed.png
- assets/wardrobe/vest_open.png
- assets/clips/humanoid_walk.json
- assets/parts/nose_dw_bulb.glb
- assets/parts/nose_gn_bulb3.glb
- assets/parts/nose_gb_droop.glb
- kits/materials.json
- kits/plate/garments/blackknight_arms.glb
- kits/plate/garments/blackknight_cuirass.glb
- kits/plate/garments/blackknight_helm.glb
- kits/plate/garments/blackknight_legs.glb
- kits/plate/garments/blackknight_pauldrons.glb
- kits/plate/garments/blackknight_under.glb
- kits/plate/garments/knight_arms.glb
- kits/plate/garments/knight_cuirass.glb
- kits/plate/garments/knight_helm.glb
- kits/plate/garments/knight_helm_alt.glb
- kits/plate/garments/knight_helm_open.glb
- kits/plate/garments/knight_legs.glb
- kits/plate/garments/knight_pauldrons.glb
- kits/plate/garments/knight_under.glb
- kits/plate/garments/munition_arms.glb
- kits/plate/garments/munition_cuirass.glb
- kits/plate/garments/munition_helm.glb
- kits/plate/garments/munition_helm_alt.glb
- kits/plate/garments/munition_helm_open.glb
- kits/plate/garments/munition_legs.glb
- kits/plate/garments/munition_pauldrons.glb
- kits/plate/garments/munition_under.glb
- kits/plate/garments/noble_arms.glb
- kits/plate/garments/noble_cuirass.glb
- kits/plate/garments/noble_helm.glb
- kits/plate/garments/noble_helm_alt.glb
- kits/plate/garments/noble_helm_open.glb
- kits/plate/garments/noble_legs.glb
- kits/plate/garments/noble_pauldrons.glb
- kits/plate/garments/noble_under.glb
- kits/plate/garments/paladin_arms.glb
- kits/plate/garments/paladin_cuirass.glb
- kits/plate/garments/paladin_helm.glb
- kits/plate/garments/paladin_helm_alt.glb
- kits/plate/garments/paladin_legs.glb
- kits/plate/garments/paladin_pauldrons.glb
- kits/plate/garments/paladin_under.glb
- kits/plate/garments/samurai_arms.glb
- kits/plate/garments/samurai_cuirass.glb
- kits/plate/garments/samurai_helm.glb
- kits/plate/garments/samurai_helm_alt.glb
- kits/plate/garments/samurai_legs.glb
- kits/plate/garments/samurai_pauldrons.glb
- kits/plate/garments/samurai_under.glb
- kits/plate/garments/scrap_arms.glb
- kits/plate/garments/scrap_cuirass.glb
- kits/plate/garments/scrap_helm.glb
- kits/plate/garments/scrap_helm_alt.glb
- kits/plate/garments/scrap_helm_open.glb
- kits/plate/garments/scrap_legs.glb
- kits/plate/garments/scrap_pauldrons.glb
- kits/plate/garments/scrap_under.glb
- kits/plate/plate.cfkit.json
- kits/plate/textures/blackknight_helm_mat.png
- kits/plate/textures/blackknight_helm_tex.png
- kits/plate/textures/blackknight_mat.png
- kits/plate/textures/blackknight_tex.png
- kits/plate/textures/knight_helm_alt_mat.png
- kits/plate/textures/knight_helm_alt_tex.png
- kits/plate/textures/knight_mat.png
- kits/plate/textures/knight_tex.png
- kits/plate/textures/munition_helm_alt_mat.png
- kits/plate/textures/munition_helm_alt_tex.png
- kits/plate/textures/munition_mat.png
- kits/plate/textures/munition_tex.png
- kits/plate/textures/noble_helm_alt_mat.png
- kits/plate/textures/noble_helm_alt_tex.png
- kits/plate/textures/noble_mat.png
- kits/plate/textures/noble_tex.png
- kits/plate/textures/paladin_helm_alt_mat.png
- kits/plate/textures/paladin_helm_alt_tex.png
- kits/plate/textures/paladin_mat.png
- kits/plate/textures/paladin_tex.png
- kits/plate/textures/samurai_helm_alt_mat.png
- kits/plate/textures/samurai_helm_alt_tex.png
- kits/plate/textures/samurai_mat.png
- kits/plate/textures/samurai_tex.png
- kits/plate/textures/scrap_helm_alt_mat.png
- kits/plate/textures/scrap_helm_alt_tex.png
- kits/plate/textures/scrap_mat.png
- kits/plate/textures/scrap_tex.png
- kits/traveler/garments/bedroll.glb
- kits/traveler/garments/chaps.glb
- kits/traveler/garments/felt_hat.glb
- kits/traveler/garments/flat_cap.glb
- kits/traveler/garments/gambeson.glb
- kits/traveler/garments/knapsack.glb
- kits/traveler/garments/poncho.glb
- kits/traveler/garments/prairie_skirt.glb
- kits/traveler/garments/sunbonnet.glb
- kits/traveler/garments/tool_belt.glb
- kits/traveler/garments/work_apron.glb
- kits/traveler/garments/work_gloves.glb
- kits/traveler/textures/bedroll_mat.png
- kits/traveler/textures/bedroll_tex.png
- kits/traveler/textures/chaps_mat.png
- kits/traveler/textures/chaps_tex.png
- kits/traveler/textures/felt_hat_mat.png
- kits/traveler/textures/felt_hat_tex.png
- kits/traveler/textures/flat_cap_mat.png
- kits/traveler/textures/flat_cap_tex.png
- kits/traveler/textures/gambeson_mat.png
- kits/traveler/textures/gambeson_tex.png
- kits/traveler/textures/knapsack_mat.png
- kits/traveler/textures/knapsack_tex.png
- kits/traveler/textures/poncho_mat.png
- kits/traveler/textures/poncho_tex.png
- kits/traveler/textures/prairie_skirt_mat.png
- kits/traveler/textures/prairie_skirt_tex.png
- kits/traveler/textures/sunbonnet_mat.png
- kits/traveler/textures/sunbonnet_tex.png
- kits/traveler/textures/tool_belt_mat.png
- kits/traveler/textures/tool_belt_tex.png
- kits/traveler/textures/work_apron_mat.png
- kits/traveler/textures/work_apron_tex.png
- kits/traveler/textures/work_gloves_mat.png
- kits/traveler/textures/work_gloves_tex.png
- kits/traveler/traveler.cfkit.json
- slot_meta.json

### CC0-1.0 (2)

- assets/packs/quaternius_anims.glb
- assets/packs/kaykit_anims.glb
