// Generates the static per-act backdrops in img/scene{1,2,3}.svg.
//   node games/cards/tools/gen-scenes.mjs
// Static images only: the browser rasterises each once, nothing animates.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'img');
fs.mkdirSync(OUT, { recursive: true });

const W = 1600, H = 900, HZ = 600; // horizon
let seed = 1;
const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const r = (a, b) => a + rnd() * (b - a);
const f = (n) => Math.round(n * 10) / 10;

function pine(x, base, h, w) {
  // stacked triangles + trunk
  let d = `M${f(x - w * 0.08)} ${f(base)}h${f(w * 0.16)}v${f(-h * 0.12)}h${f(-w * 0.16)}z`;
  const tiers = 4;
  for (let i = 0; i < tiers; i++) {
    const y0 = base - h * 0.1 - (h * 0.85 * i) / tiers;
    const tw = w * (1 - i / (tiers + 0.6));
    const th = h * 0.36;
    d += `M${f(x - tw / 2)} ${f(y0)}L${f(x)} ${f(y0 - th)}L${f(x + tw / 2)} ${f(y0)}z`;
  }
  return d;
}
function treeLine(y, n, hMin, hMax, x0 = -40, x1 = W + 40) {
  let d = '';
  for (let i = 0; i < n; i++) {
    const x = x0 + ((x1 - x0) * (i + rnd() * 0.8)) / n;
    const h = r(hMin, hMax);
    d += pine(x, y + r(0, 6), h, h * r(0.38, 0.5));
  }
  return d;
}
function ridge(y, amp, step, jag = 0.5) {
  let d = `M-20 ${H}L-20 ${f(y)}`;
  for (let x = 0; x <= W + 40; x += step) d += `L${f(x)} ${f(y - rnd() * amp - (rnd() < jag ? rnd() * amp * 0.6 : 0))}`;
  return d + `L${W + 40} ${H}z`;
}
function bareTree(x, base, h, sw) {
  // recursive branches, returned as stroke path
  let d = '';
  const br = (x0, y0, len, ang, depth, w) => {
    const x1 = x0 + Math.cos(ang) * len, y1 = y0 + Math.sin(ang) * len;
    d += `<path d="M${f(x0)} ${f(y0)}L${f(x1)} ${f(y1)}" stroke-width="${f(w)}"/>`;
    if (depth <= 0) return;
    const k = 1 + (rnd() < 0.5 ? 1 : 0);
    for (let i = 0; i <= k; i++) br(x1, y1, len * r(0.55, 0.75), ang + r(-0.7, 0.7), depth - 1, w * 0.62);
  };
  br(x, base, h * 0.42, -Math.PI / 2 + r(-0.12, 0.12), 4, sw);
  return d;
}
function stars(n, yMax, col, rMax = 1.8, op = 0.8) {
  let s = '';
  for (let i = 0; i < n; i++) s += `<circle cx="${f(r(0, W))}" cy="${f(r(0, yMax) ** 1 )}" r="${f(r(0.5, rMax))}" fill="${col}" opacity="${f(r(0.25, op))}"/>`;
  return s;
}
function glowDots(n, y0, y1, col) {
  let s = '';
  for (let i = 0; i < n; i++) {
    const x = r(60, W - 60), y = r(y0, y1);
    s += `<circle cx="${f(x)}" cy="${f(y)}" r="14" fill="url(#gd)"/><circle cx="${f(x)}" cy="${f(y)}" r="2.2" fill="${col}"/>`;
  }
  return s;
}
const svg = (defs, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMax slice"><defs>${defs}</defs>${body}</svg>\n`;
const lin = (id, stops, x2 = 0, y2 = 1) => `<linearGradient id="${id}" x1="0" y1="0" x2="${x2}" y2="${y2}">${stops.map(([o, c, a = 1]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join('')}</linearGradient>`;
const rad = (id, stops, cx = 0.5, cy = 0.5, rr = 0.5) => `<radialGradient id="${id}" cx="${cx}" cy="${cy}" r="${rr}">${stops.map(([o, c, a = 1]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join('')}</radialGradient>`;
const fog = (y, op, col = '#cfc3e6') => `<ellipse cx="${W / 2}" cy="${y}" rx="${W * 0.75}" ry="70" fill="url(#fog)" opacity="${op}"/>`;
const fogDef = (col) => rad('fog', [[0, col, 0.35], [1, col, 0]]);

/* ---------- Act 1: The Gloamwood (dusk pine forest) ---------- */
seed = 11;
fs.writeFileSync(path.join(OUT, 'scene1.svg'), svg(
  lin('sky', [[0, '#0d0b14'], [0.38, '#21183a'], [0.62, '#4a2c48'], [0.67, '#6a3a40']]) +
  lin('gr', [[0, '#221a2c'], [1, '#110d17']]) +
  rad('moon', [[0, '#ffe9c4', 0.5], [1, '#ffe9c4', 0]]) +
  rad('gd', [[0, '#ffd27a', 0.55], [1, '#ffd27a', 0]]) +
  fogDef('#d9c4e8'),
  `<rect width="${W}" height="${H}" fill="url(#sky)"/>` +
  stars(70, 330, '#fff3dc') +
  `<circle cx="1180" cy="360" r="150" fill="url(#moon)"/><circle cx="1180" cy="360" r="44" fill="#f6e3c0" opacity=".9"/>` +
  `<path d="${ridge(520, 60, 80, 0.2)}" fill="#2b1f3c"/>` +
  `<path d="${treeLine(HZ - 40, 46, 70, 130)}" fill="#22192f"/>` +
  fog(560, 0.7) +
  `<path d="${treeLine(HZ, 30, 110, 210)}" fill="#18121f"/>` +
  `<rect y="${HZ}" width="${W}" height="${H - HZ}" fill="url(#gr)"/>` +
  `<path d="M650 ${H}C700 780 760 700 790 ${HZ}h40C860 700 940 790 1010 ${H}z" fill="#2b2133" opacity=".55"/>` +
  fog(HZ + 20, 0.5) +
  `<path d="${pine(60, H, 720, 300) + pine(190, H + 40, 560, 230) + pine(1540, H, 760, 320) + pine(1400, H + 50, 520, 220)}" fill="#0b0810"/>` +
  glowDots(14, 380, 760, '#ffe3a0')
));

/* ---------- Act 2: The Sunken Road (misty bog, ruins, dead trees) ---------- */
seed = 23;
let ruins = '';
for (const [x, w, h] of [[220, 46, 190], [300, 40, 120], [1250, 52, 230], [1340, 44, 150], [1420, 40, 90]]) {
  ruins += `<rect x="${x}" y="${HZ - h}" width="${w}" height="${h}"/><rect x="${x - 8}" y="${HZ - h}" width="${w + 16}" height="14"/>`;
}
ruins += `<path d="M560 ${HZ}v-150a110 110 0 0 1 220 0v150h-40v-150a70 70 0 0 0 -140 0v150z"/>`;
let bare = '';
for (const [x, h, w] of [[90, 640, 26], [1500, 700, 28], [430, 300, 12], [1120, 340, 13], [880, 220, 9]]) bare += bareTree(x, x < 200 || x > 1400 ? H : HZ + 10, h, w);
let reeds = '';
for (let i = 0; i < 60; i++) {
  const x = rnd() < 0.5 ? r(0, 420) : r(1180, W);
  const h = r(40, 120);
  reeds += `<path d="M${f(x)} ${H}q${f(r(-8, 8))} ${f(-h / 2)} ${f(r(-16, 16))} ${f(-h)}" stroke-width="${f(r(2, 4))}"/>`;
}
let water = '';
for (let i = 0; i < 9; i++) water += `<ellipse cx="${f(r(150, W - 150))}" cy="${f(r(HZ + 40, H - 30))}" rx="${f(r(80, 220))}" ry="${f(r(6, 16))}"/>`;
fs.writeFileSync(path.join(OUT, 'scene2.svg'), svg(
  lin('sky', [[0, '#0b0e12'], [0.4, '#132428'], [0.62, '#24403c'], [0.67, '#33503f']]) +
  lin('gr', [[0, '#1c2723'], [1, '#0c1210']]) +
  rad('moon', [[0, '#d8f0dc', 0.45], [1, '#d8f0dc', 0]]) +
  rad('gd', [[0, '#9effc8', 0.5], [1, '#9effc8', 0]]) +
  fogDef('#bfe3d2'),
  `<rect width="${W}" height="${H}" fill="url(#sky)"/>` +
  stars(40, 300, '#e4fff0', 1.5, 0.6) +
  `<circle cx="1150" cy="350" r="130" fill="url(#moon)"/><circle cx="1150" cy="350" r="36" fill="#dff2e0" opacity=".85"/>` +
  `<path d="${ridge(540, 40, 120, 0.1)}" fill="#1b2c2b"/>` +
  `<g fill="#15211f">${ruins}</g>` +
  fog(570, 0.8) +
  `<rect y="${HZ}" width="${W}" height="${H - HZ}" fill="url(#gr)"/>` +
  `<g fill="#3f6a5c" opacity=".28">${water}</g>` +
  `<path d="M700 ${H}L780 ${HZ}h40L900 ${H}z" fill="#2a3530" opacity=".5"/>` +
  fog(HZ + 30, 0.6) +
  `<g stroke="#0a100f" stroke-linecap="round" fill="none">${bare}</g>` +
  `<g stroke="#0d1513" stroke-linecap="round" fill="none">${reeds}</g>` +
  glowDots(10, 420, 760, '#c9ffe0')
));

/* ---------- Act 3: The Starless Peak (eclipse, jagged peaks, crystals) ---------- */
seed = 37;
let crystals = '';
const crystal = (x, base, h, w, tilt) => `<path d="M${f(x - w / 2)} ${f(base)}L${f(x - w * 0.35 + tilt)} ${f(base - h * 0.75)}L${f(x + tilt)} ${f(base - h)}L${f(x + w * 0.35 + tilt)} ${f(base - h * 0.7)}L${f(x + w / 2)} ${f(base)}z"/>`;
for (const [x, h, w, t] of [[70, 300, 90, 10], [150, 200, 60, -12], [30, 160, 50, 6], [1530, 330, 96, -14], [1440, 210, 66, 10], [1580, 170, 50, -4]]) crystals += crystal(x, H + 10, h, w, t);
let shardsMid = '';
for (let i = 0; i < 8; i++) { const x = r(300, 1300); shardsMid += crystal(x, HZ + r(10, 40), r(30, 70), r(14, 26), r(-6, 6)); }
fs.writeFileSync(path.join(OUT, 'scene3.svg'), svg(
  lin('sky', [[0, '#07061a'], [0.45, '#181640'], [0.62, '#2e1f55'], [0.67, '#46285e']]) +
  lin('gr', [[0, '#1f1a38'], [1, '#0d0b1a']]) +
  lin('cry', [[0, '#d7b8ff'], [1, '#5a3aa8']]) +
  rad('ecl', [[0, '#000', 1], [0.58, '#000', 1], [0.62, '#e2c8ff', 0.9], [0.72, '#a070ff', 0.35], [1, '#7040ff', 0]]) +
  rad('gd', [[0, '#c8a0ff', 0.55], [1, '#c8a0ff', 0]]) +
  rad('aur', [[0, '#7cf0d8', 0.16], [1, '#7cf0d8', 0]]) +
  fogDef('#b9a2ff'),
  `<rect width="${W}" height="${H}" fill="url(#sky)"/>` +
  `<ellipse cx="500" cy="180" rx="700" ry="90" fill="url(#aur)" transform="rotate(-8 500 180)"/>` +
  stars(110, 420, '#ffffff', 1.6, 0.9) +
  `<path d="${ridge(470, 160, 70, 0.6)}" fill="#1d1838"/>` +
  `<circle cx="1130" cy="380" r="105" fill="url(#ecl)"/>` +
  `<path d="M780 ${HZ}L792 330L800 300L808 330L820 ${HZ}z" fill="#120f26"/><circle cx="800" cy="296" r="18" fill="url(#gd)"/><circle cx="800" cy="296" r="4" fill="#e6d2ff"/>` +
  `<path d="${ridge(545, 90, 55, 0.7)}" fill="#16122c"/>` +
  fog(575, 0.6) +
  `<rect y="${HZ}" width="${W}" height="${H - HZ}" fill="url(#gr)"/>` +
  `<g fill="url(#cry)" opacity=".35">${shardsMid}</g>` +
  fog(HZ + 25, 0.45) +
  `<g fill="url(#cry)" opacity=".55">${crystals}</g>` +
  `<g fill="#0a0816" opacity=".55">${crystals}</g>` +
  glowDots(12, 360, 760, '#eadcff')
));
console.log('wrote', fs.readdirSync(OUT).map((n) => n + ' ' + fs.statSync(path.join(OUT, n)).size).join(', '));
