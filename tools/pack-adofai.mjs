// Pack Steam Workshop ADOFAI levels into .zip files the iPad can import into Orbitune.
//
//   node tools/pack-adofai.mjs                 -> finds your Steam workshop folder automatically
//   node tools/pack-adofai.mjs <folder> [outDir]
//   node tools/pack-adofai.mjs --check         -> only report what the importer will do
//
// Audio is converted to .m4a (AAC) with ffmpeg because iPad Safari can't decode .ogg reliably.
// Output: orbitune-levels-1.zip, -2.zip, ... (each <= ~150 MB so Safari can open it).
import { promises as fs, existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { parseLevel, compileLevel } from '../games/orbitune/js/chart.js';
import { VISUAL_EVENTS } from '../games/orbitune/js/fx.js';
import { DECO_EVENTS } from '../games/orbitune/js/deco.js';
const KEEP_EVENTS = new Set(['Twirl', 'SetSpeed', 'Pause', 'Hold', 'MultiPlanet', 'FreeRoam', 'FreeRoamTwirl', 'FreeRoamRemove', 'Checkpoint', 'PositionTrack', 'AutoPlayTiles', 'RepeatEvents',
  'SetConditionalEvents', 'SetHitsound', 'PlaySound', ...VISUAL_EVENTS, ...DECO_EVENTS]);
// Decoration images are shrunk and converted to WebP so a level's images fit in the iPad's memory:
// each workshop item gets at most IMG_BUDGET pixels in total, and no side longer than IMG_MAX.
const IMG_BUDGET = 40e6, IMG_MAX = 1280, IMG_SMALL = 256 * 256;

const FF = existsSync('D:/ffmpeg/bin/ffmpeg.exe') ? 'D:/ffmpeg/bin/ffmpeg.exe' : 'ffmpeg';
const FP = FF.replace(/ffmpeg(\.exe)?$/, (m, e) => 'ffprobe' + (e || ''));
const APP = '977950';
const args = process.argv.slice(2);
const check = args.includes('--check');
const pos = args.filter((a) => !a.startsWith('--'));
const KEEP_AUDIO = /\.(mp3|m4a|aac)$/i; // anything else (ogg, wav...) is converted to AAC
const ANY_AUDIO = /\.(mp3|m4a|aac|wav|ogg|flac|opus|aiff?)$/i;
const CHUNK = 150e6;

function steamWorkshopDirs() {
  const roots = ['C:/Program Files (x86)/Steam', 'C:/Program Files/Steam', 'D:/Steam', 'E:/Steam'];
  const libs = new Set();
  for (const r of roots) {
    const vdf = path.join(r, 'steamapps/libraryfolders.vdf');
    if (!existsSync(vdf)) continue;
    libs.add(r);
    for (const m of readFileSync(vdf, 'utf8').matchAll(/"path"\s+"([^"]+)"/g)) libs.add(m[1].replace(/\\\\/g, '/'));
  }
  return [...libs].map((l) => path.join(l, 'steamapps/workshop/content', APP)).filter((d) => existsSync(d));
}

async function walk(dir, depth = 3) {
  const out = [];
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory() && depth > 0) out.push(...await walk(p, depth - 1));
    else if (e.isFile()) out.push(p);
  }
  return out;
}

// ---- tiny store-only zip writer ----
const CRC = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
function crc32(buf) { let c = -1; for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return (c ^ -1) >>> 0; }
class ZipWriter {
  constructor(file) { this.file = file; this.fd = null; this.off = 0; this.central = []; }
  async open() { this.fd = await fs.open(this.file, 'w'); }
  async add(name, data) {
    const nb = Buffer.from(name, 'utf8'), crc = crc32(data);
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x800, 6); h.writeUInt16LE(0, 8);
    h.writeUInt32LE(0, 10); h.writeUInt32LE(crc, 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(data.length, 22);
    h.writeUInt16LE(nb.length, 26); h.writeUInt16LE(0, 28);
    await this.fd.write(h); await this.fd.write(nb); await this.fd.write(data);
    this.central.push({ nb, crc, size: data.length, off: this.off });
    this.off += 30 + nb.length + data.length;
  }
  async close() {
    const start = this.off; let len = 0;
    for (const c of this.central) {
      const h = Buffer.alloc(46);
      h.writeUInt32LE(0x02014b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(20, 6); h.writeUInt16LE(0x800, 8); h.writeUInt16LE(0, 10);
      h.writeUInt32LE(0, 12); h.writeUInt32LE(c.crc, 16); h.writeUInt32LE(c.size, 20); h.writeUInt32LE(c.size, 24);
      h.writeUInt16LE(c.nb.length, 28); h.writeUInt32LE(c.off, 42);
      await this.fd.write(h); await this.fd.write(c.nb); len += 46 + c.nb.length;
    }
    const e = Buffer.alloc(22);
    e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(this.central.length, 8); e.writeUInt16LE(this.central.length, 10);
    e.writeUInt32LE(len, 12); e.writeUInt32LE(start, 16);
    await this.fd.write(e); await this.fd.close();
  }
}

function levelImageNames(level) {
  const out = new Set();
  if (level.settings.bgImage) out.add(String(level.settings.bgImage));
  for (const a of level.actions) {
    if ((a.eventType === 'AddDecoration' || a.eventType === 'MoveDecorations') && a.decorationImage) out.add(String(a.decorationImage));
    if (a.eventType === 'CustomBackground' && a.bgImage) out.add(String(a.bgImage));
  }
  return [...out];
}
function probe(file) {
  const o = execFileSync(FP, ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', file]).toString().trim();
  const [w, h] = o.split(',').map(Number);
  return w > 0 && h > 0 ? { w, h } : null;
}

const IGNORED_GAMEPLAY = ['FreeRoam', 'FreeRoamTwirl', 'FreeRoamRemove', 'FreeRoamWarning', 'Hide', 'ScaleRadius', 'PositionTrack', 'Checkpoint', 'AutoPlayTiles', 'Multitap', 'TileDimensions', 'SetPlanetRotation', 'ScalePlanets'];

const dirs = pos[0] ? [pos[0]] : steamWorkshopDirs();
if (!dirs.length) { console.error('No ADOFAI workshop folder found. Pass it as the first argument.'); process.exit(1); }
const outDir = pos[1] || path.join(os.homedir(), 'Desktop');
console.log(`workshop: ${dirs.join(', ')}`);

let zip = null, zipN = 0, zipSize = 0, packed = 0;
const tmp = path.join(os.tmpdir(), 'orbitune-pack');
await fs.mkdir(tmp, { recursive: true });
async function nextZip() {
  if (zip) await zip.close();
  zipN++; zipSize = 0;
  zip = new ZipWriter(path.join(outDir, `orbitune-levels-${zipN}.zip`));
  await zip.open();
}

for (const dir of dirs) {
  for (const item of (await fs.readdir(dir)).sort()) {
    const root = path.join(dir, item);
    if (!(await fs.stat(root)).isDirectory()) continue;
    const files = await walk(root);
    const levels = files.filter((f) => /\.adofai$/i.test(f));
    const byLower = new Map(files.map((f) => [path.resolve(f).toLowerCase(), f]));
    // images used by this item's levels: plan one shared scale so the item stays within the budget
    const imgPlan = new Map(); // absolute source path -> { w, h, tw, th, out, rel }
    if (!check) {
      for (const lf of levels) {
        let lv; try { lv = parseLevel(await fs.readFile(lf, 'utf8')); } catch { continue; }
        for (const nm of levelImageNames(lv)) {
          const src = byLower.get(path.resolve(path.dirname(lf), nm.replace(/\\/g, '/')).toLowerCase());
          if (!src || imgPlan.has(src)) continue;
          let d = null; try { d = probe(src); } catch { /* unreadable */ }
          if (d) imgPlan.set(src, d);
        }
      }
      const capped = (d) => { const k = Math.min(1, IMG_MAX / Math.max(d.w, d.h)); return d.w * d.h * k * k; };
      let big = 0; for (const d of imgPlan.values()) if (d.w * d.h > IMG_SMALL) big += capped(d);
      const s = Math.min(1, Math.sqrt(IMG_BUDGET / Math.max(1, big)));
      for (const [src, d] of imgPlan) {
        const k = d.w * d.h <= IMG_SMALL ? 1 : Math.min(1, IMG_MAX / Math.max(d.w, d.h)) * s;
        d.tw = Math.max(1, Math.round(d.w * k)); d.th = Math.max(1, Math.round(d.h * k));
        d.rel = path.relative(root, src).replace(/\\/g, '/').replace(/\.[^./]+$/, '') + '.webp';
        d.out = path.join(tmp, item, d.rel.replace(/\//g, '__') + `.${d.tw}x${d.th}.webp`);
      }
      if (imgPlan.size) console.log(`  ${item}: ${imgPlan.size} images, scaled to ${(s * 100).toFixed(0)}%`);
    }
    for (const lf of levels) {
      const rel = path.relative(root, lf).replace(/\\/g, '/');
      let level, chart, raw;
      try {
        raw = await fs.readFile(lf, 'utf8');
        level = parseLevel(raw);
        chart = compileLevel(level);
      } catch (e) { console.log(`✗ ${item}/${rel}: ${e.message}`); continue; }
      const s = level.settings;
      const song = String(s.songFilename || '');
      const lfDir = path.dirname(lf);
      const audioPath = song && files.find((f) => path.dirname(f) === lfDir && path.basename(f).toLowerCase() === song.toLowerCase());
      const ev = {};
      for (const a of level.actions) if (IGNORED_GAMEPLAY.includes(a.eventType) || ['MultiPlanet', 'Hold', 'Pause', 'Twirl', 'SetSpeed'].includes(a.eventType)) ev[a.eventType] = (ev[a.eventType] || 0) + 1;
      const name = String(s.song || '').replace(/<[^>]*>/g, '');
      const mins = (chart.length / 60).toFixed(1);
      console.log(`${audioPath ? '✓' : '!'} ${item}/${rel}  "${name}"  ${chart.hits.length} hits, ${mins} min, bpm ${s.bpm}${song ? '' : ', no song'}${audioPath ? '' : song ? `, song "${song}" missing` : ''}  ${JSON.stringify(ev)}`);
      if (check) continue;
      if (!zip || zipSize > CHUNK) await nextZip();
      let audioName = null, audioBuf = null;
      if (audioPath) {
        if (KEEP_AUDIO.test(audioPath)) { audioName = path.basename(audioPath); audioBuf = await fs.readFile(audioPath); }
        else {
          audioName = path.basename(audioPath).replace(/\.[^.]+$/, '') + '.m4a';
          const out = path.join(tmp, `${item}-${audioName}`);
          if (!existsSync(out)) execFileSync(FF, ['-v', 'error', '-y', '-i', audioPath, '-vn', '-c:a', 'aac', '-b:a', '160k', out]);
          audioBuf = await fs.readFile(out);
        }
      }
      // keep the level JSON as-is except the song name; keep gameplay + the visual events Orbitune draws
      // (decorations included), drop what it doesn't (particles, objects, editor-only events)
      const lv = { settings: { ...s, songFilename: audioName || song }, angleData: level.angles, actions: level.actions.filter((a) => KEEP_EVENTS.has(a.eventType)) };
      const prefix = `${item}/${path.dirname(rel) === '.' ? '' : path.dirname(rel) + '/'}`;
      // decoration images -> WebP, named relative to the level file
      const imgs = {};
      for (const nm of levelImageNames(level)) {
        const src = byLower.get(path.resolve(lfDir, nm.replace(/\\/g, '/')).toLowerCase());
        const d = src && imgPlan.get(src);
        if (!d) continue;
        if (!existsSync(d.out)) {
          await fs.mkdir(path.dirname(d.out), { recursive: true });
          const alpha = !/\.jpe?g$/i.test(src);
          const small = d.tw * d.th <= IMG_SMALL;
          execFileSync(FF, ['-v', 'error', '-y', '-i', src, '-vf', `scale=${d.tw}:${d.th}:flags=${small ? 'neighbor' : 'lanczos'}`, '-frames:v', '1',
            '-c:v', 'libwebp', ...(small ? ['-lossless', '1'] : ['-quality', '80']), '-pix_fmt', alpha ? 'yuva420p' : 'yuv420p', d.out]);
        }
        const fileRel = path.relative(path.join(root, path.dirname(rel)), path.join(root, d.rel)).replace(/\\/g, '/');
        imgs[nm] = { file: fileRel, w: d.w, h: d.h };
        const entry = `${item}/${d.rel}`;
        if (!zip.central.some((c) => c.nb.toString() === entry)) { const b = await fs.readFile(d.out); await zip.add(entry, b); zipSize += b.length; }
      }
      if (Object.keys(imgs).length) lv.orbituneImages = imgs;
      const lvBuf = Buffer.from(JSON.stringify(lv));
      await zip.add(prefix + path.basename(rel), lvBuf); zipSize += lvBuf.length;
      if (audioBuf && !zip.central.some((c) => c.nb.toString() === prefix + audioName)) { await zip.add(prefix + audioName, audioBuf); zipSize += audioBuf.length; }
      packed++;
    }
  }
}
if (zip) await zip.close();
if (!check) console.log(`\nPacked ${packed} levels into ${zipN} zip file(s) in ${outDir}\nCopy them to the iPad (AirDrop isn't available from Windows: use iCloud Drive, or email/Telegram/WeChat to yourself and save to Files), then in Orbitune: Imported levels > + Import levels.`);
