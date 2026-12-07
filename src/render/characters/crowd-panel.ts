/**
 * Dev-only crowd tuning panel and perf readout. F8 toggles the panel; the
 * readout in the corner opens it too. Values and pins persist (see
 * `render/debug/tuning-panel.ts`).
 */
import { CROWD_AGES, CROWD_CAP_BY_TIER } from '../../core/people/crowd-looks';
import { FORGE_RACES } from '../../core/people/races';
import { createTuningPanel, type TuningPanel, type TuningValue } from '../debug/tuning-panel';
import {
  crowdBodyStats,
  DEFAULT_CROWD_BODY_SETTINGS,
  setCrowdBodySettings,
  type MidMode,
} from './crowd-bodies';

const KEY = 'tb.devpanel.crowd.v1';
const TIERS = ['hamlet', 'village', 'town', 'city', 'capital'] as const;

let panel: TuningPanel | null = null;
let readout: HTMLElement | null = null;
let timer = 0;

interface SessionStats {
  fps?: number;
  colorCalls?: number;
  calls?: number;
  triangles?: number;
}

function sessionStats(): SessionStats | null {
  const tb = (globalThis as { __tb?: { stats?: () => SessionStats } }).__tb;
  try {
    return tb?.stats?.() ?? null;
  } catch {
    return null;
  }
}

function apply(all: Readonly<Record<string, TuningValue>>): void {
  const caps = { ...DEFAULT_CROWD_BODY_SETTINGS.caps };
  for (const tier of TIERS) caps[tier] = Number(all[`cap.${tier}`] ?? caps[tier]);
  setCrowdBodySettings({
    enabled: all.enabled !== false,
    fullCount: Number(all.fullCount ?? DEFAULT_CROWD_BODY_SETTINGS.fullCount),
    fullRadius: Number(all.fullRadius ?? DEFAULT_CROWD_BODY_SETTINGS.fullRadius),
    midMode: String(all.midMode ?? 'impostor') as MidMode,
    shadows: all.shadows === true,
    fullRateRank: Number(all.fullRateRank ?? DEFAULT_CROWD_BODY_SETTINGS.fullRateRank),
    caps,
    forceRace: String(all.forceRace ?? ''),
    forceAge: String(all.forceAge ?? ''),
    allRaces: all.allRaces === true,
    flyerLift: Number(all.flyerLift ?? DEFAULT_CROWD_BODY_SETTINGS.flyerLift),
  });
}

function label(id: string): string {
  return id
    .split('_')
    .map((w) => `${w[0]!.toUpperCase()}${w.slice(1)}`)
    .join(' ');
}

function readoutText(): string {
  const s = sessionStats();
  const c = crowdBodyStats();
  const fps = s?.fps != null ? Math.round(s.fps) : '–';
  const calls = s?.colorCalls ?? s?.calls ?? '–';
  const cf =
    c.enabled && c.forge ? `CF ${c.full} full · ${c.impostor} imp · ${c.peg} peg` : 'CF off (pegs)';
  return `${fps} fps · ${calls} draws · ${cf}${c.queued ? ` · ${c.queued} building` : ''}`;
}

/** Mount once per page. No-op in the demo build. */
export function mountCrowdPanel(): void {
  if (!IS_DEV || panel || typeof document === 'undefined') return;
  const d = DEFAULT_CROWD_BODY_SETTINGS;
  panel = createTuningPanel({
    storageKey: KEY,
    title: 'Crowd (F8)',
    hotkey: 'F8',
    sections: [
      {
        id: 'bodies',
        title: 'Character Forge bodies',
        rows: [
          {
            id: 'enabled',
            label: 'Character Forge crowd',
            kind: 'toggle',
            value: d.enabled,
            hint: 'Off draws every crowd member as a peg.',
          },
          {
            id: 'fullCount',
            label: 'Full bodies (nearest N)',
            kind: 'range',
            min: 0,
            max: 80,
            step: 1,
            value: d.fullCount,
          },
          {
            id: 'fullRadius',
            label: 'Full-body radius',
            kind: 'range',
            min: 8,
            max: 80,
            step: 1,
            value: d.fullRadius,
            format: (v) => `${v} m`,
          },
          {
            id: 'midMode',
            label: 'Mid tier',
            kind: 'select',
            value: d.midMode,
            choices: [
              ['impostor', 'Impostor (baked sprite)'],
              ['peg', 'Peg'],
              ['hidden', 'Hidden'],
            ],
          },
          {
            id: 'fullRateRank',
            label: 'Full-rate animation (nearest N)',
            kind: 'range',
            min: 0,
            max: 80,
            step: 1,
            value: d.fullRateRank,
            hint: 'Full bodies past this rank animate every other frame.',
          },
          { id: 'shadows', label: 'Full-body shadows', kind: 'toggle', value: d.shadows },
        ],
      },
      {
        id: 'people',
        title: 'Who is in the crowd',
        rows: [
          {
            id: 'forceRace',
            label: 'Force race',
            kind: 'select',
            value: d.forceRace,
            choices: [
              ['', 'Settlement mix'],
              ...FORGE_RACES.map((r) => [r, label(r)] as [string, string]),
            ],
            hint: 'Every member becomes this race. Looks stay seeded per person.',
          },
          {
            id: 'forceAge',
            label: 'Force age',
            kind: 'select',
            value: d.forceAge,
            choices: [
              ['', 'Settlement mix'],
              ...CROWD_AGES.map((a) => [a, label(a)] as [string, string]),
            ],
          },
          {
            id: 'allRaces',
            label: 'All-races sampler',
            kind: 'toggle',
            value: d.allRaces,
            hint: 'Member i gets race i mod 17, so all 17 races are on screen. Force race wins.',
          },
          {
            id: 'flyerLift',
            label: 'Flyer hover lift',
            kind: 'range',
            min: 0,
            max: 0.5,
            step: 0.01,
            value: d.flyerLift,
            format: (v) => `${Math.round(v * 100)} cm`,
            hint: 'Extra height for imps and pixies while they hover in place.',
          },
          {
            id: 'r.people',
            label: 'Races shown · kids · elders',
            kind: 'readout',
            read: () => {
              const c = crowdBodyStats();
              return `${c.racesShown}/17 · ${c.children} · ${c.elders}`;
            },
          },
        ],
      },
      {
        id: 'caps',
        title: 'Crowd cap per tier',
        rows: TIERS.map((tier) => ({
          id: `cap.${tier}`,
          label: `${tier[0]!.toUpperCase()}${tier.slice(1)} cap`,
          kind: 'range' as const,
          min: 0,
          max: 400,
          step: 1,
          value: CROWD_CAP_BY_TIER[tier],
        })),
      },
      {
        id: 'perf',
        title: 'Perf',
        rows: [
          { id: 'showReadout', label: 'Corner readout', kind: 'toggle', value: true },
          {
            id: 'r.fps',
            label: 'FPS · draw calls',
            kind: 'readout',
            read: () => {
              const s = sessionStats();
              return s ? `${Math.round(s.fps ?? 0)} · ${s.colorCalls ?? s.calls ?? 0}` : '–';
            },
          },
          {
            id: 'r.tiers',
            label: 'Full · impostor · peg',
            kind: 'readout',
            read: () => {
              const c = crowdBodyStats();
              return `${c.full} · ${c.impostor} · ${c.peg}`;
            },
          },
          {
            id: 'r.builds',
            label: 'Builds (avg / max ms)',
            kind: 'readout',
            read: () => {
              const c = crowdBodyStats();
              return `${c.built} (${c.buildMsAvg} / ${c.buildMsMax})${c.seeded ? `, ${c.seeded} seeded` : ''}${c.queued ? `, ${c.queued} queued` : ''}`;
            },
          },
          {
            id: 'r.cache',
            label: 'Cached bodies · atlas',
            kind: 'readout',
            read: () => {
              const c = crowdBodyStats();
              return `${c.cached} · ${c.atlasUsed}/${c.atlasSlots}`;
            },
          },
          {
            id: 'r.cap',
            label: 'Tier · active cap',
            kind: 'readout',
            read: () => {
              const c = crowdBodyStats();
              return `${c.tier} · ${c.cap}`;
            },
          },
        ],
      },
    ],
    onChange: (id, _value, all) => {
      if (id === 'showReadout') {
        if (readout) readout.hidden = all.showReadout === false;
        return;
      }
      apply(all);
    },
  });
  apply(panel.values());
  readout = document.createElement('div');
  readout.className = 'tb-crowd-readout';
  Object.assign(readout.style, {
    position: 'fixed',
    right: '12px',
    bottom: '12px',
    padding: '3px 8px',
    font: '11px/1.3 Sen, system-ui, sans-serif',
    color: '#f3e6cf',
    background: 'rgba(24,18,14,.8)',
    border: '1px solid #8a6a44',
    borderRadius: '6px',
    zIndex: '9998',
    cursor: 'pointer',
    fontVariantNumeric: 'tabular-nums',
  } satisfies Partial<CSSStyleDeclaration>);
  readout.title = 'Crowd tuning (F8)';
  readout.hidden = panel.get('showReadout') === false;
  readout.addEventListener('click', () => panel?.open(!panel.isOpen()));
  document.body.appendChild(readout);
  timer = window.setInterval(() => {
    if (readout && !readout.hidden) readout.textContent = readoutText();
  }, 500);
}

export function unmountCrowdPanel(): void {
  panel?.dispose();
  panel = null;
  readout?.remove();
  readout = null;
  window.clearInterval(timer);
}
