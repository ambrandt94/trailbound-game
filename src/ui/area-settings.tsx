import type { GameSettings, MapSkinId } from '../core/state/settings';
import type { AreaLook } from '../core/state/area-look';
import { skinText } from './glyphs';
import { DevSettings } from './dev-settings';
import { commands, settings } from './state';

function Slider(props: { label: string; value: number; onChange: (value: number) => void }) {
  return (
    <label class="slider">
      <span>{props.label}</span>
      <input
        type="range"
        min="0"
        max="100"
        step="1"
        value={props.value}
        aria-label={props.label}
        onInput={(event) => {
          const target = event.currentTarget;
          if (target instanceof HTMLInputElement) props.onChange(Number(target.value));
        }}
      />
      <span class="value">{props.value}</span>
    </label>
  );
}

function InvertLook(props: { look: AreaLook; onChange: (patch: Partial<AreaLook>) => void }) {
  return (
    <>
      <label class="check">
        <input
          type="checkbox"
          aria-label="Invert look X"
          checked={props.look.invertX}
          onChange={(event) => {
            const target = event.currentTarget;
            if (target instanceof HTMLInputElement) props.onChange({ invertX: target.checked });
          }}
        />
        Invert look X
      </label>
      <label class="check">
        <input
          type="checkbox"
          aria-label="Invert look Y"
          checked={props.look.invertY}
          onChange={(event) => {
            const target = event.currentTarget;
            if (target instanceof HTMLInputElement) props.onChange({ invertY: target.checked });
          }}
        />
        Invert look Y
      </label>
    </>
  );
}

export function SettingsPanel(props: { dock?: boolean }) {
  const current = settings.value;
  const look = current.look;
  const change = (partial: Partial<GameSettings>) => commands.changeSettings(partial);
  const changeLook = (patch: Partial<AreaLook>) => change({ look: { ...look, ...patch } });
  return (
    <section class={props.dock ? 'settings-dock' : 'screen tb-screen'}>
      <div
        class={
          props.dock ? 'settings-card tb-window tb-scroll' : 'card settings-card tb-panel tb-scroll'
        }
      >
        <p class="eyebrow tb-kicker">Mix</p>
        <h2 class="tb-heading">Settings</h2>
        <Slider label="Master" value={current.master} onChange={(master) => change({ master })} />
        <Slider label="Music" value={current.music} onChange={(music) => change({ music })} />
        <Slider
          label="Effects"
          value={current.effects}
          onChange={(effects) => change({ effects })}
        />
        <Slider label="Voices" value={current.voices} onChange={(voices) => change({ voices })} />
        <label class="field">
          Map
          <select
            aria-label="Map"
            value={current.mapSkin}
            onChange={(event) => {
              const target = event.currentTarget;
              if (!(target instanceof HTMLSelectElement)) return;
              const mapSkin: MapSkinId = target.value === 'classic' ? 'classic' : 'trailbound48';
              change({ mapSkin });
            }}
          >
            <option value="classic">Pixel Kingdom</option>
            <option value="trailbound48">Trailbound 48</option>
          </select>
        </label>
        <label class="check">
          <input
            type="checkbox"
            aria-label="Small day strip"
            checked={current.hud.daySmall}
            onChange={(event) => {
              const target = event.currentTarget;
              if (target instanceof HTMLInputElement) {
                change({ hud: { ...current.hud, daySmall: target.checked } });
              }
            }}
          />
          Small day strip
        </label>
        <label class="check">
          <input
            type="checkbox"
            checked={current.muteVoices}
            onChange={(event) => {
              const target = event.currentTarget;
              if (target instanceof HTMLInputElement) change({ muteVoices: target.checked });
            }}
          />
          Mute voices
        </label>
        <label class="check">
          <input
            type="checkbox"
            checked={current.lockTimeOfDay}
            onChange={(event) => {
              const target = event.currentTarget;
              if (target instanceof HTMLInputElement) change({ lockTimeOfDay: target.checked });
            }}
          />
          Lock time of day
        </label>
        <label class="check">
          <input
            type="checkbox"
            aria-label="Time moves only when I move"
            checked={current.timeOnlyWhenMoving}
            onChange={(event) => {
              const target = event.currentTarget;
              if (target instanceof HTMLInputElement) {
                change({ timeOnlyWhenMoving: target.checked });
              }
            }}
          />
          Map: time moves only when I move
        </label>
        <p class="lede tight">
          {skinText(
            'Overworld only, also on the toolbar and T. On, the clock, the caravan, and everyone else wait until you walk. Off, a rolling caravan runs the clock on its own; Halt still pauses it. 3D ignores this.',
          )}
        </p>
        <label class="check">
          <input
            type="checkbox"
            aria-label="Zone outlines on the map"
            checked={current.zoneOutlines}
            onChange={(event) => {
              const target = event.currentTarget;
              if (target instanceof HTMLInputElement) change({ zoneOutlines: target.checked });
            }}
          />
          Map: outline the zones I have visited
        </label>
        <label class="check">
          <input
            type="checkbox"
            aria-label="Preview the next zone on the map"
            checked={current.zonePreview}
            onChange={(event) => {
              const target = event.currentTarget;
              if (target instanceof HTMLInputElement) change({ zonePreview: target.checked });
            }}
          />
          Map: preview the next zone
        </label>
        {IS_DEV ? (
          <DevSettings current={current} look={look} onChange={change} onLook={changeLook} />
        ) : (
          <InvertLook look={look} onChange={changeLook} />
        )}
        <div class="actions">
          <button type="button" class="action secondary" onClick={() => commands.editAvatar()}>
            Edit avatar
          </button>
          <button type="button" class="action" onClick={() => commands.closeSettings()}>
            Back
          </button>
        </div>
      </div>
    </section>
  );
}
