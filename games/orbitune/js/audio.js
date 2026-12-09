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
