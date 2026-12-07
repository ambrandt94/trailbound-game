# LICENSES: Character Forge runtime 2.7.9

Every shipped file is listed by rule below (machine-readable: `licenses.json`). `tools/licenses.mjs check` fails the build if a file has no rule or if any Kevin Iglesias (KI) clip is present.

## Flagged: licence UNCLEAR

- none (Meshy bases cleared: paid plan, confirmed by Alex 2026-11-20)

## Cleared

- `^assets\/models\/.*\.glb$`: **Meshy paid plan (commercial use) + CF-authored edits**. Body meshes: bases generated with Meshy AI on Alex's paid Meshy plan (confirmed by Alex 2026-11-20, t282u), then remeshed, symmetrised, re-UVed, rigged and skinned by Character Forge (Blender scripts). Embedded Idle / Walk actions are CF-authored (bpy actions in races2..9 build_race*.py). Paid-plan Meshy output: commercial use and inclusion in the game (public repo) cleared by the owner.
- `^assets\/ears\/.*\.glb$`: **Meshy paid plan (commercial use) + CF-authored**. Ear variants, Character Forge ear pipeline (symmetry/ears, ear_add.py); the default elf_long ear comes from the Meshy-derived rig (paid plan, t282u).
- `^assets\/parts\/.*\.glb$`: **CF-authored**. Snouts / horns / wings / noses built procedurally by Character Forge Blender scripts (races2..9 build_race*.py, noses1/2). Generated geometry; palette textures CF-made.
- `^assets\/clips\/creator_poses\.json$`: **CF-authored**. Creator backdrop pose loops (2.7.8): procedural 2-bone IK + periodic motion, baked by poses_creator/src/build_pack.py. No third-party animation data.
- `^assets\/clips\/.*\.json$`: **CF-authored**. Walk exported from tiefling2260 (races3 build_race3.py procedural action).
- `^assets\/packs\/quaternius_anims\.glb$`: **CC0-1.0**. Quaternius, Universal Animation Library 1 (Standard), https://quaternius.com/packs/universalanimationlibrary.html Optional (policy animationSet "cf+cc0"); retargeted to the CF rig.
- `^assets\/packs\/kaykit_anims\.glb$`: **CC0-1.0**. Kay Lousberg, KayKit Character Animations 1.1, https://kaylousberg.com/game-assets/character-animations Optional; retargeted to the CF rig. Not wired by default.
- `^assets\/shared\/(hair|face|racepal|meta)\.json$`: **CF-authored**. Hair index texture + ramps (hair4), face sheet pixel art (face presets, brows1), race palette role maps, labels. Role maps are painted on the UV layout of the Meshy-derived body; the pixels are CF-made.
- `^assets\/wardrobe\/.*\.png$`: **CF-authored**. Painted wardrobe index maps (wardrobe1 pipeline).
- `^kits\/(traveler|plate)\/.*\.(glb|png|json)$`: **CF-authored**. Bundled kits (2.7.0): traveler wardrobe 0.2.1 (traveler_wardrobe/scripts/make_traveler.py) and plate armor 1.1.0 (plate1/make_plate2.py), procedural Character Forge meshes + textures + material maps. Each manifest carries its own license field. No third-party or KI content.
- `^kits\/materials\.json$|^slot_meta\.json$`: **CF-authored**. Character Forge material library (cf-materials/1: Colour Library + Model Forge shared pools + plate colours) and slot metadata.
- `^cf_voice_(bank|clips)\.bin$|^cf_voice_clips\.js$`: **Public domain (LibriVox) + CC0-1.0**. Voice banks (2.7.7, Voice Forge engine 1.2.6): cf_voice_bank.bin = grains + micro-prosody (LibriVox public domain, OpenGameArt CC0); cf_voice_clips.bin / cf_voice_clips.js = Banjo recorded talk and bark clips (CC0 packs). Full source list: section Voice bank below.
- `^(cf-runtime\.mjs|chunks\/.*\.mjs)$`: **CF code + MIT (three.js addons GLTFLoader, SkeletonUtils bundled in the engine chunk)**. Character Forge runtime; three.js examples/jsm addons (c) three.js authors, MIT. three itself is a peer dependency, not bundled.

## Excluded

- Kevin Iglesias animation clips: licensed to Alex (purchased; Unity Asset Store licence lets them be used in the game but not redistributed as raw files). They are NEVER in this public folder or assets.json. They ship separately as a private pack (`ki_manifest.json` + clip files) that the game serves from a private location and registers at runtime: `CF.init({ privateAnimBaseUrl })` or `CF.registerAnimSet('ki', urlOrLoader)`, then `policy.animationSet: 'cf+ki'` or `'cf+cc0+ki'`. Keep the private pack out of the public game repo (gitignore it / fetch it from private storage at build or run time).
- three.js: peer dependency (MIT), not bundled.

## Kits (2.2.0, bundled kits 2.7.0)

- 2.7.0 bundles two CF-authored kits under `kits/` (traveler 0.2.1, plate 1.1.0; procedural Character Forge meshes, textures and material maps, no third-party or KI content). Other kits load from their own URL.
- The registration API (CF.loadKit / registerGarment / registerRace / registerClip) loads third-party kit content at run time from the kit's own URL. Kit files are not part of this folder; each kit manifest carries its own `license`. Kits cannot register licensed (KI) clips.

## MIT notice (three.js addons bundled in chunks/engine_entry-*.mjs)

The MIT License. Copyright © 2010-2026 three.js authors. Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions: The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND.

## Voice bank (cf_voice_bank.bin, cf_voice_clips.bin, cf_voice_clips.js; 2.7.7)


The 1.2.4 Banjo / organic engine uses a packed sample bank (`cf_voice_bank.bin`, format `cf-voice-bank/1`, 22.05 kHz mu-law) plus an appended Banjo clip bank (`cf_voice_clips.bin`).
Every source below is **public domain** or **CC0** (no rights reserved). Nothing under a share-alike, attribution-required, or non-commercial licence is included.
The 1.1.0 grain prefix is unchanged and is built by `wip_organic/bank_src/build_bank.py`. Banjo `vb_*` clips are built by `wip_organic/bank_src/curate_banjo_v4.py` without modifying that prefix.

## Public domain — LibriVox *Short Poetry Collection 001*

Used for 1.1.0 consonant grains, inhales, and micro-prosody tables, and in 1.2.3/1.2.4 for **voiced vowel nuclei** (long voiced “hm / uh / mm” style segments, not consonants) that give Banjo speech a warm human body.

Archive: https://archive.org/details/short_poetry_001_librivox  
LibriVox policy: https://librivox.org/pages/public-domain/  
Licence URL on the item: https://creativecommons.org/licenses/publicdomain/

| File | Reader | Poem |
|---|---|---|
| `kublai_khan_coleridge_py_64kb` | Peter Yearsley | *Kubla Khan* (Coleridge) |
| `for_annie_poe_ac_64kb` | Annie Coleman | *For Annie* (Poe) |
| `good_news_from_ghent_browning_ks_64kb` | Kristin Selcuk | *How They Brought the Good News from Ghent to Aix* (Browning) |

## CC0 — OpenGameArt (already in the 1.1.0 prefix)

Used by the organic 1.1.0 path. Not used as Banjo everyday speech clips. Supergeek laughter is also sliced into Banjo laugh clips (see below).

| Pack | Author | URL | Use |
|---|---|---|---|
| 80 CC0 Creature SFX | rubberduck | https://opengameart.org/content/80-cc0-creature-sfx | growl, rumble, squeak layers (organic) |
| 80 CC0 Creature SFX 2 | rubberduck | https://opengameart.org/content/80-cc0-creture-sfx-2 | growl, rumble layers (organic) |
| 16 Monster Growls | StarNinjas | https://opengameart.org/content/16-monster-growl-and-roar-sounds | growl layers (organic) |
| Do you remember laughter? | Supergeek | https://opengameart.org/content/do-you-remember-laughter | laugh grains (organic) and Banjo recorded laugh phrases (cough-like Supergeek slices dropped in 1.2.4) |
| Maniacal Laughter Pack 1 | Nocturnal_Vanguard | https://opengameart.org/content/maniacal-laughter-pack-1 | cackle grains for the organic path only (not Banjo 1.2.3 laughs) |

## CC0 — OpenGameArt (Banjo clips)

| Pack | Author | URL | Licence | Use |
|---|---|---|---|---|
| huh | TinyWorlds | https://opengameart.org/content/huh | CC0 | relaxed high “huh?” in Banjo voice sets |

## CC0 — Freesound (Banjo conversational clips, laughs, and 1.2.4 barks)

Each item was checked on its Freesound page as Creative Commons 0. High-quality previews were archived under `wip_organic/bank_src/dl_banjo/friendly_v3/` (Freesound originals require a logged-in download).

| Sound | Author | URL | Licence | Use |
|---|---|---|---|---|
| Hm Voice pack (Hm, Okay, Question, Talking, Thinking; ids 742400–742404) | NoisyRedFox | https://freesound.org/people/NoisyRedFox/packs/41303/ | CC0 | wordless NPC “hm” / mumble (and pre-pitched low variants for orc-like body) |
| hmmmm (165011) | DAN2008 | https://freesound.org/people/DAN2008/sounds/165011/ | CC0 | thinking “hmm” (gated; included if it passed the voicing/length check) |
| dialogue_mumble_huh (554017) | dodrio | https://freesound.org/people/dodrio/sounds/554017/ | CC0 | short mumble / huh |
| Huh 2 (812297) | Sadiquecat | https://freesound.org/people/Sadiquecat/sounds/812297/ | CC0 | male “huh” |
| Female laugh (151223) | OwlStorm (Ashe Kirk / Owlish Media) | https://freesound.org/people/OwlStorm/sounds/151223/ | CC0 | female laugh / giggle slices |
| Girl Giggle (652991) | IENBA | https://freesound.org/people/IENBA/sounds/652991/ | CC0 | light female giggle (pixie / mouse / villager) |
| female giggles - laughter (855464) | mvVoiceActing | https://freesound.org/people/mvVoiceActing/sounds/855464/ | CC0 | female giggle slices |
| laughter_female (852284) | ReallyInterestingPictureCo | https://freesound.org/people/ReallyInterestingPictureCo/sounds/852284/ | CC0 | female laugh phrases |


| Yawn 1 (151240) and Yawn 2 (151239) | OwlStorm (Ashe Kirk / Owlish Media) | https://freesound.org/people/OwlStorm/sounds/151240/ | CC0 | Banjo yawn barks |
| Yawn (670040) | DeVern | https://freesound.org/people/DeVern/sounds/670040/ | CC0 | Banjo yawn barks |
| yawn (494691) | Illud | https://freesound.org/people/Illud/sounds/494691/ | CC0 | Banjo yawn barks |
| Gasp (800972) | Sadiquecat | https://freesound.org/people/Sadiquecat/sounds/800972/ | CC0 | Banjo gasp barks |
| Euphoric Cheer (346898) | mutantoide | https://freesound.org/people/mutantoide/sounds/346898/ | CC0 | Banjo cheer barks |
| Woo Hoo (341488) | Rocotilos | https://freesound.org/people/Rocotilos/sounds/341488/ | CC0 | Banjo cheer barks |
| Sigh_5_Male_Deep (318090) | Drkvixn91 | https://freesound.org/people/Drkvixn91/sounds/318090/ | CC0 | Banjo sigh (downloaded; may be unused after cap) |
| male_sigh_ML_1 (732803) | MLaudio | https://freesound.org/people/MLaudio/sounds/732803/ | CC0 | Banjo sigh (downloaded; may be unused after cap) |
| Sigh 2, male (336540) | giddster | https://freesound.org/people/giddster/sounds/336540/ | CC0 | Banjo sigh (downloaded; may be unused after cap) |
| Male annoyance impatience sigh (818593) | gtrempe | https://freesound.org/people/gtrempe/sounds/818593/ | CC0 | Banjo sigh (downloaded; may be unused after cap) |
| DeepSigh (759590) | killerplanet | https://freesound.org/people/killerplanet/sounds/759590/ | CC0 | Banjo sigh (downloaded; may be unused after cap) |
| sigh.wav (275055) | Ashtalon | https://freesound.org/people/Ashtalon/sounds/275055/ | CC0 | Banjo sigh barks |
| Human_Male_Sigh.wav (389461) | lzmraul | https://freesound.org/people/lzmraul/sounds/389461/ | CC0 | Banjo sigh (downloaded; may be unused after cap) |
| Feminine Sighing.wav (595761) | danielle.k.tiflin1201 | https://freesound.org/people/danielle.k.tiflin1201/sounds/595761/ | CC0 | Banjo sigh barks |
| Sigh - man - voice - breath in nose - breath out mouth (569568) | ValentinPetiteau | https://freesound.org/people/ValentinPetiteau/sounds/569568/ | CC0 | Banjo sigh barks |
| Long Sigh 1.wav (615223) | EverydayEldritch | https://freesound.org/people/EverydayEldritch/sounds/615223/ | CC0 | Banjo sigh barks |
| drunk_hic (547371) | mango777 | https://freesound.org/people/mango777/sounds/547371/ | CC0 | Banjo hiccup barks |
| Cartoon Hiccup (508900) | NicknameLarry | https://freesound.org/people/NicknameLarry/sounds/508900/ | CC0 | Banjo hiccup barks |

Core-bank LibriVox **inhale** grains from the unchanged 1.1.0 prefix are also reused as additional Banjo gasp takes.

## Dropped from Banjo voice sets (not packed in `cf_voice_clips.bin`)

- All 1.2.0 hurt/pain/effort/yell/battlecry/monster-roar packs (HaelDB, AuraVoice hurt and exasperated yell, thebardofblasphemy death/pain, fvcalderan battlecries, Ogrebane roars) — still unused.
- Self-made Rosenberg/formant conversational clips from 1.2.2 — removed because they sounded clicky, mechanical, and “computer noisy,” especially when pitched up.
- Maniacal laughter and group giggling — not used as Banjo laughs (too crowd-like or unhinged for charming NPC laughs).
- Cough-like Supergeek laugh slices (single-burst, weakly periodic) — dropped in 1.2.4 because giggles were reading as coughs.
- shorzie “Male Yawn” (Freesound 407700) — **CC-BY-NC**, not included.
- Ch0cchi “FEMALE GIGGLE.wav” (Freesound 15288) — **CC-BY**, not included.
- Kenney voiceover pack — spoken English lines, skipped so words would not leak.
- Espeak “Dialog vocal samples” — electronic TTS, skipped.
- Sadiquecat “Flirty – Hum humm” — skipped (flirty register, given earlier moan-like feedback).
- Ghostly Humming (AuraVoice) — skipped (too eerie for everyday speech).

## Engine code

`cf_voice.js` 1.0.0 (classic formant synth) and `cf_voice_organic.js` 1.2.4 (Banjo default with Classic syllable timing and real-clip slices, plus organic 1.1.0 and synth 1.0.0 modes) are original Character Forge / Voice Forge work for Trailbound.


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

### CF-authored (177)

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
- assets/clips/creator_poses.json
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

### Public domain (LibriVox) + CC0-1.0 (3)

- cf_voice_bank.bin
- cf_voice_clips.bin
- cf_voice_clips.js
