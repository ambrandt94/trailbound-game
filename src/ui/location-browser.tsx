/**
 * Location browser (dev only): every settlement and point of interest in the
 * chunk on show, and everything the generator knows about the one picked.
 * Lives in World Gen, which demo builds stub out, so none of this ships in
 * the demo. Visibility goes through `reveal()`. Gating is off (`REVEAL_GATING`),
 * so every field is shown.
 */
import './location-browser.css';
import { signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { FACE_NAMES } from '../core/planet';
import {
  contentsFor,
  type ChunkContents,
  type CountRow,
  type FactionRow,
  type Gap,
  type LocationRow,
  type PoiContents,
  type SettlementContents,
  type Share,
} from '../core/world/location-contents';
import type { FactionStanding } from '../core/world/factions';
import {
  DEV_CONTEXT,
  describeGate,
  fieldSpec,
  NEW_PLAYER_CONTEXT,
  REVEAL_GATING,
  reveal,
  type LocationField,
  type PlayerContext,
} from '../core/world/location-reveal';
import {
  wgBrowserOpen,
  wgBrowserTab,
  wgCommands,
  wgContents,
  wgLocation,
  wgRevealPreview,
} from './worldgen-state';
import { ExploreButton, ExploreNotes } from './explore-panel';
import { exploreCommands } from './explore-state';

type KindFilter = 'all' | 'settlement' | 'site' | 'poi';

const tab = wgBrowserTab;
const filter = signal('');
const kindFilter = signal<KindFilter>('all');

function pct(v: number): string {
  if (v > 0 && v < 0.01) return '<1%';
  return `${Math.round(v * 100)}%`;
}

function m2(v: number): string {
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(2)} km²`;
  if (v >= 10_000) return `${(v / 10_000).toFixed(1)} ha`;
  return `${Math.round(v)} m²`;
}

function title(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1).replaceAll('_', ' ') : s;
}

function ctx(): PlayerContext {
  return wgRevealPreview.value ? NEW_PLAYER_CONTEXT : DEV_CONTEXT;
}

/** One gated field row. Hidden fields still show their gate in preview. */
function F(props: {
  f: LocationField;
  place?: string;
  label?: string;
  children: ComponentChildren;
}) {
  const spec = fieldSpec(props.f);
  const gate = describeGate(props.f);
  const shown = reveal(props.f, ctx(), props.place);
  return (
    <>
      <dt title={`Prod gate: ${gate}`}>{props.label ?? spec.label}</dt>
      <dd data-field={props.f} data-hidden={shown ? undefined : 'yes'}>
        {shown ? props.children : <em class="lb-hidden">hidden — needs {gate}</em>}
      </dd>
    </>
  );
}

/** A gated block (lists, bars). */
function Block(props: {
  f: LocationField;
  place?: string;
  title?: string;
  children: ComponentChildren;
}) {
  const spec = fieldSpec(props.f);
  const gate = describeGate(props.f);
  const shown = reveal(props.f, ctx(), props.place);
  return (
    <div class="lb-block" data-field={props.f}>
      <h4 title={`Prod gate: ${gate}`}>{props.title ?? spec.label}</h4>
      {shown ? props.children : <p class="lb-hidden">hidden — needs {gate}</p>}
    </div>
  );
}

function Bars<T extends string | number>(props: { rows: Array<Share<T>>; max?: number }) {
  const rows = props.rows.slice(0, props.max ?? 12);
  if (!rows.length) return <p class="note">none</p>;
  return (
    <ul class="lb-bars">
      {rows.map((r) => (
        <li key={String(r.id)}>
          <span class="lb-bar-label">{r.label}</span>
          <span class="lb-bar">
            <span style={{ width: `${Math.max(1, r.share * 100)}%` }} />
          </span>
          <span class="lb-bar-val">{pct(r.share)}</span>
        </li>
      ))}
    </ul>
  );
}

function Counts(props: { rows: CountRow[]; label?: (id: string) => string }) {
  if (!props.rows.length) return <span>none</span>;
  return (
    <ul class="lb-counts">
      {props.rows.map((r) => (
        <li key={r.id}>
          <b>{r.count}</b> {props.label ? props.label(r.id) : r.label}
        </li>
      ))}
    </ul>
  );
}

function Gaps(props: { gaps: Gap[] }) {
  if (!props.gaps.length) return null;
  return (
    <Block f="gaps">
      <ul class="lb-gaps">
        {props.gaps.map((g) => (
          <li key={g.id} data-gap={g.id}>
            {g.text}
          </li>
        ))}
      </ul>
    </Block>
  );
}

function Standing(props: { st: FactionStanding }) {
  const st = props.st;
  if (st.alignment === 'unaligned') return <span>Unaligned (no faction reaches here)</span>;
  return (
    <>
      <b>{title(st.alignment)}</b>
      {st.shares.length ? (
        <ul class="lb-counts">
          {st.shares.slice(0, 4).map((x) => (
            <li key={x.id}>
              <b>{pct(x.share)}</b> {x.name}
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

function Factions(props: { rows: FactionRow[] }) {
  if (!props.rows.length) return <p class="note">none</p>;
  return (
    <table class="lb-table lb-factions">
      <thead>
        <tr>
          <th>Faction</th>
          <th>People</th>
          <th>Seat</th>
          <th>Size</th>
          <th>Leads</th>
          <th>Land</th>
        </tr>
      </thead>
      <tbody>
        {props.rows.map((f) => (
          <tr key={f.id} data-faction={f.id}>
            <td>{f.name}</td>
            <td>{title(f.culture)}</td>
            <td>
              <a href="#" onClick={(e) => (e.preventDefault(), select(f.seatId))}>
                {f.seatName}
              </a>
            </td>
            <td>{f.strength.toFixed(2)}</td>
            <td>
              {f.aligned} aligned, {f.contested} contested
            </td>
            <td>{pct(f.landShare)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function classLabel(r: LocationRow): string {
  if (r.kind === 'poi') return r.poiKind ? title(r.poiKind) : 'POI';
  const tier = r.tier && r.tier !== r.settlementClass ? ` · ${r.tier}` : '';
  return `${title(r.settlementClass)}${tier}`;
}

function select(id: string) {
  tab.value = 'place';
  wgCommands.selectLocation(id, true);
}

function ChunkTab(props: { c: ChunkContents }) {
  const c = props.c;
  const q = filter.value.trim().toLowerCase();
  const kind = kindFilter.value;
  const rows = c.rows.filter(
    (r) =>
      (kind === 'all' || r.kind === kind) &&
      (!q ||
        r.name.toLowerCase().includes(q) ||
        r.settlementClass.includes(q) ||
        (r.poiKind ?? '').includes(q) ||
        r.biomeLabel.toLowerCase().includes(q) ||
        r.culture.includes(q) ||
        (r.satelliteRole ?? '').includes(q)),
  );
  const sel = wgLocation.value;
  return (
    <div class="lb-tab" data-tab="chunk">
      <dl class="wg-stats">
        <dt>Chunk</dt>
        <dd>
          {c.chunk ? `${FACE_NAMES[c.chunk.face]} (${c.chunk.cx}, ${c.chunk.cy})` : 'whole map'}
        </dd>
        <dt>Map</dt>
        <dd>
          {c.tiles}² tiles of {c.tileM} m, {pct(c.land)} land
        </dd>
        <dt>Settlement gen</dt>
        <dd>{c.settlementGen}</dd>
        <dt>Places</dt>
        <dd>{c.byClass.map((r) => `${r.count} ${r.id}`).join(', ')}</dd>
      </dl>
      <Block f="chunkBiomes" title="Biomes (all tiles)">
        <Bars rows={c.biomes} />
      </Block>
      <Block f="chunkCultures" title="Cultures (settlements)">
        <Bars rows={c.cultures} />
      </Block>
      <Block f="territory" title="Territory by culture">
        <Bars rows={c.territory} />
      </Block>
      <Block f="territory" title="Territory by settlement biome">
        <Bars rows={c.territoryBiome} />
      </Block>
      <Block f="factions" title={`Factions (${c.factions.length})`}>
        <Factions rows={c.factions} />
        <p class="note">
          Influence is soft: a place can lean on one faction, be contested, or be unaligned.
        </p>
      </Block>
      <Block f="factions" title="Territory by faction influence">
        <Bars rows={c.factionTerritory} />
      </Block>
      <h4>
        Locations <span class="lb-count">{rows.length}</span>
      </h4>
      <div class="lb-filter">
        <input
          type="search"
          placeholder="Filter by name, class, biome…"
          aria-label="Filter locations"
          value={filter.value}
          onInput={(e) => (filter.value = e.currentTarget.value)}
        />
        <select
          aria-label="Location kind"
          value={kind}
          onChange={(e) => (kindFilter.value = e.currentTarget.value as KindFilter)}
        >
          <option value="all">All</option>
          <option value="settlement">Settlements</option>
          <option value="site">Sites</option>
          <option value="poi">Points of interest</option>
        </select>
      </div>
      <table class="lb-table">
        <thead>
          <tr>
            <th>Name</th>
            <th>Class</th>
            <th>Culture</th>
            <th>Biome</th>
            <th>Faction</th>
            <th>Of</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr
              key={r.id}
              data-kind={r.kind}
              class={r.id === sel ? 'on' : undefined}
              tabIndex={0}
              onClick={() => select(r.id)}
              onDblClick={() => {
                select(r.id);
                exploreCommands.explore(r.id);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') select(r.id);
              }}
            >
              <td>{r.name}</td>
              <td>
                {classLabel(r)}
                {r.satelliteRole ? <small> {r.satelliteRole}</small> : null}
              </td>
              <td>
                {r.kind === 'poi' ? '—' : title(r.culture)}
                {r.cultureDefaulted && r.kind !== 'poi' ? '*' : ''}
              </td>
              <td>{r.biomeLabel}</td>
              <td>
                {r.alignment === 'unaligned'
                  ? 'unaligned'
                  : r.faction
                    ? `${r.faction}${r.alignment === 'contested' ? ' (contested)' : ''}`
                    : ''}
              </td>
              <td>{r.satelliteOfName ?? ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p class="note">
        * culture not written by siting (default). Click a row or a pin on the map; double-click a
        row to explore it.
      </p>
      <Gaps gaps={c.gaps} />
    </div>
  );
}

function SettlementView(props: { s: SettlementContents }) {
  const s = props.s;
  const id = s.id;
  const b = s.buildings;
  const l = s.layout;
  const p = s.population;
  return (
    <div class="lb-tab" data-tab="place" data-place={id}>
      <h3 class="lb-name">{s.name}</h3>
      <dl class="wg-stats">
        <F f="class" place={id}>
          {title(s.settlementClass)} ({s.nodeKind}, {s.origin})
        </F>
        <F f="tier" place={id}>
          {s.tier ?? 'none'}
          {s.tierStubbed ? ` (placed as ${s.tierPlacedAs}: stub)` : ''}
        </F>
        <F f="culture" place={id}>
          {title(s.culture)}
          {s.cultureDefaulted ? ' (default)' : ''}
          {s.planCulture && s.planCulture !== s.culture ? `, plan rolled ${s.planCulture}` : ''}
          {s.cultureOverride ? `, override ${s.cultureOverride}` : ''}
        </F>
        <F f="biome" place={id}>
          {s.biomeLabel}
        </F>
        <F f="satellite" place={id}>
          {s.satelliteOfName ? (
            <a href="#" onClick={(e) => (e.preventDefault(), select(s.satelliteOf!))}>
              {s.satelliteOfName}
            </a>
          ) : (
            'independent'
          )}
          {s.satelliteRole ? ` — ${s.satelliteRole}` : ''}
        </F>
        <F f="landUse" place={id}>
          {s.landUse ?? 'none'}
        </F>
        <F f="size" place={id}>
          core {s.size.coreTiles} tiles ({m2(s.size.coreAreaM2)}), outskirts {s.size.outskirtsTiles}{' '}
          ({m2(s.size.outskirtsAreaM2)}), radius {s.size.radiusTiles}
        </F>
        <F f="population" place={id}>
          {p ? `${p.census} people` : 'no census (no plan)'}
        </F>
        {p ? (
          <F f="census" place={id}>
            {p.mode === 'bySize'
              ? `by buildings (${Math.round(p.occupancy)} housed)`
              : p.mode === 'perHouse'
                ? `${p.avg} per house`
                : `${p.avg} per place`}
            , {p.houses} dwellings, {p.homeSlots} home slots, {p.named} named + {p.crowd} crowd
          </F>
        ) : null}
        {s.faction ? (
          <F f="faction" place={id}>
            <Standing st={s.faction} />
          </F>
        ) : null}
        <F f="buildingCount" place={id}>
          {b
            ? `${b.count}${b.target ? ` (class range ${b.target[0]}–${b.target[1]})` : ''}`
            : 'none'}
        </F>
        <F f="buildingSet" place={id}>
          {l?.biomeSet ?? 'none'}
          {l?.biomeSetStubbed ? ` (stub of ${l.biomeSetStubOf})` : ''}
          {l?.roofMaterial ? `, ${l.roofMaterial} roofs` : ''}
        </F>
        <F f="ids" place={id}>
          {s.id} at ({Math.round(s.position.x)}, {Math.round(s.position.y)})
        </F>
      </dl>
      <Block f="footprintBiomes" place={id} title="Ground under the place">
        <Bars rows={s.footprintBiomes} />
      </Block>
      {b ? (
        <>
          <Block f="buildingRoles" place={id} title="Buildings by role">
            <Counts rows={b.byRole} />
            <p class="note">
              Groups: {b.byGroup.map((g) => `${g.count} ${g.id}`).join(', ')}
              {b.placeholders ? ` · ${b.placeholders} placeholder forms` : ''}
              {b.unassigned ? ` · ${b.unassigned} unassigned` : ''}
            </p>
          </Block>
          <Block f="buildingTypes" place={id} title="Buildings by type and form">
            <Counts rows={b.byType} />
            <p class="note">Forms: {b.byForm.map((g) => `${g.count} ${g.id}`).join(', ')}</p>
            <p class="note">Kits: {b.byKit.map((g) => `${g.count} ${g.id}`).join(', ')}</p>
          </Block>
        </>
      ) : null}
      {l ? (
        <Block f="layout" place={id} title="Layout">
          <dl class="wg-stats">
            <dt>Generation</dt>
            <dd>
              {l.gen}
              {l.v3 ? ' (layout v3)' : ' (layout v2)'}
              {l.planMs !== null ? `, planned in ${l.planMs} ms` : ''}
            </dd>
            <dt>Style</dt>
            <dd>
              {l.style ?? '—'}
              {l.curviness !== null ? `, curviness ${l.curviness.toFixed(2)}` : ''}
            </dd>
            <dt>Roads</dt>
            <dd>{l.roads.map((r) => `${r.count} ${r.id}`).join(', ') || 'none'}</dd>
            <dt>Districts</dt>
            <dd>{l.districts.map((d) => d.kind).join(', ') || 'none'}</dd>
            <dt>Wards</dt>
            <dd>
              {l.wards.length
                ? l.wards.map((w) => `${w.kind} (${w.quadrants})`).join(', ')
                : 'one area'}
            </dd>
            <dt>Zones</dt>
            <dd>{l.zones.map((z) => `${z.count} ${z.id}`).join(', ') || 'none'}</dd>
            <dt>Props</dt>
            <dd>{l.props.map((z) => `${z.count} ${z.id}`).join(', ') || 'none'}</dd>
            <dt>Plaza</dt>
            <dd>{l.plaza ? `${l.plaza.w}×${l.plaza.d} m` : 'none'}</dd>
            <dt>Respawn</dt>
            <dd>{l.respawn ?? 'none'}</dd>
          </dl>
        </Block>
      ) : null}
      {l ? (
        <Block f="defences" place={id}>
          <p>
            {l.defences.map((d) => `${d.count} ${d.id}`).join(', ') || 'none'}
            {l.walled ? ' · walled' : ''} · {l.gates} gate{l.gates === 1 ? '' : 's'}
          </p>
        </Block>
      ) : null}
      {s.satellites.length ? (
        <Block f="satellites" place={id}>
          <ul class="lb-counts">
            {s.satellites.map((x) => (
              <li key={x.id}>
                <a href="#" onClick={(e) => (e.preventDefault(), select(x.id))}>
                  {x.name}
                </a>{' '}
                {x.role ?? ''}
              </li>
            ))}
          </ul>
          <p class="note">Roles this biome allows: {s.satelliteRolesAllowed.join(', ')}</p>
        </Block>
      ) : null}
      <Block f="dropped" place={id} title={`Dropped lots (${s.dropped.count})`}>
        {s.dropped.notes.length ? (
          <ul class="lb-gaps">
            {s.dropped.notes.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
        ) : (
          <p class="note">{s.dropped.count ? 'No notes recorded.' : 'None dropped.'}</p>
        )}
      </Block>
      <Block f="warnings" place={id} title={`Warnings (${s.warnings.length})`}>
        {s.warnings.length ? (
          <ul class="lb-gaps">
            {s.warnings.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
        ) : (
          <p class="note">None.</p>
        )}
      </Block>
      <Block f="notes" place={id}>
        <ul class="lb-gaps">
          {s.notes.map((n, i) => (
            <li key={i}>{n}</li>
          ))}
        </ul>
      </Block>
      {b?.list.length ? (
        <Block f="buildingList" place={id} title={`Building list (${b.list.length})`}>
          <table class="lb-table lb-blist">
            <thead>
              <tr>
                <th>Role</th>
                <th>Type</th>
                <th>Form</th>
                <th>Size</th>
                <th>District</th>
              </tr>
            </thead>
            <tbody>
              {b.list.map((x, i) => (
                <tr key={i} data-placeholder={x.placeholder ? 'yes' : undefined}>
                  <td>{x.roleLabel}</td>
                  <td title={x.kit}>{x.type}</td>
                  <td>{x.form || '—'}</td>
                  <td>
                    {x.footW}×{x.footD}, {x.storeys}F
                  </td>
                  <td>{x.district}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Block>
      ) : null}
      <Gaps gaps={s.gaps} />
    </div>
  );
}

function PoiView(props: { p: PoiContents }) {
  const p = props.p;
  const id = p.id;
  return (
    <div class="lb-tab" data-tab="place" data-place={id}>
      <h3 class="lb-name">{p.name}</h3>
      <dl class="wg-stats">
        <F f="poiKind" place={id}>
          {title(p.poiKind)} (enters as a {p.placeKind})
        </F>
        <F f="biome" place={id}>
          {p.biomeLabel}
        </F>
        <F f="size" place={id}>
          radius {p.radiusTiles.toFixed(1)} tiles
        </F>
        <F f="nearest" place={id}>
          {p.nearest ? (
            <>
              <a href="#" onClick={(e) => (e.preventDefault(), select(p.nearest!.id))}>
                {p.nearest.name}
              </a>
              , {(p.nearest.distanceM / 1000).toFixed(1)} km
            </>
          ) : (
            'none'
          )}
        </F>
        {p.faction ? (
          <F f="faction" place={id}>
            <Standing st={p.faction} />
          </F>
        ) : null}
        <F f="poiStructure" place={id}>
          {p.structure.kind === 'cluster'
            ? `Cluster of ${p.structure.count} ${p.structure.count === 1 ? 'building' : 'buildings'}`
            : `${title(p.structure.kind)} with ${p.structure.count} ${p.structure.count === 1 ? 'chamber' : 'chambers'}`}
          : {p.structure.form}
          {p.structure.ruined ? ' (ruined)' : ''} · placeholder
        </F>
        <F f="poiLoot" place={id}>
          loot weight {p.lootWeight.toFixed(1)} by type · {p.loot.length} loot stashes ·{' '}
          {p.resources.length} resource nodes (not populated yet)
        </F>
        <F f="ids" place={id}>
          {p.id}, seed {p.seed}, at ({Math.round(p.position.x)}, {Math.round(p.position.y)})
        </F>
      </dl>
      <Gaps gaps={p.gaps} />
    </div>
  );
}

function PlaceTab(props: { c: ChunkContents }) {
  const id = wgLocation.value;
  const hit = id ? contentsFor(props.c, id) : null;
  if (!hit) {
    return <p class="note">Pick a settlement or point of interest from the list or the map.</p>;
  }
  const name = 'settlement' in hit ? hit.settlement.name : hit.poi.name;
  return (
    <>
      <ExploreButton id={id!} name={name} />
      {'settlement' in hit ? <SettlementView s={hit.settlement} /> : <PoiView p={hit.poi} />}
    </>
  );
}

export function LocationBrowser() {
  const c = wgContents.value;
  if (!c) return null;
  const open = wgBrowserOpen.value;
  const t = wgLocation.value ? tab.value : 'chunk';
  return (
    <aside
      class="wg-locations tb-scroll"
      aria-label="Location browser"
      data-open={open ? 'yes' : 'no'}
      onKeyDown={(e) => e.stopPropagation()}
      onKeyUp={(e) => e.stopPropagation()}
    >
      <header class="lb-head">
        <h3>Location browser</h3>
        <span class="wg-tag">dev</span>
        <button
          type="button"
          class="action secondary lb-collapse"
          aria-expanded={open}
          onClick={() => (wgBrowserOpen.value = !open)}
        >
          {open ? 'Hide' : 'Show'}
        </button>
      </header>
      {open ? (
        <>
          <nav class="lb-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={t === 'chunk'}
              class={t === 'chunk' ? 'on' : undefined}
              onClick={() => (tab.value = 'chunk')}
            >
              Chunk
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={t === 'place'}
              class={t === 'place' ? 'on' : undefined}
              disabled={!wgLocation.value}
              onClick={() => (tab.value = 'place')}
            >
              {wgLocation.value
                ? (c.rows.find((r) => r.id === wgLocation.value)?.name ?? 'Place')
                : 'Place'}
            </button>
          </nav>
          {REVEAL_GATING ? (
            <label class="wg-check lb-preview">
              <input
                type="checkbox"
                checked={wgRevealPreview.value}
                aria-label="Preview as a new player"
                onChange={(e) => (wgRevealPreview.value = e.currentTarget.checked)}
              />
              Preview as a new player (prod gating draft)
            </label>
          ) : null}
          {t === 'chunk' ? <ChunkTab c={c} /> : <PlaceTab c={c} />}
          <ExploreNotes locationId={wgLocation.value} />
        </>
      ) : null}
    </aside>
  );
}
