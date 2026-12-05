/**
 * Reusable dev panel shell, per the settings-panel standard:
 * - sticky table of contents that jumps to a section and highlights the active one,
 * - a filter box for row names,
 * - a pin on every row; pinned rows sit live in a Pinned section at the top,
 * - pins persist (versioned key); each section has a reset, plus a global reset
 *   (resets never clear pins),
 * - typing in the panel never reaches game shortcuts.
 *
 * Self-contained: copy this folder (tsx, css, persist.ts) to reuse it.
 */
import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { loadPersisted, savePersisted } from './persist';
import './debug-panel.css';

export interface DebugRow {
  /** Stable id; pins are saved by it. */
  id: string;
  label: string;
  /** Extra words for the filter. */
  keywords?: string;
  render: () => ComponentChildren;
}

export interface DebugSection {
  id: string;
  title: string;
  rows: DebugRow[];
  /** Reset this section's values to defaults. Omit for read-only sections. */
  onReset?: () => void;
  /** Text under the section title. */
  note?: string;
}

export interface DebugPanelProps {
  /** Storage prefix, e.g. `tb-music-debug`. */
  storageKey: string;
  title: string;
  sections: DebugSection[];
  onClose?: () => void;
  onResetAll?: () => void;
  /** Shown in the header, e.g. a status badge. */
  badge?: ComponentChildren;
}

const PIN_VERSION = 1;

function migratePins(saved: unknown): string[] {
  if (Array.isArray(saved)) return saved.filter((id): id is string => typeof id === 'string');
  if (typeof saved === 'object' && saved !== null && 'pins' in saved) {
    const pins = (saved as { pins: unknown }).pins;
    return Array.isArray(pins) ? pins.filter((id): id is string => typeof id === 'string') : [];
  }
  return [];
}

function stopKeys(event: KeyboardEvent): void {
  // Game and HUD shortcuts listen on window; keep panel typing to the panel.
  // Escape still closes nothing here on purpose, so the game's own Escape stays predictable.
  event.stopPropagation();
}

export function DebugPanel(props: DebugPanelProps) {
  const pinKey = `${props.storageKey}:pins:v${PIN_VERSION}`;
  const [pins, setPins] = useState<string[]>(() => loadPersisted(pinKey, migratePins));
  const [filter, setFilter] = useState('');
  const [active, setActive] = useState<string>('pinned');
  const body = useRef<HTMLDivElement>(null);
  const jumpedAt = useRef(0);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => savePersisted(pinKey, { version: PIN_VERSION, pins }), [pinKey, pins]);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    el.addEventListener('keydown', stopKeys);
    el.addEventListener('keyup', stopKeys);
    return () => {
      el.removeEventListener('keydown', stopKeys);
      el.removeEventListener('keyup', stopKeys);
    };
  }, []);

  const rowsById = useMemo(() => {
    const map = new Map<string, DebugRow>();
    for (const section of props.sections) for (const row of section.rows) map.set(row.id, row);
    return map;
  }, [props.sections]);

  const needle = filter.trim().toLowerCase();
  const matches = (row: DebugRow) =>
    needle === '' || `${row.label} ${row.keywords ?? ''}`.toLowerCase().includes(needle);
  const togglePin = (id: string) =>
    setPins((list) => (list.includes(id) ? list.filter((p) => p !== id) : [...list, id]));

  const onScroll = () => {
    const el = body.current;
    if (!el) return;
    // A TOC jump to a short last section cannot scroll it to the top; keep the clicked one lit.
    if (performance.now() - jumpedAt.current < 400) return;
    const top = el.getBoundingClientRect().top;
    let current = 'pinned';
    for (const section of el.querySelectorAll<HTMLElement>('[data-section]')) {
      if (section.getBoundingClientRect().top - top <= 24)
        current = section.dataset.section ?? current;
    }
    setActive(current);
  };

  const jump = (id: string) => {
    const el = body.current?.querySelector<HTMLElement>(`[data-section="${id}"]`);
    if (!el || !body.current) return;
    jumpedAt.current = performance.now();
    body.current.scrollTop = el.offsetTop - body.current.offsetTop;
    setActive(id);
  };

  const renderRow = (row: DebugRow, where: string) => (
    <div class="dbg-row" key={`${where}-${row.id}`} data-row={row.id}>
      <button
        type="button"
        class={pins.includes(row.id) ? 'dbg-pin on' : 'dbg-pin'}
        title={pins.includes(row.id) ? 'Unpin' : 'Pin to top'}
        aria-label={`${pins.includes(row.id) ? 'Unpin' : 'Pin'} ${row.label}`}
        onClick={() => togglePin(row.id)}
      >
        {pins.includes(row.id) ? '★' : '☆'}
      </button>
      <span class="dbg-label">{row.label}</span>
      <div class="dbg-value">{row.render()}</div>
    </div>
  );

  const pinnedRows = pins.map((id) => rowsById.get(id)).filter((r): r is DebugRow => !!r);

  return (
    <div class="dbg-panel" ref={root} role="dialog" aria-label={props.title}>
      <header class="dbg-head">
        <strong>{props.title}</strong>
        {props.badge}
        <input
          class="dbg-filter"
          type="search"
          placeholder="Filter settings"
          aria-label="Filter settings"
          value={filter}
          onInput={(e) => setFilter((e.currentTarget as HTMLInputElement).value)}
        />
        {props.onResetAll ? (
          <button type="button" class="dbg-btn" onClick={props.onResetAll}>
            Reset all
          </button>
        ) : null}
        {props.onClose ? (
          <button type="button" class="dbg-btn" aria-label="Close" onClick={props.onClose}>
            ✕
          </button>
        ) : null}
      </header>
      <div class="dbg-main">
        <nav class="dbg-toc" aria-label="Sections">
          <button
            type="button"
            class={active === 'pinned' ? 'active' : ''}
            onClick={() => jump('pinned')}
          >
            Pinned ({pinnedRows.length})
          </button>
          {props.sections.map((section) => (
            <button
              type="button"
              key={section.id}
              class={active === section.id ? 'active' : ''}
              onClick={() => jump(section.id)}
            >
              {section.title}
            </button>
          ))}
        </nav>
        <div class="dbg-body" ref={body} onScroll={onScroll}>
          <section class="dbg-section pinned" data-section="pinned">
            <h3>Pinned</h3>
            {pinnedRows.length === 0 ? (
              <p class="dbg-note">Click ☆ on any row to keep it here.</p>
            ) : (
              pinnedRows.filter(matches).map((row) => renderRow(row, 'pin'))
            )}
          </section>
          {props.sections.map((section) => {
            const rows = section.rows.filter(matches);
            if (needle !== '' && rows.length === 0) return null;
            return (
              <section class="dbg-section" data-section={section.id} key={section.id}>
                <h3>
                  {section.title}
                  {section.onReset ? (
                    <button type="button" class="dbg-btn small" onClick={section.onReset}>
                      Reset
                    </button>
                  ) : null}
                </h3>
                {section.note ? <p class="dbg-note">{section.note}</p> : null}
                {rows.map((row) => renderRow(row, section.id))}
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
