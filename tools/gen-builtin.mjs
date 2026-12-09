// Generate Orbitune built-in levels from songs in test-music/.
//   node tools/gen-builtin.mjs            (needs ffmpeg on PATH or at D:\ffmpeg\bin)
// Writes games/orbitune/songs/<id>.m4a, games/orbitune/levels/<id>-<diff>.adofai and levels/index.json
import { execFileSync } from 'node:child_process';
import { promises as fs, existsSync } from 'node:fs';
import path from 'node:path';
import { ROOT } from './build.mjs';
import { analyze, generateLevel } from '../games/orbitune/js/beatgen.js';
import { compileLevel, parseLevel } from '../games/orbitune/js/chart.js';

const FF = existsSync('D:/ffmpeg/bin/ffmpeg.exe') ? 'D:/ffmpeg/bin/ffmpeg.exe' : 'ffmpeg';
const SRC = path.join(ROOT, 'test-music');
const OUT = path.join(ROOT, 'games/orbitune');
const ARTIST = 'Kevin MacLeod (incompetech.com)';

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
function decode(file, sr = 22050) {
  const buf = execFileSync(FF, ['-v', 'error', '-i', file, '-ac', '1', '-ar', String(sr), '-f', 'f32le', '-'], { maxBuffer: 1 << 30 });
  return new Float32Array(buf.buffer, buf.byteOffset, buf.length / 4);
}

await fs.mkdir(path.join(OUT, 'songs'), { recursive: true });
await fs.mkdir(path.join(OUT, 'levels'), { recursive: true });
const index = [];
const files = (await fs.readdir(SRC)).filter((f) => /\.(mp3|m4a|wav|flac|ogg)$/i.test(f)).sort();
for (const f of files) {
  const title = f.replace(/\.[^.]+$/, '');
  const id = slug(title);
  const m4a = path.join(OUT, 'songs', `${id}.m4a`);
  if (!existsSync(m4a)) execFileSync(FF, ['-v', 'error', '-y', '-i', path.join(SRC, f), '-vn', '-c:a', 'aac', '-b:a', '112k', '-ac', '2', '-ar', '44100', '-movflags', '+faststart', m4a]);
  const an = analyze(decode(m4a), 22050);
  const charts = {};
  for (const d of ['easy', 'normal', 'hard']) {
    const lvl = generateLevel(an, d, { title, artist: ARTIST, songFilename: `${id}.m4a` });
    const name = `levels/${id}-${d}.adofai`;
    await fs.writeFile(path.join(OUT, name), JSON.stringify(lvl));
    charts[d] = name;
    compileLevel(parseLevel(lvl)); // sanity
  }
  index.push({ id, title, artist: ARTIST, bpm: +an.bpm.toFixed(2), length: Math.round(an.duration), audio: `songs/${id}.m4a`, charts });
  console.log(`${title}: ${an.bpm.toFixed(1)} bpm, grid=${an.grid}`);
}
index.sort((a, b) => a.bpm - b.bpm);
await fs.writeFile(path.join(OUT, 'levels/index.json'), JSON.stringify(index, null, 1));
console.log(`wrote ${index.length} songs`);
