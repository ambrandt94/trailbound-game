// Clip pack loader (cfq/1) for Character Forge bodies on the v2 skeleton (cf-humanoid-29).
// Opt-in through VITE_CF_PRIVATE_ANIM_URL. When that URL is unset or the pack cannot be read,
// loadPrivatePack resolves { ok: false } and does not throw.
// The only dependency is the THREE instance passed in. Browsers and Node 18+ provide
// DecompressionStream; an older host can pass opts.inflate.
export const PACK_FORMAT = 'cfq/1';
export const LOADER_VERSION = '1.0.0';
const MAGIC = [0x89, 0x51, 0x9c, 0x2e],
  KEY = 0x5ec7a11d,
  FPS = 30,
  QS = 32767,
  TS = 100000;
// Race scale (cf-runtime race `scale`, measured from 2.6.0) used only when a body has no CF_Walk reference clip to measure it from.
const RACE_SCALE = {
  human: 1,
  wood_elf: 1,
  dark_elf: 1,
  great_elf: 1,
  mousefolk: 0.455,
  tiefling: 1,
  halfling: 0.78,
  gnome: 0.7,
  dwarf: 0.8,
  goliath: 1.26,
  firbolg: 1.2,
  orc: 1.18,
  goblin: 0.66,
  kobold: 0.63,
  imp: 0.455,
  pixie: 0.455,
  dragonborn: 1.12,
};
const REF_WALK = { n: 99, sumAbs: 0.20636400076909922 }; // human CF_Walk Root.position (S = 1) in cf-runtime 2.6.0

export class PackError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
    this.name = 'PackError';
  }
}

/** Value of VITE_CF_PRIVATE_ANIM_URL when bundled by Vite (else undefined). Pass the value yourself if your bundler differs. */
export function envPackUrl() {
  try {
    return (import.meta.env && import.meta.env.VITE_CF_PRIVATE_ANIM_URL) || undefined;
  } catch {
    return undefined;
  }
}

/** Resolve an absolute or relative URL against `origin` (default location.origin / document.baseURI). Throws PackError('url') when a relative URL has no origin. */
export function resolvePackUrl(url, origin) {
  if (!url || typeof url !== 'string')
    throw new PackError('unset', 'private clip pack URL is not set (VITE_CF_PRIVATE_ANIM_URL)');
  if (/^[a-z][a-z0-9+.-]*:/i.test(url)) return new URL(url).href;
  const base =
    origin ||
    (typeof location !== 'undefined' && location.origin && location.origin !== 'null'
      ? location.origin
      : null) ||
    (typeof document !== 'undefined' ? document.baseURI : null);
  if (!base)
    throw new PackError(
      'url',
      'relative pack URL ' + url + ' needs an origin (no location.origin; pass opts.origin)',
    );
  return new URL(url, base).href;
}

/** Fetch + decode. Resolves { ok: true, pack, url, bytes, fetchMs, decodeMs } or { ok: false, reason, message, url }. Never rejects.
 *  reason: 'unset' | 'url' | 'access' (redirect / HTML login page, e.g. Cloudflare Access) | 'http' | 'network' | 'format' | 'corrupt' | 'aborted' | 'error' */
export async function loadPrivatePack(opts = {}) {
  const { THREE, signal, inflate, quiet } = opts;
  let url = null;
  const fail = (reason, message) => {
    const r = { ok: false, reason, message, url };
    if (!quiet && reason !== 'unset' && typeof console !== 'undefined')
      console.warn('[cf-pack] private clip pack unavailable (' + reason + '): ' + message);
    return r;
  };
  try {
    if (!THREE || !THREE.AnimationClip) return fail('error', 'pass { THREE }');
    const raw = opts.url !== undefined ? opts.url : envPackUrl();
    if (!raw) return fail('unset', 'VITE_CF_PRIVATE_ANIM_URL is not set: private clips disabled');
    url = resolvePackUrl(raw, opts.origin);
    const f = opts.fetch || globalThis.fetch;
    if (!f) return fail('network', 'no fetch available');
    const t0 = now();
    let r;
    try {
      r = await f(url, {
        credentials: opts.credentials || 'same-origin',
        redirect: 'manual',
        cache: opts.cache || 'default',
        signal,
      });
    } catch (e) {
      return fail(
        e && e.name === 'AbortError' ? 'aborted' : 'network',
        String((e && e.message) || e),
      );
    }
    if (r.type === 'opaqueredirect' || (r.status >= 300 && r.status < 400) || r.redirected)
      return fail(
        'access',
        'pack request was redirected (status ' + r.status + '): not signed in to Access?',
      );
    if (!r.ok)
      return fail(r.status === 401 || r.status === 403 ? 'access' : 'http', 'HTTP ' + r.status);
    const ct = ((r.headers && r.headers.get && r.headers.get('content-type')) || '').toLowerCase();
    if (/text\/html|application\/xhtml/.test(ct))
      return fail('access', 'got an HTML page (' + ct + ') instead of the pack: Access login?');
    const buf = await r.arrayBuffer();
    const fetchMs = now() - t0;
    const head = new Uint8Array(buf, 0, Math.min(64, buf.byteLength)),
      txt = String.fromCharCode(...head)
        .trimStart()
        .toLowerCase();
    if (txt.startsWith('<!doctype') || txt.startsWith('<html') || txt.startsWith('<'))
      return fail('access', 'got HTML instead of the pack: Access login?');
    const t1 = now();
    const pack = await decodePack(buf, THREE, { inflate });
    const decodeMs = now() - t1;
    pack.stats.fetchMs = fetchMs;
    pack.stats.decodeMs = decodeMs;
    pack.stats.url = url;
    return { ok: true, pack, url, bytes: buf.byteLength, fetchMs, decodeMs };
  } catch (e) {
    return fail(
      e instanceof PackError ? e.code : e && e.name === 'AbortError' ? 'aborted' : 'error',
      String((e && e.message) || e),
    );
  }
}

const now = () => (globalThis.performance ? performance.now() : Date.now());
async function inflateDefault(u8) {
  if (typeof DecompressionStream === 'undefined')
    throw new PackError('error', 'no DecompressionStream: pass opts.inflate(u8) -> Uint8Array');
  const s = new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

/** Decode container bytes (ArrayBuffer | Uint8Array) into a Pack. Throws PackError('format' | 'corrupt'). */
export async function decodePack(bytes, THREE, o = {}) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const t0 = now();
  if (u8.length < 24 || MAGIC.some((m, i) => u8[i] !== m))
    throw new PackError('format', 'not a cfq/1 pack');
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (u8[4] !== 2) throw new PackError('format', 'unsupported pack version ' + u8[4]);
  const nonce = dv.getUint32(8, true),
    plainLen = dv.getUint32(12, true),
    bodyLen = dv.getUint32(16, true),
    fnv = dv.getUint32(20, true);
  if (24 + bodyLen !== u8.length)
    throw new PackError('corrupt', 'pack length mismatch (truncated?)');
  const body = u8.slice(24);
  let s = (KEY ^ nonce) >>> 0 || 1;
  for (let i = 0; i < body.length; i++) {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    body[i] ^= (s >>> 11) & 0xff;
  }
  let plain;
  try {
    plain = await (o.inflate || inflateDefault)(body);
  } catch (e) {
    throw e instanceof PackError
      ? e
      : new PackError('corrupt', 'pack does not inflate: ' + ((e && e.message) || e));
  }
  if (plain.length !== plainLen) throw new PackError('corrupt', 'pack size mismatch');
  let h = 0x811c9dc5;
  for (let i = 0; i < plain.length; i++) h = Math.imul(h ^ plain[i], 0x01000193) >>> 0;
  if (h !== fnv) throw new PackError('corrupt', 'pack checksum mismatch');
  if (plain[0] !== 0x43 || plain[1] !== 0x46 || plain[2] !== 0x51 || plain[3] !== 0x32)
    throw new PackError('format', 'bad inner tag');
  const pv = new DataView(plain.buffer, plain.byteOffset, plain.byteLength);
  const st = [];
  let p = 4;
  for (let k = 0; k < 4; k++) {
    const n = pv.getUint32(p, true);
    p += 4;
    st.push([p, n]);
    p += n;
    while (p % 4) p++;
  }
  const ab = plain.byteOffset % 4 ? plain.slice().buffer : plain.buffer,
    b0 = plain.byteOffset % 4 ? 0 : plain.byteOffset;
  const I = { b: plain, p: st[0][0] },
    TM = new Uint8Array(ab, b0 + st[1][0], st[1][1]),
    RQ = new Int16Array(ab, b0 + st[2][0], st[2][1] / 2),
    TR = new Int32Array(ab, b0 + st[3][0], st[3][1] / 4),
    td = new TextDecoder();
  const vu = (S) => {
    let v = 0,
      sh = 0,
      b;
    do {
      b = S.b[S.p++];
      v += (b & 0x7f) * 2 ** sh;
      sh += 7;
    } while (b & 0x80);
    return v;
  };
  const str = (S) => {
    const n = vu(S);
    const r = td.decode(S.b.subarray(S.p, S.p + n));
    S.p += n;
    return r;
  };
  const joints = [];
  const nj = I.b[I.p++];
  for (let i = 0; i < nj; i++) joints.push(str(I));
  const cats = [];
  for (let i = 0, n = vu(I); i < n; i++) cats.push({ id: str(I), group: str(I), label: str(I) });
  const clips = new Map(),
    list = [];
  let oT = 0,
    oR = 0,
    oP = 0;
  for (let c = 0, n = vu(I); c < n; c++) {
    const name = str(I),
      fl = I.b[I.p++],
      g = fl & 1 ? 'F' : 'M',
      loop = !!(fl & 2),
      cat = cats[vu(I)].id,
      frames = vu(I),
      nt = vu(I),
      tracks = [];
    for (let t = 0; t < nt; t++) {
      const joint = joints[I.b[I.p++]],
        kind = I.b[I.p++],
        nk = vu(I);
      tracks.push({
        name: joint + (kind === 0 ? '.quaternion' : '.position'),
        kind,
        nk,
        oT,
        oV: kind === 0 ? oR : oP,
      });
      oT += nk;
      if (kind === 0) oR += nk * 4;
      else oP += nk * 3;
    }
    const e = { name, gender: g, loop, category: cat, duration: frames / FPS, tracks };
    clips.set(g + ':' + name, e);
    list.push(e);
  }
  if (I.p !== st[0][0] + st[0][1] || oT !== TM.length || oR !== RQ.length || oP !== TR.length)
    throw new PackError('corrupt', 'pack stream length mismatch');
  const streams = { TM, RQ, TR };
  return new Pack(THREE, list, clips, cats, streams, {
    bytes: u8.length,
    plainBytes: plainLen,
    clips: list.length,
    decodeMs: now() - t0,
  });
}

const ALIAS = (n) => (n.startsWith('KI_') ? n : 'KI_' + n);
const NORM = (n) =>
  ALIAS(String(n))
    .replace(/\s*-\s*/g, '_')
    .replace(/\s+/g, '_')
    .toLowerCase(); // 'KI_SitGround01 - Loop' == 'SitGround01_Loop' == 'kI_sitground01_loop'
export class Pack {
  constructor(THREE, list, map, cats, streams, stats) {
    this.THREE = THREE;
    this._s = streams;
    this._list = list;
    this._map = map;
    this._cats = cats;
    this._cache = new Map();
    this._norm = new Map();
    for (const e of list) this._norm.set(e.gender + ':' + NORM(e.name), e);
    this.stats = stats;
    this.format = PACK_FORMAT;
  }
  /** [{ name, gender: 'M'|'F', genders, loop, category, duration }] (one row per name; genders = which bodies have it). Filter: { gender, category, group } */
  listClips(f = {}) {
    const by = new Map();
    for (const e of this._list) {
      if (f.category && e.category !== f.category) continue;
      if (f.group && (this._cats.find((c) => c.id === e.category) || {}).group !== f.group)
        continue;
      if (f.gender && e.gender !== f.gender) continue;
      const r = by.get(e.name);
      if (r) r.genders.push(e.gender);
      else
        by.set(e.name, {
          name: e.name,
          loop: e.loop,
          category: e.category,
          duration: e.duration,
          genders: [e.gender],
        });
    }
    return [...by.values()];
  }
  /** [{ id, group, label, count }] */
  categories() {
    return this._cats.map((c) => ({ ...c, count: this.listClips({ category: c.id }).length }));
  }
  /** exact name, then without the KI_ prefix, then loose ('_' == ' - ', any case); falls back to the other body type for the one gender-only take (F IdleDamage01) */
  _entry(name, g) {
    const n = String(name),
      o = g === 'F' ? 'M' : 'F',
      N = NORM(n);
    return (
      this._map.get(g + ':' + n) ||
      this._map.get(g + ':' + ALIAS(n)) ||
      this._norm.get(g + ':' + N) ||
      this._map.get(o + ':' + n) ||
      this._map.get(o + ':' + ALIAS(n)) ||
      this._norm.get(o + ':' + N) ||
      null
    );
  }
  has(name, o = {}) {
    return !!this._entry(name, genderOf(o));
  }
  /** Raw THREE.AnimationClip (rig space, unscaled Root.position) for { gender: 'M'|'F' } or { body } / { bodyType }. Cached; clone before mutating. null if unknown. */
  getClip(name, o = {}) {
    const e = this._entry(name, genderOf(o));
    if (!e) return null;
    const k = e.gender + ':' + e.name;
    let c = this._cache.get(k);
    if (!c) {
      const T = this.THREE;
      c = new T.AnimationClip(
        e.name,
        e.duration,
        e.tracks.map((t) => {
          const { times, values } = decodeTrack(this._s, t);
          return t.kind === 0
            ? new T.QuaternionKeyframeTrack(t.name, times, values)
            : new T.VectorKeyframeTrack(t.name, times, values);
        }),
      );
      c.userData = {
        license: 'Kevin Iglesias (licensed, private game pack: not redistributable)',
        loop: e.loop,
        category: e.category,
        gender: e.gender,
        pack: PACK_FORMAT,
      };
      this._cache.set(k, c);
    }
    return c;
  }
  /** Body-ready clip (same prep as cf-runtime's own KI path: Root.position x race scale, race tail sway, flyer wing flap). */
  prepare(name, body, o = {}) {
    const raw = this.getClip(name, { body });
    if (!raw) return null;
    return prepFor(this.THREE, raw, body, o);
  }
  /** Add clips to body.clips (default: all clips for the body's gender) so body.play(name) works. Re-run after body.setRecipe() rebuilds. Returns names added. */
  attach(body, names, o = {}) {
    const clips = body && body.clips;
    if (!clips) throw new PackError('error', 'attach needs a cf-runtime Body');
    const g = genderOf({ body }),
      want = names ? [].concat(names) : this.listClips({ gender: g }).map((c) => c.name),
      out = [];
    for (const n of want) {
      const e = this._entry(n, g);
      if (!e) continue;
      if (
        clips[e.name] &&
        !o.override &&
        clips[e.name].userData?.pack === PACK_FORMAT &&
        clips[e.name].userData?.forBody === body
      ) {
        out.push(e.name);
        continue;
      }
      if (clips[e.name] && !o.override && clips[e.name].userData?.pack !== PACK_FORMAT) continue;
      const k = this.prepare(e.name, body, o);
      clips[e.name] = k;
      out.push(e.name);
    }
    return out;
  }
  /** Attach one clip on demand and play it through body.play (crossfade/timeScale as body.play). Loop flag from the pack unless opts.loop given. Returns the AnimationAction or null. */
  play(body, name, opts = {}) {
    const n = this.attach(body, [name], opts)[0];
    if (!n) return null;
    const a = body.play(n, opts);
    const T = this.THREE;
    const loop = opts.loop !== undefined ? opts.loop : body.clips[n].userData.loop;
    if (a && T.LoopOnce !== undefined) {
      if (loop) a.setLoop(T.LoopRepeat, Infinity);
      else {
        a.setLoop(T.LoopOnce, 1);
        a.clampWhenFinished = true;
      }
    }
    return a;
  }
}
function decodeTrack(S, t) {
  const nk = t.nk,
    times = new Float32Array(nk);
  let f = 0;
  for (let k = 0; k < nk; k++) {
    f += S.TM[t.oT + k];
    times[k] = f / FPS;
  }
  if (t.kind === 1) {
    const v = new Float32Array(nk * 3);
    for (let c = 0; c < 3; c++) {
      let a = 0;
      const o = t.oV + c * nk;
      for (let k = 0; k < nk; k++) {
        a += S.TR[o + k];
        v[k * 3 + c] = a / TS;
      }
    }
    return { times, values: v };
  }
  const v = new Float32Array(nk * 4);
  for (let c = 0; c < 4; c++) {
    let a = 0;
    const o = t.oV + c * nk;
    for (let k = 0; k < nk; k++) {
      a = ((a + S.RQ[o + k] + 32768) & 0xffff) - 32768;
      v[k * 4 + c] = a / QS;
    }
  }
  for (let k = 0; k < nk; k++) {
    const o4 = k * 4,
      l = Math.hypot(v[o4], v[o4 + 1], v[o4 + 2], v[o4 + 3]) || 1;
    v[o4] /= l;
    v[o4 + 1] /= l;
    v[o4 + 2] /= l;
    v[o4 + 3] /= l;
  }
  return { times, values: v };
}
/** Decode every clip now (otherwise clips decode lazily on first getClip). Returns ms. */
export function warmAll(pack) {
  const t = now();
  for (const e of pack._list) pack.getClip(e.name, { gender: e.gender });
  return now() - t;
}
function genderOf(o) {
  if (o.gender === 'M' || o.gender === 'F') return o.gender;
  const bt = o.bodyType || (o.body && o.body.info && o.body.info.bodyType);
  return bt === 'fem' ? 'F' : 'M';
}
function raceScale(body, o) {
  if (o.scale) return o.scale;
  const C = body.clips,
    ref =
      C.CF_Walk ||
      (C.Walk && C.Walk.userData && C.Walk.userData.license === 'CF-authored' ? C.Walk : null);
  const t = ref && ref.tracks.find((t) => t.name === 'Root.position');
  if (t && t.values.length === REF_WALK.n) {
    let s = 0;
    for (const x of t.values) s += Math.abs(x);
    return s / REF_WALK.sumAbs;
  }
  return RACE_SCALE[body.info && body.info.race] || 1;
}
function prepFor(THREE, raw, body, o) {
  const C = body.clips,
    S = raceScale(body, o),
    idle = C.CF_Idle || C.Idle,
    tracks = [];
  for (const t of raw.tracks) {
    if (/^Tail_/.test(t.name)) continue;
    if (t.name.endsWith('.quaternion')) tracks.push(t.clone());
    else if (t.name === 'Root.position') {
      const q = t.clone();
      q.values = Float32Array.from(t.values, (x) => x * S);
      tracks.push(q);
    }
  }
  const known = new Set(tracks.map((t) => t.name.split('.')[0])),
    D = raw.duration;
  if (idle)
    for (const t of idle.tracks) {
      const node = t.name.split('.')[0];
      if (/^Tail_/.test(node)) tracks.push(t.clone());
      else if (
        !known.has(node) &&
        t.name.endsWith('.quaternion') &&
        t.times.length > 1 &&
        (t.times.length - 1) % 16 === 0
      ) {
        // flyer wing-mesh flap (cf-runtime withWings): 16 samples per cycle
        const c0 = (t.times.length - 1) / 16,
          hz = c0 / idle.duration,
          cyc = Math.max(1, Math.round(D * hz)),
          n = cyc * 16,
          T = new Float32Array(n + 1),
          V = new Float32Array((n + 1) * 4);
        for (let i = 0; i <= n; i++) {
          T[i] = (D * i) / n;
          V.set(t.values.subarray((i % 16) * 4, (i % 16) * 4 + 4), i * 4);
        }
        tracks.push(new THREE.QuaternionKeyframeTrack(t.name, T, V));
      }
    }
  const k = new THREE.AnimationClip(raw.name, D, tracks);
  k.userData = { ...raw.userData, scale: S, forBody: body };
  return k;
}
export default {
  warmAll,
  loadPrivatePack,
  decodePack,
  resolvePackUrl,
  envPackUrl,
  PackError,
  PACK_FORMAT,
  LOADER_VERSION,
};
