// Nonogram generation + line-logic solver (guarantees puzzles need no guessing).
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export function clues(line) {
  const out = []; let run = 0;
  for (const v of line) { if (v) run++; else if (run) { out.push(run); run = 0; } }
  if (run) out.push(run);
  return out;
}

// state: 0 unknown, 1 filled, 2 empty. Returns new array or null if contradiction.
export function solveLine(state, c) {
  const n = state.length, k = c.length;
  const canFill = (s, e) => { for (let i = s; i < e; i++) if (state[i] === 2) return false; return true; };
  const canEmpty = (i) => state[i] !== 1;
  // f[i][j]: cells [0,i) consistent with first j blocks placed, ending with cell i-1 not inside block j+1
  const f = Array.from({ length: n + 2 }, () => new Uint8Array(k + 1));
  f[0][0] = 1;
  for (let i = 1; i <= n; i++) for (let j = 0; j <= k; j++) {
    let v = 0;
    if (canEmpty(i - 1) && f[i - 1][j]) v = 1;
    if (!v && j > 0) {
      const L = c[j - 1], s = i - L;
      if (s >= 0 && canFill(s, i)) {
        if (s === 0) v = j === 1 ? 1 : 0;
        else if (canEmpty(s - 1) && f[s - 1][j - 1]) v = 1;
      }
    }
    f[i][j] = v;
  }
  // g[i][j]: cells [i,n) can hold blocks j..k-1
  const g = Array.from({ length: n + 2 }, () => new Uint8Array(k + 1));
  g[n][k] = 1; g[n + 1][k] = 1;
  for (let i = n - 1; i >= 0; i--) for (let j = k; j >= 0; j--) {
    let v = 0;
    if (canEmpty(i) && g[i + 1][j]) v = 1;
    if (!v && j < k) {
      const L = c[j], e = i + L;
      if (e <= n && canFill(i, e)) {
        if (e === n) v = j === k - 1 ? 1 : 0;
        else if (canEmpty(e) && g[e + 1][j + 1]) v = 1;
      }
    }
    g[i][j] = v;
  }
  if (!f[n][k]) return null;
  const fillOk = new Uint8Array(n), emptyOk = new Uint8Array(n);
  for (let x = 0; x < n; x++) for (let j = 0; j <= k; j++) if (canEmpty(x) && f[x][j] && g[x + 1][j]) { emptyOk[x] = 1; break; }
  for (let j = 0; j < k; j++) {
    const L = c[j];
    for (let s = 0; s + L <= n; s++) {
      if (!canFill(s, s + L)) continue;
      const pre = s === 0 ? j === 0 : canEmpty(s - 1) && f[s - 1][j];
      const e = s + L;
      const post = e === n ? j === k - 1 : canEmpty(e) && g[e + 1][j + 1];
      if (pre && post) for (let x = s; x < e; x++) fillOk[x] = 1;
    }
  }
  const out = state.slice();
  for (let x = 0; x < n; x++) {
    if (!fillOk[x] && !emptyOk[x]) return null;
    if (fillOk[x] && !emptyOk[x]) out[x] = 1; else if (!fillOk[x] && emptyOk[x]) out[x] = 2;
  }
  return out;
}

// Returns the number of propagation sweeps needed (>=1) or 0 if line logic alone can't finish it.
export function lineSolvable(rows, cols, R, C) {
  const g = Array.from({ length: R }, () => new Array(C).fill(0));
  let changed = true, sweeps = 0;
  while (changed) {
    changed = false; sweeps++;
    for (let r = 0; r < R; r++) {
      const nl = solveLine(g[r], rows[r]); if (!nl) return 0;
      for (let c = 0; c < C; c++) if (nl[c] !== g[r][c]) { g[r][c] = nl[c]; changed = true; }
    }
    for (let c = 0; c < C; c++) {
      const col = g.map((row) => row[c]);
      const nl = solveLine(col, cols[c]); if (!nl) return 0;
      for (let r = 0; r < R; r++) if (nl[r] !== g[r][c]) { g[r][c] = nl[r]; changed = true; }
    }
  }
  return g.every((row) => row.every((v) => v !== 0)) ? sweeps : 0;
}

function candidate(R, C, rand) {
  const density = 0.4 + rand() * 0.16;
  const mirror = rand() < 0.45; // symmetric pictures feel more like "images"
  let g = Array.from({ length: R }, () => Array.from({ length: C }, () => (rand() < density ? 1 : 0)));
  if (mirror) for (const row of g) for (let c = 0; c < C >> 1; c++) row[C - 1 - c] = row[c];
  const passes = Math.min(R, C) >= 10 ? 1 + (rand() < 0.5 ? 1 : 0) : 1;
  for (let p = 0; p < passes; p++) {
    g = g.map((row, r) => row.map((v, c) => {
      let s = 0, n = 0;
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        const rr = r + dr, cc = c + dc;
        if (rr >= 0 && rr < R && cc >= 0 && cc < C) { s += g[rr][cc]; n++; }
      }
      const m = s / n;
      return m >= 0.62 ? 1 : m <= 0.34 ? 0 : v;
    }));
  }
  return g;
}

// Generate a puzzle: picture-like random grid, solvable by line logic alone.
// Several valid candidates are scored and the most interesting one wins.
export function generate(R, C, seed) {
  const rand = rng(seed);
  let best = null, found = 0;
  const want = R * C <= 25 ? 4 : 8;
  for (let attempt = 0; attempt < 600 && found < want; attempt++) {
    const g = candidate(R, C, rand);
    const filled = g.flat().reduce((a, b) => a + b, 0) / (R * C);
    if (filled < 0.36 || filled > 0.64) continue;
    const rows = g.map(clues);
    const cols = Array.from({ length: C }, (_, c) => clues(g.map((row) => row[c])));
    const all = rows.concat(cols);
    const full = all.filter((l, i) => l.length === 1 && l[0] === (i < R ? C : R)).length;
    const blank = all.filter((l) => !l.length).length;
    if (full + blank > Math.max(1, (R + C) / 10)) continue;
    const sweeps = lineSolvable(rows, cols, R, C);
    if (!sweeps) continue;
    found++;
    const runs = all.reduce((a, l) => a + l.length, 0) / all.length;
    const score = runs * 2 + Math.min(sweeps, 12) * 0.35 + rand() * 0.5;
    if (!best || score > best.score) best = { score, R, C, grid: g, rows, cols, seed };
  }
  if (!best) return null;
  delete best.score;
  return best;
}
