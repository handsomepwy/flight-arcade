// Visual effects: ADOFAI visual events (camera, flashes, track colours and animation,
// bloom, filters...), automatic choreography for levels that have none, and the
// music-energy envelope that drives it. Pure state: the engine asks for values at time t.
//
// Time t is level time in seconds (music time - offset), the same clock as tile.start.

export const VISUAL_EVENTS = new Set([
  'MoveCamera', 'Flash', 'CustomBackground', 'ColorTrack', 'RecolorTrack', 'MoveTrack', 'AnimateTrack',
  'ShakeScreen', 'Bloom', 'SetFilter', 'HallOfMirrors', 'ScalePlanets',
]);
export const VISUAL_SETTINGS = [
  'trackColor', 'secondaryTrackColor', 'trackColorType', 'trackColorAnimDuration', 'trackColorPulse', 'trackPulseLength',
  'trackStyle', 'trackAnimation', 'beatsAhead', 'trackDisappearAnimation', 'beatsBehind', 'backgroundColor',
  'relativeTo', 'position', 'rotation', 'zoom',
];
// dropped in Light mode (and Off)
const HEAVY = new Set(['Bloom', 'ShakeScreen', 'SetFilter', 'HallOfMirrors']);
// dropped in Off mode
const MOTION = new Set(['MoveCamera', 'Flash', 'CustomBackground', 'ScalePlanets', ...HEAVY]);

// ---------- easing ----------
const PI = Math.PI;
const bounceOut = (x) => {
  const n = 7.5625, d = 2.75;
  if (x < 1 / d) return n * x * x;
  if (x < 2 / d) return n * (x -= 1.5 / d) * x + 0.75;
  if (x < 2.5 / d) return n * (x -= 2.25 / d) * x + 0.9375;
  return n * (x -= 2.625 / d) * x + 0.984375;
};
const IN = {
  Sine: (x) => 1 - Math.cos(x * PI / 2), Quad: (x) => x * x, Cubic: (x) => x * x * x, Quart: (x) => x ** 4, Quint: (x) => x ** 5,
  Expo: (x) => (x <= 0 ? 0 : 2 ** (10 * x - 10)), Circ: (x) => 1 - Math.sqrt(Math.max(0, 1 - x * x)),
  Back: (x) => 2.70158 * x * x * x - 1.70158 * x * x,
  Elastic: (x) => (x <= 0 || x >= 1 ? x : -(2 ** (10 * x - 10)) * Math.sin((x * 10 - 10.75) * (2 * PI / 3))),
  Bounce: (x) => 1 - bounceOut(1 - x),
};
const linear = (x) => x;
const easeCache = new Map();
export function ease(name) {
  if (!name || name === 'Linear' || name === 'Unset') return linear;
  let f = easeCache.get(name);
  if (f) return f;
  const m = /^(InOut|In|Out)(\w+)$/.exec(name);
  const fi = m && IN[m[2]];
  if (!fi) f = linear;
  else if (m[1] === 'In') f = fi;
  else if (m[1] === 'Out') f = (x) => 1 - fi(1 - x);
  else f = (x) => (x < 0.5 ? fi(2 * x) / 2 : 1 - fi(2 - 2 * x) / 2);
  easeCache.set(name, f);
  return f;
}

// ---------- colour ----------
export function parseColor(s, fallback = [255, 255, 255, 1]) {
  if (Array.isArray(s)) return s;
  const h = String(s ?? '').replace(/^#/, '').trim();
  if (!/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(h)) return fallback;
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1];
}
export const mixC = (a, b, p) => [a[0] + (b[0] - a[0]) * p, a[1] + (b[1] - a[1]) * p, a[2] + (b[2] - a[2]) * p, a[3] + (b[3] - a[3]) * p];
export const css = (c, am = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${Math.max(0, Math.min(1, c[3] * am)).toFixed(3)})`;
export const shade = (c, f) => [c[0] * f, c[1] * f, c[2] * f, c[3]];
function hsv(h, s, v) {
  const i = Math.floor(h * 6), f = h * 6 - i, p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  const [r, g, b] = [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][((i % 6) + 6) % 6];
  return [r * 255, g * 255, b * 255, 1];
}
const frac = (x) => x - Math.floor(x);

// ---------- tweens ----------
export class Tw {
  constructor(v) { this.a = v; this.b = v; this.t0 = -1e9; this.d = 0; this.e = linear; }
  at(t) {
    if (t <= this.t0) return this.a;
    if (this.d <= 0 || t >= this.t0 + this.d) return this.b;
    return this.a + (this.b - this.a) * this.e((t - this.t0) / this.d);
  }
  to(t, v, d, e) { this.a = this.at(t); this.b = v; this.t0 = t; this.d = d; this.e = e || linear; }
}
class CTw {
  constructor(c) { this.a = c; this.b = c; this.t0 = -1e9; this.d = 0; this.e = linear; }
  at(t) {
    if (t <= this.t0) return this.a;
    if (this.d <= 0 || t >= this.t0 + this.d) return this.b;
    return mixC(this.a, this.b, this.e((t - this.t0) / this.d));
  }
  to(t, c, d, e) { this.a = this.at(t); this.b = c; this.t0 = t; this.d = d; this.e = e || linear; }
}

// ---------- music energy ----------
const envCache = new WeakMap();
// Returns { env: Float32Array 0..1 (smoothed loudness), hop } indexed by music time.
export function energyEnvelope(buffer) {
  if (!buffer) return null;
  if (envCache.has(buffer)) return envCache.get(buffer);
  const sr = buffer.sampleRate, hop = 0.05, step = Math.max(1, Math.round(sr / 11025));
  const n = Math.floor(buffer.duration / hop);
  const chans = []; for (let c = 0; c < Math.min(2, buffer.numberOfChannels); c++) chans.push(buffer.getChannelData(c));
  const raw = new Float32Array(n);
  const per = Math.round(hop * sr);
  for (let i = 0; i < n; i++) {
    let s = 0, c = 0;
    const a = i * per, b = Math.min(a + per, chans[0].length);
    for (const ch of chans) for (let j = a; j < b; j += step) { s += ch[j] * ch[j]; c++; }
    raw[i] = Math.sqrt(s / Math.max(1, c));
  }
  const sorted = Float32Array.from(raw).sort();
  const lo = sorted[Math.floor(n * 0.1)] || 0, hi = sorted[Math.floor(n * 0.97)] || 1;
  const env = new Float32Array(n);
  let v = 0;
  for (let i = 0; i < n; i++) {
    const x = Math.max(0, Math.min(1, (raw[i] - lo) / Math.max(1e-6, hi - lo)));
    v += (x - v) * (x > v ? 0.5 : 0.06); // fast attack, slow release
    env[i] = v;
  }
  const out = { env, hop };
  envCache.set(buffer, out);
  return out;
}

// ---------- palettes for the automatic choreography ----------
const PALETTES = [
  { bg: '0b0f1a', c1: '4a5ea8', c2: '7f93e0', star: 'c9d3f5' }, // midnight
  { bg: '1a0b16', c1: 'ff7a59', c2: 'ffc36b', star: 'ffd2b0' }, // sunset
  { bg: '03151c', c1: '1fb5d6', c2: '8ff0ff', star: 'b0f2ff' }, // ocean
  { bg: '0e0519', c1: 'c34bff', c2: 'ff5fc8', star: 'f0b8ff' }, // neon
  { bg: '06150e', c1: '3fcf8e', c2: 'c9f27a', star: 'c8ffd9' }, // forest
  { bg: '15100a', c1: 'debb7b', c2: 'fff1c9', star: 'ffe9b8' }, // classic gold
  { bg: '170707', c1: 'ff4d5e', c2: 'ff9f5a', star: 'ffc0b8' }, // ember
];

const APPEAR_ANIM = 0.45; // seconds for a tile to animate in / out

// RepeatEvents: copies the tagged events on the same floor every `interval` beats
// (or every `floorCount` floors), `repetitions` times.
export function expandRepeats(actions, kinds = VISUAL_EVENTS) {
  const reps = actions.filter((a) => a.eventType === 'RepeatEvents');
  if (!reps.length) return actions;
  const out = [...actions];
  for (const r of reps) {
    const tags = String(r.tag ?? '').split(/\s+/).filter(Boolean);
    if (!tags.length) continue;
    const n = Math.min(256, Math.max(0, Math.round(Number(r.repetitions) || 0)));
    const byFloor = r.repeatType === 'Floor';
    const iv = Number(byFloor ? r.floorCount : r.interval) || 0;
    if (!n || iv <= 0) continue;
    for (const a of actions) {
      if (a === r || a.floor !== r.floor || !kinds.has(a.eventType)) continue;
      const at = String(a.eventTag ?? '').split(/\s+/);
      if (!tags.some((t) => at.includes(t))) continue;
      for (let k = 1; k <= n; k++) {
        out.push(byFloor ? { ...a, floor: a.floor + Math.round(iv) * k } : { ...a, angleOffset: (Number(a.angleOffset) || 0) + iv * 180 * k });
      }
    }
  }
  return out;
}

// Events of the given kinds that play on their own: repeats expanded, and events that only exist to be
// triggered by SetConditionalEvents (e.g. tagged "fail" for the loss screen) left out.
export function liveActions(actions, kinds) {
  const cond = new Set();
  for (const a of actions) {
    if (a.eventType !== 'SetConditionalEvents') continue;
    for (const [k, v] of Object.entries(a)) if (k.endsWith('Tag') && typeof v === 'string' && v !== 'NONE') for (const t of v.split(/\s+/)) if (t) cond.add(t);
  }
  const ok = (a) => { const tags = String(a.eventTag ?? '').split(/\s+/).filter(Boolean); return !tags.length || !tags.every((t) => cond.has(t)); };
  return expandRepeats(actions.filter((a) => a.eventType === 'RepeatEvents' || (kinds.has(a.eventType) && ok(a))), kinds)
    .filter((a) => a.eventType !== 'RepeatEvents');
}

// ---------- Fx ----------
export class Fx {
  // level: { settings, actions }, chart: compiled chart, buffer: AudioBuffer|null, mode: 'full'|'lite'|'off'
  constructor(level, chart, buffer, mode = 'full') {
    this.mode = mode;
    this.chart = chart;
    this.tiles = chart.tiles;
    const n = this.tiles.length;
    const s = level.settings || {};
    this.ticks = Math.max(0, Number(s.countdownTicks ?? 4) || 0);
    this.offset = chart.offset;
    this.energy = mode === 'off' ? null : energyEnvelope(buffer);
    let actions = liveActions(level.actions || [], VISUAL_EVENTS);
    const ownVisuals = actions.filter((a) => a.eventType !== 'AnimateTrack').length;
    this.auto = mode !== 'off' && ownVisuals < 3;
    if (mode !== 'full') actions = actions.filter((a) => !HEAVY.has(a.eventType));
    if (mode === 'off') actions = actions.filter((a) => !MOTION.has(a.eventType));

    // --- static per-tile styles (ColorTrack / AnimateTrack apply from their floor onward) ---
    this.styles = [];
    this.anims = [];
    this.tileStyle = new Uint16Array(n);
    this.tileAnim = new Uint16Array(n);
    let style, anim;
    if (this.auto || mode === 'off' && !actions.some((a) => a.eventType === 'ColorTrack') && !s.trackColor) {
      style = this._style({ trackColor: PALETTES[0].c1, secondaryTrackColor: PALETTES[0].c2, trackColorType: 'Single', trackStyle: 'Standard' });
    } else style = this._style(s);
    anim = this._anim(s);
    this.bg0 = parseColor(this.auto || !s.backgroundColor ? PALETTES[0].bg : s.backgroundColor, [11, 15, 26, 1]);
    const byFloor = new Map();
    const addF = (a) => { const f = Math.max(0, Math.min(n - 1, Math.round(a.floor))); if (!byFloor.has(f)) byFloor.set(f, []); byFloor.get(f).push(a); };
    for (const a of actions) if (a.eventType === 'ColorTrack' || a.eventType === 'AnimateTrack') addF(a);
    // automatic choreography adds its own events (incl. ColorTrack for palettes)
    const autoEvents = this.auto ? this._choreograph() : [];
    for (const a of autoEvents) if (a.eventType === 'ColorTrack' || a.eventType === 'AnimateTrack') addF(a);
    if (this.auto) anim = this._anim({ trackAnimation: 'Grow', beatsAhead: 8, trackDisappearAnimation: mode === 'full' ? 'Shrink' : 'Fade', beatsBehind: 3 });
    for (let i = 0; i < n; i++) {
      for (const a of byFloor.get(i) || []) {
        if (a.eventType === 'ColorTrack') style = this._style(a, style);
        else anim = this._anim(a, anim);
      }
      this.tileStyle[i] = style.id; this.tileAnim[i] = anim.id;
    }

    // --- timed events ---
    const timed = [];
    let order = 0;
    for (const a of [...actions, ...autoEvents]) {
      if (a.eventType === 'ColorTrack' || a.eventType === 'AnimateTrack') continue;
      timed.push({ t: this._timeOf(a), a, o: order++ });
    }
    // same moment (within 1 ms): the event placed on the earlier tile goes first, then file order
    timed.sort((p, q) => Math.round(p.t * 1000) - Math.round(q.t * 1000) || p.a.floor - q.a.floor || p.o - q.o);
    this.events = timed;

    // initial camera from settings
    this.cam0 = {
      mode: this.auto ? 'Player' : s.relativeTo || 'Player',
      x: Number(s.position?.[0]) || 0, y: Number(s.position?.[1]) || 0,
      rot: mode === 'off' || this.auto ? 0 : Number(s.rotation) || 0,
      zoom: mode === 'off' || this.auto ? 100 : Number(s.zoom) || 100,
    };
    this.reset();
  }

  // ---- static style / animation records ----
  _style(a, prev) {
    const st = {
      id: this.styles.length,
      type: a.trackColorType ?? prev?.type ?? 'Single',
      c1: parseColor(a.trackColor ?? prev?.c1 ?? 'debb7b'),
      c2: parseColor(a.secondaryTrackColor ?? prev?.c2 ?? 'ffffff'),
      dur: Math.max(0.05, Number(a.trackColorAnimDuration ?? prev?.dur ?? 2)),
      pulse: a.trackColorPulse ?? prev?.pulse ?? 'None',
      plen: Math.max(1, Number(a.trackPulseLength ?? prev?.plen ?? 10)),
      shape: a.trackStyle ?? prev?.shape ?? 'Standard',
    };
    this.styles.push(st);
    return st;
  }
  _anim(a, prev) {
    const an = {
      id: this.anims.length,
      appear: a.trackAnimation ?? prev?.appear ?? 'None',
      ahead: Number(a.beatsAhead ?? prev?.ahead ?? 3),
      gone: a.trackDisappearAnimation ?? prev?.gone ?? 'None',
      behind: Number(a.beatsBehind ?? prev?.behind ?? 4),
    };
    this.anims.push(an);
    return an;
  }

  beatAt(f) { const t = this.tiles[Math.max(0, Math.min(this.tiles.length - 1, f))]; return 60 / (t.bpm || 100); }
  _timeOf(a) {
    const f = Math.max(0, Math.min(this.tiles.length - 1, Math.round(a.floor)));
    // the first tile's events count from the start of the countdown (the planet circles tile 0 during it)
    const start = f === 0 && this.tiles.length > 1 ? this.tiles[1].start - this.ticks * this.beatAt(0) : this.tiles[f].start;
    return start + (Number(a.angleOffset) || 0) / 180 * this.beatAt(f);
  }
  _range(a, f) {
    const last = this.tiles.length - 1;
    const res = (r, def) => {
      if (!Array.isArray(r)) return def;
      const v = Number(r[0]) || 0;
      return r[1] === 'Start' ? v : r[1] === 'End' ? last + v : f + v;
    };
    let lo = res(a.startTile, f), hi = res(a.endTile, f);
    if (lo > hi) [lo, hi] = [hi, lo];
    return [Math.max(0, lo), Math.min(last, hi)];
  }

  // ---- runtime state ----
  reset() {
    const c = this.cam0;
    this.camMode = c.mode; this.camAnchor = { x: 0, y: 0 }; this.camTile = 0;
    this.cx = new Tw(c.x); this.cy = new Tw(c.y); this.crot = new Tw(c.rot); this.czoom = new Tw(c.zoom);
    this.blend = null; this.follow = null;
    this.bg = new CTw(this.bg0);
    this.flashes = []; this.shakes = [];
    this.bloom = new Tw(0); this.filters = new Map(); this.mirrors = false;
    this.planetScale = new Tw(1);
    this.ov = new Map(); // tile -> recolor override
    this.mv = new Map(); // tile -> MoveTrack tweens
    this.ptr = 0;
    this._filterKey = '';
  }

  // Process every event whose time has come. Safe to call with a jump forward (checkpoint start).
  advance(t) {
    const ev = this.events;
    while (this.ptr < ev.length && ev[this.ptr].t <= t) { const e = ev[this.ptr++]; this._fire(e.a, e.t); }
  }

  _fire(a, t) {
    const f = Math.max(0, Math.min(this.tiles.length - 1, Math.round(a.floor)));
    const beat = this.beatAt(f);
    const d = Math.max(0, Number(a.duration ?? 0)) * beat;
    const e = ease(a.ease);
    switch (a.eventType) {
      case 'MoveCamera': {
        const dur = Math.max(0, Number(a.duration ?? 1)) * beat;
        const p = Array.isArray(a.position) ? a.position : null;
        const hasPos = !!p && ((p[0] != null && p[0] !== '') || (p[1] != null && p[1] !== ''));
        const rel = a.relativeTo && a.relativeTo !== 'Unset' ? a.relativeTo : null;
        const from = this.follow ? this._pos(t) : null; // where the camera is right now
        if (rel) {
          if (rel === 'Tile') { this.camMode = 'Tile'; this.camTile = f; }
          else if (rel === 'Global') { this.camMode = 'Static'; this.camAnchor = { x: 0, y: 0 }; }
          else if (rel === 'LastPosition' || rel === 'LastPositionNoRotation') {
            // relative to where the camera is now: anchor there, offsets restart from 0 (no blend needed)
            this.camMode = 'Static';
            this.camAnchor = from ? { x: from.x, y: from.y } : { x: 0, y: 0 };
            this.cx = new Tw(0); this.cy = new Tw(0); this.blend = null;
          } else this.camMode = 'Player';
          if (from && !rel.startsWith('LastPosition')) this.blend = { x: from.x, y: from.y, t0: t, d: dur, e };
        } else if (this.camMode === 'Tile' && hasPos && f !== this.camTile) {
          // tile-relative camera: a later event's position is relative to ITS own tile
          this.camTile = f;
          if (from) this.blend = { x: from.x, y: from.y, t0: t, d: dur, e };
        }
        // a blank position axis keeps the old offset, except when the event also picks a new anchor: then it's 0
        const ax = (v) => (v != null && v !== '' ? Number(v) || 0 : rel ? 0 : null);
        const px = ax(p?.[0]), py = ax(p?.[1]);
        if (px != null) this.cx.to(t, px, dur, e);
        if (py != null) this.cy.to(t, py, dur, e);
        if (a.rotation != null && a.rotation !== '') this.crot.to(t, Number(a.rotation) || 0, dur, e);
        if (a.zoom != null && a.zoom !== '') this.czoom.to(t, Math.max(5, Number(a.zoom) || 100), dur, e);
        break;
      }
      case 'Flash': {
        if (d <= 0) break;
        this.flashes.push({
          t0: t, d, e, fg: a.plane !== 'Background',
          c0: parseColor(a.startColor ?? 'ffffff'), c1: parseColor(a.endColor ?? 'ffffff'),
          o0: Number(a.startOpacity ?? 100) / 100, o1: Number(a.endOpacity ?? 0) / 100,
        });
        if (this.flashes.length > 8) this.flashes.shift();
        break;
      }
      case 'CustomBackground':
        if (a.color != null) this.bg.to(t, parseColor(a.color, this.bg0), a._dur != null ? a._dur * beat : 0.12, ease('OutSine'));
        break;
      case 'RecolorTrack': {
        const [lo, hi] = this._range(a, f);
        const gap = Math.max(0, Math.round(Number(a.gapLength) || 0));
        for (let i = lo; i <= hi; i += gap + 1) {
          const cur = this.ov.get(i);
          const prev = cur ? cur.next : this.styles[this.tileStyle[i]];
          const next = this._style(a, prev);
          this.styles.pop(); // records not needed in the table
          this.ov.set(i, { prev, next, t0: t, d, e });
        }
        break;
      }
      case 'MoveTrack': {
        const [lo, hi] = this._range(a, f);
        const gap = Math.max(0, Math.round(Number(a.gapLength) || 0));
        const po = Array.isArray(a.positionOffset) ? a.positionOffset : null;
        const sc = Array.isArray(a.scale) ? a.scale : a.scale != null ? [a.scale, a.scale] : null;
        const has = (v) => v != null && v !== '';
        for (let i = lo; i <= hi; i += gap + 1) {
          let m = this.mv.get(i);
          if (!m) { m = { dx: new Tw(0), dy: new Tw(0), rot: new Tw(0), sx: new Tw(1), sy: new Tw(1), op: new Tw(1) }; this.mv.set(i, m); }
          if (po && has(po[0])) m.dx.to(t, Number(po[0]) || 0, d, e);
          if (po && has(po[1])) m.dy.to(t, Number(po[1]) || 0, d, e);
          if (has(a.rotationOffset)) m.rot.to(t, Number(a.rotationOffset) || 0, d, e);
          if (sc && has(sc[0])) m.sx.to(t, (Number(sc[0]) ?? 100) / 100, d, e);
          if (sc && has(sc[1])) m.sy.to(t, (Number(sc[1]) ?? 100) / 100, d, e);
          if (has(a.opacity)) m.op.to(t, Math.max(0, Number(a.opacity) / 100), d, e);
        }
        break;
      }
      case 'ShakeScreen':
        this.shakes.push({ t0: t, d: Math.max(0.05, d || beat), amp: (Number(a.strength ?? 100) / 100) * 0.22, fade: a.fadeOut !== false && a.fadeOut !== 'Disabled' });
        if (this.shakes.length > 6) this.shakes.shift();
        break;
      case 'Bloom': {
        const on = a.enabled !== false && a.enabled !== 'Disabled';
        this.bloom.to(t, on ? Math.min(1.2, Number(a.intensity ?? 100) / 100) * 0.4 : 0, d, e);
        break;
      }
      case 'SetFilter': {
        const on = a.enabled !== false && a.enabled !== 'Disabled';
        if (a.disableOthers === true || a.disableOthers === 'Enabled') for (const [k, tw] of this.filters) if (k !== a.filter) tw.to(t, 0, d, e);
        let tw = this.filters.get(a.filter);
        if (!tw) { tw = new Tw(0); this.filters.set(a.filter, tw); }
        tw.to(t, on ? Math.max(0, Number(a.intensity ?? 100) / 100) : 0, d, e);
        break;
      }
      case 'HallOfMirrors': this.mirrors = a.enabled !== false && a.enabled !== 'Disabled'; break;
      case 'ScalePlanets': {
        const v = Array.isArray(a.scale) ? a.scale[0] : a.scale;
        if (v != null) this.planetScale.to(t, Math.max(0.1, Number(v) / 100 || 1), d, e);
        break;
      }
      default: break;
    }
  }

  // ---- queries ----
  intensity(t) {
    if (!this.energy) return 0.5;
    const i = Math.floor((t + this.offset) / this.energy.hop);
    const env = this.energy.env;
    return i < 0 ? 0 : i >= env.length ? 0 : env[i];
  }

  // follow = {x, y}: where the player-follow camera wants to be (world). Returns {x, y, rot, zoom}.
  camera(t, follow) {
    this.follow = follow;
    const b = this.blend;
    if (b && (b.d <= 0 || t >= b.t0 + b.d)) this.blend = null;
    const { x, y } = this._pos(t);
    let rot = this.crot.at(t);
    if (this.mode !== 'full') rot = 0;
    return { x, y, rot, zoom: this.czoom.at(t) };
  }
  _pos(t) {
    const follow = this.follow;
    let ax, ay;
    if (this.camMode === 'Player') { ax = follow.x; ay = follow.y; }
    else if (this.camMode === 'Tile') { const tl = this.tiles[this.camTile]; ax = tl.x; ay = tl.y; }
    else { ax = this.camAnchor.x; ay = this.camAnchor.y; }
    let x = ax + this.cx.at(t), y = ay + this.cy.at(t);
    const b = this.blend;
    if (b) {
      const p = b.d > 0 ? Math.min(1, Math.max(0, (t - b.t0) / b.d)) : 1;
      if (p < 1) { const q = b.e(p); x = b.x + (x - b.x) * q; y = b.y + (y - b.y) * q; }
    }
    return { x, y };
  }

  shake(t) {
    let amp = 0;
    this.shakes = this.shakes.filter((s) => t < s.t0 + s.d);
    for (const s of this.shakes) {
      if (t < s.t0) continue;
      const p = (t - s.t0) / s.d;
      amp += s.amp * (s.fade ? 1 - p : 1);
    }
    return amp;
  }

  bgColor(t) { return this.bg.at(t); }

  // active flashes for a plane: returns array of css colours
  flashFills(t, fg) {
    const out = [];
    this.flashes = this.flashes.filter((f) => t < f.t0 + f.d);
    for (const f of this.flashes) {
      if (f.fg !== fg || t < f.t0) continue;
      const p = f.e((t - f.t0) / f.d);
      const c = mixC(f.c0, f.c1, p);
      const o = f.o0 + (f.o1 - f.o0) * p;
      if (o > 0.004) out.push(css(c, o));
    }
    return out;
  }

  bloomAt(t) { return this.mode === 'full' ? this.bloom.at(t) : 0; }

  filterCss(t) {
    if (this.mode !== 'full' || !this.filters.size) return '';
    const parts = [];
    for (const [name, tw] of this.filters) {
      const v = tw.at(t);
      if (v < 0.01) continue;
      const k = Math.min(1, v);
      switch (name) {
        case 'Grayscale': parts.push(`grayscale(${k.toFixed(2)})`); break;
        case 'Sepia': case 'FiftiesTV': parts.push(`sepia(${k.toFixed(2)})`); break;
        case 'Invert': parts.push(`invert(${k.toFixed(2)})`); break;
        // MotionBlur / BlurFocus only smear moving things or the screen edges in ADOFAI: skipped, a full-screen blur looks broken
        case 'Blur': case 'GaussianBlur': parts.push(`blur(${(k * 3).toFixed(1)}px)`); break;
        case 'Contrast': case 'Sharpen': parts.push(`contrast(${(1 + k * 0.6).toFixed(2)})`); break;
        case 'Neon': case 'Arcade': case 'Funk': case 'Posterize': parts.push(`saturate(${(1 + k * 1.2).toFixed(2)}) contrast(${(1 + k * 0.3).toFixed(2)})`); break;
        case 'NightVision': parts.push(`grayscale(${k.toFixed(2)}) sepia(${k.toFixed(2)}) hue-rotate(${Math.round(k * 60)}deg) saturate(${(1 + k * 2).toFixed(2)})`); break;
        case 'VHS': case 'EightiesTV': case 'Compression': case 'Grain': case 'Static': parts.push(`contrast(${(1 + k * 0.25).toFixed(2)}) saturate(${(1 - k * 0.3).toFixed(2)}) sepia(${(k * 0.25).toFixed(2)})`); break;
        case 'Drawing': case 'EdgeBlackLine': parts.push(`grayscale(${k.toFixed(2)}) contrast(${(1 + k).toFixed(2)})`); break;
        default: break;
      }
    }
    return parts.join(' ');
  }

  // colour of tile i at time t: [r,g,b,a], and its shape style name (via this.shapeOut)
  tileColor(i, t, intensity) {
    let st = this.styles[this.tileStyle[i]];
    const o = this.ov.get(i);
    if (o) {
      const p = o.d > 0 ? Math.min(1, Math.max(0, (t - o.t0) / o.d)) : 1;
      if (t < o.t0) { this.shapeOut = st.shape; return this._styleColor(st, i, t, intensity); }
      if (p >= 1) st = o.next;
      else {
        const q = o.e(p);
        this.shapeOut = q < 0.5 ? o.prev.shape : o.next.shape;
        return mixC(this._styleColor(o.prev, i, t, intensity), this._styleColor(o.next, i, t, intensity), q);
      }
    }
    this.shapeOut = st.shape;
    return this._styleColor(st, i, t, intensity);
  }
  _styleColor(st, i, t, intensity) {
    const ph = st.pulse === 'Forward' ? -i / st.plen : st.pulse === 'Backward' ? i / st.plen : 0;
    switch (st.type) {
      case 'Stripes': return i % 2 ? st.c2 : st.c1;
      case 'Glow': return mixC(st.c1, st.c2, 0.5 - 0.5 * Math.cos(2 * PI * (t / st.dur + ph)));
      case 'Blink': return frac(t / st.dur + ph) < 0.5 ? st.c1 : mixC(st.c1, st.c2, 1 - 2 * (frac(t / st.dur + ph) - 0.5));
      case 'Switch': return frac(t / st.dur + ph) < 0.5 ? st.c1 : st.c2;
      case 'Rainbow': { const c = hsv(frac(t / st.dur + ph), 0.65, 1); c[3] = st.c1[3]; return c; }
      case 'Volume': return mixC(st.c1, st.c2, intensity);
      default: return st.c1;
    }
  }

  // Visual transform of tile i at time t (combines MoveTrack and appear/disappear animations).
  // Writes into out: { x, y, rot (deg), sx, sy, op }
  tileXform(i, t, out) {
    const tl = this.tiles[i];
    let x = tl.x, y = tl.y, rot = 0, sx = 1, sy = 1, op = 1;
    const m = this.mv.get(i);
    if (m) { x += m.dx.at(t); y += m.dy.at(t); rot += m.rot.at(t); sx *= m.sx.at(t); sy *= m.sy.at(t); op *= m.op.at(t); }
    const an = this.anims[this.tileAnim[i]];
    const hitT = i === 0 ? -1e9 : tl.start;
    if (an.appear !== 'None' && i > 0) {
      const beat = 60 / (tl.bpm || 100);
      const show = hitT - an.ahead * beat;
      const p = Math.min(1, Math.max(0, (t - show) / Math.min(APPEAR_ANIM, an.ahead * beat || APPEAR_ANIM)));
      if (p < 1) {
        const q = 1 - (1 - p) * (1 - p) * (1 - p);
        switch (an.appear) {
          case 'Fade': op *= p; break;
          case 'Grow': case 'Extend': sx *= q; sy *= q; op *= Math.min(1, p * 2); break;
          case 'Grow_Spin': sx *= q; sy *= q; rot += (1 - q) * 360; op *= Math.min(1, p * 2); break;
          case 'Rise': y -= (1 - q) * 2.5; op *= p; break;
          case 'Fall': case 'Drop': y += (1 - q) * 2.5; op *= p; break;
          case 'Rise_Spin': y -= (1 - q) * 2.5; rot += (1 - q) * 360; op *= p; break;
          case 'Assemble': case 'Assemble_Far': case 'Scatter': case 'Scatter_Far': {
            const r = (an.appear.endsWith('Far') ? 8 : 3) * (1 - q), h = (i * 2.399963) % (2 * PI);
            x += Math.cos(h) * r; y += Math.sin(h) * r; op *= p; break;
          }
          default: op *= p; break;
        }
      }
    }
    if (an.gone !== 'None' && i > 0) {
      const beat = 60 / (tl.bpm || 100);
      const go = hitT + Math.max(0, an.behind) * beat;
      const p = Math.min(1, Math.max(0, (t - go) / APPEAR_ANIM));
      if (p > 0) {
        const q = p * p;
        switch (an.gone) {
          case 'Fade': op *= 1 - p; break;
          case 'Shrink': case 'Retract': sx *= 1 - q; sy *= 1 - q; break;
          case 'Shrink_Spin': sx *= 1 - q; sy *= 1 - q; rot += q * 360; break;
          case 'Fall': y -= q * 3; op *= 1 - p; break;
          case 'Rise': y += q * 3; op *= 1 - p; break;
          case 'Scatter': case 'Scatter_Far': { const r = (an.gone === 'Scatter_Far' ? 8 : 3) * q, h = (i * 2.399963) % (2 * PI); x += Math.cos(h) * r; y += Math.sin(h) * r; op *= 1 - p; break; }
          default: op *= 1 - p; break;
        }
      }
    }
    out.x = x; out.y = y; out.rot = rot; out.sx = sx; out.sy = sy; out.op = op;
    return out;
  }

  hidesPast(i) { return this.anims[this.tileAnim[i]].gone !== 'None'; }

  // ---------- automatic choreography ----------
  // Builds ADOFAI-style events from the music's loudness and the chart's structure.
  _choreograph() {
    const { tiles, chart } = this;
    const hits = chart.hits;
    const ev = [];
    if (hits.length < 8) return ev;
    const full = this.mode === 'full';
    // energy per hit
    const raw = hits.map((h) => {
      if (this.energy) {
        const { env, hop } = this.energy;
        const a = Math.max(0, Math.floor((h.time - 0.3) / hop)), b = Math.min(env.length - 1, Math.floor((h.time + 0.3) / hop));
        let s = 0; for (let i = a; i <= b; i++) s += env[i]; return b >= a ? s / (b - a + 1) : 0;
      }
      return 0;
    });
    // without audio, use note density
    if (!this.energy) hits.forEach((h, k) => { let c = 0; for (const o of hits) if (Math.abs(o.time - h.time) < 3) c++; raw[k] = c; });
    const W = 8;
    const sm = raw.map((_, k) => { let s = 0, c = 0; for (let j = k - W; j <= k + W; j++) if (j >= 0 && j < raw.length) { s += raw[j]; c++; } return s / c; });
    const sorted = [...sm].sort((a, b) => a - b);
    const q = (p) => sorted[Math.floor(p * (sorted.length - 1))];
    const t1 = q(0.35), t2 = q(0.72);
    const lvlOf = (v) => (v >= t2 ? 2 : v >= t1 ? 1 : 0);
    // sections with hysteresis: at least 16 hits and 7 s
    const secs = [];
    let cur = { k0: 0, lvl: lvlOf(sm[0]) };
    for (let k = 1; k < hits.length; k++) {
      const l = lvlOf(sm[k]);
      const long = k - cur.k0 >= 16 && hits[k].time - hits[cur.k0].time >= 7;
      if (l !== cur.lvl && long) {
        // confirm it holds for a few hits
        let hold = true; for (let j = k; j < Math.min(hits.length, k + 6); j++) if (lvlOf(sm[j]) !== l) { hold = false; break; }
        if (hold) { cur.k1 = k - 1; secs.push(cur); cur = { k0: k, lvl: l }; }
      }
    }
    cur.k1 = hits.length - 1; secs.push(cur);

    const seed = Math.round((chart.length || 1) * 1000 + hits.length * 7);
    let pal = seed % PALETTES.length;
    let zoomNow = 100;
    const floorOfHit = (k) => Math.max(0, hits[k].tile - 1); // the tile you stand on just before hit k
    secs.forEach((sec, si) => {
      if (si > 0) { pal = (pal + 1 + ((seed >> si) & 1)) % PALETTES.length; }
      const P = PALETTES[pal];
      const f0 = si === 0 ? 0 : floorOfHit(sec.k0);
      const prevLvl = si > 0 ? secs[si - 1].lvl : 0;
      // track colours for this section's tiles
      const type = sec.lvl === 2 ? 'Glow' : sec.lvl === 1 ? 'Stripes' : 'Glow';
      ev.push({ floor: f0, eventType: 'ColorTrack',
        trackColorType: type, trackColor: P.c1, secondaryTrackColor: P.c2,
        trackColorAnimDuration: sec.lvl === 2 ? 1.2 : 4, trackColorPulse: sec.lvl === 0 ? 'None' : 'Forward', trackPulseLength: 8,
        trackStyle: sec.lvl === 2 && full ? 'Neon' : 'Standard' });
      ev.push({ floor: f0, eventType: 'CustomBackground', color: P.bg, _dur: si === 0 ? 0 : 2 });
      this._palAt = this._palAt || []; this._palAt.push({ f: f0, star: P.star, c1: P.c1 });
      if (si > 0) {
        if (sec.lvl > prevLvl) {
          ev.push({ floor: f0, eventType: 'Flash', plane: 'Foreground', startColor: 'ffffff', endColor: P.c2, startOpacity: sec.lvl === 2 ? 70 : 45, endOpacity: 0, duration: 1.5, ease: 'OutQuad' });
          if (sec.lvl === 2) ev.push({ floor: f0, eventType: 'ShakeScreen', duration: 1, strength: 55, intensity: 100, fadeOut: true });
        } else {
          ev.push({ floor: f0, eventType: 'Flash', plane: 'Background', startColor: P.c1, endColor: P.bg, startOpacity: 40, endOpacity: 0, duration: 3, ease: 'OutSine' });
        }
      }
      const z = sec.lvl === 2 ? 118 : sec.lvl === 1 ? 102 : 88;
      ev.push({ floor: f0, eventType: 'MoveCamera', duration: si === 0 ? 0 : 3, zoom: z, rotation: 0, ease: 'InOutSine' });
      zoomNow = z;
      ev.push({ floor: f0, eventType: 'Bloom', enabled: true, intensity: sec.lvl === 2 ? 90 : sec.lvl === 1 ? 45 : 25, duration: 2, ease: 'OutSine' });
      // camera sway in loud sections
      if (sec.lvl === 2 && full) {
        let dirn = 1;
        for (let k = sec.k0 + 8; k < sec.k1 - 4; k += 8) {
          ev.push({ floor: floorOfHit(k), eventType: 'MoveCamera', duration: 4, rotation: dirn * 4, ease: 'InOutSine' });
          dirn = -dirn;
        }
        ev.push({ floor: floorOfHit(Math.max(sec.k0, sec.k1 - 2)), eventType: 'MoveCamera', duration: 2, rotation: 0, ease: 'InOutSine' });
      }
    });
    // tempo changes and long pauses
    for (let i = 1; i < tiles.length; i++) {
      const tl = tiles[i];
      if (tl.speed) {
        ev.push({ floor: i, eventType: 'Flash', plane: 'Background', startColor: tl.speed > 0 ? 'ff5a4a' : '4aa3ff', endColor: tl.speed > 0 ? 'ff5a4a' : '4aa3ff', startOpacity: 30, endOpacity: 0, duration: 1, ease: 'OutQuad' });
      }
      if (tl.pause >= 1.5) {
        ev.push({ floor: i, eventType: 'MoveCamera', duration: Math.max(1, tl.pause), zoom: zoomNow * 0.82, ease: 'InOutSine' });
        ev.push({ floor: Math.min(tiles.length - 1, i + 1), eventType: 'MoveCamera', duration: 1, zoom: zoomNow, ease: 'OutBack' });
      }
    }
    // end of level
    ev.push({ floor: tiles.length - 1, eventType: 'Flash', plane: 'Foreground', startColor: 'ffffff', endColor: 'ffffff', startOpacity: 50, endOpacity: 0, duration: 2, ease: 'OutQuad' });
    ev.push({ floor: tiles.length - 1, eventType: 'MoveCamera', duration: 4, zoom: 140, rotation: 0, ease: 'OutSine' });
    return ev;
  }

  // star colour for the background at floor k (auto mode), else a soft default
  starColor(k) {
    if (!this._palAt) return 'c9d3f5';
    let c = this._palAt[0].star;
    for (const p of this._palAt) { if (p.f <= k) c = p.star; else break; }
    return c;
  }
}
