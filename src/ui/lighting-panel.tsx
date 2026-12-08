/**
 * Dev-only Lighting panel: every lighting knob in one place, live on the 3D view.
 * Spec: docs/lighting-panel.md. Demo builds alias this file to `lighting-panel-stub.tsx`.
 * Open with F8, the Lighting tab on the right edge, `?lighting` in the URL,
 * or Settings > Dev > Lighting panel.
 */
import { signal } from '@preact/signals';
import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import {
  DEFAULT_AREA_LOOK,
  LOOK_FIELDS,
  type AreaLook,
  type LookField,
} from '../core/state/area-look';
import { DebugPanel, type DebugRow, type DebugSection } from './debug-panel/debug-panel';
import { loadPersisted, savePersisted } from './debug-panel/persist';
import { commands, settings } from './state';
import './lighting-panel.css';

const LIGHTING_KEY = 'tb-lighting';
const OPEN_KEY = `${LIGHTING_KEY}:open:v1`;

export const lightingOpen = signal<boolean>(
  loadPersisted(OPEN_KEY, (saved) => saved === true) ||
    /[?&]lighting\b/.test(globalThis.location?.search ?? ''),
);

type LookKey = keyof AreaLook;

const BODY_KEYS: LookKey[] = [
  'bodyFront',
  'bodyLift',
  'bodyTurn',
  'bodyEdge',
  'bodyPat',
  'bodyHue',
];
const SUN_KEYS: LookKey[] = [
  'sunIntensity',
  'sunHour',
  'sunWarmth',
  'hemi',
  'shadows',
  'shadowSoft',
];
const WORLD_KEYS: LookKey[] = [
  'shadeSteps',
  'shadeCool',
  'litDither',
  'litPat',
  'litEdge',
  'litStrength',
  'shHue',
];
const EXPERIMENT_KEYS: LookKey[] = ['litMode', 'litSoft', 'litAmt', 'litBand'];
const ALL_KEYS: LookKey[] = [...BODY_KEYS, ...SUN_KEYS, ...WORLD_KEYS, ...EXPERIMENT_KEYS];

/** Plain-words help under each row, so the panel explains itself. */
const HINTS: Partial<Record<LookKey, string>> = {
  bodyFront: '0 is today. About 0.5 leaves shadow as accents at the edges and folds.',
  bodyLift: 'Moves shadow under the chin, arms and hat brims.',
  bodyTurn: 'Which side of the body is lit.',
  bodyEdge: '0 gives flat colour bands with hard edges.',
  bodyHue: 'How far body shadows lean blue.',
  hemi: 'Sky fill on ground and buildings. Higher lifts the shadow side.',
  shadows: 'Cast shadows on ground and buildings.',
  shadeSteps: 'Number of light bands on ground and buildings.',
  litDither: 'Off gives flat bands on ground and buildings.',
};

/** Starting points. Alex tunes from here; the values he likes get promoted later. */
const PRESETS: { id: string; label: string; patch: Partial<AreaLook> }[] = [
  { id: 'shipped', label: 'Shipped', patch: {} },
  { id: 'accent', label: 'Accent shadows', patch: { bodyFront: 0.55, bodyLift: 0.15, hemi: 0.75 } },
  {
    id: 'flat',
    label: 'Flat accents',
    patch: { bodyFront: 0.55, bodyLift: 0.15, hemi: 0.75, bodyEdge: 0, litDither: false },
  },
];

function fieldFor(key: LookKey): LookField | undefined {
  return LOOK_FIELDS.find((field) => field.key === key);
}

function defaultsFor(keys: LookKey[]): Partial<AreaLook> {
  const out: Record<string, unknown> = {};
  for (const key of keys) out[key] = DEFAULT_AREA_LOOK[key];
  return out as Partial<AreaLook>;
}

function changeLook(patch: Partial<AreaLook>): void {
  commands.changeSettings({ look: { ...settings.value.look, ...patch } });
}

function trim(value: number): string {
  if (Math.abs(value - Math.round(value)) < 1e-6) return String(Math.round(value));
  return String(Math.round(value * 1000) / 1000);
}

function Control(props: { field: LookField; look: AreaLook }) {
  const { field, look } = props;
  const raw = look[field.key];
  const set = (value: unknown) => changeLook({ [field.key]: value } as Partial<AreaLook>);
  if (field.kind === 'bool') {
    return (
      <input
        type="checkbox"
        checked={raw === true}
        aria-label={field.label}
        onChange={(e) => set((e.currentTarget as HTMLInputElement).checked)}
      />
    );
  }
  if (field.kind === 'choice') {
    return (
      <select
        aria-label={field.label}
        value={String(raw)}
        onChange={(e) => set(Number((e.currentTarget as HTMLSelectElement).value))}
      >
        {field.choices.map(([value, text]) => (
          <option key={value} value={String(value)}>
            {text}
          </option>
        ))}
      </select>
    );
  }
  if (field.kind === 'color') return <span class="dbg-mono">{String(raw)}</span>;
  const value = typeof raw === 'number' ? raw : field.fallback;
  const changed = Math.abs(value - field.fallback) > 1e-6;
  return (
    <>
      <input
        type="range"
        min={field.min}
        max={field.max}
        step={field.step}
        value={value}
        aria-label={field.label}
        onInput={(e) => set(Number((e.currentTarget as HTMLInputElement).value))}
      />
      <span class={changed ? 'dbg-mono lit-changed' : 'dbg-mono'}>{trim(value)}</span>
    </>
  );
}

function fieldRows(prefix: string, keys: LookKey[], look: AreaLook): DebugRow[] {
  const rows: DebugRow[] = [];
  for (const key of keys) {
    const field = fieldFor(key);
    if (!field) continue;
    const hint = HINTS[key];
    rows.push({
      id: `${prefix}.${key}`,
      label: field.label,
      keywords: `${key} ${hint ?? ''}`,
      render: () => (
        <span class="lit-control">
          <span class="lit-input">
            <Control field={field} look={look} />
          </span>
          {hint ? <span class="dbg-dim lit-hint">{hint}</span> : null}
        </span>
      ),
    });
  }
  return rows;
}

function lightingValues(look: AreaLook): string {
  const out: Record<string, unknown> = {};
  for (const key of ALL_KEYS) out[key] = look[key];
  return JSON.stringify(out, null, 2);
}

function changedCount(look: AreaLook): number {
  return ALL_KEYS.filter((key) => look[key] !== DEFAULT_AREA_LOOK[key]).length;
}

function buildSections(look: AreaLook, copied: string, onCopy: () => void): DebugSection[] {
  const startRows: DebugRow[] = [
    {
      id: 'start.preset',
      label: 'Start from',
      keywords: 'preset shipped accent flat',
      render: () => (
        <span class="lit-presets">
          {PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              class="dbg-btn"
              onClick={() => changeLook({ ...defaultsFor(ALL_KEYS), ...preset.patch })}
            >
              {preset.label}
            </button>
          ))}
        </span>
      ),
    },
    {
      id: 'start.copy',
      label: 'Copy values',
      keywords: 'clipboard json share',
      render: () => (
        <span class="lit-presets">
          <button type="button" class="dbg-btn" onClick={onCopy}>
            Copy lighting values
          </button>
          {copied ? <span class="dbg-dim">{copied}</span> : null}
        </span>
      ),
    },
  ];
  return [
    {
      id: 'start',
      title: 'Start from',
      note: 'Pick a starting point, then tune. Shipped is today’s look. Copy values when you like one and paste it in the thread.',
      rows: startRows,
    },
    {
      id: 'body',
      title: 'Body light',
      note: 'Characters. Body bands are fixed in Character Forge, so the light direction decides how much of the body is in shadow.',
      rows: fieldRows('body', BODY_KEYS, look),
      onReset: () => changeLook(defaultsFor(BODY_KEYS)),
    },
    {
      id: 'sun',
      title: 'Sun and fill',
      rows: fieldRows('sun', SUN_KEYS, look),
      onReset: () => changeLook(defaultsFor(SUN_KEYS)),
    },
    {
      id: 'world',
      title: 'World bands and dither',
      note: 'Ground and buildings.',
      rows: fieldRows('world', WORLD_KEYS, look),
      onReset: () => changeLook(defaultsFor(WORLD_KEYS)),
    },
    {
      id: 'exp',
      title: 'Dither experiments',
      note: 'The dither smoothing modes from the earlier experiment. Baseline is today.',
      rows: fieldRows('exp', EXPERIMENT_KEYS, look),
      onReset: () => changeLook(defaultsFor(EXPERIMENT_KEYS)),
    },
  ];
}

export function LightingPanel() {
  const [copied, setCopied] = useState('');
  const look = settings.value.look;
  const onCopy = () => {
    const text = lightingValues(settings.value.look);
    const done = (message: string) => {
      setCopied(message);
      setTimeout(() => setCopied(''), 2500);
    };
    const clip = globalThis.navigator?.clipboard;
    if (clip) {
      clip.writeText(text).then(
        () => done('Copied'),
        () => {
          console.info('[lighting]', text);
          done('Clipboard blocked; values are in the console');
        },
      );
    } else {
      console.info('[lighting]', text);
      done('Values are in the console');
    }
  };
  const changed = changedCount(look);
  return (
    <div class="lighting-dbg">
      <DebugPanel
        storageKey={LIGHTING_KEY}
        title="Lighting"
        badge={
          <span class={changed ? 'dbg-badge warn' : 'dbg-badge'}>
            {changed ? `${changed} changed` : 'shipped'}
          </span>
        }
        sections={buildSections(look, copied, onCopy)}
        onClose={() => (lightingOpen.value = false)}
        onResetAll={() => changeLook(defaultsFor(ALL_KEYS))}
      />
    </div>
  );
}

function LightingRoot() {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.code !== 'F8') return;
      event.preventDefault();
      lightingOpen.value = !lightingOpen.value;
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => savePersisted(OPEN_KEY, lightingOpen.value), [lightingOpen.value]);
  if (lightingOpen.value) return <LightingPanel />;
  return (
    <button
      type="button"
      class="lighting-tab"
      title="Lighting panel (F8)"
      onClick={() => (lightingOpen.value = true)}
    >
      Lighting
    </button>
  );
}

/** Dev wiring from `main.tsx`. */
export function mountLightingPanel(host: HTMLElement): void {
  const el = document.createElement('div');
  el.id = 'lighting-panel';
  host.append(el);
  render(<LightingRoot />, el);
}

/** Settings > Dev button. */
export function openLightingPanel(): void {
  lightingOpen.value = true;
}
