// Decorations from imported ADOFAI levels: images (AddDecoration), text (AddText), their animation
// (MoveDecorations, SetText) and background images (settings.bgImage, CustomBackground).
// Pure state + drawing; the engine calls advance(t) and the draw* methods each frame.
//
// Units: positions are in tiles (1 = distance between two tiles), like the rest of the engine.
// An image at 100% scale is (pixels / 150) tiles wide, as in ADOFAI (100 px per unit, 1.5 units per tile).

import { Tw, ease, parseColor, liveActions } from './fx.js';

export const DECO_EVENTS = new Set(['AddDecoration', 'AddText', 'MoveDecorations', 'SetText', 'CustomBackground']);
const TIMED = new Set(['MoveDecorations', 'SetText', 'CustomBackground']);
const PPU = 150;
const BLEND = {
  Overlay: 'overlay', LinearDodge: 'lighter', Additive: 'lighter', Screen: 'screen', Difference: 'difference',
  Multiply: 'multiply', SoftLight: 'soft-light', HardLight: 'hard-light', Darken: 'darken', Lighten: 'lighten',
  ColorDodge: 'color-dodge', ColorBurn: 'color-burn', Exclusion: 'exclusion',
};
const FONTS = {
  ComicSansMS: '"Comic Sans MS", "Chalkboard SE", "Marker Felt", cursive',
  Arial: 'Arial, Helvetica, sans-serif',
  Default: '-apple-system, system-ui, sans-serif',
};
const on = (v) => v === true || v === 'Enabled';
const num = (v, d) => (v == null || v === '' || Number.isNaN(Number(v)) ? d : Number(v));
const pair = (v) => (Array.isArray(v) ? v : v != null && v !== '' ? [v, v] : [null, null]);
const has = (v) => v != null && v !== '';
export const imageKey = (name) => String(name ?? '').replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase();

export class Deco {
  // images: Map imageKey -> { img: ImageBitmap|HTMLImageElement|canvas, w, h }  (w/h = original pixel size)
  constructor(level, chart, fx, images) {
    this.fx = fx;
    this.tiles = chart.tiles;
    this.images = images || new Map();
    const s = level?.settings || {};
    const acts = liveActions(level?.actions || [], DECO_EVENTS);
    this.list = [];
    const byTag = new Map();
    const n = this.tiles.length;
    for (const a of acts) {
      if (a.eventType !== 'AddDecoration' && a.eventType !== 'AddText') continue;
      const text = a.eventType === 'AddText';
      const [px, py] = pair(a.position), [sx, sy] = pair(a.scale), [pvx, pvy] = pair(a.pivotOffset);
      const [prx, pry] = pair(a.parallax), [pox, poy] = pair(a.parallaxOffset);
      const c = parseColor(a.color ?? 'ffffff');
      const d = {
        text: text ? stripTags(a.decText) : null,
        font: FONTS[a.font] || FONTS.Default,
        img: text ? null : imageKey(a.decorationImage),
        rel: a.relativeTo || (has(a.floor) ? 'Tile' : 'Global'),
        floor: Math.max(0, Math.min(n - 1, Math.round(num(a.floor, 0)))),
        bx: num(px, 0), by: num(py, 0), brot: num(a.rotation, 0),
        x: new Tw(0), y: new Tw(0), rot: new Tw(0),
        sx: new Tw(num(sx, 100)), sy: new Tw(num(sy, 100)),
        op: new Tw(num(a.opacity, 100) / 100), ca: new Tw(c[3]),
        prx: new Tw(num(prx, 0)), pry: new Tw(num(pry, 0)),
        pox: new Tw(num(pox, 0)), poy: new Tw(num(poy, 0)),
        pvx: new Tw(num(pvx, 0)), pvy: new Tw(num(pvy, 0)),
        rgb: [c[0], c[1], c[2]],
        visible: a.visible !== false && a.visible !== 'Disabled',
        depth: num(a.depth, -1),
        tile: (() => { const [tx, ty] = pair(a.tile); return [Math.max(1, Math.round(num(tx, 1))), Math.max(1, Math.round(num(ty, 1)))]; })(),
        blend: BLEND[a.blendMode] || 'source-over',
        smooth: a.imageSmoothing !== false && a.imageSmoothing !== 'Disabled',
        lockRot: on(a.lockRotation), lockScale: on(a.lockScale),
        mask: a.maskingType === 'Mask',
        stick: a.stickToFloor !== false && a.stickToFloor !== 'Disabled',
        order: this.list.length,
      };
      this.list.push(d);
      for (const tg of String(a.tag ?? '').split(/\s+/)) if (tg) { if (!byTag.has(tg)) byTag.set(tg, []); byTag.get(tg).push(d); }
    }
    this.byTag = byTag;
    this._sort();
    // background image
    this.bg = { img: imageKey(s.bgImage), tint: parseColor(s.bgImageColor ?? 'ffffff'), mode: s.bgDisplayMode || 'FitToScreen' };
    // timed events
    const timed = [];
    let o = 0;
    for (const a of acts) if (TIMED.has(a.eventType)) timed.push({ t: fx._timeOf(a), a, o: o++ });
    timed.sort((p, q) => Math.round(p.t * 1000) - Math.round(q.t * 1000) || p.a.floor - q.a.floor || p.o - q.o);
    this.events = timed;
    this.ptr = 0;
    this.tinted = new Map();
    this.empty = !this.list.length && !this.bg.img && !timed.some((e) => e.a.eventType === 'CustomBackground' && e.a.bgImage);
  }

  _sort() {
    // higher depth = further back; equal depth keeps file order
    const s = [...this.list].sort((p, q) => q.depth - p.depth || p.order - q.order);
    this.back = s.filter((d) => d.depth >= 0);
    this.front = s.filter((d) => d.depth < 0);
  }

  advance(t) {
    const ev = this.events;
    let resort = false;
    while (this.ptr < ev.length && ev[this.ptr].t <= t) {
      const { a, t: te } = ev[this.ptr++];
      if (a.eventType === 'CustomBackground') {
        if ('bgImage' in a) this.bg.img = imageKey(a.bgImage);
        if (a.imageColor != null) this.bg.tint = parseColor(a.imageColor);
        if (a.bgDisplayMode) this.bg.mode = a.bgDisplayMode;
        continue;
      }
      const targets = new Set();
      for (const tg of String(a.tag ?? '').split(/\s+/)) for (const d of this.byTag.get(tg) || []) targets.add(d);
      if (!targets.size) continue;
      if (a.eventType === 'SetText') { for (const d of targets) if (d.text != null) d.text = stripTags(a.decText); continue; }
      // MoveDecorations
      const f = Math.max(0, Math.min(this.tiles.length - 1, Math.round(a.floor)));
      const dur = Math.max(0, num(a.duration, 0)) * this.fx.beatAt(f);
      const e = ease(a.ease);
      const rel = a.relativeTo === 'LastPosition';
      const [px, py] = pair(a.positionOffset), [sx, sy] = pair(a.scale), [prx, pry] = pair(a.parallax);
      const [pox, poy] = pair(a.parallaxOffset), [pvx, pvy] = pair(a.pivotOffset);
      const col = has(a.color) ? parseColor(a.color) : null;
      for (const d of targets) {
        if (has(px)) d.x.to(te, (rel ? d.x.b : 0) + num(px, 0), dur, e);
        if (has(py)) d.y.to(te, (rel ? d.y.b : 0) + num(py, 0), dur, e);
        if (has(a.rotationOffset)) d.rot.to(te, num(a.rotationOffset, 0), dur, e);
        if (has(sx)) d.sx.to(te, num(sx, 100), dur, e);
        if (has(sy)) d.sy.to(te, num(sy, 100), dur, e);
        if (has(a.opacity)) d.op.to(te, num(a.opacity, 100) / 100, dur, e);
        if (col) { d.rgb = [col[0], col[1], col[2]]; d.ca.to(te, col[3], dur, e); }
        if (has(prx)) d.prx.to(te, num(prx, 0), dur, e);
        if (has(pry)) d.pry.to(te, num(pry, 0), dur, e);
        if (has(pox)) d.pox.to(te, num(pox, 0), dur, e);
        if (has(poy)) d.poy.to(te, num(poy, 0), dur, e);
        if (has(pvx)) d.pvx.to(te, num(pvx, 0), dur, e);
        if (has(pvy)) d.pvy.to(te, num(pvy, 0), dur, e);
        if (a.visible != null && a.visible !== '') d.visible = a.visible !== false && a.visible !== 'Disabled';
        if (has(a.decorationImage) && d.text == null) d.img = imageKey(a.decorationImage);
        if (has(a.depth) && num(a.depth, d.depth) !== d.depth) { d.depth = num(a.depth, d.depth); resort = true; }
        if (a.maskingType) d.mask = a.maskingType === 'Mask';
      }
    }
    if (resort) this._sort();
  }

  _image(key, rgb) {
    const im = this.images.get(key) || this.images.get(key.split('/').pop());
    if (!im) return null;
    if (rgb[0] >= 254 && rgb[1] >= 254 && rgb[2] >= 254) return im;
    const tk = key + '|' + rgb.map((v) => v | 0).join(',');
    let c = this.tinted.get(tk);
    if (!c) {
      const cv = document.createElement('canvas');
      cv.width = im.img.width; cv.height = im.img.height;
      const x = cv.getContext('2d');
      x.drawImage(im.img, 0, 0);
      x.globalCompositeOperation = 'multiply';
      x.fillStyle = `rgb(${rgb[0] | 0},${rgb[1] | 0},${rgb[2] | 0})`; x.fillRect(0, 0, cv.width, cv.height);
      x.globalCompositeOperation = 'destination-in';
      x.drawImage(im.img, 0, 0);
      c = { img: cv, w: im.w, h: im.h };
      if (this.tinted.size > 48) this.tinted.delete(this.tinted.keys().next().value);
      this.tinted.set(tk, c);
    }
    return c;
  }

  // v: { g, W, H, cx, cy, W2, H2, unit, unit0 (unit at zoom 100), rr (camera rotation, rad, world->screen) }
  drawBg(v) {
    const b = this.bg;
    if (!b.img) return;
    const im = this._image(b.img, [255, 255, 255]);
    if (!im) return;
    const { g, W, H } = v;
    const iw = im.img.width, ih = im.img.height;
    const k = Math.max(W / iw, H / ih);
    const dw = iw * k, dh = ih * k;
    g.drawImage(im.img, (W - dw) / 2, (H - dh) / 2, dw, dh);
    const tc = b.tint;
    if (tc[0] < 254 || tc[1] < 254 || tc[2] < 254) {
      g.globalCompositeOperation = 'multiply';
      g.fillStyle = `rgb(${tc[0] | 0},${tc[1] | 0},${tc[2] | 0})`; g.fillRect(0, 0, W, H);
      g.globalCompositeOperation = 'source-over';
    }
  }

  draw(v, t, front) {
    const list = front ? this.front : this.back;
    if (!list.length) return;
    const { g, W, H, unit, unit0, rr } = v;
    const cr = Math.cos(rr), sr = Math.sin(rr);
    const fx = this.fx;
    for (const d of list) {
      if (!d.visible || d.mask || (this.cheap && d.blend !== 'source-over')) continue;
      const alpha = d.op.at(t) * d.ca.at(t);
      if (alpha <= 0.004) continue;
      let im = null, w, h;
      if (d.text == null) {
        if (!d.img) continue;
        im = this._image(d.img, d.rgb);
        if (!im) continue;
        w = im.w * d.tile[0] / PPU; h = im.h * d.tile[1] / PPU;
      } else {
        if (!d.text) continue;
        w = d.text.length * 0.3; h = 0.6;
      }
      const sx = d.sx.at(t) / 100, sy = d.sy.at(t) / 100;
      if (Math.abs(sx) < 1e-4 || Math.abs(sy) < 1e-4) continue;
      const pvx = d.pvx.at(t), pvy = d.pvy.at(t);
      const rot = d.brot + d.rot.at(t);
      let X, Y, ang, u;
      if (d.rel === 'Camera' || d.rel === 'CameraAspect') {
        // fixed to the screen
        X = W / 2 + (d.bx + d.x.at(t) + d.pox.at(t)) * unit0;
        Y = H / 2 - (d.by + d.y.at(t) + d.poy.at(t)) * unit0;
        ang = -rot * Math.PI / 180; u = unit0;
      } else {
        let bx = d.bx + d.x.at(t), by = d.by + d.y.at(t);
        if (d.rel === 'Tile') {
          const tl = this.tiles[d.floor];
          bx += tl.x; by += tl.y;
          if (d.stick) { const m = fx.mv.get(d.floor); if (m) { bx += m.dx.at(t); by += m.dy.at(t); } }
        }
        // parallax: 100 = moves with the camera, 0 = fixed in the world; parallaxOffset shifts it on screen
        const px = d.prx.at(t) / 100, py = d.pry.at(t) / 100;
        const wx = bx + (v.cx - bx) * px + d.pox.at(t), wy = by + (v.cy - by) * py + d.poy.at(t);
        const dx = wx - v.cx, dy = wy - v.cy;
        X = v.W2 + (dx * cr - dy * sr) * unit; Y = v.H2 - (dx * sr + dy * cr) * unit;
        ang = -(rot * Math.PI / 180 + (d.lockRot ? 0 : rr));
        u = d.lockScale ? unit0 : unit;
      }
      // cull
      const ms = Math.max(Math.abs(sx), Math.abs(sy)) * u;
      const r = (Math.hypot(w, h) / 2 + Math.hypot(pvx, pvy)) * ms;
      if (X + r < 0 || X - r > W || Y + r < 0 || Y - r > H) continue;
      g.globalAlpha = Math.min(1, alpha);
      g.globalCompositeOperation = d.blend;
      g.setTransform(1, 0, 0, 1, X, Y);
      g.rotate(ang);
      g.scale(sx * u, sy * u);
      g.translate(-pvx, pvy);
      if (im) {
        g.imageSmoothingEnabled = d.smooth;
        if (d.tile[0] === 1 && d.tile[1] === 1) g.drawImage(im.img, -w / 2, -h / 2, w, h);
        else {
          const bw = im.img.width, bh = im.img.height;
          const pat = im.pat || (im.pat = g.createPattern(im.img, 'repeat'));
          g.scale(im.w / bw / PPU, im.h / bh / PPU);
          g.translate(-bw * d.tile[0] / 2, -bh * d.tile[1] / 2);
          g.fillStyle = pat; g.fillRect(0, 0, bw * d.tile[0], bh * d.tile[1]);
        }
      } else {
        g.scale(0.01, 0.01);
        g.fillStyle = `rgb(${d.rgb[0] | 0},${d.rgb[1] | 0},${d.rgb[2] | 0})`;
        g.font = `50px ${d.font}`;
        g.textAlign = 'center'; g.textBaseline = 'middle';
        const lines = d.text.split('\n');
        lines.forEach((ln, i) => g.fillText(ln, 0, (i - (lines.length - 1) / 2) * 60));
      }
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.imageSmoothingEnabled = true;
  }
}

function stripTags(s) { return String(s ?? '').replace(/<[^>]*>/g, '').replace(/\\n/g, '\n'); }
