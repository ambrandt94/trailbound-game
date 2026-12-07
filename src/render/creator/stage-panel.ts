/**
 * Dev-only creator stage panel (F7). Settings-panel standard via the shared
 * tuning panel: table of contents, filter, pins, persistence, resets.
 */
import { createTuningPanel, type TuningPanel, type TuningValue } from '../debug/tuning-panel';
import type { AvatarPreview, PreviewFraming } from '../characters/preview';
import { DEFAULT_FRAMING } from '../characters/preview';
import { DEFAULT_STAGE_TUNING, type StageTuning } from './creator-stage';

const KEY = 'tb.devpanel.creator-stage.v1';

export function mountCreatorStagePanel(preview: AvatarPreview): TuningPanel | null {
  if (!IS_DEV || typeof document === 'undefined') return null;
  const t = DEFAULT_STAGE_TUNING;
  const f = DEFAULT_FRAMING;
  const apply = (all: Readonly<Record<string, TuningValue>>) => {
    const tuning: StageTuning = {
      exposure: Number(all.exposure ?? t.exposure),
      fill: Number(all.fill ?? t.fill),
      dither: Number(all.dither ?? t.dither),
      hue: Number(all.hue ?? t.hue),
      grain: Number(all.grain ?? t.grain),
      grade: all.grade !== false,
      gradeAmount: Number(all.gradeAmount ?? t.gradeAmount),
      rim: Number(all.rim ?? t.rim),
      rimWidth: Number(all.rimWidth ?? t.rimWidth),
      calmFlicker: all.calmFlicker === true,
      forgeEdge: Number(all.forgeEdge ?? t.forgeEdge),
      poseAmount: Number(all.poseAmount ?? t.poseAmount),
      poseBlend: Number(all.poseBlend ?? t.poseBlend),
      forcePlaceholder: all.forcePlaceholder === true,
      mirror: all.mirror !== false,
    };
    const framing: PreviewFraming = {
      fov: Number(all.fov ?? f.fov),
      lift: Number(all.lift ?? f.lift),
      distance: Number(all.distance ?? f.distance),
    };
    preview.tuning = tuning;
    preview.framing = framing;
  };
  const panel = createTuningPanel({
    storageKey: KEY,
    title: 'Creator stage (F7)',
    hotkey: 'F7',
    sections: [
      {
        id: 'light',
        title: 'Set lighting',
        rows: [
          {
            id: 'exposure',
            label: 'Exposure ×',
            kind: 'range',
            min: 0.4,
            max: 1.8,
            step: 0.02,
            value: t.exposure,
            hint: 'Scales the scene rig exposure.',
          },
          {
            id: 'fill',
            label: 'Fill ×',
            kind: 'range',
            min: 0,
            max: 2,
            step: 0.05,
            value: t.fill,
            hint: 'D: raise to about 1.3 on dark displays (README).',
          },
          {
            id: 'dither',
            label: 'Band dither ×',
            kind: 'range',
            min: 0,
            max: 3,
            step: 0.05,
            value: t.dither,
            hint: '0 = hard band edges. 1 = the scene table (0.05 to 0.07).',
          },
          {
            id: 'hue',
            label: 'Shadow hue shift (deg, -1 = scene)',
            kind: 'range',
            min: -1,
            max: 30,
            step: 1,
            value: t.hue,
          },
          {
            id: 'grain',
            label: 'Texel grain',
            kind: 'range',
            min: 0,
            max: 0.2,
            step: 0.01,
            value: t.grain,
          },
          {
            id: 'mirror',
            label: 'Live mirror (B)',
            kind: 'toggle',
            value: t.mirror,
            hint: 'Planar reflection into a 128x256 point-filtered target; off shows the flat card.',
          },
          {
            id: 'calmFlicker',
            label: 'Calm flicker (A)',
            kind: 'toggle',
            value: t.calmFlicker,
            hint: 'Accessibility: steady campfire key.',
          },
        ],
      },
      {
        id: 'body',
        title: 'Character light',
        rows: [
          {
            id: 'forgeEdge',
            label: 'Forge dither edge ×',
            kind: 'range',
            min: 0,
            max: 3,
            step: 0.05,
            value: t.forgeEdge,
            hint: 'Character Forge band-edge zone, × the scene width.',
          },
          { id: 'grade', label: 'Scene grade on body', kind: 'toggle', value: t.grade },
          {
            id: 'gradeAmount',
            label: 'Grade amount',
            kind: 'range',
            min: 0,
            max: 2,
            step: 0.05,
            value: t.gradeAmount,
          },
          {
            id: 'rim',
            label: 'Rim ×',
            kind: 'range',
            min: 0,
            max: 3,
            step: 0.05,
            value: t.rim,
            hint: '0 = RIM GLOW off (judge silhouettes).',
          },
          {
            id: 'rimWidth',
            label: 'Rim cut (higher = thinner)',
            kind: 'range',
            min: 0.5,
            max: 0.95,
            step: 0.01,
            value: t.rimWidth,
          },
        ],
      },
      {
        id: 'pose',
        title: 'Pose',
        rows: [
          {
            id: 'poseBlend',
            label: 'Blend seconds',
            kind: 'range',
            min: 0.05,
            max: 1.5,
            step: 0.05,
            value: t.poseBlend,
          },
          {
            id: 'poseAmount',
            label: 'Placeholder bend ×',
            kind: 'range',
            min: 0,
            max: 1.5,
            step: 0.05,
            value: t.poseAmount,
          },
          {
            id: 'forcePlaceholder',
            label: 'Force placeholder poses',
            kind: 'toggle',
            value: t.forcePlaceholder,
          },
          { id: 'poseMode', label: 'Pose source', kind: 'readout', read: () => preview.poseMode() },
          {
            id: 'poseClips',
            label: 'CF clips present',
            kind: 'readout',
            read: () =>
              Object.entries(preview.poseClips())
                .map(([name, ok]) => `${name.replace('P_Creator_', '')} ${ok ? 'yes' : 'no'}`)
                .join(' · '),
          },
        ],
      },
      {
        id: 'camera',
        title: 'Framing',
        rows: [
          { id: 'fov', label: 'FOV', kind: 'range', min: 20, max: 50, step: 1, value: f.fov },
          {
            id: 'lift',
            label: 'Lift above strip',
            kind: 'range',
            min: 0,
            max: 0.25,
            step: 0.005,
            value: f.lift,
          },
          {
            id: 'distance',
            label: 'Full-body distance ×',
            kind: 'range',
            min: 0.6,
            max: 1.6,
            step: 0.02,
            value: f.distance,
          },
        ],
      },
    ],
    onChange: (_id, _value, all) => apply(all),
  });
  apply(panel.values());
  return panel;
}
