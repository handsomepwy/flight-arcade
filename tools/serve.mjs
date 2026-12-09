// Local dev server. Rebuilds sw.js/games.json on every request, never caches.
//   node tools/serve.mjs [port]      (default 8765)
// Open http://localhost:PORT/ on this PC. The iPad can open http://<LAN-IP>:PORT/
// to try touch controls, but the offline service worker only works over HTTPS
// (i.e. the real GitHub Pages site).
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { promises as fs } from 'node:fs';
import { build, ROOT } from './build.mjs';

const PORT = Number(process.argv[2] || process.env.PORT || 8765);
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp',
  '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.woff2': 'font/woff2', '.txt': 'text/plain',
};

http.createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, '');
    if (p === '' || p.endsWith('/')) p += 'index.html';
    const headers = { 'Cache-Control': 'no-store' };
    if (p === 'sw.js' || p === 'games.json') {
      const b = await build();
      res.writeHead(200, { ...headers, 'Content-Type': TYPES[path.extname(p)] });
      return res.end(p === 'sw.js' ? b.sw : b.gamesJson);
    }
    const full = path.join(ROOT, p);
    if (!full.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
    const buf = await fs.readFile(full);
    res.writeHead(200, { ...headers, 'Content-Type': TYPES[path.extname(p).toLowerCase()] || 'application/octet-stream' });
    res.end(buf);
  } catch (e) {
    res.writeHead(e.code === 'ENOENT' ? 404 : 500, { 'Content-Type': 'text/plain' });
    res.end(String(e.code || e));
  }
}).listen(PORT, '0.0.0.0', () => {
  console.log(`serving ${ROOT}`);
  console.log(`  http://localhost:${PORT}/`);
  for (const ifs of Object.values(os.networkInterfaces())) for (const i of ifs || [])
    if (i.family === 'IPv4' && !i.internal) console.log(`  http://${i.address}:${PORT}/`);
});
