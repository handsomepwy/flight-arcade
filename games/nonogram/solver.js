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

export function lineSolvable(rows, cols, R, C) {
  const g = Array.from({ length: R }, () => new Array(C).fill(0));
  let changed = true;
  while (changed) {
    changed = false;
    for (let r = 0; r < R; r++) {
      const nl = solveLine(g[r], rows[r]); if (!nl) return false;
      for (let c = 0; c < C; c++) if (nl[c] !== g[r][c]) { g[r][c] = nl[c]; changed = true; }
    }
    for (let c = 0; c < C; c++) {
      const col = g.map((row) => row[c]);
      const nl = solveLine(col, cols[c]); if (!nl) return false;
      for (let r = 0; r < R; r++) if (nl[r] !== g[r][c]) { g[r][c] = nl[r]; changed = true; }
    }
  }
  return g.every((row) => row.every((v) => v !== 0));
}

// Generate a puzzle: blob-like random picture that is solvable with line logic.
export function generate(R, C, seed) {
  const rand = rng(seed);
  for (let attempt = 0; attempt < 400; attempt++) {
    const density = 0.5 + rand() * 0.15;
    let g = Array.from({ length: R }, () => Array.from({ length: C }, () => (rand() < density ? 1 : 0)));
    // smooth into shapes
    const passes = R >= 10 ? 2 : 1;
    for (let p = 0; p < passes; p++) {
      g = g.map((row, r) => row.map((v, c) => {
        let s = 0, n = 0;
        for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
          const rr = r + dr, cc = c + dc;
          if (rr >= 0 && rr < R && cc >= 0 && cc < C) { s += g[rr][cc]; n++; }
        }
        const m = s / n;
        return m > 0.55 ? 1 : m < 0.4 ? 0 : v;
      }));
    }
    const filled = g.flat().reduce((a, b) => a + b, 0) / (R * C);
    if (filled < 0.3 || filled > 0.75) continue;
    const rows = g.map(clues);
    const cols = Array.from({ length: C }, (_, c) => clues(g.map((row) => row[c])));
    if (lineSolvable(rows, cols, R, C)) return { R, C, grid: g, rows, cols, seed };
  }
  return null;
}
