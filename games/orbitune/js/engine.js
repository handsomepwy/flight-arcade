// Gameplay: audio-synced orbit, input judgment, rendering.
import { audio, masterGain, ctxNow, ctxAtPerf, playClick, tickClock } from './audio.js';
import { moverAngle } from './chart.js';

const W_PERFECT = 0.045, W_NEAR = 0.085, W_FAR = 0.13;
const COLORS = {
  a: '#ffb547', b: '#59d9ff',
  path: '#2b3557', pathAhead: '#46548a', pathEdge: '#5f72b8', done: '#1c2338',
  perfect: '#5ee6a8', near: '#ffd76a', far: '#ff9f5a', miss: '#ff6b7a', early: '#c59bff',
};
const LABEL = { perfect: 'PERFECT', early: 'EARLY', late: 'LATE', fearly: 'EARLY!', flate: 'LATE!', miss: 'MISS', tooearly: 'TOO EARLY' };
const WEIGHT = { perfect: 1, early: 0.8, late: 0.8, fearly: 0.5, flate: 0.5, miss: 0, tooearly: 0 };

export class Game {
  constructor(canvas, chart, buffer, settings, hooks = {}) {
    this.cv = canvas;
    this.g = canvas.getContext('2d');
    this.chart = chart;
    this.buffer = buffer;
    this.s = settings;
    this.hooks = hooks;
    this.autoplay = !!hooks.autoplay;
    this.autoUntil = hooks.autoUntil ?? -1; // test hook: auto-hit until this hit index
    this.tiles = chart.tiles;
    this.hits = chart.hits;
    this.cal = (settings.offsetMs || 0) / 1000;
    this.startHit = Math.max(0, Math.min(hooks.startHit || 0, this.hits.length - 1));
    this.failMode = !settings.noFail && !this.autoplay;
    this.failed = false;
    this.k = this.startHit > 0 ? this.hits[this.startHit].tile - 1 : 0; // pivot tile
    this.pending = this.startHit; // next hit to judge
    this.hsIndex = this.startHit; // next hitsound to schedule
    this.counts = { perfect: 0, early: 0, late: 0, fearly: 0, flate: 0, miss: 0, tooearly: 0 };
    this.score = 0; this.combo = 0; this.maxCombo = 0;
    this.pops = [];
    this.flash = 0;
    this.cam = { x: 0, y: 0 };
    this.running = false;
    this.paused = false;
    this.finished = false;
    this.lastFrame = 0;
    this._raf = this._raf.bind(this);
    this._onKey = this._onKey.bind(this);
    this._onPointer = this._onPointer.bind(this);
    this._resize = this._resize.bind(this);
    // windows per hit, shrunk for dense streams
    this.win = this.hits.map((h, j) => {
      const prev = j > 0 ? h.time - this.hits[j - 1].time : 9;
      const next = j < this.hits.length - 1 ? this.hits[j + 1].time - h.time : 9;
      return { early: Math.min(W_FAR, prev / 2), late: Math.min(W_FAR, next / 2) };
    });
  }

  start() {
    const c = audio();
    const first = this.hits.length ? this.hits[this.startHit].time : 0;
    const beat = 60 / (this.startHit > 0 ? this.tiles[this.k].bpm : this.chart.bpm);
    const preroll = Math.max(2.2, 4 * beat);
    // music time at which playback begins (negative = silence before the song starts)
    const musicFrom = this.startHit > 0 ? Math.max(0, first - preroll) : Math.min(0, first - preroll);
    const lead = 0.35;
    tickClock();
    this.songStart = ctxNow() + lead - musicFrom;
    const delay = this.songStart - ctxNow();
    if (this.buffer) {
      this.src = c.createBufferSource();
      this.src.buffer = this.buffer;
      this.src.playbackRate.value = this.chart.pitch || 1;
      this.musicGain = c.createGain();
      this.musicGain.gain.value = this.s.musicVolume ?? 0.9;
      this.src.connect(this.musicGain); this.musicGain.connect(masterGain());
      const pitch = this.chart.pitch || 1;
      if (musicFrom > 0) this.src.start(c.currentTime + lead, musicFrom * pitch);
      else this.src.start(c.currentTime + (this.songStart - ctxNow()));
    }
    // countdown ticks on the last beats before the first hit
    if (this.s.hitsounds !== false) {
      for (let i = 4; i >= 1; i--) {
        const t = first - i * beat;
        if (t > musicFrom + 0.05 && t > -delay + 0.05) playClick(c.currentTime + (this.songStart + t - ctxNow()), { high: i === 1, gain: (this.s.hitVolume ?? 0.45) * 0.7 });
      }
    }
    const t0 = this.musicTime() - this.chart.offset;
    const p = this._pivotPos();
    this.cam.x = p.x; this.cam.y = p.y;
    this.running = true;
    this._resize();
    window.addEventListener('resize', this._resize);
    window.addEventListener('keydown', this._onKey);
    this.cv.addEventListener('pointerdown', this._onPointer);
    requestAnimationFrame(this._raf);
    void t0;
  }

  stop() {
    this.running = false;
    try { this.src && this.src.stop(); } catch { /* already stopped */ }
    window.removeEventListener('resize', this._resize);
    window.removeEventListener('keydown', this._onKey);
    this.cv.removeEventListener('pointerdown', this._onPointer);
    if (this.paused) audio().resume().catch(() => {});
  }

  async pause() {
    if (this.paused || this.finished) return;
    this.paused = true;
    await audio().suspend();
  }
  async resume() {
    if (!this.paused) return;
    await audio().resume();
    this.paused = false;
  }

  musicTime() { return ctxNow() - this.songStart - this.cal; }

  _onKey(e) {
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Escape') { this.hooks.onPauseRequest && this.hooks.onPauseRequest(); return; }
    e.preventDefault();
    this.tap(e.timeStamp);
  }
  _onPointer(e) { e.preventDefault(); this.tap(e.timeStamp); }

  tap(perfMs) {
    if (!this.running || this.paused || this.finished || this.autoplay) return;
    const m = (perfMs ? ctxAtPerf(perfMs) : ctxNow()) - this.songStart - this.cal;
    this._judgeTap(m);
  }

  _judgeTap(m) {
    if (this.pending >= this.hits.length) return;
    const h = this.hits[this.pending], w = this.win[this.pending];
    if (h.auto) return;
    const d = m - h.time;
    if (d < -w.early) {
      if (d > -Math.max(2 * w.early, 0.2) && w.early >= W_NEAR) this._register('tooearly', h, false);
      return;
    }
    if (d > w.late) return; // already late: auto-miss will handle
    const a = Math.abs(d);
    const kind = a <= W_PERFECT ? 'perfect' : a <= W_NEAR ? (d < 0 ? 'early' : 'late') : (d < 0 ? 'fearly' : 'flate');
    this._register(kind, h, true, d);
  }

  _register(kind, h, advance) {
    this.counts[kind]++;
    if (kind === 'tooearly') {
      this.combo = 0;
      this._pop(kind, this.tiles[this.k]);
      return;
    }
    this.score += WEIGHT[kind];
    if (kind === 'miss' || kind === 'fearly' || kind === 'flate') this.combo = 0; else this.combo++;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    if (advance !== false || kind === 'miss') {
      this.pending++;
      this.k = h.tile;
      while (this.k < this.tiles.length - 1 && this.tiles[this.k].dur <= 1e-9) this.k++;
    }
    this._pop(kind, this.tiles[h.tile]);
    if (kind === 'perfect') this.flash = 1;
    this.hooks.onJudge && this.hooks.onJudge(kind, this);
  }

  _pop(kind, tile) { this.pops.push({ kind, x: tile.x, y: tile.y, t: performance.now() }); if (this.pops.length > 12) this.pops.shift(); }

  accuracy() {
    const judged = this.pending - this.startHit + this.counts.tooearly;
    return judged ? this.score / judged : 1;
  }

  _pivotPos() { const t = this.tiles[this.k]; return { x: t.x, y: t.y }; }

  _resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const r = this.cv.getBoundingClientRect();
    this.cv.width = Math.round(r.width * dpr); this.cv.height = Math.round(r.height * dpr);
    this.dpr = dpr;
  }

  _raf(ts) {
    if (!this.running) return;
    requestAnimationFrame(this._raf);
    const dt = Math.min(0.1, (ts - (this.lastFrame || ts)) / 1000);
    this.lastFrame = ts;
    if (this.paused || this.failed) { this._draw(this._lastT ?? 0, this.failed ? dt : 0); return; }
    const m = this.musicTime();
    // autoplay
    while (this.pending < this.hits.length && (this.autoplay || this.hits[this.pending].auto || this.pending < this.autoUntil) && m >= this.hits[this.pending].time) this._register('perfect', this.hits[this.pending], true);
    // auto miss
    while (this.pending < this.hits.length && m > this.hits[this.pending].time + this.win[this.pending].late) {
      if (this.failMode) { this._fail(); return; }
      this._register('miss', this.hits[this.pending], true);
    }
    // hitsounds (scheduled on the audio clock, independent of calibration)
    if (this.s.hitsounds !== false) {
      const c = audio();
      const am = ctxNow() - this.songStart;
      while (this.hsIndex < this.hits.length && this.hits[this.hsIndex].time < am + 0.2) {
        const t = this.hits[this.hsIndex].time;
        if (t > am - 0.02) playClick(c.currentTime + (this.songStart + t - ctxNow()), { gain: this.s.hitVolume ?? 0.45 });
        this.hsIndex++;
      }
    }
    const t = m - this.chart.offset;
    this._lastT = t;
    this._draw(t, dt);
    this.hooks.onFrame && this.hooks.onFrame(this, m);
    if (!this.finished && this.pending >= this.hits.length && m > (this.hits.length ? this.hits[this.hits.length - 1].time : 0) + 1.2) {
      this.finished = true;
      this.hooks.onFinish && this.hooks.onFinish(this.result());
    }
  }

  _fail() {
    this.failed = true;
    this.finished = true;
    this.counts.miss++;
    this._pop('miss', this.tiles[Math.min(this.tiles.length - 1, this.k + 1)]);
    if (this.musicGain) {
      const c = audio();
      this.musicGain.gain.setTargetAtTime(0, c.currentTime, 0.12);
      try { this.src.stop(c.currentTime + 0.8); } catch { /* ignore */ }
    }
    const cps = this.chart.checkpoints || [];
    let cp = 0; for (const h of cps) if (h <= this.pending && h > 0) cp = h;
    this.hooks.onFail && this.hooks.onFail({ progress: this.progress(), checkpoint: cp, ...this.result() });
  }

  result() {
    return { counts: { ...this.counts }, accuracy: this.accuracy(), maxCombo: this.maxCombo, total: this.hits.length };
  }

  progress() { return this.hits.length ? this.pending / this.hits.length : 0; }

  // ---------- drawing ----------
  _draw(t, dt) {
    const g = this.g, W = this.cv.width, H = this.cv.height, dpr = this.dpr || 1;
    const tiles = this.tiles, k = this.k;
    const pivot = tiles[k];
    const ang = moverAngle(pivot, t) * Math.PI / 180;
    const mover = { x: pivot.x + Math.cos(ang), y: pivot.y + Math.sin(ang) };
    // camera: follow the midpoint between pivot and mover, slightly ahead
    const ahead = tiles[Math.min(tiles.length - 1, k + 2)];
    const tx = pivot.x * 0.75 + ahead.x * 0.25, ty = pivot.y * 0.75 + ahead.y * 0.25;
    const f = 1 - Math.exp(-dt * 5);
    this.cam.x += (tx - this.cam.x) * f; this.cam.y += (ty - this.cam.y) * f;
    const unit = Math.min(W, H) / (7.2 / (this.s.zoom || 1));
    const sx = (x) => W / 2 + (x - this.cam.x) * unit;
    const sy = (y) => H / 2 - (y - this.cam.y) * unit;

    // background
    g.fillStyle = '#0b0f1a'; g.fillRect(0, 0, W, H);
    if (this.flash > 0.01) {
      g.fillStyle = `rgba(94,230,168,${0.06 * this.flash})`; g.fillRect(0, 0, W, H);
      this.flash *= Math.exp(-dt * 8);
    }

    // path
    const lo = Math.max(0, k - 24), hi = Math.min(tiles.length - 1, k + 90);
    const vis = (x, y) => { const X = sx(x), Y = sy(y); return X > -unit && X < W + unit && Y > -unit && Y < H + unit; };
    g.lineCap = 'round'; g.lineJoin = 'round';
    const pw = unit * 0.34;
    for (let pass = 0; pass < 2; pass++) {
      for (let i = lo; i < hi; i++) {
        const a = tiles[i], b = tiles[i + 1];
        if (!vis(a.x, a.y) && !vis(b.x, b.y)) continue;
        if (pass === 0) { g.strokeStyle = i < k ? '#141a2c' : COLORS.pathEdge; g.lineWidth = pw + 4 * dpr; }
        else { g.strokeStyle = i < k ? COLORS.done : (i - k < 8 ? COLORS.pathAhead : COLORS.path); g.lineWidth = pw; }
        g.beginPath(); g.moveTo(sx(a.x), sy(a.y)); g.lineTo(sx(b.x), sy(b.y)); g.stroke();
      }
    }
    // tile notches + event icons
    for (let i = lo; i <= hi; i++) {
      const a = tiles[i];
      if (!vis(a.x, a.y)) continue;
      const X = sx(a.x), Y = sy(a.y);
      const past = i < k;
      g.fillStyle = past ? '#2a3350' : '#c9d3f5';
      g.beginPath(); g.arc(X, Y, unit * 0.055, 0, Math.PI * 2); g.fill();
      if (past) continue;
      if (a.twirl) this._icTwirl(X, Y, unit);
      if (a.speed > 0) this._icSpeed(X, Y, unit, '#ff7a59', 1);
      if (a.speed < 0) this._icSpeed(X, Y, unit, '#59a7ff', -1);
      if (a.pause > 0 || a.hold > 0) this._icPause(X, Y, unit, a.hold > 0);
      if (a.midspin) { g.strokeStyle = '#ffd76a'; g.lineWidth = 2 * dpr; g.beginPath(); g.arc(X, Y, unit * 0.16, 0, Math.PI * 2); g.stroke(); }
    }
    // end marker
    const last = tiles[tiles.length - 1];
    if (vis(last.x, last.y)) { g.strokeStyle = '#5ee6a8'; g.lineWidth = 3 * dpr; g.beginPath(); g.arc(sx(last.x), sy(last.y), unit * 0.28, 0, Math.PI * 2); g.stroke(); }

    // orbit guide + trail
    const PX = sx(pivot.x), PY = sy(pivot.y);
    g.strokeStyle = 'rgba(200,210,255,0.08)'; g.lineWidth = 1.5 * dpr;
    g.beginPath(); g.arc(PX, PY, unit, 0, Math.PI * 2); g.stroke();
    const startA = pivot.dir - (pivot.cw ? -1 : 1) * pivot.total;
    const s0 = -startA * Math.PI / 180, s1 = -ang;
    const even = this._pivotIsA();
    const moverColor = even ? COLORS.b : COLORS.a, pivotColor = even ? COLORS.a : COLORS.b;
    g.strokeStyle = moverColor + '55'; g.lineWidth = unit * 0.1;
    g.beginPath();
    const span = Math.min(Math.abs(s1 - s0), Math.PI * 1.2);
    if (pivot.cw) g.arc(PX, PY, unit, s1 - span, s1, false); else g.arc(PX, PY, unit, s1, s1 + span, false);
    g.stroke();
    // next-tile target ring
    const nxt = tiles[Math.min(tiles.length - 1, k + 1)];
    g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 2 * dpr;
    g.beginPath(); g.arc(sx(nxt.x), sy(nxt.y), unit * 0.24, 0, Math.PI * 2); g.stroke();

    // planets
    this._planet(PX, PY, unit * 0.2, pivotColor);
    this._planet(sx(mover.x), sy(mover.y), unit * 0.2, moverColor);

    // judgment pops
    const now = performance.now();
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const p of this.pops) {
      const age = (now - p.t) / 1000;
      if (age > 0.7) continue;
      const kind = p.kind;
      const col = kind === 'perfect' ? COLORS.perfect : kind === 'miss' ? COLORS.miss : kind === 'tooearly' ? COLORS.early : kind.startsWith('f') ? COLORS.far : COLORS.near;
      g.globalAlpha = 1 - age / 0.7;
      g.fillStyle = col;
      g.font = `700 ${Math.round(unit * 0.22)}px -apple-system, system-ui, sans-serif`;
      g.fillText(LABEL[kind], sx(p.x), sy(p.y) - unit * (0.45 + age * 0.5));
      g.globalAlpha = 1;
    }
  }

  _pivotIsA() {
    // planets alternate pivot every landed tile; midspin landings swap back
    return this.k % 2 === 0;
  }

  _planet(x, y, r, col) {
    const g = this.g;
    const grd = g.createRadialGradient(x, y, r * 0.2, x, y, r * 2.2);
    grd.addColorStop(0, col + 'aa'); grd.addColorStop(1, col + '00');
    g.fillStyle = grd; g.beginPath(); g.arc(x, y, r * 2.2, 0, Math.PI * 2); g.fill();
    g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.55)'; g.beginPath(); g.arc(x - r * 0.3, y - r * 0.3, r * 0.3, 0, Math.PI * 2); g.fill();
  }
  _icTwirl(X, Y, u) {
    const g = this.g;
    g.strokeStyle = '#ff6bd6'; g.lineWidth = u * 0.05;
    g.beginPath(); g.arc(X, Y, u * 0.17, -Math.PI * 0.9, Math.PI * 0.6); g.stroke();
    const ex = X + Math.cos(Math.PI * 0.6) * u * 0.17, ey = Y + Math.sin(Math.PI * 0.6) * u * 0.17;
    g.fillStyle = '#ff6bd6'; g.beginPath(); g.moveTo(ex + u * 0.07, ey); g.lineTo(ex - u * 0.05, ey + u * 0.07); g.lineTo(ex - u * 0.06, ey - u * 0.06); g.fill();
  }
  _icSpeed(X, Y, u, col, dir) {
    const g = this.g; g.strokeStyle = col; g.lineWidth = u * 0.05;
    for (const o of [-0.06, 0.06]) {
      g.beginPath();
      g.moveTo(X + (o - 0.05 * dir) * u, Y - 0.08 * u); g.lineTo(X + (o + 0.05 * dir) * u, Y); g.lineTo(X + (o - 0.05 * dir) * u, Y + 0.08 * u);
      g.stroke();
    }
  }
  _icPause(X, Y, u, hold) {
    const g = this.g; g.fillStyle = hold ? '#ffd76a' : '#9fb0e0';
    g.fillRect(X - u * 0.08, Y - u * 0.09, u * 0.05, u * 0.18); g.fillRect(X + u * 0.03, Y - u * 0.09, u * 0.05, u * 0.18);
  }
}

export { LABEL };
