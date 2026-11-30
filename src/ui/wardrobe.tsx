import { skinText } from './glyphs';
import { RoleOutfits } from './role-outfits';
import {
  creatorCommands,
  type CreatorView,
  type ItemColorView,
  type SwatchHex,
  type WardrobeGroupView,
} from './creator-state';

function label(id: string): string {
  const bare = id.includes('/') ? (id.split('/').pop() ?? id) : id;
  return bare.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

const BODY_HITS = [
  { id: 'head', className: 'head', short: 'Head' },
  { id: 'torso', className: 'torso', short: 'Torso' },
  { id: 'arms_hands', className: 'arms', short: 'Arms' },
  { id: 'legs_feet', className: 'legs', short: 'Legs' },
  { id: 'back_carried', className: 'pack', short: 'Back' },
] as const;

function BodyMap(props: { group: string; groups: readonly WardrobeGroupView[] }) {
  const present = new Set(props.groups.map((group) => group.id));
  return (
    <div class="body-map" role="group" aria-label="Body regions">
      {BODY_HITS.map((hit) => {
        const region = props.groups.find((group) => group.id === hit.id);
        if (!region || !present.has(hit.id)) return null;
        const on = props.group === hit.id;
        return (
          <button
            key={hit.id}
            type="button"
            class={on ? `body-hit ${hit.className} on` : `body-hit ${hit.className}`}
            aria-label={region.label}
            aria-pressed={on}
            title={region.label}
            onClick={() => creatorCommands.setGroup(hit.id)}
            onPointerEnter={() => creatorCommands.hoverSlot(hit.id)}
            onPointerLeave={() => creatorCommands.hoverSlot(null)}
          >
            {hit.short}
          </button>
        );
      })}
    </div>
  );
}

function hexOr(value: string, fallback: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback;
}

function ColorControls(props: { view: CreatorView; color: ItemColorView }) {
  const color = props.color;
  const ramps = props.view.ramps.filter((ramp) => ramp.group === props.view.rampGroup);
  const well = hexOr(color.rgb || color.swatch, '#bdb59e');
  return (
    <div class="item-color">
      <span>Dyes</span>
      <div class="swatches" role="listbox" aria-label="Dye presets">
        {props.view.presets.map((preset) => (
          <Swatch
            key={preset.id}
            item={preset}
            pressed={
              (color.kind === 'preset' && color.preset === preset.id) ||
              (color.kind === 'default' && preset.id === 'Default')
            }
            onPick={() => creatorCommands.setItemColor({ preset: preset.id })}
          />
        ))}
      </div>
      <label class="field">
        <span>Ramp</span>
        <select
          aria-label="Ramp group"
          value={props.view.rampGroup}
          onChange={(event) => {
            const target = event.currentTarget;
            if (target instanceof HTMLSelectElement) creatorCommands.setRampGroup(target.value);
          }}
        >
          {props.view.rampGroups.map((group) => (
            <option key={group.id} value={group.id}>
              {group.label}
            </option>
          ))}
        </select>
      </label>
      <div class="swatches ramp-swatches" role="listbox" aria-label="Ramp colours">
        {ramps.map((ramp) => (
          <Swatch
            key={ramp.id}
            item={ramp}
            pressed={color.kind === 'ramp' && color.ramp === ramp.id}
            onPick={() => creatorCommands.setItemColor({ ramp: ramp.id })}
          />
        ))}
      </div>
      <label class="color-field">
        Custom
        <input
          type="color"
          class={color.kind === 'rgb' ? 'color-well on' : 'color-well'}
          aria-label="Custom colour"
          value={well}
          onInput={(event) => {
            const target = event.currentTarget;
            if (target instanceof HTMLInputElement) {
              creatorCommands.previewColor({ rgb: target.value });
            }
          }}
          onChange={() => creatorCommands.commitColor()}
        />
      </label>
      <div class="color-actions">
        <button
          type="button"
          class="action secondary"
          onClick={() => creatorCommands.setItemColor(null)}
        >
          Reset
        </button>
        {color.canSplit ? (
          <label class="check">
            <input
              type="checkbox"
              aria-label="Split L/R"
              checked={color.split}
              onChange={(event) => {
                const target = event.currentTarget;
                if (target instanceof HTMLInputElement) creatorCommands.setSplit(target.checked);
              }}
            />
            Split L/R
          </label>
        ) : null}
      </div>
    </div>
  );
}

function Swatch(props: { item: SwatchHex; pressed: boolean; onPick: () => void }) {
  const authored = props.item.swatch.length === 0;
  return (
    <button
      type="button"
      class={props.pressed ? 'swatch on' : 'swatch'}
      style={authored ? undefined : { background: props.item.swatch }}
      aria-label={props.item.label}
      aria-pressed={props.pressed}
      title={props.item.label}
      onClick={props.onPick}
    />
  );
}

export function WardrobeScreen(props: { view: CreatorView; busy: boolean; confirmLabel: string }) {
  const view = props.view;
  const wornHere = view.garment.length > 0;
  const active = view.groups.find((group) => group.id === view.group) ?? view.groups[0];
  const slotLabel = active?.slots.find((slot) => slot.id === view.slot)?.label ?? label(view.slot);
  return (
    <section class="creator tb-wardrobe" data-surface="paperdoll" data-region={view.group}>
      <div class="tb-wardrobe-head">
        <p class="eyebrow tb-kicker">Character</p>
        <h2 class="tb-heading">Wardrobe</h2>
        <div class="tb-wardrobe-nav">
          <BodyMap group={view.group} groups={view.groups} />
          <div class="preview-tools" role="tablist" aria-label="Body region">
            {view.groups.map((group) => (
              <button
                key={group.id}
                type="button"
                role="tab"
                class={view.group === group.id ? 'chip on' : 'chip'}
                aria-selected={view.group === group.id}
                onClick={() => creatorCommands.setGroup(group.id)}
                onPointerEnter={() => creatorCommands.hoverSlot(group.id)}
                onPointerLeave={() => creatorCommands.hoverSlot(null)}
              >
                {group.label}
              </button>
            ))}
            <button
              type="button"
              class={view.turntable ? 'chip on' : 'chip'}
              aria-pressed={view.turntable}
              onClick={() => creatorCommands.setTurntable(!view.turntable)}
            >
              Turn
            </button>
            {props.busy ? (
              <span class="spinner" role="status" aria-label="Building avatar" />
            ) : null}
          </div>
        </div>
        <p class="tb-heading" data-selected-slot={view.slot}>
          {skinText(wornHere ? `${slotLabel} | ${label(view.garment)}` : `${slotLabel} | Empty`)}
        </p>
        {view.homes.length > 1 ? (
          <p class="note">Occupies {view.homes.map(label).join(', ')}.</p>
        ) : null}
      </div>
      <div class="tb-wardrobe-columns">
        <div
          class="tb-wardrobe-layers tb-scroll"
          role="listbox"
          aria-label={active?.label ?? 'Slots'}
        >
          {(active?.slots ?? []).map((slot) => (
            <button
              key={slot.id}
              type="button"
              class={slot.id === view.slot ? 'action' : 'action secondary'}
              aria-pressed={slot.id === view.slot}
              onClick={() => creatorCommands.setSlot(slot.id)}
              onPointerEnter={() => creatorCommands.hoverSlot(slot.id)}
              onPointerLeave={() => creatorCommands.hoverSlot(null)}
            >
              <span>{slot.label}</span>
              <span class="slot-value">{label(view.worn[slot.id] ?? '') || 'empty'}</span>
            </button>
          ))}
        </div>
        <div class="tb-wardrobe-detail tb-scroll">
          {view.states.map((state) => (
            <label class="field" key={state.name}>
              <span>{label(state.name)}</span>
              <select
                aria-label={label(state.name)}
                value={state.value}
                onChange={(event) => {
                  const target = event.currentTarget;
                  if (target instanceof HTMLSelectElement) {
                    creatorCommands.setGarmentState(state.name, target.value);
                  }
                }}
              >
                {state.options.map((option) => (
                  <option key={option} value={option}>
                    {label(option)}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <div class="tb-wardrobe-catalog" role="listbox" aria-label="Garments">
            {view.garments.map((id) => (
              <button
                key={id}
                type="button"
                class={id === view.garment ? 'chip on' : 'chip'}
                aria-pressed={id === view.garment}
                onClick={() => creatorCommands.setGarment(id)}
              >
                {label(id)}
              </button>
            ))}
          </div>
          {IS_DEV ? <RoleOutfits presets={view.rolePresets} /> : null}
          {wornHere && view.itemColor ? <ColorControls view={view} color={view.itemColor} /> : null}
          <div class="actions">
            <button
              type="button"
              class="action secondary"
              disabled={!wornHere}
              onClick={() => creatorCommands.setGarment('')}
            >
              Unequip
            </button>
          </div>
          {view.notice ? <p class="note">{skinText(view.notice)}</p> : null}
          {view.warnings.map((warning) => (
            <p class="note" key={warning}>
              {skinText(warning)}
            </p>
          ))}
          {view.errors.map((error) => (
            <p class="note warn" key={error}>
              {skinText(error)}
            </p>
          ))}
        </div>
      </div>
      <div class="actions tb-wardrobe-foot">
        <button
          type="button"
          class="action secondary"
          disabled={!view.canUndo}
          onClick={() => creatorCommands.undo()}
        >
          Undo
        </button>
        <button
          type="button"
          class="action secondary"
          disabled={!view.canRedo}
          onClick={() => creatorCommands.redo()}
        >
          Redo
        </button>
        <button
          type="button"
          class="action secondary"
          onClick={() => creatorCommands.closePaperdoll()}
        >
          Body
        </button>
        <button type="button" class="action" onClick={() => creatorCommands.confirm()}>
          {props.confirmLabel}
        </button>
        <button type="button" class="action secondary" onClick={() => creatorCommands.cancel()}>
          Back
        </button>
      </div>
    </section>
  );
}
