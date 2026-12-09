// Quick check of beat analysis + level generation on local mp3s via ffmpeg.
//   node tools/test-beatgen.mjs "test-music/Pixelland.mp3"
import { execFileSync } from 'node:child_process';
import { analyze, pickNotes, generateLevel } from '../games/orbitune/js/beatgen.js';
import { compileLevel, parseLevel } from '../games/orbitune/js/chart.js';

export function decode(file, sr = 22050) {
  const buf = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-ac', '1', '-ar', String(sr), '-f', 'f32le', '-'], { maxBuffer: 1 << 30 });
  return new Float32Array(buf.buffer, buf.byteOffset, buf.length / 4);
}

if (import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  for (const f of process.argv.slice(2)) {
    const t0 = Date.now();
    const x = decode(f);
    const an = analyze(x, 22050);
    const line = [`${f.split(/[\\/]/).pop()}`, `bpm=${an.bpm.toFixed(2)}`, `grid=${an.grid}`, `beats=${an.beats.length}`, `dur=${an.duration.toFixed(0)}s`, `${Date.now() - t0}ms`];
    for (const d of ['easy', 'normal', 'hard']) {
      const lvl = generateLevel(an, d, { title: f });
      const c = compileLevel(parseLevel(lvl));
      const notes = pickNotes(an, d);
      // verify compiled hit times reproduce the note times
      let maxErr = 0;
      c.hits.forEach((h, i) => { maxErr = Math.max(maxErr, Math.abs(h.time - notes[i])); });
      line.push(`${d}:${c.hits.length}/${notes.length} err=${(maxErr * 1000).toFixed(2)}ms twirls=${lvl.actions.filter((a) => a.eventType === 'Twirl').length}`);
    }
    console.log(line.join('  '));
  }
}
