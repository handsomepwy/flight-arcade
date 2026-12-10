// Gameplay: audio-synced orbit, input judgment, rendering.
import { audio, masterGain, ctxNow, ctxAtPerf, playClick, playHitsound, tickClock } from './audio.js';
import { moverAngle } from './chart.js';
import { Fx, css, mixC, shade, parseColor, liveActions } from './fx.js';
import { Deco } from './deco.js';

const SFX_EVENTS = new Set(['PlaySound']);

const W_PERFECT = 0.045, W_NEAR = 0.085, W_FAR = 0.13;
const W_MIN = 0.065;     // a window side never shrinks below this in dense streams; overlap is resolved in order
const MISS_GRACE = 0.05; // auto-miss waits a bit so a tap stamped in time but delivered late still counts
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
    // effects
    this.fx = new Fx(chart.level || { settings: {}, actions: [] }, chart, buffer, settings.effects || 'full');
    this.deco = chart.images && this.fx.mode !== 'off' ? new Deco(chart.level, chart, this.fx, chart.images) : null;
    if (this.deco && this.deco.empty) this.deco = null;
    this.sfx = this._buildSfx();
    this.quality = chart._quality || 0;
    this.resScale = [1, 0.75, 0.5, 0.5][this.quality];
    if (this.deco) this.deco.cheap = this.quality >= 3;
    this.sfxIndex = 0;
    const n = this.tiles.length;
    this.vx = new Float32Array(n); this.vy = new Float32Array(n); this.vr = new Float32Array(n);
    this.vsx = new Float32Array(n); this.vsy = new Float32Array(n); this.vop = new Float32Array(n);
    this.hitPerf = new Float64Array(n).fill(-1e9);
    this._xf = {};
    this.parts = []; this.rings = []; this.trail = [];
    this.kick = 0; this.shakeLocal = 0; this.redFlash = 0;
    this.stars = Array.from({ length: 70 }, (_, i) => ({ x: Math.random(), y: Math.random(), z: 0.2 + Math.random() * 0.8, ph: i * 1.7 }));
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
      return { early: Math.min(W_FAR, Math.max(W_MIN, prev / 2)), late: Math.min(W_FAR, Math.max(W_MIN, next / 2)) };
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
    this.cv.style.filter = '';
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

  // Sounds to schedule, in music time: one hit sound per hit (the level's own, switched by SetHitsound),
  // plus PlaySound events. Levels without a hitsound setting (built-in, generated) keep Orbitune's click.
  _buildSfx() {
    const lv = this.chart.level || {}, s = lv.settings || {}, acts = lv.actions || [];
    let name = s.hitsound != null ? String(s.hitsound) : 'click';
    let vol = s.hitsound != null ? Number(s.hitsoundVolume ?? 100) : 100;
    const sets = acts.filter((a) => a.eventType === 'SetHitsound' && a.gameSound !== 'Midspin').sort((p, q) => p.floor - q.floor);
    const out = [];
    let si = 0;
    for (let j = this.startHit; j < this.hits.length; j++) {
      const h = this.hits[j];
      while (si < sets.length && sets[si].floor <= h.tile) {
        if (sets[si].hitsound != null) name = String(sets[si].hitsound);
        if (sets[si].hitsoundVolume != null) vol = Number(sets[si].hitsoundVolume) || 0;
        si++;
      }
      out.push({ time: h.time, name, vol });
    }
    for (const a of liveActions(acts, SFX_EVENTS)) {
      const t = this.fx._timeOf(a) + this.chart.offset;
      out.push({ time: t, name: String(a.hitsound ?? 'Kick'), vol: Number(a.hitsoundVolume ?? 100) || 0 });
    }
    return out.sort((p, q) => p.time - q.time);
  }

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
    let h, w, d;
    for (;;) {
      if (this.pending >= this.hits.length) return;
      h = this.hits[this.pending]; w = this.win[this.pending];
      if (h.auto) return;
      d = m - h.time;
      if (d <= w.late) break;
      // the tap is past this hit's window: that hit was missed, judge the tap against the next one
      if (this.failMode) { this._fail(); return; }
      this._register('miss', h, true);
    }
    if (d < -w.early) {
      if (d > -Math.max(2 * w.early, 0.2) && w.early >= W_NEAR) this._register('tooearly', h, false);
      return;
    }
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
    this._juice(kind, h);
    this.hooks.onJudge && this.hooks.onJudge(kind, this);
  }

  _pop(kind, tile) {
    const now = performance.now();
    // in fast streams, a new label replaces the previous one instead of stacking
    this.pops = this.pops.filter((p) => p.big || now - p.t > 200);
    this.pops.push({ kind, x: tile.x, y: tile.y, t: now });
    if (this.pops.length > 8) this.pops.shift();
  }

  accuracy() {
    const judged = this.pending - this.startHit + this.counts.tooearly;
    return judged ? this.score / judged : 1;
  }

  _pivotPos() { const t = this.tiles[this.k]; return { x: t.x, y: t.y }; }

  _resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1) * (this.resScale || 1);
    const r = this.cv.getBoundingClientRect();
    this.cv.width = Math.round(r.width * dpr); this.cv.height = Math.round(r.height * dpr);
    this.dpr = dpr;
  }

  _raf(ts) {
    if (!this.running) return;
    requestAnimationFrame(this._raf);
    const dt = Math.min(0.1, (ts - (this.lastFrame || ts)) / 1000);
    this.lastFrame = ts;
    if (!this.paused && !this.failed) this._adapt(dt);
    if (this.paused || this.failed) { this._draw(this._lastT ?? 0, this.failed ? dt : 0); return; }
    const m = this.musicTime();
    // autoplay
    while (this.pending < this.hits.length && (this.autoplay || this.hits[this.pending].auto || this.pending < this.autoUntil) && m >= this.hits[this.pending].time) this._register('perfect', this.hits[this.pending], true);
    // auto miss
    while (this.pending < this.hits.length && m > this.hits[this.pending].time + this.win[this.pending].late + MISS_GRACE) {
      if (this.failMode) { this._fail(); return; }
      this._register('miss', this.hits[this.pending], true);
    }
    // hitsounds (scheduled on the audio clock, independent of calibration)
    if (this.s.hitsounds !== false) {
      const c = audio();
      const am = ctxNow() - this.songStart;
      const sfx = this.sfx, gain = this.s.hitVolume ?? 0.45;
      while (this.sfxIndex < sfx.length && sfx[this.sfxIndex].time < am + 0.2) {
        const e = sfx[this.sfxIndex++];
        if (e.time > am - 0.02) playHitsound(e.name, c.currentTime + (this.songStart + e.time - ctxNow()), gain * e.vol / 100);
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
    if (this.fx.mode !== 'off') {
      this.shakeLocal = 0.3; this.redFlash = 1;
      const m = this._moverW || { x: this.vx[this.k], y: this.vy[this.k] };
      this._burst(m.x, m.y, '#ff6b7a', 24, 4);
      this.rings.push({ x: m.x, y: m.y, t: performance.now(), col: '#ff6b7a', r0: 0.2, r1: 2.2, life: 600 });
    }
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

  // ---------- effects: hit feedback ----------
  _juice(kind, h) {
    const mode = this.fx.mode;
    if (mode === 'off') return;
    const now = performance.now();
    const i = h.tile;
    const x = this.vop[i] > 0 ? this.vx[i] : this.tiles[i].x, y = this.vop[i] > 0 ? this.vy[i] : this.tiles[i].y;
    if (kind === 'miss') {
      this.shakeLocal = Math.max(this.shakeLocal, 0.12); this.redFlash = Math.max(this.redFlash, 0.5);
      this.rings.push({ x, y, t: now, col: '#ff6b7a', r0: 0.15, r1: 1.2, life: 450 });
      return;
    }
    this.hitPerf[i] = now;
    const col = kind === 'perfect' ? '#5ee6a8' : kind.startsWith('f') ? '#ff9f5a' : '#ffd76a';
    const tl = this.tiles[i];
    const next = this.hits[this.pending];
    const gap = next ? next.time - h.time : 1;
    const inten = this.fx.intensity(h.time - this.chart.offset);
    const lite = mode === 'lite';
    // camera kick, gentler for fast streams
    this.kick = Math.min(1.2, this.kick + (0.35 + 0.65 * inten) * Math.min(1, gap / 0.35) * (lite ? 0.5 : 1));
    this.rings.push({ x, y, t: now, col, r0: 0.12, r1: 0.75 + 0.35 * inten, life: 380 });
    if (tl.speed) this.rings.push({ x, y, t: now, col: tl.speed > 0 ? '#ff7a59' : '#59a7ff', r0: 0.3, r1: 2.2, life: 700, w: 3 });
    if (tl.twirl) this.rings.push({ x, y, t: now, col: '#ff6bd6', r0: 0.25, r1: 1.4, life: 500, w: 2 });
    const cnt = Math.round((kind === 'perfect' ? 9 : 5) * (lite ? 0.5 : 1) * (0.6 + 0.6 * inten) * Math.min(1, gap / 0.2 + 0.3));
    this._burst(x, y, col, cnt, 2.2 + 1.5 * inten);
    if (this.combo > 0 && this.combo % 50 === 0) {
      this.pops.push({ kind: 'combo', label: `${this.combo} COMBO`, x, y: y + 0.6, t: now, big: true });
      this.rings.push({ x, y, t: now, col: '#ffffff', r0: 0.3, r1: 3.2, life: 800, w: 3 });
      this.kick = 1.2;
    }
  }

  _burst(x, y, col, count, speed) {
    for (let j = 0; j < count; j++) {
      const a = Math.random() * Math.PI * 2, v = speed * (0.4 + Math.random() * 0.8);
      this.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0, max: 0.35 + Math.random() * 0.35, col, r: 0.03 + Math.random() * 0.04 });
    }
    if (this.parts.length > 180) this.parts.splice(0, this.parts.length - 180);
  }

  // ---------- drawing ----------
  _draw(t, dt) {
    const g = this.g, W = this.cv.width, H = this.cv.height, dpr = this.dpr || 1;
    const fx = this.fx, mode = fx.mode;
    const tiles = this.tiles, k = this.k, n = tiles.length;
    const now = performance.now();
    fx.advance(t);
    const inten = fx.intensity(t);
    const { vx, vy, vr, vsx, vsy, vop } = this;

    // tile transforms for the visible range
    const lo = Math.max(0, k - 40), hi = Math.min(n - 1, k + 160);
    const xf = this._xf;
    for (let i = lo; i <= hi; i++) {
      fx.tileXform(i, t, xf);
      vx[i] = xf.x; vy[i] = xf.y; vr[i] = xf.rot; vsx[i] = xf.sx; vsy[i] = xf.sy; vop[i] = xf.op;
    }
    const pivot = tiles[k];
    const ang = moverAngle(pivot, t) * Math.PI / 180;
    const PXw = vx[k], PYw = vy[k];
    const mover = { x: PXw + Math.cos(ang), y: PYw + Math.sin(ang) };
    this._moverW = mover;

    // player-follow camera: between pivot and a little ahead
    const ak = Math.min(hi, k + 2);
    const tx = PXw * 0.75 + vx[ak] * 0.25, ty = PYw * 0.75 + vy[ak] * 0.25;
    const f = 1 - Math.exp(-dt * 5);
    this.cam.x += (tx - this.cam.x) * f; this.cam.y += (ty - this.cam.y) * f;
    const cam = fx.camera(t, this.cam);

    this.kick *= Math.exp(-dt * 8);
    this.shakeLocal *= Math.exp(-dt * 6);
    const shakeAmp = fx.shake(t) + this.shakeLocal;
    const unit = Math.min(W, H) / (7.2 / (this.s.zoom || 1)) * (100 / cam.zoom) * (1 + 0.035 * this.kick);
    const rr = -cam.rot * Math.PI / 180, cr = Math.cos(rr), sr = Math.sin(rr);
    const ox = shakeAmp > 0.002 ? (Math.random() * 2 - 1) * shakeAmp * unit : 0;
    const oy = shakeAmp > 0.002 ? (Math.random() * 2 - 1) * shakeAmp * unit : 0;
    // safety net: levels frame their fixed cameras for a wide 16:9 screen; on the narrower iPad
    // (esp. portrait) the ball could leave the view. Slide the camera just enough to keep it in.
    {
      const fix = this.camFix || (this.camFix = { x: 0, y: 0 });
      const dx = PXw - cam.x, dy = PYw - cam.y;
      const sx = dx * cr - dy * sr, sy = dx * sr + dy * cr; // ball in screen axes (world units)
      const mx = Math.max(0, W / 2 / unit * 0.86 - 1.15), my = Math.max(0, H / 2 / unit * 0.8 - 1.15);
      const ex = sx - Math.max(-mx, Math.min(mx, sx)), ey = sy - Math.max(-my, Math.min(my, sy));
      const tx = ex * cr + ey * sr, ty = -ex * sr + ey * cr; // back to world axes
      const k = 1 - Math.exp(-dt * 6);
      fix.x += (tx - fix.x) * k; fix.y += (ty - fix.y) * k;
      cam.x += fix.x; cam.y += fix.y;
    }
    const cx = cam.x, cy = cam.y, W2 = W / 2 + ox, H2 = H / 2 + oy;
    let PX = 0, PY = 0;
    const proj = (x, y) => { const dx = x - cx, dy = y - cy; PX = W2 + (dx * cr - dy * sr) * unit; PY = H2 - (dx * sr + dy * cr) * unit; };
    const onScreen = (m) => PX > -m && PX < W + m && PY > -m && PY < H + m;

    // ---- background ----
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    const bg = fx.bgColor(t);
    if (!fx.mirrors) { g.fillStyle = css([bg[0], bg[1], bg[2], 1]); g.fillRect(0, 0, W, H); }
    const deco = this.deco;
    let dv = null;
    if (deco) {
      deco.advance(t);
      dv = { g, W, H, cx, cy, W2, H2, unit, unit0: Math.min(W, H) / (7.2 / (this.s.zoom || 1)), rr };
      if (!fx.mirrors) deco.drawBg(dv);
    }
    for (const c of fx.flashFills(t, false)) { g.fillStyle = c; g.fillRect(0, 0, W, H); }
    const pivotCol = fx.tileColor(k, t, inten);
    if (mode !== 'off' && !fx.mirrors && !(deco && deco.bg.img)) {
      // ambient glow around the player (only for our own choreography; real levels have their own look)
      if (fx.auto) {
      proj(PXw, PYw);
      const R = unit * 4.2;
      const grd = g.createRadialGradient(PX, PY, 0, PX, PY, R);
      grd.addColorStop(0, css(pivotCol, 0.10 + 0.14 * inten + 0.08 * this.kick));
      grd.addColorStop(1, css(pivotCol, 0));
      g.fillStyle = grd; g.fillRect(PX - R, PY - R, 2 * R, 2 * R);
      }
      // parallax stars
      const sc = parseColor(fx.starColor(k));
      g.fillStyle = css(sc, 1);
      const offX = cx * unit * 0.12, offY = cy * unit * 0.12;
      for (const st of this.stars) {
        const X = ((st.x * W - offX * st.z) % W + W) % W, Y = ((st.y * H + offY * st.z) % H + H) % H;
        g.globalAlpha = (0.12 + 0.45 * st.z) * (0.45 + 0.55 * inten) * (0.75 + 0.25 * Math.sin(now * 0.002 + st.ph));
        const s = (1 + st.z * 1.6) * dpr;
        g.fillRect(X, Y, s, s);
      }
      g.globalAlpha = 1;
    }
    if (this.flash > 0.01) {
      g.fillStyle = `rgba(94,230,168,${0.05 * this.flash})`; g.fillRect(0, 0, W, H);
      this.flash *= Math.exp(-dt * 8);
    }

    if (deco) deco.draw(dv, t, false);

    // ---- track ----
    // flat ends so tiles butt together (round ends overlap and blotch translucent tracks)
    g.lineCap = 'butt'; g.lineJoin = 'round';
    const pw = unit * 0.34;
    const cols = this._cols || (this._cols = []);
    const shapes = this._shapes || (this._shapes = []);
    const vis = this._visT || (this._visT = new Uint8Array(n));
    for (let i = lo; i <= hi; i++) {
      vis[i] = 0;
      if (vop[i] <= 0.01) continue;
      proj(vx[i], vy[i]);
      if (!onScreen(unit * 1.6 * Math.max(1, vsx[i], vsy[i]))) continue;
      vis[i] = 1;
      let c = fx.tileColor(i, t, inten);
      if (i < k && !fx.hidesPast(i)) c = shade(c, 0.5);
      cols[i] = c; shapes[i] = fx.shapeOut;
    }
    const seg = (i, width, half = 0.5) => {
      // tile i is a bent bar from halfway-to-previous, through its centre, to halfway-to-next
      const a = tiles[i], rot = vr[i] * Math.PI / 180, c = Math.cos(rot), s = Math.sin(rot), sx = vsx[i], sy = vsy[i];
      const pt = (hx, hy) => { const X = hx * sx, Y = hy * sy; proj(vx[i] + X * c - Y * s, vy[i] + X * s + Y * c); };
      g.lineWidth = width * Math.max(0.05, (Math.abs(sx) + Math.abs(sy)) / 2);
      g.beginPath();
      if (i > 0) { const p = tiles[i - 1]; pt((p.x - a.x) * half, (p.y - a.y) * half); g.moveTo(PX, PY); pt(0, 0); g.lineTo(PX, PY); } else { pt(0, 0); g.moveTo(PX, PY); }
      if (i < n - 1) { const q = tiles[i + 1]; pt((q.x - a.x) * half, (q.y - a.y) * half); g.lineTo(PX, PY); } else g.lineTo(PX + 0.01, PY);
      g.stroke();
    };
    const bgSolid = [bg[0], bg[1], bg[2], 1];
    const seam = Math.min(0.12, 2.2 * dpr / unit + 0.02); // gap so neighbouring tiles read as separate
    for (let pass = 0; pass < 2; pass++) {
      for (let i = lo; i <= hi; i++) {
        if (!vis[i]) continue;
        const c = cols[i], sh = shapes[i];
        g.globalAlpha = Math.min(1, vop[i]);
        if (sh === 'Minimal') { if (pass === 1) { g.strokeStyle = css(c); seg(i, pw * 0.4); } continue; }
        if (pass === 0) {
          g.strokeStyle = sh === 'Neon' || sh === 'NeonLight' ? css(c) : css(shade(c, 0.55));
          seg(i, pw + (sh === 'Neon' ? 6 : 4) * dpr);
        } else {
          g.strokeStyle = sh === 'Neon' ? css(mixC(bgSolid, c, 0.12)) : sh === 'NeonLight' ? css(mixC(bgSolid, c, 0.45)) : css(c);
          seg(i, pw, sh === 'Neon' ? 0.5 : 0.5 - seam);
        }
      }
    }
    g.globalAlpha = 1;
    // tiles light up when you land on them
    if (mode !== 'off') {
      g.globalCompositeOperation = 'lighter';
      for (let i = Math.max(lo, k - 6); i <= Math.min(hi, k + 1); i++) {
        const age = now - this.hitPerf[i];
        if (!vis[i] || age > 400) continue;
        g.strokeStyle = `rgba(255,255,255,${(0.42 * Math.exp(-age / 110)).toFixed(3)})`;
        seg(i, pw * 1.08, 0.5 - seam);
      }
      g.globalCompositeOperation = 'source-over';
    }
    g.lineCap = 'round';
    // hit marks + event icons on upcoming tiles
    for (let i = Math.max(lo, k); i <= hi; i++) {
      if (!vis[i] || vop[i] < 0.35) continue;
      proj(vx[i], vy[i]);
      const X = PX, Y = PY, a = tiles[i];
      g.globalAlpha = Math.min(1, vop[i]);
      g.fillStyle = 'rgba(255,255,255,0.75)';
      g.beginPath(); g.arc(X, Y, unit * 0.05 * vsx[i], 0, Math.PI * 2); g.fill();
      if (i > k) {
        if (a.twirl) this._icTwirl(X, Y, unit);
        if (a.speed > 0) this._icSpeed(X, Y, unit, '#ff7a59', 1);
        if (a.speed < 0) this._icSpeed(X, Y, unit, '#59a7ff', -1);
        if (a.pause > 0 || a.hold > 0) this._icPause(X, Y, unit, a.hold > 0);
        if (a.midspin) { g.strokeStyle = '#ffd76a'; g.lineWidth = 2 * dpr; g.beginPath(); g.arc(X, Y, unit * 0.16, 0, Math.PI * 2); g.stroke(); }
      }
    }
    g.globalAlpha = 1;
    // end marker
    const L = n - 1;
    if (L >= lo && L <= hi) {
      proj(vx[L], vy[L]);
      g.strokeStyle = '#5ee6a8'; g.lineWidth = 3 * dpr;
      g.beginPath(); g.arc(PX, PY, unit * (0.28 + 0.04 * Math.sin(now * 0.006)), 0, Math.PI * 2); g.stroke();
    }

    if (deco) deco.draw(dv, t, true);

    // ---- planets ----
    proj(PXw, PYw); const PSX = PX, PSY = PY;
    g.strokeStyle = 'rgba(200,210,255,0.08)'; g.lineWidth = 1.5 * dpr;
    g.beginPath(); g.arc(PSX, PSY, unit, 0, Math.PI * 2); g.stroke();
    const even = this._pivotIsA();
    const moverColor = even ? COLORS.b : COLORS.a, pivotColor = even ? COLORS.a : COLORS.b;
    // orbit trail (arc behind the moving planet)
    const startA = pivot.dir - (pivot.cw ? -1 : 1) * pivot.total;
    const s0 = -startA * Math.PI / 180 - rr, s1 = -ang - rr;
    g.strokeStyle = moverColor + '55'; g.lineWidth = unit * 0.1;
    g.beginPath();
    const span = Math.min(Math.abs(s1 - s0), Math.PI * 1.2);
    if (pivot.cw) g.arc(PSX, PSY, unit, s1 - span, s1, false); else g.arc(PSX, PSY, unit, s1, s1 + span, false);
    g.stroke();
    // next-tile target ring
    const nk = Math.min(n - 1, k + 1);
    proj(vx[nk], vy[nk]);
    g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 2 * dpr;
    g.beginPath(); g.arc(PX, PY, unit * 0.24, 0, Math.PI * 2); g.stroke();
    // comet tail
    if (mode !== 'off' && !this.paused) {
      this.trail.push({ x: mover.x, y: mover.y, c: moverColor });
      if (this.trail.length > 14) this.trail.shift();
      g.globalCompositeOperation = 'lighter';
      for (let j = 0; j < this.trail.length - 1; j++) {
        const p = this.trail[j], q = (j + 1) / this.trail.length;
        proj(p.x, p.y);
        g.globalAlpha = q * 0.35;
        g.fillStyle = p.c;
        g.beginPath(); g.arc(PX, PY, unit * 0.16 * q, 0, Math.PI * 2); g.fill();
      }
      g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    }
    const ps = fx.planetScale.at(t) * (1 + 0.08 * this.kick);
    this._planet(PSX, PSY, unit * 0.2 * ps, pivotColor);
    proj(mover.x, mover.y);
    this._planet(PX, PY, unit * 0.2 * ps, moverColor);

    // ---- particles and rings ----
    if (this.parts.length || this.rings.length) {
      g.globalCompositeOperation = 'lighter';
      const drag = Math.exp(-dt * 3);
      this.parts = this.parts.filter((p) => (p.life += dt) < p.max);
      for (const p of this.parts) {
        p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= drag; p.vy *= drag;
        proj(p.x, p.y);
        g.globalAlpha = 1 - p.life / p.max;
        g.fillStyle = p.col;
        const r = p.r * unit;
        g.fillRect(PX - r, PY - r, 2 * r, 2 * r);
      }
      this.rings = this.rings.filter((r) => now - r.t < r.life);
      for (const r of this.rings) {
        const p = (now - r.t) / r.life, e = 1 - (1 - p) * (1 - p);
        proj(r.x, r.y);
        g.globalAlpha = (1 - p) * 0.8;
        g.strokeStyle = r.col; g.lineWidth = (r.w || 2) * dpr * (1 - p * 0.5);
        g.beginPath(); g.arc(PX, PY, unit * (r.r0 + (r.r1 - r.r0) * e), 0, Math.PI * 2); g.stroke();
      }
      g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    }

    // ---- judgment pops ----
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const p of this.pops) {
      const age = (now - p.t) / 1000, life = p.big ? 1.1 : 0.7;
      if (age > life) continue;
      const kind = p.kind;
      const col = kind === 'combo' ? '#ffffff' : kind === 'perfect' ? COLORS.perfect : kind === 'miss' ? COLORS.miss : kind === 'tooearly' ? COLORS.early : kind.startsWith('f') ? COLORS.far : COLORS.near;
      g.globalAlpha = 1 - age / life;
      g.fillStyle = col;
      const pop = p.big ? 1 + 0.3 * Math.exp(-age * 8) : 1 + 0.25 * Math.exp(-age * 14);
      const fs = Math.min(W, H) * (p.big ? 0.045 : 0.03);
      g.font = `${p.big ? 800 : 700} ${Math.round(fs * pop)}px -apple-system, system-ui, sans-serif`;
      proj(p.x, p.y);
      g.fillText(p.label || LABEL[kind], PX, PY - fs * (1.9 + age * 2));
    }
    g.globalAlpha = 1;

    // ---- foreground ----
    for (const c of fx.flashFills(t, true)) { g.fillStyle = c; g.fillRect(0, 0, W, H); }
    if (this.redFlash > 0.01) {
      g.fillStyle = `rgba(255,60,80,${(0.28 * this.redFlash).toFixed(3)})`; g.fillRect(0, 0, W, H);
      this.redFlash *= Math.exp(-dt * 3);
    }
    if (mode !== 'off') {
      const vg = this._vignette(W, H);
      g.drawImage(vg, 0, 0, W, H);
    }
    // bloom: blur a downscaled copy of the frame and add it back on top
    let bloom = fx.bloomAt(t);
    if (fx.auto) bloom *= 0.55 + 0.7 * inten;
    if (bloom > 0.02 && this.quality < 3) this._bloom(bloom, W, H, bg);
    const flt = fx.filterCss(t);
    if (flt !== this._lastFilter) { this.cv.style.filter = flt; this._lastFilter = flt; }
  }

  // Adaptive quality: when frames run long (heavy decorated levels), draw fewer pixels.
  // Steps: 75% resolution, 50% resolution, then also no bloom and no special blend modes.
  _adapt(dt) {
    this.quality = this.quality || 0;
    this.frameMs = this.frameMs ? this.frameMs * 0.94 + dt * 1000 * 0.06 : 16.7;
    this.adaptT = (this.adaptT || 0) + dt;
    if (this.adaptT < 1.5 || this.frameMs < 24 || this.quality >= 3) return;
    this.quality++;
    this.chart._quality = this.quality; // retries of this level start at the quality it settled on
    this.resScale = [1, 0.75, 0.5, 0.5][this.quality];
    if (this.deco) this.deco.cheap = this.quality >= 3;
    this._resize();
    this.adaptT = 0; this.frameMs = 16.7;
  }

  _vignette(W, H) {
    if (this._vg && this._vgW === W && this._vgH === H) return this._vg;
    const c = this._vg || (this._vg = document.createElement('canvas'));
    c.width = 256; c.height = 256; this._vgW = W; this._vgH = H;
    const x = c.getContext('2d');
    const grd = x.createRadialGradient(128, 128, 60, 128, 128, 182);
    grd.addColorStop(0, 'rgba(0,0,0,0)'); grd.addColorStop(1, 'rgba(0,0,0,0.5)');
    x.fillStyle = grd; x.fillRect(0, 0, 256, 256);
    return c;
  }

  _bloom(amount, W, H, bg) {
    if (!this._bl) this._bl = [document.createElement('canvas'), document.createElement('canvas'), document.createElement('canvas')];
    let src = this.cv, w = W, h = H;
    for (const c of this._bl) {
      w = Math.max(1, Math.round(w / 2)); h = Math.max(1, Math.round(h / 2));
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
      const x = c.getContext('2d');
      x.globalCompositeOperation = 'copy';
      x.drawImage(src, 0, 0, w, h);
      if (src === this.cv && bg) {
        // keep only what differs from the background, so the backdrop itself doesn't glow into a haze
        x.globalCompositeOperation = 'difference';
        x.fillStyle = css([bg[0], bg[1], bg[2], 1]); x.fillRect(0, 0, w, h);
      }
      src = c;
    }
    const g = this.g;
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = Math.min(1, amount);
    g.imageSmoothingEnabled = true;
    g.drawImage(src, 0, 0, W, H);
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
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
