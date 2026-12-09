// Synthesized sound effects (Web Audio). No files.
let ctx = null;
let master = null;
let enabled = true;
let noiseBuf = null;

export function setSound(on) { enabled = on; }
export function unlock() {
  try {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === 'suspended') ctx.resume();
  } catch { /* ignore */ }
}

function tone(freq, dur, { type = 'sine', vol = 0.3, slide = 0, delay = 0, attack = 0.005 } = {}) {
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master);
  o.start(t); o.stop(t + dur + 0.02);
}
function noise(dur, { vol = 0.3, freq = 1200, q = 1, type = 'bandpass', delay = 0, slide = 0 } = {}) {
  const t = ctx.currentTime + delay;
  const s = ctx.createBufferSource();
  s.buffer = noiseBuf;
  const f = ctx.createBiquadFilter();
  f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
  if (slide) f.frequency.exponentialRampToValueAtTime(freq * slide, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(master);
  s.start(t); s.stop(t + dur + 0.02);
}

const SFX = {
  card: () => { noise(0.08, { vol: 0.15, freq: 3000, q: 0.7 }); },
  draw: () => { noise(0.05, { vol: 0.06, freq: 4000, q: 0.5 }); },
  swing: () => { noise(0.12, { vol: 0.2, freq: 900, q: 0.8, slide: 3 }); },
  hit: () => { tone(160, 0.12, { type: 'square', vol: 0.15, slide: 0.5 }); noise(0.1, { vol: 0.25, freq: 600 }); },
  bighit: () => { tone(110, 0.25, { type: 'square', vol: 0.22, slide: 0.4 }); noise(0.25, { vol: 0.35, freq: 400, slide: 0.5 }); },
  clank: () => { tone(900, 0.08, { type: 'triangle', vol: 0.15 }); tone(1350, 0.1, { type: 'triangle', vol: 0.08, delay: 0.01 }); },
  block: () => { tone(420, 0.1, { type: 'triangle', vol: 0.15, slide: 1.4 }); },
  burn: () => { noise(0.25, { vol: 0.18, freq: 2500, q: 0.4, slide: 0.4 }); },
  debuff: () => { tone(300, 0.2, { type: 'sawtooth', vol: 0.07, slide: 0.6 }); },
  buff: () => { tone(500, 0.12, { vol: 0.15 }); tone(750, 0.15, { vol: 0.12, delay: 0.07 }); },
  power: () => { tone(400, 0.15, { vol: 0.15 }); tone(600, 0.15, { vol: 0.13, delay: 0.08 }); tone(900, 0.25, { vol: 0.11, delay: 0.16 }); },
  charge: () => { tone(700, 0.1, { type: 'square', vol: 0.06, slide: 1.8 }); },
  zap: () => { noise(0.2, { vol: 0.3, freq: 5000, q: 2, slide: 0.2 }); tone(1200, 0.15, { type: 'sawtooth', vol: 0.08, slide: 0.3 }); },
  heal: () => { tone(520, 0.2, { vol: 0.15 }); tone(780, 0.3, { vol: 0.12, delay: 0.1 }); },
  die: () => { tone(220, 0.4, { type: 'sawtooth', vol: 0.12, slide: 0.3 }); noise(0.3, { vol: 0.15, freq: 800, slide: 0.3 }); },
  potion: () => { tone(600, 0.1, { vol: 0.15, slide: 1.5 }); tone(900, 0.12, { vol: 0.1, delay: 0.08, slide: 1.5 }); },
  gold: () => { tone(1300, 0.08, { type: 'triangle', vol: 0.12 }); tone(1700, 0.12, { type: 'triangle', vol: 0.1, delay: 0.06 }); },
  click: () => { tone(800, 0.04, { type: 'triangle', vol: 0.08 }); },
  turn: () => { tone(330, 0.15, { vol: 0.12 }); tone(440, 0.2, { vol: 0.1, delay: 0.1 }); },
  enemyTurn: () => { tone(220, 0.2, { type: 'triangle', vol: 0.1 }); },
  win: () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.3, { vol: 0.13, delay: i * 0.1 })); },
  lose: () => { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.4, { type: 'triangle', vol: 0.13, delay: i * 0.18 })); },
  phoenix: () => { [400, 600, 800, 1200].forEach((f, i) => tone(f, 0.3, { vol: 0.12, delay: i * 0.07 })); },
  error: () => { tone(180, 0.12, { type: 'square', vol: 0.08 }); },
};

let lastPlay = {};
export function sfx(name) {
  if (!enabled || !ctx || ctx.state !== 'running') return;
  const now = performance.now();
  if (lastPlay[name] && now - lastPlay[name] < 40) return; // de-dupe bursts
  lastPlay[name] = now;
  try { SFX[name] && SFX[name](); } catch { /* ignore */ }
}
