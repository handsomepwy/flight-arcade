// Audio context, precise clock, decoding and synthesized sounds.
let ctx = null;
let master = null;
let base = null; // estimate of (ctx.currentTime - performance.now()/1000)

export function audio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC({ latencyHint: 'interactive' });
    master = ctx.createGain();
    master.connect(ctx.destination);
  }
  return ctx;
}
export function masterGain() { audio(); return master; }

// Must be called from a touch/click handler (iOS).
export async function unlock() {
  const c = audio();
  if (c.state !== 'running') { try { await c.resume(); } catch { /* ignore */ } }
  // play a silent buffer: some iOS versions need it to start output
  const b = c.createBuffer(1, 1, c.sampleRate);
  const s = c.createBufferSource(); s.buffer = b; s.connect(c.destination); s.start();
}

// Smooth mapping between performance.now() and the audio clock.
// ctx.currentTime advances in render-quantum steps; we keep the largest recent
// (currentTime - perf) estimate, which tracks the true clock closely.
export function tickClock() {
  if (!ctx) return;
  const est = ctx.currentTime - performance.now() / 1000;
  if (base === null || est > base || base - est > 0.05) base = est;
  else base = base * 0.999 + est * 0.001;
}
export function ctxNow() { tickClock(); return performance.now() / 1000 + (base ?? 0); }
export function ctxAtPerf(perfMs) { return perfMs / 1000 + (base ?? 0); }

export async function decode(arrayBuffer) {
  const c = audio();
  const copy = arrayBuffer.slice(0);
  return await new Promise((res, rej) => {
    const p = c.decodeAudioData(copy, res, (e) => rej(e || new Error('could not decode audio')));
    if (p && p.then) p.then(res, rej);
  });
}

// ---- synthesized sounds ----
let clickBuf = null, hiBuf = null;
function makeClick(freq, len = 0.045) {
  const c = audio();
  const n = Math.floor(c.sampleRate * len);
  const b = c.createBuffer(1, n, c.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < n; i++) {
    const t = i / c.sampleRate;
    const env = Math.exp(-t * 90);
    d[i] = env * (0.65 * Math.sin(2 * Math.PI * freq * t) + 0.35 * (Math.random() * 2 - 1) * Math.exp(-t * 400));
  }
  return b;
}
export function playClick(when, { high = false, gain = 0.5 } = {}) {
  const c = audio();
  if (!clickBuf) { clickBuf = makeClick(1100); hiBuf = makeClick(1650); }
  const s = c.createBufferSource();
  s.buffer = high ? hiBuf : clickBuf;
  const g = c.createGain(); g.gain.value = gain;
  s.connect(g); g.connect(master);
  s.start(Math.max(when, c.currentTime));
  return s;
}

// ---- ADOFAI-style hit sounds, synthesized (no samples to ship) ----
// name -> AudioBuffer|null ('None' is silent). Unknown names fall back to Kick.
const hsCache = new Map();
const LOUD = { Kick: 1.25, KickHouse: 1.2, KickRupture: 1.1, KickChroma: 1.15, Hat: 0.75, HatHouse: 0.75, Shaker: 0.8, ShakerLoud: 1, Sizzle: 0.8, Hammer: 0.85 };
function synthHitsound(name) {
  const c = audio(), sr = c.sampleRate;
  let seed = 12345;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x3fffffff - 1; };
  const make = (len, fn) => {
    const n = Math.floor(sr * len), d = new Float32Array(n);
    fn(d, n);
    let pk = 0; for (let i = 0; i < n; i++) pk = Math.max(pk, Math.abs(d[i]));
    const k = pk > 0 ? 0.9 / pk : 0;
    const fade = Math.min(n, Math.floor(sr * 0.004)); // no click at the end
    for (let i = 0; i < n; i++) d[i] *= k * (i > n - fade ? (n - i) / fade : 1);
    const b = c.createBuffer(1, n, sr); b.getChannelData(0).set(d); return b;
  };
  // one-pole filters as closures (cutoff in Hz)
  const lp = (fc) => { const a = 1 - Math.exp(-2 * Math.PI * fc / sr); let y = 0; return (x) => (y += a * (x - y)); };
  const hp = (fc) => { const f = lp(fc); return (x) => x - f(x); };
  const kick = (f0, f1, k, dec, drive = 0) => make(dec > 10 ? 0.22 : 0.4, (d, n) => {
    let ph = 0; const click = lp(3000);
    for (let i = 0; i < n; i++) {
      const t = i / sr, f = f1 + (f0 - f1) * Math.exp(-t * k);
      ph += 2 * Math.PI * f / sr;
      let v = Math.sin(ph) * Math.exp(-t * dec) + 0.35 * click(rnd()) * Math.exp(-t * 250);
      if (drive) v = Math.tanh(v * drive);
      d[i] = v;
    }
  });
  const noise = (len, hpf, lpf, env) => make(len, (d, n) => {
    const h = hp(hpf), l = lp(lpf);
    for (let i = 0; i < n; i++) d[i] = l(h(rnd())) * env(i / sr);
  });
  const snare = (tail) => make(tail ? 0.5 : 0.25, (d, n) => {
    const l = lp(6000), h = hp(400);
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      d[i] = 0.8 * h(l(rnd())) * (Math.exp(-t * 20) + (tail ? 0.25 * Math.exp(-t * 5) : 0)) + 0.6 * Math.sin(2 * Math.PI * 190 * t) * Math.exp(-t * 30);
    }
  });
  const clap = (tail) => make(tail ? 0.5 : 0.22, (d, n) => {
    const h = hp(900), l = lp(2600);
    for (let i = 0; i < n; i++) {
      const t = i / sr, b = t < 0.03 ? Math.exp(-((t * 1000) % 10) * 0.45) : Math.exp(-(t - 0.03) * (tail ? 7 : 22));
      d[i] = l(h(rnd())) * b;
    }
  });
  const tone = (len, fs, dec) => make(len, (d, n) => {
    for (let i = 0; i < n; i++) { const t = i / sr; let v = 0; for (const [f, a, k] of fs) v += a * Math.sin(2 * Math.PI * f * t) * Math.exp(-t * (k || dec)); d[i] = v; }
  });
  switch (name) {
    case 'None': return null;
    case 'Kick': return kick(160, 48, 30, 11);
    case 'KickHouse': return kick(140, 44, 22, 7);
    case 'KickRupture': return kick(190, 52, 28, 9, 3);
    case 'KickChroma': { const b = kick(170, 55, 30, 12); const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] = 0.75 * d[i] + 0.2 * Math.sin(2 * Math.PI * 1320 * t) * Math.exp(-t * 35); } return b; }
    case 'Hat': return noise(0.07, 7000, 16000, (t) => Math.exp(-t * 70));
    case 'HatHouse': return noise(0.16, 6000, 15000, (t) => Math.exp(-t * 28));
    case 'Shaker': return noise(0.11, 3500, 9000, (t) => Math.min(1, t / 0.006) * Math.exp(-t * 38));
    case 'ShakerLoud': return noise(0.15, 2800, 10000, (t) => Math.min(1, t / 0.006) * Math.exp(-t * 26));
    case 'Sizzle': return noise(0.4, 5500, 15000, (t) => Math.exp(-t * 9) * (0.85 + 0.15 * Math.sin(t * 2 * Math.PI * 40)));
    case 'Chuck': return make(0.13, (d, n) => { const h = hp(1200), l = lp(3500); for (let i = 0; i < n; i++) { const t = i / sr; d[i] = 0.9 * l(h(rnd())) * Math.exp(-t * 45) + 0.5 * Math.sin(2 * Math.PI * 360 * t) * Math.exp(-t * 40); } });
    case 'Hammer': return make(0.35, (d, n) => { const l = lp(5000); for (let i = 0; i < n; i++) { const t = i / sr; d[i] = 0.5 * Math.sin(2 * Math.PI * 523 * t) * Math.exp(-t * 14) + 0.35 * Math.sin(2 * Math.PI * 1307 * t) * Math.exp(-t * 20) + 0.25 * Math.sin(2 * Math.PI * 2213 * t) * Math.exp(-t * 28) + 0.15 * Math.sin(2 * Math.PI * 3411 * t) * Math.exp(-t * 35) + 0.5 * l(rnd()) * Math.exp(-t * 200); } });
    case 'Snare': case 'SnareAcoustic2': case 'SnareHouse': return snare(false);
    case 'SnareVapor': return snare(true);
    case 'ClapHit': return clap(false);
    case 'ClapHitEcho': case 'ReverbClap': return clap(true);
    case 'Sidestick': case 'Stick': case 'ReverbClack': return tone(0.08, [[1700, 0.6, 90], [820, 0.5, 70], [2900, 0.2, 120]], 80);
    case 'Squareshot': return make(0.12, (d, n) => { for (let i = 0; i < n; i++) { const t = i / sr; d[i] = Math.sign(Math.sin(2 * Math.PI * (880 - 2500 * t) * t)) * 0.5 * Math.exp(-t * 30); } });
    case 'PowerUp': case 'PowerDown': { const up = name === 'PowerUp'; return make(0.25, (d, n) => { let ph = 0; for (let i = 0; i < n; i++) { const t = i / sr; ph += 2 * Math.PI * (up ? 300 + 2400 * t : 900 - 2400 * t) / sr; d[i] = Math.sin(ph) * Math.exp(-t * 10); } }); }
    case 'FireTile': return tone(0.2, [[660, 0.6], [990, 0.3]], 18);
    case 'IceTile': return tone(0.2, [[1320, 0.5], [1980, 0.3]], 18);
    default: return getHitsound('Kick');
  }
}
export function getHitsound(name) {
  if (!hsCache.has(name)) hsCache.set(name, synthHitsound(name));
  return hsCache.get(name);
}
// Play an ADOFAI hit sound by name at audio-clock time `when`. 'click' is Orbitune's own tick.
export function playHitsound(name, when, gain) {
  if (!name || name === 'click') return playClick(when, { gain });
  const b = getHitsound(name);
  if (!b || gain <= 0) return null;
  const c = audio();
  const s = c.createBufferSource(); s.buffer = b;
  const g = c.createGain(); g.gain.value = gain * (LOUD[name] ?? 0.9);
  s.connect(g); g.connect(master);
  s.start(Math.max(when, c.currentTime));
  return s;
}
