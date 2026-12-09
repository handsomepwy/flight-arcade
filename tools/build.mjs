// Builds the site: collects every shipped file, generates games.json and a
// versioned sw.js with a precache map {path: contentHash}.
//   node tools/build.mjs            -> writes ./_site (used by GitHub Actions)
//   import { build } from './build.mjs'  -> in-memory (used by tools/serve.mjs)
import { promises as fs } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Top-level entries that never ship.
const EXCLUDE_TOP = new Set(['.git', '.github', 'tools', 'docs', 'test-music', 'node_modules', '_site', 'README.md', 'CLAUDE.md', '.gitignore', 'sw.js']);

async function walk(dir, rel = '') {
  const out = [];
  for (const ent of await fs.readdir(dir, { withFileTypes: true })) {
    if (ent.name.startsWith('.')) continue;
    if (!rel && EXCLUDE_TOP.has(ent.name)) continue;
    if (ent.name === 'meta.json') continue; // folded into games.json
    const r = rel ? `${rel}/${ent.name}` : ent.name;
    if (ent.isDirectory()) out.push(...await walk(path.join(dir, ent.name), r));
    else out.push(r);
  }
  return out;
}

const sha = (buf) => crypto.createHash('sha1').update(buf).digest('hex').slice(0, 12);

export async function build() {
  const files = (await walk(ROOT)).sort();

  // games.json from games/*/meta.json
  const games = [];
  for (const id of await fs.readdir(path.join(ROOT, 'games'))) {
    try {
      const meta = JSON.parse(await fs.readFile(path.join(ROOT, 'games', id, 'meta.json'), 'utf8'));
      games.push({ id, href: `games/${id}/index.html`, order: 99, ...meta });
    } catch { /* folder without meta.json is not listed */ }
  }
  games.sort((a, b) => a.order - b.order);

  const map = {};
  let bytes = 0;
  const contents = {};
  for (const f of files) {
    const buf = await fs.readFile(path.join(ROOT, f));
    contents[f] = buf;
    map[f] = sha(buf);
    bytes += buf.length;
  }
  const swSrc = await fs.readFile(path.join(ROOT, 'sw.js'), 'utf8');
  const version = sha(JSON.stringify(map) + JSON.stringify(games) + swSrc);
  const gamesJson = JSON.stringify({ version, files: files.length + 1, bytes, games }, null, 2);
  map['games.json'] = sha(gamesJson);

  const sw = swSrc
    .replace('__VERSION__', version)
    .replace('"__PRECACHE__"', JSON.stringify(map));

  return { files, contents, gamesJson, sw, version, bytes };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = path.join(ROOT, '_site');
  const b = await build();
  await fs.rm(out, { recursive: true, force: true });
  for (const f of b.files) {
    await fs.mkdir(path.dirname(path.join(out, f)), { recursive: true });
    await fs.writeFile(path.join(out, f), b.contents[f]);
  }
  await fs.writeFile(path.join(out, 'games.json'), b.gamesJson);
  await fs.writeFile(path.join(out, 'sw.js'), b.sw);
  await fs.writeFile(path.join(out, '.nojekyll'), '');
  console.log(`built v${b.version}: ${b.files.length + 2} files, ${(b.bytes / 1e6).toFixed(1)} MB -> _site/`);
}
