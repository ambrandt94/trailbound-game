import {
  MAP_SPEEDS,
  ON_FOOT_MAX,
  ON_FOOT_MIN,
  ON_FOOT_STEP,
  formatMapSpeed,
  formatOnFootSpeed,
  normalizeMapSpeed,
  normalizeOnFootSpeed,
  normalizeZoneWagonSpeed,
  formatZoneWagonSpeed,
  ZONE_WAGON_MAX,
  ZONE_WAGON_MIN,
  ZONE_WAGON_STEP,
} from '../core/sim/map-pace';
import type { GameSettings } from '../core/state/settings';
import {
  cycleZoom,
  matchView,
  toggleCameraMode,
  viewName,
  viewPreset,
} from '../core/state/area-camera';
import {
  applyFeelPreset,
  DEFAULT_AREA_LOOK,
  FEEL_PRESET_NAMES,
  fieldsInGroup,
  hourLabel,
  LOOK_GROUPS,
  type AreaLook,
  type LookField,
} from '../core/state/area-look';
import { skinText } from './glyphs';
import { openLightingPanel } from './lighting-panel';
import { openMusicDebug } from './music-debug';
import { commands, minigameCatalog } from './state';

function trim(value: number): string {
  if (Math.abs(value - Math.round(value)) < 1e-6) return String(Math.round(value));
  return String(Math.round(value * 1000) / 1000);
}

function LookControl(props: {
  field: LookField;
  look: AreaLook;
  onChange: (patch: Partial<AreaLook>) => void;
}) {
  const { field, look } = props;
  const raw = look[field.key];
  if (field.kind === 'bool') {
    const checked = raw === true;
    return (
      <label class="check">
        <input
          type="checkbox"
          checked={checked}
          aria-label={field.label}
          onChange={(event) => {
            const target = event.currentTarget;
            if (target instanceof HTMLInputElement) {
              props.onChange({ [field.key]: target.checked } as Partial<AreaLook>);
            }
          }}
        />
        {skinText(field.label)}
      </label>
    );
  }
  if (field.kind === 'color') {
    const color = typeof raw === 'string' ? raw : field.fallback;
    return (
      <label class="slider">
        <span>{skinText(field.label)}</span>
        <input
          type="color"
          value={color}
          aria-label={field.label}
          onInput={(event) => {
            const target = event.currentTarget;
            if (target instanceof HTMLInputElement) {
              props.onChange({ [field.key]: target.value } as Partial<AreaLook>);
            }
          }}
        />
        <span class="value">{color}</span>
      </label>
    );
  }
  if (field.kind === 'choice') {
    const selected = typeof raw === 'number' ? raw : field.fallback;
    return (
      <label class="field">
        {skinText(field.label)}
        <select
          aria-label={field.label}
          value={String(selected)}
          onChange={(event) => {
            const target = event.currentTarget;
            if (!(target instanceof HTMLSelectElement)) return;
            props.onChange({ [field.key]: Number(target.value) } as Partial<AreaLook>);
          }}
        >
          {field.choices.map((pair) => (
            <option key={pair[0]} value={String(pair[0])}>
              {skinText(pair[1])}
            </option>
          ))}
        </select>
      </label>
    );
  }
  const value = typeof raw === 'number' ? raw : field.fallback;
  const shown = field.key === 'sunHour' ? hourLabel(value) : trim(value);
  return (
    <label class="slider">
      <span>{skinText(field.label)}</span>
      <input
        type="range"
        min={field.min}
        max={field.max}
        step={field.step}
        value={value}
        aria-label={field.label}
        onInput={(event) => {
          const target = event.currentTarget;
          if (!(target instanceof HTMLInputElement)) return;
          const next = field.integer ? Math.round(Number(target.value)) : Number(target.value);
          const patch = { [field.key]: next } as Partial<AreaLook>;
          if (field.group === 'Controller') patch.feelPreset = 'Custom';
          props.onChange(patch);
        }}
      />
      <span class="value">{shown}</span>
    </label>
  );
}

/** Look, controller, debug, speed, and launcher controls. Dev flavor only. */
export function DevSettings(props: {
  current: GameSettings;
  look: AreaLook;
  onChange: (partial: Partial<GameSettings>) => void;
  onLook: (patch: Partial<AreaLook>) => void;
}) {
  const { current, look, onChange, onLook } = props;
  const viewIndex = matchView(look.camPitch, look.camDist, look.camFov);
  const copyLook = () => {
    const text = JSON.stringify(look, null, 2);
    const clipboard = navigator.clipboard;
    if (!clipboard?.writeText) return;
    void clipboard.writeText(text);
  };
  return (
    <>
      <details class="look-group" open>
        <summary>Map speed</summary>
        <label class="field">
          Map speed
          <select
            aria-label="Overworld speed"
            value={String(current.mapSpeed)}
            onChange={(event) => {
              const target = event.currentTarget;
              if (!(target instanceof HTMLSelectElement)) return;
              onChange({ mapSpeed: normalizeMapSpeed(target.value) });
            }}
          >
            {MAP_SPEEDS.map((speed) => (
              <option key={speed} value={String(speed)}>
                {formatMapSpeed(speed)}
              </option>
            ))}
          </select>
        </label>
        <label class="slider">
          <span>On-foot speed (map)</span>
          <input
            type="range"
            min={ON_FOOT_MIN}
            max={ON_FOOT_MAX}
            step={ON_FOOT_STEP}
            value={current.onFootSpeed}
            aria-label="On-foot speed (map)"
            onInput={(event) => {
              const target = event.currentTarget;
              if (target instanceof HTMLInputElement) {
                onChange({ onFootSpeed: normalizeOnFootSpeed(target.value) });
              }
            }}
          />
          <span class="value">{formatOnFootSpeed(current.onFootSpeed)}</span>
        </label>
        <p class="lede tight">
          {skinText(
            'Overworld map only. Map speed scales the hero, the caravan, everyone else on the map, and the clock together. On-foot speed is how much faster than the wagon you walk when scouting alone (1.00x matches it).',
          )}
        </p>
      </details>
      <details class="look-group" open>
        <summary>Zone (3D) wagon speed</summary>
        <label class="slider">
          <span>Zone wagon speed</span>
          <input
            type="range"
            min={ZONE_WAGON_MIN}
            max={ZONE_WAGON_MAX}
            step={ZONE_WAGON_STEP}
            value={current.zoneWagonSpeed}
            aria-label="Zone wagon speed (3D)"
            onInput={(event) => {
              const target = event.currentTarget;
              if (target instanceof HTMLInputElement) {
                onChange({ zoneWagonSpeed: normalizeZoneWagonSpeed(target.value) });
              }
            }}
          />
          <span class="value">{formatZoneWagonSpeed(current.zoneWagonSpeed)}</span>
        </label>
        <p class="lede tight">
          {skinText(
            'How fast the wagon rolls when you are walking a zone in 3D, in metres per second (2.50 is the default). Separate from map speed: neither slider changes the other. Hills and roads still slow or speed it, and the clock still pays by distance, so a slower wagon takes longer for the same road. Applies live.',
          )}
        </p>
      </details>
      <p class="lede tight">
        {skinText(
          'The 3D view uses the same look, camera, and feel as the controller demo. Fog density also sets how far the town draws. Changes apply immediately.',
        )}
      </p>
      {LOOK_GROUPS.map((group) => (
        <details class="look-group" key={group} open={group === 'Camera' || group === 'Pixelation'}>
          <summary>{group}</summary>
          {group === 'Controller' ? (
            <label class="field">
              Feel preset
              <select
                aria-label="Feel preset"
                value={look.feelPreset}
                onChange={(event) => {
                  const target = event.currentTarget;
                  if (!(target instanceof HTMLSelectElement)) return;
                  const name = FEEL_PRESET_NAMES.find((preset) => preset === target.value);
                  if (!name || name === 'Custom') return;
                  onChange({ look: applyFeelPreset(look, name) });
                }}
              >
                {FEEL_PRESET_NAMES.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {group === 'Camera' ? (
            <div class="look-actions">
              <p class="look-view">{viewName(viewIndex)}</p>
              <button
                type="button"
                class="lock"
                onClick={() => {
                  const preset = viewPreset(cycleZoom(viewIndex));
                  if (!preset) return;
                  onLook({
                    camPitch: preset.camPitch,
                    camDist: preset.camDist,
                    camFov: preset.camFov,
                    camLag: preset.camLag,
                  });
                }}
              >
                Next zoom
              </button>
              <button
                type="button"
                class="lock"
                onClick={() => {
                  const preset = viewPreset(toggleCameraMode(viewIndex));
                  if (!preset) return;
                  onLook({
                    camPitch: preset.camPitch,
                    camDist: preset.camDist,
                    camFov: preset.camFov,
                    camLag: preset.camLag,
                  });
                }}
              >
                Overhead / 3rd
              </button>
            </div>
          ) : null}
          {fieldsInGroup(group).map((field) => (
            <LookControl key={field.key} field={field} look={look} onChange={onLook} />
          ))}
        </details>
      ))}
      <details class="look-group" open>
        <summary>Minigames</summary>
        <div class="wagon-rows">
          {minigameCatalog.value.map((game) => (
            <button
              key={game.id}
              type="button"
              class="action secondary"
              onClick={() => commands.launchMinigame(game.id)}
            >
              {skinText(game.name)}
            </button>
          ))}
        </div>
      </details>
      <div class="actions">
        <button type="button" class="action secondary" onClick={() => commands.openWorldGen()}>
          World Gen
        </button>
        <button type="button" class="action secondary" onClick={() => openMusicDebug()}>
          Music debug (F9)
        </button>
        <button type="button" class="action secondary" onClick={() => openLightingPanel()}>
          Lighting panel (F8)
        </button>
        <button
          type="button"
          class="action secondary"
          onClick={() => onChange({ look: DEFAULT_AREA_LOOK })}
        >
          Reset look
        </button>
        <button type="button" class="action secondary" onClick={copyLook}>
          Copy look JSON
        </button>
      </div>
    </>
  );
}
