import type { AvatarGender } from '../core/people/avatar';
import {
  isPlanetPreset,
  isWorldSource,
  PLANET_PRESETS,
  PLANET_PRESET_SPECS,
  WORLD_SOURCES,
  WORLD_SOURCE_LABELS,
} from '../core/planet/presets';
import {
  EXPERIMENTAL_WORLD_SCALES,
  LAND_CHOICES,
  LAND_CHOICE_LABELS,
  WORLD_SCALES,
  worldSizeKm,
  type LandStyle,
  type WorldScale,
} from '../core/world/models';
import {
  creatorBusy,
  creatorCommands,
  creatorSource,
  creatorView,
  newWorldGen,
  newWorldLand,
  setNewWorldGen,
  type NewWorldGen,
  type PartView,
  type SliderView,
  type SwatchView,
} from './creator-state';
import { signal } from '@preact/signals';
import { stageCommands, stageView } from './creator-stage-state';
import { skinText } from './glyphs';
import './creator-v2.css';
import { WardrobeScreen } from './wardrobe';

function pretty(id: string): string {
  const bare = id
    .replace(/^(look|arche):/, '')
    .replaceAll('_', ' ')
    .replace(/^face /, '');
  return bare.replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function rgb(channels: number[]): string {
  const [r = 0, g = 0, b = 0] = channels;
  return `rgb(${r}, ${g}, ${b})`;
}

function Swatches(props: {
  label: string;
  items: SwatchView[];
  selected: string;
  onPick: (id: string) => void;
}) {
  if (props.items.length === 0) return null;
  return (
    <div class="field">
      <span>{props.label}</span>
      <div class="swatches" role="listbox" aria-label={props.label}>
        {props.items.map((item) => (
          <button
            key={item.id}
            type="button"
            class={item.id === props.selected ? 'swatch on' : 'swatch'}
            style={{ background: rgb(item.rgb) }}
            aria-label={`${props.label} ${item.label}`}
            aria-pressed={item.id === props.selected}
            title={item.label}
            onClick={() => props.onPick(item.id)}
          />
        ))}
      </div>
    </div>
  );
}

function SliderRow(props: { slider: SliderView; onChange: (id: string, value: number) => void }) {
  return (
    <label class="field">
      <span>
        {props.slider.label} {props.slider.value.toFixed(2)}
      </span>
      <input
        type="range"
        min={props.slider.min}
        max={props.slider.max}
        step={props.slider.step}
        value={props.slider.value}
        aria-label={props.slider.label}
        onPointerDown={() => creatorCommands.beginGesture()}
        onInput={(event) => {
          const target = event.currentTarget;
          if (target instanceof HTMLInputElement)
            props.onChange(props.slider.id, Number(target.value));
        }}
        onPointerUp={() => creatorCommands.endGesture()}
        onBlur={() => creatorCommands.endGesture()}
      />
    </label>
  );
}

function worldScaleLabel(scale: WorldScale): string {
  const km = worldSizeKm(scale);
  const size = `${scale}× · ${km < 10 ? km.toFixed(1) : Math.round(km)} km`;
  return EXPERIMENTAL_WORLD_SCALES.includes(scale) ? `${size} (experimental)` : size;
}

type CountKey = 'poiCount' | 'wanderers' | 'caravans' | 'armies' | 'avgPerHouse' | 'avgPerPlace';

function WorldCount(props: {
  id: CountKey;
  label: string;
  min: number;
  max: number;
  step?: number;
}) {
  const value = newWorldGen.value[props.id];
  const step = props.step ?? 1;
  return (
    <label class="field">
      <span>
        {props.label} {step < 1 ? value.toFixed(1) : value}
      </span>
      <input
        type="range"
        min={props.min}
        max={props.max}
        step={step}
        value={value}
        aria-label={props.label}
        onInput={(event) => {
          const target = event.currentTarget;
          if (target instanceof HTMLInputElement) {
            setNewWorldGen({ [props.id]: Number(target.value) } as Partial<NewWorldGen>);
          }
        }}
      />
    </label>
  );
}

/** New-world generation choices. Ranges match `clampSettings`. */
function WorldControls() {
  const gen = newWorldGen.value;
  return (
    <>
      <label class="field">
        <span>World size</span>
        <select
          aria-label="World size"
          value={String(gen.worldScale)}
          onChange={(event) => {
            const target = event.currentTarget;
            if (!(target instanceof HTMLSelectElement)) return;
            const next = Number(target.value);
            if ((WORLD_SCALES as readonly number[]).includes(next)) {
              setNewWorldGen({ worldScale: next as WorldScale });
            }
          }}
        >
          {WORLD_SCALES.map((scale) => (
            <option key={scale} value={String(scale)}>
              {worldScaleLabel(scale)}
            </option>
          ))}
        </select>
      </label>
      <label class="field">
        <span>Planet</span>
        <select
          aria-label="Planet"
          value={gen.planet}
          onChange={(event) => {
            const target = event.currentTarget;
            if (!(target instanceof HTMLSelectElement)) return;
            if (isPlanetPreset(target.value)) setNewWorldGen({ planet: target.value });
          }}
        >
          {PLANET_PRESETS.map((preset) => (
            <option key={preset} value={preset}>
              {PLANET_PRESET_SPECS[preset].label}
            </option>
          ))}
        </select>
      </label>
      {EXPERIMENTAL_WORLD_SCALES.includes(gen.worldScale) ? (
        <p class="note">
          Experimental: about four times the terrain memory of 16× (377 MB vs 94 MB) and a slower
          first load.
        </p>
      ) : null}
      <details class="shape-details world-details">
        <summary class="tb-heading">World population</summary>
        <WorldCount id="poiCount" label="Places" min={0} max={400} />
        <WorldCount id="wanderers" label="Wanderers" min={0} max={200} />
        <WorldCount id="caravans" label="Caravans" min={0} max={40} />
        <WorldCount id="armies" label="Armies" min={0} max={20} />
        <label class="field">
          <span>Residents</span>
          <select
            aria-label="Residents"
            value={gen.residentsMode}
            onChange={(event) => {
              const target = event.currentTarget;
              if (!(target instanceof HTMLSelectElement)) return;
              setNewWorldGen({
                residentsMode:
                  target.value === 'perHouse'
                    ? 'perHouse'
                    : target.value === 'perPlace'
                      ? 'perPlace'
                      : 'bySize',
              });
            }}
          >
            <option value="bySize">By size and buildings</option>
            <option value="perPlace">Per place</option>
            <option value="perHouse">Per house</option>
          </select>
        </label>
        {gen.residentsMode === 'perHouse' ? (
          <WorldCount id="avgPerHouse" label="People per house" min={0} max={20} step={0.5} />
        ) : gen.residentsMode === 'perPlace' ? (
          <WorldCount id="avgPerPlace" label="People per place" min={0} max={500} />
        ) : null}
      </details>
    </>
  );
}

function PartSelect(props: { part: PartView }) {
  if (props.part.options.length < 2) return null;
  return (
    <label class="field">
      <span>{props.part.label}</span>
      <select
        aria-label={props.part.label}
        value={props.part.value}
        onChange={(event) => {
          const target = event.currentTarget;
          if (target instanceof HTMLSelectElement) {
            creatorCommands.setFacePart(props.part.key, target.value);
          }
        }}
      >
        {props.part.options.map((option) => (
          <option key={option} value={option}>
            {pretty(option)}
          </option>
        ))}
      </select>
    </label>
  );
}

type CreatorTab = 'race' | 'body' | 'face' | 'hair' | 'outfit' | 'colours' | 'voice' | 'name';

const TABS: ReadonlyArray<{ id: CreatorTab; label: string }> = [
  { id: 'race', label: 'Race' },
  { id: 'body', label: 'Body' },
  { id: 'face', label: 'Face' },
  { id: 'hair', label: 'Hair' },
  { id: 'outfit', label: 'Outfit' },
  { id: 'colours', label: 'Colours' },
  { id: 'voice', label: 'Voice' },
  { id: 'name', label: 'Name' },
];

/** Selected category. UI-only; kept while the page is open. */
const creatorTab = signal<CreatorTab>('race');

/** 8x8 pixel icons (placeholder art, palette v2). Rows of palette keys. */
const ICON_INK: Record<string, string> = {
  a: '#4E2E34',
  b: '#4A6E8C',
  c: '#F1D7AE',
  d: '#DEB44A',
  e: '#8D2A24',
  f: '#5E3A6E',
  g: '#845437',
};
const ICONS: Record<CreatorTab | 'sun' | 'pose', string[]> = {
  race: [
    '..aaaa..',
    '.acccca.',
    'acaccaca',
    'acccccca',
    'acaaaaca',
    '.acccca.',
    '..aaaa..',
    '........',
  ],
  body: [
    '...aa...',
    '..acca..',
    '..aaaa..',
    '.abbbba.',
    'abbbbbba',
    '.abbbba.',
    '.ab..ba.',
    '.aa..aa.',
  ],
  face: [
    '.aaaaaa.',
    'acccccca',
    'acaccaca',
    'acccccca',
    'accaacca',
    'acccccca',
    '.aaaaaa.',
    '........',
  ],
  hair: [
    '.agggga.',
    'agggggga',
    'aggccgga',
    'agccccga',
    'agccccga',
    'ag....ga',
    'ag....ga',
    '........',
  ],
  outfit: [
    '.aa..aa.',
    'aeeaaeea',
    'aeeeeeea',
    '.aeeeea.',
    '.aeeeea.',
    '.aeeeea.',
    '.aaaaaa.',
    '........',
  ],
  colours: [
    '...aa...',
    '...aa...',
    '..affa..',
    '.affffa.',
    'affffffa',
    'affffffa',
    '.affffa.',
    '..aaaa..',
  ],
  voice: [
    'aaaaaaa.',
    'acccccca',
    'acaaacca',
    'acccccca',
    'aaaccaaa',
    '..aca...',
    '..aa....',
    '........',
  ],
  name: [
    '.aaaaaa.',
    'acccccca',
    'acaaaaca',
    'acccccca',
    'acaaacca',
    'acccccca',
    '.aaaaaa.',
    '........',
  ],
  sun: [
    '...d....',
    '.d.d.d..',
    '..ddd...',
    'dddddd..',
    '..ddd...',
    '.d.d.d..',
    '...d....',
    '........',
  ],
  pose: [
    '...aa...',
    '...aa...',
    'abbbbbba',
    '..bbbb..',
    '..bbbb..',
    '..b..b..',
    '.ab..ba.',
    '........',
  ],
};

function PixelIcon(props: { name: keyof typeof ICONS }) {
  const rows = ICONS[props.name];
  return (
    <svg class="cv2-icon" viewBox="0 0 8 8" aria-hidden="true" shape-rendering="crispEdges">
      {rows.flatMap((row, y) =>
        [...row].map((key, x) =>
          ICON_INK[key] ? (
            <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill={ICON_INK[key]} />
          ) : null,
        ),
      )}
    </svg>
  );
}

function sliderBlock(sliders: SliderView[], onChange: (id: string, value: number) => void) {
  return sliders.map((slider) => <SliderRow key={slider.id} slider={slider} onChange={onChange} />);
}

function RaceTab() {
  const view = creatorView.value;
  return (
    <>
      <label class="field">
        <span>Race</span>
        <select
          aria-label="Race"
          value={view.race}
          onChange={(event) => {
            const target = event.currentTarget;
            if (target instanceof HTMLSelectElement) creatorCommands.setRace(target.value);
          }}
        >
          {view.races.map((race) => (
            <option key={race} value={race}>
              {pretty(race)}
            </option>
          ))}
        </select>
      </label>
      {view.pixieNote ? <p class="note">{skinText(view.pixieNote)}</p> : null}
      <label class="field">
        <span>Gender</span>
        <select
          aria-label="Gender"
          value={view.gender}
          onChange={(event) => {
            const target = event.currentTarget;
            if (target instanceof HTMLSelectElement) {
              const gender: AvatarGender = target.value === 'f' ? 'f' : 'm';
              creatorCommands.setGender(gender);
            }
          }}
        >
          <option value="f">Female</option>
          <option value="m">Male</option>
        </select>
      </label>
      <p class="age">Age: adult</p>
    </>
  );
}

function BodyTab() {
  const view = creatorView.value;
  return (
    <>
      <div class="preview-tools">
        <button
          type="button"
          class={view.clip === 'Idle' ? 'chip on' : 'chip'}
          aria-pressed={view.clip === 'Idle'}
          onClick={() => creatorCommands.setClip('Idle')}
        >
          Idle
        </button>
        <button
          type="button"
          class={view.clip === 'Walk' ? 'chip on' : 'chip'}
          aria-pressed={view.clip === 'Walk'}
          onClick={() => creatorCommands.setClip('Walk')}
        >
          Walk
        </button>
        <button
          type="button"
          class={view.turntable ? 'chip on' : 'chip'}
          aria-pressed={view.turntable}
          onClick={() => creatorCommands.setTurntable(!view.turntable)}
        >
          Turntable
        </button>
      </div>
      {sliderBlock(view.heightSliders, (id, value) => creatorCommands.setSlider(id, value))}
      {sliderBlock(view.buildSliders, (id, value) => creatorCommands.setSlider(id, value))}
      {view.shapeSliders.length > 0 ? (
        <details class="shape-details">
          <summary class="tb-heading">More build</summary>
          {sliderBlock(view.shapeSliders, (id, value) => creatorCommands.setSlider(id, value))}
        </details>
      ) : null}
    </>
  );
}

function FaceTab() {
  const view = creatorView.value;
  return (
    <>
      {view.facePresets.length > 0 ? (
        <label class="field">
          <span>Face</span>
          <select
            aria-label="Face preset"
            value={view.facePreset}
            onChange={(event) => {
              const target = event.currentTarget;
              if (target instanceof HTMLSelectElement) creatorCommands.setFacePreset(target.value);
            }}
          >
            {view.facePresets.map((preset) => (
              <option key={preset} value={preset}>
                {preset === 'race' ? 'Race face' : preset.toUpperCase()}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {view.faceParts.map((part) => (
        <PartSelect key={part.key} part={part} />
      ))}
      {sliderBlock(view.faceParams, (id, value) => creatorCommands.setFaceParam(id, value))}
    </>
  );
}

function HairTab() {
  const view = creatorView.value;
  return (
    <>
      {view.showHairStyle ? (
        <label class="field">
          <span>Hair style</span>
          <select
            aria-label="Hair style"
            value={view.hairStyle}
            onChange={(event) => {
              const target = event.currentTarget;
              if (target instanceof HTMLSelectElement) creatorCommands.setHairStyle(target.value);
            }}
          >
            {view.styles.map((style) => (
              <option key={style.id} value={style.id}>
                {style.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {view.hatNote ? <p class="note">{skinText(view.hatNote)}</p> : null}
      {sliderBlock(view.lengths, (id, value) => creatorCommands.setLength(id, value))}
      {view.showHairColor ? (
        <Swatches
          label="Hair"
          items={view.hairColors}
          selected={view.hairColor}
          onPick={(id) => creatorCommands.setHairColor(id)}
        />
      ) : null}
      {view.showFacial ? (
        <label class="field">
          <span>Facial hair</span>
          <select
            aria-label="Facial hair"
            value={view.facial}
            onChange={(event) => {
              const target = event.currentTarget;
              if (target instanceof HTMLSelectElement) creatorCommands.setFacialHair(target.value);
            }}
          >
            <option value="">None</option>
            {view.facialHair.map((style) => (
              <option key={style.id} value={style.id}>
                {style.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {view.showStubble ? (
        <label class="field">
          <span>Stubble {view.stubble.toFixed(2)}</span>
          <input
            type="range"
            min="0"
            max="1"
            step="0.01"
            value={view.stubble}
            aria-label="Stubble"
            onPointerDown={() => creatorCommands.beginGesture()}
            onInput={(event) => {
              const target = event.currentTarget;
              if (target instanceof HTMLInputElement)
                creatorCommands.setStubble(Number(target.value));
            }}
            onPointerUp={() => creatorCommands.endGesture()}
            onBlur={() => creatorCommands.endGesture()}
          />
        </label>
      ) : null}
    </>
  );
}

function OutfitTab() {
  return (
    <>
      <p class="note">Garments, colours and states open in the wardrobe.</p>
      <div class="actions">
        <button type="button" class="action" onClick={() => creatorCommands.openPaperdoll()}>
          Wardrobe
        </button>
      </div>
    </>
  );
}

function ColoursTab() {
  const view = creatorView.value;
  const stage = stageView.value;
  return (
    <>
      {!stage.studio ? (
        <p class="note cv2-suggest">
          Studio Check shows true colours.{' '}
          <button type="button" class="chip" onClick={() => stageCommands.setStudio(true)}>
            Studio
          </button>
        </p>
      ) : null}
      <Swatches
        label="Skin"
        items={view.skins}
        selected={view.skin}
        onPick={(id) => creatorCommands.setSkin(id)}
      />
      {view.showHairColor ? (
        <Swatches
          label="Hair colour"
          items={view.hairColors}
          selected={view.hairColor}
          onPick={(id) => creatorCommands.setHairColor(id)}
        />
      ) : null}
      <Swatches
        label="Eyes"
        items={view.iris}
        selected={view.eyeColor}
        onPick={(id) => creatorCommands.setEye(id)}
      />
      <Swatches
        label="Sclera"
        items={view.scleras}
        selected={view.sclera}
        onPick={(id) => creatorCommands.setSclera(id)}
      />
    </>
  );
}

function NameTab() {
  const view = creatorView.value;
  return (
    <>
      <label class="field">
        <span>Name</span>
        <input
          type="text"
          maxLength={32}
          value={view.name}
          aria-label="Name"
          onInput={(event) => {
            const target = event.currentTarget;
            if (target instanceof HTMLInputElement) creatorCommands.setName(target.value);
          }}
          onBlur={() => creatorCommands.commitName()}
        />
      </label>
      {view.intent === 'new' ? (
        <>
          <label class="field">
            <span>World</span>
            <select
              aria-label="World"
              value={newWorldGen.value.worldSource}
              onChange={(event) => {
                const target = event.currentTarget;
                if (!(target instanceof HTMLSelectElement)) return;
                if (isWorldSource(target.value)) setNewWorldGen({ worldSource: target.value });
              }}
            >
              {WORLD_SOURCES.map((source) => (
                <option key={source} value={source}>
                  {WORLD_SOURCE_LABELS[source]}
                </option>
              ))}
            </select>
          </label>
          {newWorldGen.value.worldSource === 'island' ? (
            <label class="field">
              <span>Land</span>
              <select
                aria-label="Land"
                value={newWorldLand.value}
                onChange={(event) => {
                  const target = event.currentTarget;
                  if (!(target instanceof HTMLSelectElement)) return;
                  const next = target.value;
                  if ((LAND_CHOICES as readonly string[]).includes(next)) {
                    newWorldLand.value = next as LandStyle;
                  }
                }}
              >
                {LAND_CHOICES.map((choice) => (
                  <option key={choice} value={choice}>
                    {LAND_CHOICE_LABELS[choice]}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <WorldControls />
        </>
      ) : null}
    </>
  );
}

function TabBody(props: { tab: CreatorTab }) {
  switch (props.tab) {
    case 'race':
      return <RaceTab />;
    case 'body':
      return <BodyTab />;
    case 'face':
      return <FaceTab />;
    case 'hair':
      return <HairTab />;
    case 'outfit':
      return <OutfitTab />;
    case 'colours':
      return <ColoursTab />;
    case 'voice':
      return <p class="note">Voices come from Voice Forge. This tab is a placeholder for now.</p>;
    case 'name':
      return <NameTab />;
  }
}

/** Bottom-centre backdrop strip: four live thumbnails, Scene/Studio and Pose switches. */
function BackdropStrip() {
  const stage = stageView.value;
  const chosen = stage.backdrops.find((row) => row.id === stage.backdrop);
  return (
    <div class="cv2-strip" role="group" aria-label="Backdrop">
      <span class="cv2-chip">{stage.studio ? 'Studio check' : (chosen?.short ?? '')}</span>
      <div class="cv2-thumbs">
        {stage.backdrops.map((row) => {
          const on = row.id === stage.backdrop && !stage.studio;
          const thumb = stage.thumbs[row.id];
          return (
            <button
              key={row.id}
              type="button"
              class={`cv2-thumb cv2-thumb-${row.id}${on ? ' on' : ''}`}
              aria-pressed={on}
              aria-label={`Backdrop ${row.name}`}
              title={`${row.name} · colour read: ${row.colourRead}`}
              onClick={() => stageCommands.setBackdrop(row.id)}
            >
              {thumb ? <img src={thumb} alt="" draggable={false} /> : null}
              {on ? <span class="cv2-pip" aria-hidden="true" /> : null}
            </button>
          );
        })}
      </div>
      <div class="cv2-toggles">
        <button
          type="button"
          class={`cv2-switch${stage.studio ? ' on' : ''}`}
          aria-pressed={stage.studio}
          aria-label="Studio check lighting"
          onClick={() => stageCommands.setStudio(!stage.studio)}
        >
          <PixelIcon name="sun" />
          <span>{stage.studio ? 'Studio' : 'Scene'}</span>
          <span class="cv2-toggle" aria-hidden="true" />
        </button>
        <button
          type="button"
          class={`cv2-switch${stage.pose ? ' on' : ''}`}
          aria-pressed={stage.pose}
          aria-label="Pose"
          title={stage.pose ? `${stage.poseLabel} (${stage.poseMode})` : 'Pose'}
          onClick={() => stageCommands.setPose(!stage.pose)}
        >
          <PixelIcon name="pose" />
          <span>Pose</span>
          <span class="cv2-toggle" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

function CameraCluster() {
  return (
    <div class="cv2-cam" role="group" aria-label="Camera">
      <span class="cv2-cam-label">Cam</span>
      <button
        type="button"
        class="chip"
        aria-label="Zoom in"
        onClick={() => stageCommands.zoom(0.88)}
      >
        +
      </button>
      <button
        type="button"
        class="chip"
        aria-label="Zoom out"
        onClick={() => stageCommands.zoom(1.14)}
      >
        −
      </button>
      <button
        type="button"
        class="cv2-rot cv2-rot-left"
        aria-label="Rotate left"
        onClick={() => stageCommands.rotate(Math.PI / 6)}
      />
      <button
        type="button"
        class="cv2-rot cv2-rot-right"
        aria-label="Rotate right"
        onClick={() => stageCommands.rotate(-Math.PI / 6)}
      />
      <button type="button" class="chip" onClick={() => creatorCommands.frame('face')}>
        Face
      </button>
      <button type="button" class="chip" onClick={() => creatorCommands.frame('body')}>
        Body
      </button>
    </div>
  );
}

export function CreatorScreen() {
  const view = creatorView.value;
  const busy = creatorBusy.value;
  const source = creatorSource.value;
  const tab = creatorTab.value;
  const confirmLabel = view.intent === 'edit' ? 'Save avatar' : 'Take the road';
  if (view.paperdoll) {
    return <WardrobeScreen view={view} busy={busy} confirmLabel={confirmLabel} />;
  }
  const hairLabel = view.styles.find((style) => style.id === view.hairStyle)?.label ?? '—';
  const skinLabel = view.skins.find((item) => item.id === view.skin)?.label ?? '—';
  const tabLabel = TABS.find((row) => row.id === tab)?.label ?? '';
  return (
    <section class="creator creator-v2" data-surface="creator-v2">
      <div class="cv2-left">
        <div class="cv2-title">
          <h2 class="tb-heading">{view.intent === 'edit' ? 'Edit traveler' : 'New traveler'}</h2>
        </div>
        <nav class="cv2-tabs" role="tablist" aria-label="Creator categories">
          {TABS.map((row) => (
            <button
              key={row.id}
              type="button"
              role="tab"
              class={row.id === tab ? 'cv2-tab on' : 'cv2-tab'}
              aria-selected={row.id === tab}
              onClick={() => {
                creatorTab.value = row.id;
              }}
            >
              <PixelIcon name={row.id} />
              <span>{row.label}</span>
            </button>
          ))}
        </nav>
        <button
          type="button"
          class="cv2-tab cv2-random"
          onClick={() => creatorCommands.randomize()}
        >
          Randomize
        </button>
        <div class="cv2-undo">
          <button
            type="button"
            class="cv2-tab"
            disabled={!view.canUndo}
            onClick={() => creatorCommands.undo()}
          >
            Undo
          </button>
          <button
            type="button"
            class="cv2-tab"
            disabled={!view.canRedo}
            onClick={() => creatorCommands.redo()}
          >
            Redo
          </button>
        </div>
      </div>

      <CameraCluster />

      <div class="cv2-right">
        <div class="cv2-panel tb-scroll" role="tabpanel" aria-label={tabLabel}>
          <div class="cv2-panel-head">
            <span>{tabLabel}</span>
            {busy ? <span class="spinner" role="status" aria-label="Building avatar" /> : null}
            {source === 'placeholder' ? <span class="tag">Stand-in</span> : null}
          </div>
          {view.errors.map((error) => (
            <p class="note warn" key={error}>
              {skinText(error)}
            </p>
          ))}
          {view.warnings.map((warning) => (
            <p class="note" key={warning}>
              {skinText(warning)}
            </p>
          ))}
          <TabBody tab={tab} />
          {view.note ? <p class="note">{skinText(view.note)}</p> : null}
        </div>
        <dl class="cv2-summary" aria-label="Summary">
          <dt>Race</dt>
          <dd>{pretty(view.race)}</dd>
          <dt>Body</dt>
          <dd>{view.gender === 'f' ? 'Female' : 'Male'}</dd>
          <dt>Hair</dt>
          <dd>{hairLabel}</dd>
          <dt>Skin</dt>
          <dd>{skinLabel}</dd>
        </dl>
        <div class="cv2-confirm">
          <button type="button" class="action" onClick={() => creatorCommands.confirm()}>
            {confirmLabel}
          </button>
          <button type="button" class="action secondary" onClick={() => creatorCommands.cancel()}>
            Back
          </button>
        </div>
      </div>

      <BackdropStrip />
      {view.hash ? <p class="hash cv2-hash">Look {view.hash.slice(0, 8)}</p> : null}
    </section>
  );
}
