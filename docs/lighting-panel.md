# Lighting panel (spec)

Status: **Proposal**. Alex asked for this on Dec 8 2026 ("an obvious panel area where I can see, mess with, and change these settings to find out what I like", and "shadows seem to cover a lot of the body, whereas I want them to mostly be used to accent"). Everything below except that ask is a proposal.

## Goal

One floating panel, in dev builds, that holds every lighting knob, changes the 3D view live, and lets Alex copy the values he likes. The shipped look does not change until a value is picked here and then promoted to a default in a later PR.

## Why shadows cover the body today

Character Forge lights bodies in four flat bands from N·L against one light direction: shadow below 0, lowlight 0 to 0.30, base 0.30 to 0.80, highlight above 0.80. Those cut points live in the vendored runtime, so the game cannot move them. With the light where it is, every face turned away from it (about half the body) is in the shadow band and most of the rest is lowlight.

What the game _can_ move is the light direction. Swinging it toward the camera puts the faces you see into the base and highlight bands, so shadow only survives at the silhouette, under the chin and arms, and in folds. That is the accent look.

## Parameters

New look fields (saved with the rest of the look in `tb-settings`). Defaults equal today's look.

| Key         | Label               | Range       | Default | What it does                                                                                                             |
| ----------- | ------------------- | ----------- | ------- | ------------------------------------------------------------------------------------------------------------------------ |
| `bodyFront` | Body toward camera  | 0 to 1      | 0       | Blends the body light toward the viewer. 0 is today. Around 0.5 shadows become accents. 1 is almost flat with dark rims. |
| `bodyLift`  | Light from above    | 0 to 1      | 0       | Blends the body light toward straight down. Pushes shadow under the chin, arms and hat brims.                            |
| `bodyTurn`  | Light turn °        | -180 to 180 | 0       | Swings the body light around the up axis, so you can pick which side is lit.                                             |
| `bodyEdge`  | Body dither width   | 0 to 0.2    | 0.06    | Width of the dither ramp at each band edge. 0 is flat colour bands with hard edges.                                      |
| `bodyPat`   | Body dither pattern | 4×4 or 2×2  | 4×4     | Bayer pattern on bodies.                                                                                                 |
| `bodyHue`   | Body shadow hue °   | 0 to 40     | 20      | How far shadow tones shift toward blue.                                                                                  |

Existing fields the panel also shows (unchanged): sun intensity, sun angle, sun warmth, hemisphere fill, shadow coolness, shade steps, cast shadows and softness, world dither on/off, pattern, edge width, strength, shadow hue, and the dev dither smoothing modes (`litMode`, `litSoft`, `litAmt`, `litBand`).

Not adjustable from the game: the band cut points and the shadow band darkness on bodies (fixed in Character Forge). If the light direction is not enough, the next step is a Character Forge request for a `cuts` option; that belongs to the Character Forge work, not this panel.

## Presets

A "Start from" row sets a group of values at once. Alex tunes from there.

- **Shipped**: every default above. Today's look.
- **Accent shadows** (proposal): `bodyFront` 0.55, `bodyLift` 0.15, `hemi` 0.75.
- **Flat accents** (proposal, follows the flat-bands art rule): Accent shadows plus `bodyEdge` 0 and world dither off.

## Panel

- Opens with **F8**, with the "Lighting" tab on the right edge of the screen (dev builds), or from Settings > Dev > Lighting panel.
- Built on the shared dev panel (`src/ui/debug-panel`): sections with their own reset, filter box, pins, Reset all.
- Sections: Start from, Body light, Sun and fill, World bands and dither, Dither experiments.
- **Copy values** puts the lighting fields on the clipboard as JSON, to paste into a thread when Alex likes a look.
- Demo builds alias the panel to a stub, like the music debug panel. The body light fields still apply there, so promoting a value later is one default change.

## Later, not in this slice

- Promote the values Alex picks to defaults (one small PR).
- Tie the body light to the game's time of day instead of the fixed Trailbound sun.
