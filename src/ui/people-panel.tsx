import { skinText } from './glyphs';
import { HudIcon } from './hud-icons';
import {
  peopleAvailable,
  peopleCommands,
  peopleFocused,
  peopleOpen,
  peopleRows,
  peopleSelected,
} from './people-state';
import './people-panel.css';

/**
 * "Who is here": the travelers, caravans, and hosts the map put in this 3D
 * area, nearest first. A row marks that person (ring and pin in the world) and
 * pans the camera to them. Walk and the camera comes back. Closed until asked
 * for (P or the People button).
 */
export function PeoplePanel() {
  if (!peopleAvailable.value || !peopleOpen.value) return null;
  const rows = peopleRows.value;
  const selected = peopleSelected.value;
  const focused = peopleFocused.value;
  return (
    <section class="hud-box hud-panel people-panel" aria-label="Who is here">
      <p class="card-head">
        <span>{skinText(`Who is here · ${rows.length}`)}</span>
        <button
          type="button"
          class="card-x"
          aria-label="Close people list"
          onClick={() => {
            peopleOpen.value = false;
          }}
        >
          <HudIcon name="close" />
        </button>
      </p>
      {rows.length === 0 ? (
        <p class="people-empty">{skinText('Nobody else is in this area.')}</p>
      ) : (
        <ul class="people-list">
          {rows.map((row) => (
            <li key={row.id}>
              <button
                type="button"
                class={`people-row${row.id === selected ? ' on' : ''}`}
                aria-pressed={row.id === selected}
                title={`${row.name}: show me where (${row.dist} m)`}
                onClick={() => {
                  if (row.id === selected && focused) peopleCommands.unfocus();
                  else peopleCommands.select(row.id);
                }}
              >
                <span class="people-name">{skinText(row.name)}</span>
                <span class="people-kind">{skinText(row.inside ? 'inside' : row.kind)}</span>
                <span class="people-dist">{row.dist} m</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {selected ? (
        <div class="people-actions">
          <button
            type="button"
            class="action secondary"
            disabled={!focused}
            title="Camera back on you, person stays marked"
            onClick={() => peopleCommands.unfocus()}
          >
            Back to me
          </button>
          <button
            type="button"
            class="action secondary"
            title="Unmark"
            onClick={() => peopleCommands.clear()}
          >
            Clear
          </button>
        </div>
      ) : null}
    </section>
  );
}
