// Beat analysis and note generation for arbitrary songs. Pure module (Node + browser).
//   const a = analyze(monoFloat32, sampleRate);
//   const notes = pickNotes(a, 'easy' | 'normal' | 'hard');
import { levelFromNotes } from './chart.js';

const HOP_S = 0.01; // ~10 ms analysis frames (exact value depends on sample rate)
const ONSET_LAG = 0.065;

function fftMag(re, im) { // in-place radix-2, returns nothing (re/im overwritten)
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2;
        const tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
        const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
      }
    }
  }
}

// Downmix helper for AudioBuffer-like objects.
export function toMono(channels) {
  if (channels.length === 1) return channels[0];
  const n = channels[0].length, out = new Float32Array(n);
  for (const ch of channels) for (let i = 0; i < n; i++) out[i] += ch[i] / channels.length;
  return out;
}

// Resample to ~11025 Hz by averaging (cheap anti-alias), returns {x, sr}
function decimate(x, sr) {
  const f = Math.max(1, Math.round(sr / 11025));
  if (f === 1) return { x, sr };
  const n = Math.floor(x.length / f), y = new Float32Array(n);
  for (let i = 0; i < n; i++) { let s = 0; for (let k = 0; k < f; k++) s += x[i * f + k]; y[i] = s / f; }
  return { x: y, sr: sr / f };
}

export function analyze(samples, sampleRate) {
  const { x, sr } = decimate(samples, sampleRate);
  const hop = Math.round(sr * HOP_S);
  const hopS = hop / sr; // exact frame duration
  const N = 1024;
  const frames = Math.max(0, Math.floor((x.length - N) / hop));
  const win = new Float32Array(N);
  for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N);
  const bins = N / 2;
  const lowBin = Math.round(180 / (sr / N)); // kick region
  let prev = new Float32Array(bins);
  const flux = new Float32Array(frames), low = new Float32Array(frames), rms = new Float32Array(frames);
  const re = new Float32Array(N), im = new Float32Array(N);
  for (let f = 0; f < frames; f++) {
    let e = 0;
    for (let i = 0; i < N; i++) { const v = x[f * hop + i]; re[i] = v * win[i]; im[i] = 0; e += v * v; }
    rms[f] = Math.sqrt(e / N);
    fftMag(re, im);
    let s = 0, sl = 0;
    const cur = new Float32Array(bins);
    for (let k = 1; k < bins; k++) {
      const m = Math.log1p(100 * Math.hypot(re[k], im[k]));
      cur[k] = m;
      const d = m - prev[k];
      if (d > 0) { s += d; if (k <= lowBin) sl += d; }
    }
    flux[f] = s; low[f] = sl; prev = cur;
  }
  // onset envelope: flux minus local mean, half-wave rectified, normalized
  const env = detrend(flux, 50);
  const lowEnv = detrend(low, 50);
  normalize(env); normalize(lowEnv);
  const onset = new Float32Array(frames);
  for (let i = 0; i < frames; i++) onset[i] = 0.7 * env[i] + 0.3 * lowEnv[i];

  const tempo = estimateTempo(onset, hopS);
  let beats = trackBeats(onset, tempo.period);
  // try to fit a constant grid
  const fit = fitGrid(beats);
  let bpm = 60 / (fit.period * hopS);
  let grid = false;
  if (fit.resid < 1.6 && beats.length > 16) { // < 16 ms rms: treat as constant tempo
    grid = true;
    const first = beats[0], last = beats[beats.length - 1];
    beats = [];
    for (let k = Math.round((first - fit.t0) / fit.period); ; k++) {
      const t = fit.t0 + k * fit.period;
      if (t > last + 0.5) break;
      if (t >= 0) beats.push(t);
    }
  } else bpm = 60 / (tempo.period * hopS);

  // Frame times mark the window start, so detected onsets read early. Measured against
  // hand-synced ADOFAI workshop charts: a constant +65 ms puts them on the music.
  const lag = ONSET_LAG;
  return {
    hop: hopS, lag, onset, rms, beats: beats.map((b) => b * hopS + lag), bpm, grid,
    duration: samples.length / sampleRate,
  };
}

function detrend(a, w) {
  const n = a.length, out = new Float32Array(n), pre = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) pre[i + 1] = pre[i] + a[i];
  for (let i = 0; i < n; i++) {
    const lo = Math.max(0, i - w), hi = Math.min(n, i + w + 1);
    out[i] = Math.max(0, a[i] - (pre[hi] - pre[lo]) / (hi - lo));
  }
  return out;
}
function normalize(a) {
  const s = Array.from(a).sort((p, q) => p - q);
  const ref = s[Math.floor(s.length * 0.98)] || 1;
  for (let i = 0; i < a.length; i++) a[i] = Math.min(1.5, a[i] / ref);
}

function estimateTempo(onset, HOP_S) {
  const minLag = Math.round(60 / 190 / HOP_S), maxLag = Math.round(60 / 65 / HOP_S);
  const n = onset.length;
  const ac = new Float32Array(maxLag + 2);
  for (let lag = minLag - 1; lag <= maxLag + 1; lag++) {
    let s = 0;
    for (let i = lag; i < n; i++) s += onset[i] * onset[i - lag];
    ac[lag] = s / (n - lag);
  }
  let best = minLag, bestScore = -1;
  for (let lag = minLag; lag <= maxLag; lag++) {
    const bpm = 60 / (lag * HOP_S);
    const w = Math.exp(-0.5 * (Math.log2(bpm / 120) / 0.9) ** 2);
    // reward lags whose double also correlates (beat vs half-beat disambiguation)
    const dbl = 2 * lag <= maxLag + 1 ? ac[2 * lag] : 0;
    const score = (ac[lag] + 0.5 * dbl) * w;
    if (score > bestScore) { bestScore = score; best = lag; }
  }
  // parabolic refinement
  const a = ac[best - 1], b = ac[best], c = ac[best + 1];
  const d = (a - 2 * b + c) !== 0 ? 0.5 * (a - c) / (a - 2 * b + c) : 0;
  return { period: best + Math.max(-0.5, Math.min(0.5, d)) };
}

// Dynamic-programming beat tracker (Ellis 2007).
function trackBeats(onset, period) {
  const n = onset.length, tight = 100;
  const score = new Float32Array(n), back = new Int32Array(n).fill(-1);
  const lo = Math.round(period / 2), hi = Math.round(period * 2);
  for (let t = 0; t < n; t++) {
    let best = 0, arg = -1;
    for (let p = t - hi; p <= t - lo; p++) {
      if (p < 0) continue;
      const r = Math.log((t - p) / period);
      const s = score[p] - tight * r * r;
      if (s > best || arg < 0) { best = s; arg = p; }
    }
    score[t] = onset[t] + (arg >= 0 ? Math.max(0, best) : 0);
    back[t] = arg >= 0 && best > 0 ? arg : -1;
  }
  let t = 0, m = -Infinity;
  for (let i = Math.max(0, n - Math.round(period * 2)); i < n; i++) if (score[i] > m) { m = score[i]; t = i; }
  const beats = [];
  while (t >= 0) { beats.push(t); t = back[t]; }
  return beats.reverse();
}

function fitGrid(beats) {
  // robust linear fit beat_k = t0 + k*period; returns resid rms in frames
  const n = beats.length;
  if (n < 4) return { t0: beats[0] || 0, period: 50, resid: 99 };
  const ks = beats.map((_, k) => k);
  let mk = 0, mb = 0;
  for (let k = 0; k < n; k++) { mk += ks[k]; mb += beats[k]; }
  mk /= n; mb /= n;
  let num = 0, den = 0;
  for (let k = 0; k < n; k++) { num += (ks[k] - mk) * (beats[k] - mb); den += (ks[k] - mk) ** 2; }
  const period = num / den, t0 = mb - period * mk;
  let r = 0;
  for (let k = 0; k < n; k++) r += (beats[k] - (t0 + k * period)) ** 2;
  return { t0, period, resid: Math.sqrt(r / n) };
}

const DIFF = {
  easy: { sub: 1, offThresh: 9, sixteenth: 9, minGap: 0.3, quietSkip: 0.35, twirlCost: 3, speeds: [2, 1] },
  normal: { sub: 2, offThresh: 0.55, sixteenth: 9, minGap: 0.17, quietSkip: 0.2, twirlCost: 1.4 },
  hard: { sub: 4, offThresh: 0.35, sixteenth: 0.75, minGap: 0.095, quietSkip: 0.08, twirlCost: 0.9, speeds: [2, 1, 0.5, 0.25] },
};

export function pickNotes(an, difficulty = 'normal') {
  const cfg = DIFF[difficulty] || DIFF.normal;
  const { onset, rms, beats, hop } = an;
  const lag = an.lag || 0;
  const at = (t, w = 0.03) => {
    const a = Math.max(0, Math.floor((t - lag - w) / hop)), b = Math.min(onset.length - 1, Math.ceil((t - lag + w) / hop));
    let m = 0; for (let i = a; i <= b; i++) m = Math.max(m, onset[i]); return m;
  };
  const energyAt = (t0, t1) => {
    const a = Math.max(0, Math.floor((t0 - lag) / hop)), b = Math.min(rms.length - 1, Math.ceil((t1 - lag) / hop));
    let s = 0; for (let i = a; i <= b; i++) s += rms[i]; return b >= a ? s / (b - a + 1) : 0;
  };
  // per-beat energy, smoothed, ranked 0..1
  const be = beats.map((b, k) => energyAt(b, beats[k + 1] ?? b + 0.5));
  const sm = be.map((_, k) => { let s = 0, c = 0; for (let j = k - 2; j <= k + 2; j++) if (be[j] != null) { s += be[j]; c++; } return s / c; });
  const sorted = [...sm].sort((a, b) => a - b);
  const rank = sm.map((v) => sorted.findIndex((s) => s >= v) / Math.max(1, sorted.length - 1));
  const silent = sorted[Math.floor(sorted.length * 0.5)] * 0.15;

  const notes = [];
  // start where the music actually starts
  let startK = 0;
  while (startK < beats.length && (sm[startK] < silent * 2 || at(beats[startK], 0.08) < 0.15)) startK++;
  let endK = beats.length - 1;
  while (endK > startK && sm[endK] < silent * 2) endK--;

  for (let k = startK; k <= endK; k++) {
    const b = beats[k], nb = beats[k + 1] ?? b + 60 / an.bpm;
    const step = nb - b;
    if (sm[k] < silent) continue; // silence: no notes (generator turns long gaps into pauses)
    const quiet = rank[k] < cfg.quietSkip;
    if (!(quiet && (k - startK) % 2 === 1)) notes.push(b);
    if (quiet) continue;
    if (cfg.sub >= 2) {
      const t = b + step / 2;
      const local = Math.max(0.2, at(b), at(nb));
      if (at(t) > cfg.offThresh * local && rank[k] > 0.25) notes.push(t);
    }
    if (cfg.sub >= 4 && rank[k] > 0.45) {
      for (const f of [0.25, 0.75]) {
        const t = b + step * f;
        if (at(t, 0.02) > cfg.sixteenth) notes.push(t);
      }
    }
  }
  notes.sort((a, b) => a - b);
  const out = [];
  for (const t of notes) if (!out.length || t - out[out.length - 1] >= cfg.minGap) out.push(t);
  return out;
}

export function generateLevel(an, difficulty, meta) {
  const notes = pickNotes(an, difficulty);
  if (notes.length < 8) throw new Error('could not find a steady beat in this song');
  const cfg = DIFF[difficulty] || DIFF.normal;
  const diffNum = { easy: 3, normal: 6, hard: 9 }[difficulty] || 5;
  return levelFromNotes(notes, an.bpm, { ...meta, difficulty: diffNum }, { twirlCost: cfg.twirlCost, speeds: cfg.speeds, seed: hashStr((meta.title || '') + difficulty) });
}

function hashStr(s) { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; }
