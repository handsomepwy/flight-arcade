// Level parsing (.adofai-compatible JSON) and compilation into a timed chart.
// Pure module: no DOM, usable from Node (tools/) and the browser.
//
// Conventions (match the reference implementation ADOB-C/ADOFAI.Lib):
//  - degrees, 0 = +x, y-up, counter-clockwise positive. Default rotation is clockwise.
//  - angleData[i] = direction from floor i to floor i+1; floors are 0..n-1, floor 0 is the start tile.
//  - 180 degrees of orbit = 1 beat. Floor 1 is hit at music time settings.offset (ms).
//  - an action on floor N affects floor N's orbit (from hit N to hit N+1).

// ---------- tolerant JSON ----------
// Accepts BOM, trailing/leading/duplicate commas, missing commas, // comments.
export function parseLenientJSON(text) {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  try { return JSON.parse(text); } catch { /* fall through */ }
  let i = 0;
  const n = text.length;
  const err = (m) => { throw new Error(`level JSON: ${m} at ${i}`); };
  function ws() {
    for (;;) {
      const c = text[i];
      if (c === ' ' || c === '\n' || c === '\r' || c === '\t' || c === ',' && false) { i++; continue; }
      if (c === '/' && text[i + 1] === '/') { while (i < n && text[i] !== '\n') i++; continue; }
      if (c === '/' && text[i + 1] === '*') { i = text.indexOf('*/', i + 2); if (i < 0) i = n; else i += 2; continue; }
      break;
    }
  }
  function sep() { for (;;) { ws(); if (text[i] === ',') { i++; continue; } break; } }
  function str() {
    const q = text[i++]; let s = '';
    while (i < n) {
      const c = text[i++];
      if (c === q) return s;
      if (c === '\\') {
        const e = text[i++];
        if (e === 'n') s += '\n'; else if (e === 't') s += '\t'; else if (e === 'r') s += '\r';
        else if (e === 'b') s += '\b'; else if (e === 'f') s += '\f';
        else if (e === 'u') { s += String.fromCharCode(parseInt(text.substr(i, 4), 16)); i += 4; }
        else s += e;
      } else s += c;
    }
    err('unterminated string');
  }
  function val() {
    ws();
    const c = text[i];
    if (c === '{') {
      i++; const o = {};
      for (;;) {
        sep();
        if (text[i] === '}') { i++; return o; }
        if (i >= n) err('unterminated object');
        let k;
        if (text[i] === '"' || text[i] === "'") k = str();
        else { const m = /^[A-Za-z0-9_$]+/.exec(text.slice(i, i + 200)); if (!m) err('bad key'); k = m[0]; i += k.length; }
        ws(); if (text[i] === ':') i++; else err('expected :');
        const v = val();
        if (!(k in o)) o[k] = v;
      }
    }
    if (c === '[') {
      i++; const a = [];
      for (;;) {
        sep();
        if (text[i] === ']') { i++; return a; }
        if (i >= n) err('unterminated array');
        a.push(val());
      }
    }
    if (c === '"' || c === "'") return str();
    const m = /^(-?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?|true|false|null|NaN|-?Infinity)/.exec(text.slice(i, i + 64));
    if (!m) err(`unexpected ${JSON.stringify(text.slice(i, i + 12))}`);
    i += m[0].length;
    const t = m[0];
    return t === 'true' ? true : t === 'false' ? false : t === 'null' ? null : Number(t);
  }
  return val();
}

// ---------- pathData ----------
const LETTERS = 'RpJEToUqGQHWLxNZFVDYBCMA'; // index * 15 degrees
const RELATIVE = { '5': 72, '6': -72, '7': 52, '8': -52, '9': -30, h: 120, j: -120, t: 60, y: 300 };
export function pathToAngles(path) {
  const out = [];
  let prior = 0;
  for (const ch of path.replace(/\s/g, '')) {
    const k = LETTERS.indexOf(ch);
    if (k >= 0) { prior = k * 15; out.push(prior); }
    else if (ch === '!') out.push(999);
    else if (ch in RELATIVE) { prior = ((prior + RELATIVE[ch]) % 360 + 360) % 360; out.push(prior); }
    else out.push(prior);
  }
  return out;
}

const mod = (a, m) => ((a % m) + m) % m;

// ---------- level object ----------
// A "level" is the parsed .adofai: { settings, angles, actions }.
export function parseLevel(text) {
  const j = typeof text === 'string' ? parseLenientJSON(text) : text;
  const settings = j.settings || {};
  const ad = Array.isArray(j.angleData) && j.angleData.length ? j.angleData : Array.isArray(j.angles) ? j.angles : null;
  let angles = ad ? ad.map(Number) : null;
  if (!angles && typeof j.pathData === 'string') angles = pathToAngles(j.pathData);
  if (!angles || angles.length < 2) throw new Error('level has no path');
  const actions = (Array.isArray(j.actions) ? j.actions : [])
    .filter((a) => a && typeof a.floor === 'number' && a.eventType && a.active !== false);
  // newer levels keep decorations in their own list; those without a floor are placed globally
  if (Array.isArray(j.decorations)) {
    for (const d of j.decorations) if (d && d.eventType && d.active !== false) actions.push(typeof d.floor === 'number' ? d : { ...d, floor: 0, relativeTo: d.relativeTo === 'Tile' ? 'Global' : d.relativeTo });
  }
  const out = { settings, angles, actions };
  // added by tools/pack-adofai.mjs: { "<name in level>": { file: "<file in zip>", w, h } } (original pixel size)
  if (j.orbituneImages && typeof j.orbituneImages === 'object') out.images = j.orbituneImages;
  return out;
}

// ---------- compile ----------
// Returns { tiles, hits, bpm, offset, pitch, warnings, length }
// tiles[i] = { x, y, dir, start, dur, total, cw, bpm, midspin, twirl, speed, pause, hold }
// hits[k]  = { tile, time }   (time is music time in seconds, before calibration)
export function compileLevel(level) {
  const { settings, angles, actions } = level;
  const n = angles.length;
  const warnings = new Set();
  const byFloor = new Map();
  for (const a of actions) {
    const f = Math.round(a.floor);
    if (f < 0 || f >= n) continue;
    if (!byFloor.has(f)) byFloor.set(f, []);
    byFloor.get(f).push(a);
  }
  const startBpm = Number(settings.bpm) > 0 ? Number(settings.bpm) : 100;
  let bpm = startBpm;
  let cw = true;
  let planets = 2;
  let ox = 0, oy = 0, auto = false;

  // directions used for positions (midspin -> previous + 180)
  const floats = new Array(n);
  for (let i = 0; i < n; i++) floats[i] = angles[i] === 999 ? (i > 0 ? floats[i - 1] : 0) + 180 : angles[i];

  function dirBefore(i) {
    if (i === 0) return 180;
    const k = i - 1;
    if (angles[k] !== 999) return mod(angles[k] + 180, 360);
    let L = 0, r = k;
    while (r >= 0 && angles[r] === 999) { L++; r--; }
    const real = r >= 0 ? angles[r] : 0;
    return mod(real + (L - 1) * 180, 360);
  }

  const tiles = new Array(n);
  let x = 0, y = 0;
  for (let i = 0; i < n; i++) {
    let twirl = false, speed = 0, pause = 0, hold = 0, jx = 0, jy = 0;
    for (const a of byFloor.get(i) || []) {
      switch (a.eventType) {
        case 'Twirl': cw = !cw; twirl = !twirl; break;
        case 'SetSpeed': {
          const prev = bpm;
          if (a.speedType === 'Multiplier') bpm *= Number(a.bpmMultiplier ?? 1) || 1;
          else if (Number(a.beatsPerMinute) > 0) bpm = Number(a.beatsPerMinute);
          speed = bpm > prev + 1e-6 ? 1 : bpm < prev - 1e-6 ? -1 : speed;
          break;
        }
        case 'Pause': pause += Number(a.duration) || 0; break;
        case 'Hold': hold = Math.max(0, Math.trunc(Number(a.duration) || 0)); break;
        case 'MultiPlanet': {
          const p = a.planets;
          planets = p === 'ThreePlanets' || p === 3 ? 3 : p === 'TwoPlanets' || p === 2 ? 2 : Math.min(8, Math.max(2, Number(p) || 2));
          break;
        }
        case 'FreeRoam': case 'FreeRoamTwirl': case 'FreeRoamRemove': warnings.add('free-roam sections are not supported'); break;
        case 'PositionTrack': {
          if (a.editorOnly === true || a.editorOnly === 'Enabled') break;
          const o = Array.isArray(a.positionOffset) ? a.positionOffset : [0, 0];
          const dx = Number(o[0]) || 0, dy = Number(o[1]) || 0;
          if (a.justThisTile === true || a.justThisTile === 'Enabled') { jx += dx; jy += dy; } else { ox += dx; oy += dy; }
          break;
        }
        case 'AutoPlayTiles': auto = a.enabled === true || a.enabled === 'Enabled'; break;
        default: break; // visual events are ignored
      }
    }
    const midspin = angles[i] === 999;
    let rel;
    if (midspin) rel = 0;
    else {
      const delta = mod(dirBefore(i) - angles[i], 360);
      rel = cw ? delta : mod(360 - delta, 360);
      if (delta < 1e-4) rel = 360;
      if (planets > 2 && i > 0 && angles[i - 1] !== 999) {
        const inv = 180 * (planets - 2) / planets;
        let s = mod(rel - inv, 360);
        if (s <= 1e-6 || s >= 360 - 1e-6) s = 360;
        rel = s;
      }
    }
    rel += hold * 360;
    const total = rel + pause * 180;
    const dur = (total / 180) * (60 / bpm);
    tiles[i] = { x: x + ox + jx, y: y + oy + jy, dir: floats[i], dur, total, cw, bpm, midspin, twirl, speed, pause, hold, planets, auto };
    x += Math.cos(floats[i] * Math.PI / 180);
    y += Math.sin(floats[i] * Math.PI / 180);
  }
  if (planets > 2 || tiles.some((t) => t.planets > 2)) warnings.add('3-planet sections are drawn with 2 planets');

  // start times: start[1] = 0
  tiles[0].start = -tiles[0].dur;
  if (n > 1) tiles[1].start = 0;
  for (let i = 2; i < n; i++) tiles[i].start = tiles[i - 1].start + tiles[i - 1].dur;

  const offset = (Number(settings.offset) || 0) / 1000;
  const hits = [];
  for (let i = 1; i < n; i++) {
    if (tiles[i - 1].dur <= 1e-9 && i > 1) continue; // landing right after a midspin is automatic
    hits.push({ tile: i, time: tiles[i].start + offset, auto: !!tiles[i - 1].auto });
  }
  // checkpoints: index of the first hit after each Checkpoint tile (restart point)
  const cpFloors = actions.filter((a) => a.eventType === 'Checkpoint').map((a) => Math.round(a.floor));
  const checkpoints = new Set();
  for (const f of cpFloors) { const k = hits.findIndex((h) => h.tile >= f + 1); if (k > 0) checkpoints.add(k); }
  if (!cpFloors.length && hits.length > 40) { // levels without checkpoints get one about every 30 s
    let next = hits[0].time + 30;
    hits.forEach((h, k) => { if (h.time >= next && k < hits.length - 10) { checkpoints.add(k); next = h.time + 30; } });
  }
  const pitch = Number(settings.pitch) > 0 ? Number(settings.pitch) / 100 : 1;
  return {
    tiles, hits, bpm: startBpm, offset, pitch, checkpoints: [...checkpoints].sort((a, b) => a - b),
    warnings: [...warnings],
    length: hits.length ? hits[hits.length - 1].time : 0,
  };
}

// Orbit angle (degrees) of the moving planet around tile k at level time t (seconds, t = music - offset).
export function moverAngle(tile, t) {
  const p = tile.dur > 0 ? (t - tile.start) / tile.dur : 1;
  const sgn = tile.cw ? -1 : 1;
  return tile.dir - sgn * tile.total * (1 - p);
}

// ---------- building levels from note times (used by the song generator) ----------
// notes: ascending times (s) of taps. bpm: tempo used for angles. Returns an .adofai-style object.
export function levelFromNotes(notes, bpm, meta = {}, opts = {}) {
  const beat = 60 / bpm;
  const twirlCost = opts.twirlCost ?? 0.6;
  const rand = mulberry32(opts.seed ?? 1);
  const angles = [0];
  const actions = [];
  const pos = [[0, 0], [1, 0]];
  let cw = true;
  let prev = 0; // direction of floor i-1
  let goal = 0;
  let sinceTwirl = 99;
  const grid = new Map();
  const key = (x, y) => `${Math.round(x)},${Math.round(y)}`;
  const addPos = (p, idx) => { const k = key(p[0], p[1]); if (!grid.has(k)) grid.set(k, []); grid.get(k).push([p[0], p[1], idx]); };
  addPos(pos[0], 0); addPos(pos[1], 1);
  function crowd(x, y, idx) {
    let d = 9;
    const gx = Math.round(x), gy = Math.round(y);
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) {
      for (const q of grid.get(`${gx + a},${gy + b}`) || []) if (idx - q[2] > 2) d = Math.min(d, Math.hypot(q[0] - x, q[1] - y));
    }
    return d;
  }
  // Tempo choice per tile: like hand-made charts, steady runs become straight lines by
  // switching the chart speed (SetSpeed) so the dominant gap is 180 degrees.
  const mults = opts.speeds || [2, 1, 0.5];
  const relCost = (r) => {
    const near = (v) => Math.abs(r - v) < 2;
    if (near(180)) return 0; if (near(90)) return 0.8; if (near(270)) return 1.3;
    if (near(60) || near(120) || near(240)) return 1.3; if (near(45) || near(135)) return 1.6;
    if (r > 300 || r < 40) return 4; return 2;
  };
  const gaps = []; for (let i = 1; i < notes.length; i++) gaps[i] = notes[i] - notes[i - 1];
  let curB = beat;
  for (let i = 1; i < notes.length; i++) {
    let bestB = curB, bestC = Infinity;
    for (const m of mults) {
      const b = beat * m;
      let c = b !== curB ? 2.5 : 0;
      for (let j = 0, w = 1; j < 6 && i + j < notes.length; j++, w *= 0.8) c += w * relCost(gaps[i + j] / b * 180);
      if (c < bestC - 1e-9) { bestC = c; bestB = b; }
    }
    if (bestB !== curB) { curB = bestB; actions.push({ floor: i, eventType: 'SetSpeed', speedType: 'Bpm', beatsPerMinute: +(60 / curB).toFixed(4), bpmMultiplier: 1 }); }
    const gapBeats = gaps[i] / curB;
    let rel = gapBeats * 180, pause = 0;
    if (rel > 300) { pause = gapBeats - 1; rel = 180; }
    if (i % 24 === 0) goal = mod(goal + (rand() - 0.5) * 160, 360);
    const cur = pos[pos.length - 1];
    const options = [];
    for (const dirCW of [cw, !cw]) {
      // CW: angle = prev + 180 - rel ; CCW: angle = prev + 180 + rel
      const a = mod(dirCW ? prev + 180 - rel : prev + 180 + rel, 360);
      const nx = cur[0] + Math.cos(a * Math.PI / 180), ny = cur[1] + Math.sin(a * Math.PI / 180);
      const c = crowd(nx, ny, pos.length);
      let score = Math.cos((a - goal) * Math.PI / 180) * 0.8;
      if (c < 0.95) score -= 6 * (1 - c) + 2;
      if (dirCW !== cw) score -= twirlCost + (sinceTwirl < 3 ? 1.5 : 0) - (sinceTwirl > 20 ? 0.3 : 0);
      if (Math.abs(rel - 180) < 1e-6 && dirCW !== cw) score -= 99; // twirl on a straight tile is pointless
      options.push({ dirCW, a, nx, ny, score });
    }
    options.sort((p, q) => q.score - p.score);
    const o = options[0];
    if (o.dirCW !== cw) { actions.push({ floor: i, eventType: 'Twirl' }); cw = o.dirCW; sinceTwirl = 0; } else sinceTwirl++;
    if (pause > 0) actions.push({ floor: i, eventType: 'Pause', duration: +pause.toFixed(4), countdownTicks: 0 });
    angles.push(+o.a.toFixed(4));
    prev = o.a;
    pos.push([o.nx, o.ny]);
    addPos([o.nx, o.ny], pos.length - 1);
  }
  angles.push(prev); // final tile keeps heading
  return {
    angleData: angles,
    settings: {
      version: 13, artist: meta.artist || '', song: meta.title || '', author: 'Orbitune generator',
      songFilename: meta.songFilename || '', bpm: +bpm.toFixed(4), offset: Math.round(notes[0] * 1000),
      pitch: 100, volume: 100, countdownTicks: 4, difficulty: meta.difficulty || 1,
    },
    actions,
  };
}

export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
