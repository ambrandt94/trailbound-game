/**
 * Dev-only music debug panel: what is playing, why, and the knobs to swap
 * sources, force a context, test loop seams, and balance the buses.
 * Demo builds alias this file to `music-debug-stub.tsx`.
 * Open with F9 (or `?music-debug` in the URL, or Settings > Dev > Music debug).
 */
import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import {
  CROSSFADE_MAX,
  CROSSFADE_MIN,
  DEFAULT_MUSIC_DEBUG_SETTINGS,
  MUSIC_THEMES,
  NO_FORCE,
  THEME_LABELS,
  type MusicDebugView,
  type MusicTheme,
} from '../core/music/debug-view';
import {
  DEFAULT_SOURCE_ORDER,
  MUSIC_SOURCE_MODES,
  type MusicSourceKind,
  type MusicSourceMode,
} from '../core/music/manifest';
import { DEFAULT_MIX, DUCK_DB_MIN, MIX_BUSES, gainToDb, type MixBus } from '../core/music/mix';
import { DebugPanel, type DebugRow, type DebugSection } from './debug-panel/debug-panel';
import {
  bindMusicDebug,
  MUSIC_DEBUG_KEY,
  musicDebugActions,
  musicDebugOpen,
  musicDebugSettings,
  musicForce,
  patchMusicSettings,
  type MusicDebugActions,
} from './music-debug-state';

const SOURCE_LABEL: Record<MusicSourceMode, string> = {
  auto: 'Auto',
  suno: 'Suno',
  sketch: 'Sketch',
  prototype: 'Prototype',
};

const ORDERS: MusicSourceKind[][] = [
  ['suno', 'sketch', 'prototype'],
  ['suno', 'prototype', 'sketch'],
  ['sketch', 'suno', 'prototype'],
  ['sketch', 'prototype', 'suno'],
  ['prototype', 'suno', 'sketch'],
  ['prototype', 'sketch', 'suno'],
];

const CONTEXTS = [
  'wilderness',
  'city',
  'town',
  'village',
  'hamlet',
  'grove',
  'camp',
  'shore',
  'ruins',
  'shrine',
  'cave',
  'graves',
  'mansion',
  'homestead',
  'abandoned-camp',
];

const BUS_LABEL: Record<MixBus, string> = {
  music: 'Music',
  ambience: 'Ambience',
  sfx: 'SFX',
  voice: 'Voice',
};

function fmtSec(sec: number | null | undefined): string {
  if (sec === null || sec === undefined || !Number.isFinite(sec)) return '—';
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

function fmtDb(gain: number): string {
  const db = gainToDb(gain);
  return Number.isFinite(db) ? `${db.toFixed(1)} dB` : '−∞ dB';
}

function Select<T extends string>(props: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (value: T) => void;
}) {
  return (
    <select
      aria-label={props.label}
      value={props.value}
      onChange={(e) => props.onChange((e.currentTarget as HTMLSelectElement).value as T)}
    >
      {props.options.map(([value, text]) => (
        <option key={value} value={value}>
          {text}
        </option>
      ))}
    </select>
  );
}

function Btn(props: { label: string; on?: boolean; title?: string; onClick: () => void }) {
  return (
    <button
      type="button"
      class={props.on ? 'dbg-btn on' : 'dbg-btn'}
      title={props.title}
      onClick={props.onClick}
    >
      {props.label}
    </button>
  );
}

function row(
  id: string,
  label: string,
  render: () => preact.ComponentChildren,
  keywords = '',
): DebugRow {
  return { id, label, render, keywords };
}

function buildSections(v: MusicDebugView | null, act: MusicDebugActions | null): DebugSection[] {
  const s = musicDebugSettings.value;
  const force = musicForce.value;
  const now = v?.now ?? null;
  const setForce = (patch: Partial<typeof force>) => {
    musicForce.value = { ...musicForce.value, ...patch };
  };

  const nowRows: DebugRow[] = [
    row('now.track', 'Track', () =>
      now ? (
        <span>
          <span class="dbg-mono">{now.id}</span> {now.title}
          {now.codexTrackId !== now.id ? (
            <span class="dbg-dim"> · Codex {now.codexTrackId}</span>
          ) : null}
        </span>
      ) : (
        <span class="dbg-dim">nothing playing</span>
      ),
    ),
    row('now.theme', 'Theme', () => <span>{now?.theme ?? '—'}</span>),
    row('now.source', 'Source', () =>
      now ? (
        <span>
          <span class={now.fallback ? 'dbg-badge warn' : 'dbg-badge ok'}>
            {now.source ?? 'legacy'}
          </span>
          {now.fallback ? (
            <span class="dbg-dim"> asked for {now.wanted}, not available</span>
          ) : null}
          <span class="dbg-dim"> {now.gapless ? '· gapless buffer' : '· streamed'}</span>
        </span>
      ) : (
        '—'
      ),
    ),
    row('now.key', 'Key · BPM', () =>
      now ? (
        <span>
          {now.key} · {now.meter} · {now.tempoLabel}
        </span>
      ) : (
        '—'
      ),
    ),
    row(
      'now.position',
      'Loop position',
      () =>
        now ? (
          <span class="dbg-mono">
            {now.position
              ? `${now.position.inLoop ? 'loop' : 'intro'} bar ${now.position.bar}${
                  now.position.inLoop ? `/${now.position.bars}` : ''
                } beat ${
                  /\/8$/.test(now.meter) && now.beatsPerBar % 3 === 0 && now.beatsPerBar > 3
                    ? `${Math.ceil(now.position.beat / 3)} (8th ${now.position.beat})`
                    : now.position.beat
                }`
              : 'bar ? (no BPM)'}{' '}
            · {fmtSec(now.positionSec)} · seam in {fmtSec(now.position?.toSeamSec)}
          </span>
        ) : (
          '—'
        ),
      'bars beats',
    ),
    row('now.loop', 'Loop points', () =>
      now ? (
        <span class="dbg-mono">
          {fmtSec(now.loop.startSec)} → {fmtSec(now.loop.endSec)}
        </span>
      ) : (
        '—'
      ),
    ),
    row(
      'now.transport',
      'Transport',
      () => (
        <>
          <Btn label="Restart" onClick={() => act?.restart()} />
          <Btn label="Skip" title="Next best track" onClick={() => act?.skip()} />
          <Btn
            label="Seam −4 s"
            title="Jump to 4 s before the loop end"
            onClick={() => act?.seam(4)}
          />
        </>
      ),
      'restart skip seam loop',
    ),
    row(
      'now.pin',
      'Play track',
      () => (
        <Select
          label="Play track"
          value={force.track ?? ''}
          options={[
            ['', 'Director picks'] as const,
            ...(v?.tracks ?? []).map((t) => [t.id, `${t.id} · ${t.title}`] as const),
          ]}
          onChange={(id) => setForce({ track: id === '' ? null : id })}
        />
      ),
      'pin force track',
    ),
  ];

  const st = v?.state;
  const stateRows: DebugRow[] = [
    row('state.name', 'State', () => (
      <span>
        <span class="dbg-badge">{st?.name ?? 'loading'}</span>
        <span class="dbg-dim"> last change: {st?.lastReason ?? '—'}</span>
        {v && !v.unlocked ? (
          <span class="dbg-dim"> (click or press a key to unlock audio)</span>
        ) : null}
      </span>
    )),
    row('state.pending', 'Pending', () =>
      st?.pending ? (
        <span>
          → <span class="dbg-mono">{st.pending.next ?? '?'}</span> after hold{' '}
          {st.pending.heldSec.toFixed(1)} / {st.pending.needSec.toFixed(1)} s
        </span>
      ) : (
        <span class="dbg-dim">none</span>
      ),
    ),
    row('state.crossfade', 'Crossfade', () =>
      st?.crossfade ? (
        <>
          <span class="dbg-mono">
            {st.crossfade.from ?? '∅'} → {st.crossfade.to}
          </span>
          <span class="dbg-bar">
            <span style={{ width: `${Math.round(st.crossfade.progress * 100)}%` }} />
          </span>
          <span>{Math.round(st.crossfade.progress * 100)}%</span>
        </>
      ) : (
        <span class="dbg-dim">settled</span>
      ),
    ),
    row(
      'state.crossfadeSec',
      'Crossfade time',
      () => (
        <>
          <input
            type="range"
            min={CROSSFADE_MIN}
            max={CROSSFADE_MAX}
            step={0.25}
            value={s.crossfadeSec}
            aria-label="Crossfade time"
            onInput={(e) =>
              patchMusicSettings({
                crossfadeSec: Number((e.currentTarget as HTMLInputElement).value),
              })
            }
          />
          <span class="dbg-mono">{s.crossfadeSec.toFixed(2)} s</span>
        </>
      ),
      'fade',
    ),
    row('state.candidates', 'Candidates', () => (
      <span class="dbg-mono">
        {(v?.candidates ?? []).map((c) => `${c.id} ${c.score}`).join(' · ') || '—'}
      </span>
    )),
  ];

  const d = v?.drivers;
  const yesNo = (b: boolean | undefined) => (b ? 'yes' : 'no');
  const notSim = <span class="dbg-dim">not simulated yet</span>;
  const driverRows: DebugRow[] = [
    row('drv.theme', 'Core theme', () => (
      <span>
        {d?.theme ?? '—'} <span class="dbg-dim">({d?.sceneClass ?? '—'})</span>
      </span>
    )),
    row(
      'drv.biome',
      'Biome',
      () =>
        d?.biome ? (
          <span>
            {d.biome.name} <span class="dbg-dim">#{d.biome.id}</span>
            {d.biome.instruments ? <span class="dbg-dim"> · {d.biome.instruments}</span> : null}
          </span>
        ) : (
          <span class="dbg-dim">none (not in open country)</span>
        ),
      'palette instruments',
    ),
    row('drv.context', 'Context', () => <span>{d?.context ?? '—'}</span>, 'place poi town'),
    row('drv.district', 'City district', () => (d?.district ? <span>{d.district}</span> : notSim)),
    row(
      'drv.time',
      'Time of day',
      () => (d?.timeOfDay ? <span>{d.timeOfDay}</span> : notSim),
      'overlay',
    ),
    row(
      'drv.weather',
      'Weather',
      () => (d?.weather ? <span>{d.weather}</span> : notSim),
      'overlay',
    ),
    row('drv.danger', 'Danger', () => (d?.danger ? <span>{d.danger}</span> : notSim), 'overlay'),
    row('drv.camp', 'Camp · chore', () => (
      <span>
        camp {yesNo(d?.camp)} · chore {d?.chore ?? 'none'} · indoors {yesNo(d?.indoors)}
      </span>
    )),
    row('drv.forced', 'Forced', () =>
      d && d.forced.length > 0 ? (
        <span class="dbg-badge warn">{d.forced.join(', ')}</span>
      ) : (
        <span class="dbg-dim">nothing, all automatic</span>
      ),
    ),
  ];

  const forceRows: DebugRow[] = [
    row('force.theme', 'Force theme', () => (
      <Select
        label="Force theme"
        value={force.theme ?? ''}
        options={[
          ['', 'Automatic'] as const,
          ...MUSIC_THEMES.map((t) => [t, THEME_LABELS[t]] as const),
        ]}
        onChange={(t) => setForce({ theme: t === '' ? null : (t as MusicTheme) })}
      />
    )),
    row('force.biome', 'Force biome', () => (
      <Select
        label="Force biome"
        value={force.biome === null ? '' : String(force.biome)}
        options={[
          ['', 'Automatic'] as const,
          ...(v?.biomePalettes ?? []).map((b) => [String(b.id), `${b.id} · ${b.name}`] as const),
        ]}
        onChange={(b) => setForce({ biome: b === '' ? null : Number(b) })}
      />
    )),
    row('force.context', 'Force context', () => (
      <Select
        label="Force context"
        value={force.context ?? ''}
        options={[['', 'Automatic'] as const, ...CONTEXTS.map((c) => [c, c] as const)]}
        onChange={(c) => setForce({ context: c === '' ? null : c })}
      />
    )),
    row('force.release', 'Release', () => (
      <Btn label="Release all forces" onClick={() => (musicForce.value = { ...NO_FORCE })} />
    )),
  ];

  const sourceRows: DebugRow[] = [
    row(
      'src.mode',
      'Global source',
      () => (
        <>
          {MUSIC_SOURCE_MODES.map((m) => (
            <Btn
              key={m}
              label={SOURCE_LABEL[m]}
              on={s.sourceMode === m}
              onClick={() => patchMusicSettings({ sourceMode: m })}
            />
          ))}
        </>
      ),
      'sketch suno prototype auto',
    ),
    row(
      'src.order',
      'Auto order',
      () => (
        <Select
          label="Auto fallback order"
          value={s.sourceOrder.join('>')}
          options={ORDERS.map(
            (o) => [o.join('>'), o.map((k) => SOURCE_LABEL[k]).join(' → ')] as const,
          )}
          onChange={(o) => patchMusicSettings({ sourceOrder: o.split('>') as MusicSourceKind[] })}
        />
      ),
      'fallback',
    ),
    ...(v?.variantGroups ?? []).map((g) =>
      row(
        `src.take.${g.codexTrackId}`,
        `Take ${g.codexTrackId}`,
        () => (
          <Select
            label={`Take for ${g.codexTrackId}`}
            value={s.variants[g.codexTrackId] ?? 'auto'}
            options={[
              ['auto', 'Auto (rotate all)'] as const,
              ...g.ids.map((id) => {
                const t = v?.tracks.find((x) => x.id === id);
                return [id, `${id} · ${t?.title ?? ''}`] as const;
              }),
            ]}
            onChange={(id) => {
              const variants = { ...s.variants };
              if (id === 'auto') delete variants[g.codexTrackId];
              else variants[g.codexTrackId] = id;
              patchMusicSettings({ variants });
            }}
          />
        ),
        'variant candidate menu title',
      ),
    ),
  ];

  const trackRows: DebugRow[] = (v?.tracks ?? []).map((t) =>
    row(
      `trk.${t.id}`,
      t.id,
      () => (
        <>
          <Select
            label={`Source for ${t.id}`}
            value={t.override}
            options={MUSIC_SOURCE_MODES.map(
              (m) =>
                [
                  m,
                  m === 'auto'
                    ? 'Global'
                    : `${SOURCE_LABEL[m]}${t.sources.includes(m as MusicSourceKind) ? '' : ' (missing)'}`,
                ] as const,
            )}
            onChange={(m) => {
              const trackOverrides = { ...s.trackOverrides };
              if (m === 'auto') delete trackOverrides[t.id];
              else trackOverrides[t.id] = m;
              patchMusicSettings({ trackOverrides });
            }}
          />
          <span class={t.fallback ? 'dbg-badge warn' : 'dbg-badge'}>{t.resolved ?? 'no file'}</span>
          <span class="dbg-dim">
            {t.sources.join(', ') || 'no sources'}
            {t.excluded ? ' · other take picked' : ''}
          </span>
        </>
      ),
      `${t.title} ${t.theme} ${t.codexTrackId}`,
    ),
  );

  const mix = v?.mix;
  const busRows: DebugRow[] = MIX_BUSES.map((bus) =>
    row(
      `mix.${bus}`,
      `${BUS_LABEL[bus]} bus`,
      () => {
        const b = s.mix.buses[bus];
        const setBus = (patch: Partial<typeof b>) =>
          patchMusicSettings({
            mix: { ...s.mix, buses: { ...s.mix.buses, [bus]: { ...b, ...patch } } },
          });
        return (
          <>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={b.level}
              aria-label={`${BUS_LABEL[bus]} level`}
              onInput={(e) =>
                setBus({ level: Number((e.currentTarget as HTMLInputElement).value) })
              }
            />
            <Btn label="M" title="Mute" on={b.mute} onClick={() => setBus({ mute: !b.mute })} />
            <Btn label="S" title="Solo" on={b.solo} onClick={() => setBus({ solo: !b.solo })} />
            <span class="dbg-mono">{fmtDb(mix?.buses[bus].gain ?? b.level)}</span>
            {mix && !mix.buses[bus].routed ? <span class="dbg-dim">nothing routed yet</span> : null}
          </>
        );
      },
      'level mute solo',
    ),
  );
  const duckRows: DebugRow[] = [
    row(
      'mix.duck',
      'Ducking',
      () => (
        <>
          <label>
            <input
              type="checkbox"
              checked={s.mix.ducking.enabled}
              onChange={(e) =>
                patchMusicSettings({
                  mix: {
                    ...s.mix,
                    ducking: {
                      ...s.mix.ducking,
                      enabled: (e.currentTarget as HTMLInputElement).checked,
                    },
                  },
                })
              }
            />{' '}
            duck music during chores
          </label>
          <span class={mix?.duck.active ? 'dbg-badge warn' : 'dbg-badge'}>
            {mix?.duck.active ? `ducking ${mix.duck.appliedDb.toFixed(1)} dB` : 'not ducking'}
          </span>
        </>
      ),
      'duck chore',
    ),
    row(
      'mix.duckDb',
      'Duck amount',
      () => (
        <>
          <input
            type="range"
            min={DUCK_DB_MIN}
            max={0}
            step={0.5}
            value={s.mix.ducking.db}
            aria-label="Duck amount (dB)"
            onInput={(e) =>
              patchMusicSettings({
                mix: {
                  ...s.mix,
                  ducking: {
                    ...s.mix.ducking,
                    db: Number((e.currentTarget as HTMLInputElement).value),
                  },
                },
              })
            }
          />
          <span class="dbg-mono">{s.mix.ducking.db.toFixed(1)} dB</span>
        </>
      ),
      'duck db',
    ),
  ];

  const problemRows: DebugRow[] = [
    row('data.manifest', 'Manifest', () => <span class="dbg-mono">{v?.manifestPath ?? '—'}</span>),
    row('data.problems', 'Problems', () =>
      v && v.problems.length > 0 ? (
        <span class="dbg-mono">{v.problems.join(' · ')}</span>
      ) : (
        <span class="dbg-dim">none</span>
      ),
    ),
  ];

  return [
    { id: 'now', title: 'Now playing', rows: nowRows },
    {
      id: 'state',
      title: 'State',
      rows: stateRows,
      onReset: () =>
        patchMusicSettings({ crossfadeSec: DEFAULT_MUSIC_DEBUG_SETTINGS.crossfadeSec }),
    },
    { id: 'drivers', title: 'Drivers', rows: driverRows },
    {
      id: 'force',
      title: 'Force',
      rows: forceRows,
      note: 'Forces last until you release them or reload.',
      onReset: () => (musicForce.value = { ...NO_FORCE }),
    },
    {
      id: 'sources',
      title: 'Sources',
      rows: sourceRows,
      note: 'Auto plays the first available source in the order shown; a missing source falls back down it.',
      onReset: () =>
        patchMusicSettings({
          sourceMode: 'auto',
          sourceOrder: [...DEFAULT_SOURCE_ORDER],
          variants: {},
        }),
    },
    {
      id: 'tracks',
      title: 'Per track',
      rows: trackRows,
      onReset: () => patchMusicSettings({ trackOverrides: {} }),
    },
    {
      id: 'mix',
      title: 'Mix',
      rows: [...busRows, ...duckRows],
      onReset: () => patchMusicSettings({ mix: DEFAULT_MIX }),
    },
    { id: 'data', title: 'Data', rows: problemRows },
  ];
}

export function MusicDebugPanel() {
  const [view, setView] = useState<MusicDebugView | null>(null);
  useEffect(() => {
    const poll = () => setView(musicDebugActions()?.view() ?? null);
    poll();
    const timer = setInterval(poll, 250);
    return () => clearInterval(timer);
  }, []);
  // Read the signals so edits re-render at once.
  void musicDebugSettings.value;
  void musicForce.value;
  const sections = buildSections(view, musicDebugActions());
  const forced = (view?.drivers.forced.length ?? 0) > 0;
  return (
    <DebugPanel
      storageKey={MUSIC_DEBUG_KEY}
      title="Music debug"
      badge={
        <span class={forced ? 'dbg-badge warn' : 'dbg-badge'}>
          {view?.state.name ?? 'loading'}
          {forced ? ' · forced' : ''}
        </span>
      }
      sections={sections}
      onClose={() => (musicDebugOpen.value = false)}
      onResetAll={() => {
        musicDebugSettings.value = JSON.parse(
          JSON.stringify(DEFAULT_MUSIC_DEBUG_SETTINGS),
        ) as typeof DEFAULT_MUSIC_DEBUG_SETTINGS;
        musicForce.value = { ...NO_FORCE };
      }}
    />
  );
}

function MusicDebugRoot() {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.code !== 'F9') return;
      event.preventDefault();
      musicDebugOpen.value = !musicDebugOpen.value;
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return musicDebugOpen.value ? <MusicDebugPanel /> : null;
}

/** Dev wiring from `main.tsx`: bind the conductor and mount the panel host. */
export function mountMusicDebug(actions: MusicDebugActions, host: HTMLElement): void {
  bindMusicDebug(actions);
  const el = document.createElement('div');
  el.id = 'music-debug';
  host.append(el);
  render(<MusicDebugRoot />, el);
}

/** Settings > Dev button. */
export function openMusicDebug(): void {
  musicDebugOpen.value = true;
}
