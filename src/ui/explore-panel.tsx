/**
 * Dev "Explore here" UI: the location browser's button and notes list, and
 * the bar and note box over the 3D area while exploring. World Gen only, so
 * demo builds (which stub World Gen out) never ship it.
 */
import './explore-panel.css';
import { useEffect, useRef, useState } from 'preact/hooks';
import { notesToJson, notesToMarkdown, type ExploreNote } from '../core/world/explore-notes';
import {
  clearExploreNotes,
  deleteExploreNote,
  exploreCommands,
  exploreNoteFlash,
  exploreNoteOpen,
  exploreNotes,
  exploreNotesOpen,
  explorePrompt,
  exploreView,
} from './explore-state';

const CONTROLS =
  'WASD walk · Shift jog/sprint · Space jump · F use · Q/E orbit · Z/X pitch · V zoom · C overhead';

/** "Explore here" for the picked location, with its baking / error state. */
export function ExploreButton(props: { id: string; name: string }) {
  const view = exploreView.value;
  const mine = view && view.locationId === props.id ? view : null;
  const busy = mine?.state === 'loading' || mine?.state === 'booting';
  return (
    <div class="ex-go">
      <button
        type="button"
        class="action ex-go-btn"
        disabled={busy}
        title="Walk this place on foot as a default character (dev). Double-click a row does the same."
        onClick={() => exploreCommands.explore(props.id)}
      >
        {busy ? `Raising ${props.name}…` : 'Explore here'}
      </button>
      {mine?.state === 'error' ? <span class="ex-error">{mine.message}</span> : null}
    </div>
  );
}

function download(name: string, text: string, type: string): void {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function when(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      });
}

function NoteRow(props: { n: ExploreNote }) {
  const n = props.n;
  return (
    <li class="ex-note" data-note={n.id}>
      {n.thumb ? <img class="ex-thumb" src={n.thumb} alt="" width={96} height={54} /> : null}
      <div class="ex-note-body">
        <div class="ex-note-head">
          <strong>{n.locationName || n.locationId}</strong>
          <small>
            {when(n.at)} · seed {n.worldSeed}
            {n.tile ? ` · tile ${n.tile.x.toFixed(1)}, ${n.tile.y.toFixed(1)}` : ''}
          </small>
        </div>
        <p>{n.text}</p>
      </div>
      <button
        type="button"
        class="ex-del"
        aria-label="Delete note"
        title="Delete note"
        onClick={() => deleteExploreNote(n.id)}
      >
        ×
      </button>
    </li>
  );
}

/** Notes taken while exploring: list, delete, export (copy or download). */
export function ExploreNotes(props: { locationId: string | null }) {
  const all = exploreNotes.value;
  const open = exploreNotesOpen.value;
  const [onlyHere, setOnlyHere] = useState(false);
  const [msg, setMsg] = useState('');
  const shown = (
    onlyHere && props.locationId ? all.filter((n) => n.locationId === props.locationId) : all
  )
    .slice()
    .reverse();
  const say = (text: string) => {
    setMsg(text);
    setTimeout(() => setMsg(''), 1800);
  };
  const stamp = new Date().toISOString().slice(0, 10);
  return (
    <section class="ex-notes" aria-label="Explore notes">
      <h4>
        <button
          type="button"
          class="ex-notes-toggle"
          aria-expanded={open}
          onClick={() => (exploreNotesOpen.value = !open)}
        >
          {open ? '▾' : '▸'} Explore notes <span class="lb-count">{all.length}</span>
        </button>
      </h4>
      {open ? (
        <>
          <div class="ex-notes-tools">
            <label class="wg-check">
              <input
                type="checkbox"
                checked={onlyHere}
                disabled={!props.locationId}
                onChange={(e) => setOnlyHere(e.currentTarget.checked)}
              />
              This place only
            </label>
            <button
              type="button"
              class="action secondary"
              disabled={!all.length}
              onClick={() =>
                void copy(notesToMarkdown(all)).then((ok) =>
                  say(ok ? 'Markdown copied' : 'Copy failed'),
                )
              }
            >
              Copy MD
            </button>
            <button
              type="button"
              class="action secondary"
              disabled={!all.length}
              onClick={() =>
                void copy(notesToJson(all)).then((ok) => say(ok ? 'JSON copied' : 'Copy failed'))
              }
            >
              Copy JSON
            </button>
            <button
              type="button"
              class="action secondary"
              disabled={!all.length}
              onClick={() =>
                download(`explore-notes-${stamp}.md`, notesToMarkdown(all), 'text/markdown')
              }
            >
              .md
            </button>
            <button
              type="button"
              class="action secondary"
              disabled={!all.length}
              onClick={() =>
                download(`explore-notes-${stamp}.json`, notesToJson(all, true), 'application/json')
              }
            >
              .json
            </button>
            <button
              type="button"
              class="action secondary"
              disabled={!all.length}
              onClick={() => {
                if (globalThis.confirm?.(`Delete all ${all.length} explore notes?`) ?? true) {
                  clearExploreNotes();
                }
              }}
            >
              Clear
            </button>
          </div>
          {msg ? <p class="note">{msg}</p> : null}
          {shown.length ? (
            <ul class="ex-note-list">
              {shown.map((n) => (
                <NoteRow key={n.id} n={n} />
              ))}
            </ul>
          ) : (
            <p class="note">
              No notes yet. Explore a place and press N to write one. Notes stay in this browser
              (localStorage), never in a save.
            </p>
          )}
        </>
      ) : null}
    </section>
  );
}

function NoteBox() {
  const [text, setText] = useState('');
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  const save = () => exploreCommands.saveNote(text);
  return (
    <form
      class="ex-notebox"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <label for="ex-note-text">Note on {exploreView.value?.name ?? 'this place'}</label>
      <textarea
        id="ex-note-text"
        ref={ref}
        rows={4}
        value={text}
        placeholder="What looks off, or what you'd like here…"
        onInput={(e) => setText(e.currentTarget.value)}
        onKeyDown={(e) => {
          // Keep typing out of the game's keys.
          e.stopPropagation();
          if (e.key === 'Escape') {
            e.preventDefault();
            exploreCommands.cancelNote();
          } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            save();
          }
        }}
        onKeyUp={(e) => e.stopPropagation()}
      />
      <div class="ex-notebox-tools">
        <small>Saved with the place, seed, your position and a thumbnail. Ctrl+Enter saves.</small>
        <button type="button" class="action secondary" onClick={() => exploreCommands.cancelNote()}>
          Cancel
        </button>
        <button type="submit" class="action" disabled={!text.trim()}>
          Save note
        </button>
      </div>
    </form>
  );
}

/** Over the 3D area while exploring. */
export function ExploreOverlay() {
  const view = exploreView.value;
  if (!view) return null;
  const live = view.state === 'live';
  const here = exploreNotes.value.filter((n) => n.locationId === view.locationId).length;
  return (
    <div class="ex-overlay" data-state={view.state}>
      <div class="ex-bar">
        <span class="wg-tag">dev</span>
        <span class="ex-title">
          {live ? 'Exploring' : 'Raising'} <strong>{view.name}</strong>
          {view.cls ? <small> {view.cls}</small> : null}
          {live ? null : '…'}
        </span>
        <button
          type="button"
          class="action secondary"
          disabled={!live}
          onClick={() => exploreCommands.openNote()}
          title="Write a feedback note here (N)"
        >
          Note (N){here ? ` · ${here}` : ''}
        </button>
        <button
          type="button"
          class="action"
          onClick={() => exploreCommands.back()}
          title="Back to the location browser (Esc)"
        >
          Back to browser (Esc)
        </button>
      </div>
      {live && explorePrompt.value ? <div class="ex-prompt">{explorePrompt.value}</div> : null}
      {exploreNoteFlash.value ? <div class="ex-flash">{exploreNoteFlash.value}</div> : null}
      {live ? <div class="ex-help">{CONTROLS}</div> : null}
      {exploreNoteOpen.value ? <NoteBox /> : null}
    </div>
  );
}
