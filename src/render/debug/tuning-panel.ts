/**
 * Reusable dev tuning panel (settings-panel standard).
 *
 * - Sticky table of contents; click jumps to a section and highlights it.
 * - Filter box for setting names.
 * - Every row has a pin. Pinned rows sit in a Pinned section at the top and
 *   stay live there. Unpin from either place.
 * - Values and pins persist in localStorage under a versioned key. Old saves
 *   are migrated: unknown keys are dropped and numbers are clamped.
 * - Section reset and global reset. Resets keep pins.
 * - Keys typed in the panel do not reach the game.
 *
 * No game imports. Copy this file between projects as is.
 */

export type TuningValue = number | boolean | string;

export type TuningRow =
  | {
      id: string;
      label: string;
      kind: 'range';
      min: number;
      max: number;
      step: number;
      value: number;
      format?: (v: number) => string;
      hint?: string;
    }
  | { id: string; label: string; kind: 'toggle'; value: boolean; hint?: string }
  | {
      id: string;
      label: string;
      kind: 'select';
      choices: ReadonlyArray<readonly [string, string]>;
      value: string;
      hint?: string;
    }
  /** Display only. `read` is polled while the panel is open. */
  | { id: string; label: string; kind: 'readout'; read: () => string; hint?: string };

export interface TuningSection {
  id: string;
  title: string;
  rows: TuningRow[];
}

export interface TuningPanelOptions {
  /** localStorage key. Bump the version suffix when the schema changes. */
  storageKey: string;
  /** Older keys to migrate values and pins from, newest first. */
  legacyKeys?: string[];
  title: string;
  sections: TuningSection[];
  onChange: (id: string, value: TuningValue, all: Readonly<Record<string, TuningValue>>) => void;
  /** Keyboard toggle, `KeyboardEvent.code`. */
  hotkey?: string;
  startOpen?: boolean;
}

export interface TuningPanel {
  values(): Readonly<Record<string, TuningValue>>;
  get(id: string): TuningValue | undefined;
  set(id: string, value: TuningValue): void;
  open(on?: boolean): void;
  isOpen(): boolean;
  pinned(): readonly string[];
  /** The root element, for tests and screenshots. */
  root: HTMLElement;
  dispose(): void;
}

interface Stored {
  v: 1;
  values: Record<string, TuningValue>;
  pins: string[];
}

const CSS = `
.tbtp{position:fixed;top:56px;right:12px;width:320px;max-height:calc(100vh - 110px);display:flex;flex-direction:column;
 background:rgba(24,18,14,.94);color:#f3e6cf;font:12px/1.35 Sen,system-ui,sans-serif;border:1px solid #8a6a44;border-radius:8px;
 z-index:9999;box-shadow:0 6px 24px rgba(0,0,0,.45)}
.tbtp[hidden]{display:none}
.tbtp header{display:flex;align-items:center;gap:6px;padding:8px 10px;border-bottom:1px solid #5a4630}
.tbtp header b{flex:1;font:700 13px Poppins,system-ui,sans-serif}
.tbtp button{background:#3a2c1f;color:#f3e6cf;border:1px solid #8a6a44;border-radius:4px;padding:2px 7px;font:inherit;cursor:pointer}
.tbtp button:hover{background:#4c3a28}
.tbtp .tbtp-filter{margin:6px 10px;padding:4px 6px;background:#120d0a;color:#f3e6cf;border:1px solid #5a4630;border-radius:4px;font:inherit}
.tbtp nav{position:sticky;top:0;display:flex;flex-wrap:wrap;gap:4px;padding:0 10px 6px;border-bottom:1px solid #5a4630}
.tbtp nav a{color:#d9c29a;text-decoration:none;padding:1px 6px;border-radius:10px;border:1px solid transparent;cursor:pointer}
.tbtp nav a.on{border-color:#e0b25a;color:#ffe2a8}
.tbtp .tbtp-body{overflow:auto;padding:4px 10px 10px;flex:1}
.tbtp section h4{display:flex;align-items:center;margin:10px 0 4px;font:700 12px Poppins,system-ui,sans-serif;color:#ffe2a8}
.tbtp section h4 span{flex:1}
.tbtp .row{display:grid;grid-template-columns:18px 1fr auto;align-items:center;gap:6px;padding:3px 0}
.tbtp .row label{display:flex;flex-direction:column;gap:2px}
.tbtp .row input[type=range]{width:100%}
.tbtp .row .val{min-width:42px;text-align:right;font-variant-numeric:tabular-nums;color:#ffe2a8}
.tbtp .row select{background:#120d0a;color:#f3e6cf;border:1px solid #5a4630;border-radius:4px;font:inherit}
.tbtp .pin{background:none;border:none;padding:0;cursor:pointer;opacity:.45;font-size:13px}
.tbtp .pin.on{opacity:1}
.tbtp .hint{color:#b9a483;font-size:11px}
.tbtp .empty{color:#8f7c60;font-style:italic;padding:2px 0}
`;

export function createTuningPanel(options: TuningPanelOptions): TuningPanel {
  const rows = new Map<string, { row: TuningRow; section: TuningSection }>();
  for (const section of options.sections)
    for (const row of section.rows) rows.set(row.id, { row, section });
  const defaults: Record<string, TuningValue> = {};
  for (const [id, { row }] of rows) if (row.kind !== 'readout') defaults[id] = row.value;

  const stored = load(options, rows);
  const values: Record<string, TuningValue> = { ...defaults, ...stored.values };
  let pins: string[] = stored.pins.filter((id) => rows.has(id));

  const doc = document;
  if (!doc.getElementById('tbtp-style')) {
    const style = doc.createElement('style');
    style.id = 'tbtp-style';
    style.textContent = CSS;
    doc.head.appendChild(style);
  }
  const root = doc.createElement('div');
  root.className = 'tbtp';
  root.hidden = !options.startOpen;
  const stop = (event: Event) => event.stopPropagation();
  for (const type of ['keydown', 'keyup', 'keypress', 'wheel', 'pointerdown', 'mousedown'])
    root.addEventListener(type, stop);

  const header = doc.createElement('header');
  const title = doc.createElement('b');
  title.textContent = options.title;
  const resetAll = button('Reset all', () => {
    for (const id of Object.keys(defaults)) setValue(id, defaults[id]!, false);
    save();
    render();
  });
  const close = button('×', () => open(false));
  header.append(title, resetAll, close);

  const filter = doc.createElement('input');
  filter.className = 'tbtp-filter';
  filter.placeholder = 'Filter settings…';
  filter.addEventListener('input', () => render());

  const nav = doc.createElement('nav');
  const body = doc.createElement('div');
  body.className = 'tbtp-body';
  root.append(header, filter, nav, body);
  doc.body.appendChild(root);

  const readouts: Array<{ el: HTMLElement; read: () => string }> = [];
  const updaters = new Map<string, Array<() => void>>();
  const addUpdater = (id: string, fn: () => void) => {
    const list = updaters.get(id) ?? [];
    list.push(fn);
    updaters.set(id, list);
  };
  const sectionEls = new Map<string, HTMLElement>();
  let activeSection = 'pinned';

  function button(text: string, fn: () => void): HTMLButtonElement {
    const b = doc.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.addEventListener('click', fn);
    return b;
  }

  function setValue(id: string, value: TuningValue, persist = true): void {
    const entry = rows.get(id);
    if (!entry || entry.row.kind === 'readout') return;
    const next = coerce(entry.row, value);
    if (next === undefined) return;
    values[id] = next;
    if (persist) save();
    options.onChange(id, next, values);
  }

  function save(): void {
    try {
      const data: Stored = { v: 1, values: {}, pins };
      for (const id of Object.keys(values))
        if (values[id] !== defaults[id]) data.values[id] = values[id]!;
      localStorage.setItem(options.storageKey, JSON.stringify(data));
    } catch {
      // Private mode or quota: the panel still works for this page.
    }
  }

  function togglePin(id: string): void {
    pins = pins.includes(id) ? pins.filter((p) => p !== id) : [...pins, id];
    save();
    render();
  }

  function rowEl(row: TuningRow): HTMLElement {
    const wrap = doc.createElement('div');
    wrap.className = 'row';
    const pin = doc.createElement('button');
    pin.type = 'button';
    pin.className = pins.includes(row.id) ? 'pin on' : 'pin';
    pin.title = pins.includes(row.id) ? 'Unpin' : 'Pin to top';
    pin.textContent = '📌';
    pin.addEventListener('click', () => togglePin(row.id));
    const label = doc.createElement('label');
    const name = doc.createElement('span');
    name.textContent = row.label;
    label.appendChild(name);
    const val = doc.createElement('span');
    val.className = 'val';
    if (row.kind === 'range') {
      const input = doc.createElement('input');
      input.type = 'range';
      input.min = String(row.min);
      input.max = String(row.max);
      input.step = String(row.step);
      input.value = String(values[row.id]);
      input.setAttribute('aria-label', row.label);
      const show = () => {
        const v = Number(values[row.id]);
        val.textContent = row.format ? row.format(v) : String(v);
      };
      input.addEventListener('input', () => {
        setValue(row.id, Number(input.value));
        show();
        syncTwins(row.id);
      });
      label.appendChild(input);
      show();
      addUpdater(row.id, () => {
        input.value = String(values[row.id]);
        show();
      });
    } else if (row.kind === 'toggle') {
      const input = doc.createElement('input');
      input.type = 'checkbox';
      input.checked = values[row.id] === true;
      input.setAttribute('aria-label', row.label);
      input.addEventListener('change', () => {
        setValue(row.id, input.checked);
        syncTwins(row.id);
      });
      addUpdater(row.id, () => {
        input.checked = values[row.id] === true;
      });
      val.appendChild(input);
    } else if (row.kind === 'select') {
      const select = doc.createElement('select');
      select.setAttribute('aria-label', row.label);
      for (const [v, text] of row.choices) {
        const opt = doc.createElement('option');
        opt.value = v;
        opt.textContent = text;
        select.appendChild(opt);
      }
      select.value = String(values[row.id]);
      select.addEventListener('change', () => {
        setValue(row.id, select.value);
        syncTwins(row.id);
      });
      addUpdater(row.id, () => {
        select.value = String(values[row.id]);
      });
      val.appendChild(select);
    } else {
      val.textContent = row.read();
      readouts.push({ el: val, read: row.read });
    }
    if (row.hint) {
      const hint = doc.createElement('span');
      hint.className = 'hint';
      hint.textContent = row.hint;
      label.appendChild(hint);
    }
    wrap.dataset.row = row.id;
    wrap.append(pin, label, val);
    return wrap;
  }

  /** A pinned row is drawn twice; keep the other copy in step. */
  function syncTwins(id: string): void {
    for (const fn of updaters.get(id) ?? []) fn();
  }

  function sectionEl(
    id: string,
    titleText: string,
    list: TuningRow[],
    reset?: () => void,
  ): HTMLElement {
    const sec = doc.createElement('section');
    sec.dataset.section = id;
    const h = doc.createElement('h4');
    const span = doc.createElement('span');
    span.textContent = titleText;
    h.appendChild(span);
    if (reset) h.appendChild(button('Reset', reset));
    sec.appendChild(h);
    if (!list.length) {
      const empty = doc.createElement('div');
      empty.className = 'empty';
      empty.textContent = id === 'pinned' ? 'Pin a setting to keep it here.' : 'No matches.';
      sec.appendChild(empty);
    }
    for (const row of list) sec.appendChild(rowEl(row));
    sectionEls.set(id, sec);
    return sec;
  }

  function render(): void {
    const keepScroll = body.scrollTop;
    readouts.length = 0;
    updaters.clear();
    sectionEls.clear();
    body.textContent = '';
    nav.textContent = '';
    const q = filter.value.trim().toLowerCase();
    const match = (row: TuningRow) => !q || row.label.toLowerCase().includes(q);
    const pinnedRows = pins
      .map((id) => rows.get(id)?.row)
      .filter((r): r is TuningRow => !!r && match(r));
    const toc: Array<[string, string]> = [['pinned', 'Pinned']];
    body.appendChild(sectionEl('pinned', 'Pinned', pinnedRows));
    for (const section of options.sections) {
      const list = section.rows.filter(match);
      if (q && !list.length) continue;
      toc.push([section.id, section.title]);
      body.appendChild(
        sectionEl(section.id, section.title, list, () => {
          for (const row of section.rows)
            if (row.kind !== 'readout') setValue(row.id, defaults[row.id]!, false);
          save();
          render();
        }),
      );
    }
    for (const [id, text] of toc) {
      const a = doc.createElement('a');
      a.textContent = text;
      a.className = id === activeSection ? 'on' : '';
      a.addEventListener('click', () => {
        activeSection = id;
        const el = sectionEls.get(id);
        if (el) body.scrollTop = el.offsetTop - body.offsetTop;
        markNav();
      });
      a.dataset.toc = id;
      nav.appendChild(a);
    }
    body.scrollTop = keepScroll;
  }

  function markNav(): void {
    for (const a of Array.from(nav.querySelectorAll('a'))) {
      a.className = (a as HTMLElement).dataset.toc === activeSection ? 'on' : '';
    }
  }

  body.addEventListener('scroll', () => {
    let best = 'pinned';
    for (const [id, el] of sectionEls)
      if (el.offsetTop - body.offsetTop <= body.scrollTop + 8) best = id;
    if (best !== activeSection) {
      activeSection = best;
      markNav();
    }
  });

  const poll = window.setInterval(() => {
    if (root.hidden) return;
    for (const r of readouts) r.el.textContent = r.read();
  }, 500);

  const onKey = (event: KeyboardEvent) => {
    if (!options.hotkey || event.code !== options.hotkey) return;
    const t = event.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
    open(root.hidden);
  };
  window.addEventListener('keydown', onKey);

  function open(on = true): void {
    root.hidden = !on;
    if (on) render();
  }

  render();
  return {
    values: () => values,
    get: (id) => values[id],
    set: (id, value) => {
      setValue(id, value);
      render();
    },
    open,
    isOpen: () => !root.hidden,
    pinned: () => pins.slice(),
    root,
    dispose() {
      window.clearInterval(poll);
      window.removeEventListener('keydown', onKey);
      root.remove();
    },
  };
}

function coerce(row: TuningRow, value: TuningValue): TuningValue | undefined {
  if (row.kind === 'range') {
    const n = Number(value);
    if (!Number.isFinite(n)) return undefined;
    const stepped = Math.round((n - row.min) / row.step) * row.step + row.min;
    return Math.min(row.max, Math.max(row.min, Number(stepped.toFixed(6))));
  }
  if (row.kind === 'toggle') return value === true || value === 'true';
  if (row.kind === 'select') {
    const v = String(value);
    return row.choices.some((c) => c[0] === v) ? v : undefined;
  }
  return undefined;
}

function load(
  options: TuningPanelOptions,
  rows: Map<string, { row: TuningRow; section: TuningSection }>,
): { values: Record<string, TuningValue>; pins: string[] } {
  const keys = [options.storageKey, ...(options.legacyKeys ?? [])];
  for (const key of keys) {
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(key);
    } catch {
      raw = null;
    }
    if (!raw) continue;
    try {
      const data = JSON.parse(raw) as Partial<Stored>;
      const values: Record<string, TuningValue> = {};
      for (const [id, v] of Object.entries(data.values ?? {})) {
        const entry = rows.get(id);
        if (!entry) continue;
        const next = coerce(entry.row, v);
        if (next !== undefined) values[id] = next;
      }
      const pins = Array.isArray(data.pins) ? data.pins.filter((p) => typeof p === 'string') : [];
      return { values, pins };
    } catch {
      continue;
    }
  }
  return { values: {}, pins: [] };
}
