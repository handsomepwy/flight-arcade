import { generate, clues, solveLine } from './solver.js';

const SIZES = [
  { id: '5', R: 5, C: 5, label: 'Warm-up' },
  { id: '10', R: 10, C: 10, label: 'Classic' },
  { id: '15', R: 15, C: 15, label: 'Big' },
  { id: '20', R: 20, C: 20, label: 'Huge' },
  { id: '10x15', R: 15, C: 10, label: 'Tall' },
  { id: '25', R: 25, C: 25, label: 'Marathon' },
];
const EMPTY = 0, FILL = 1, CROSS = 2;
const KEY = 'fa.nonogram.v1';
const $ = (id) => document.getElementById(id);

// ---------- persistence ----------
function load() {
  try { const s = JSON.parse(localStorage.getItem(KEY) || '{}'); return { next: {}, solved: {}, progress: {}, autoX: false, ...s }; }
  catch { return { next: {}, solved: {}, progress: {}, autoX: false }; }
}
const store = load();
function save() {
  if (game && !game.done) {
    store.progress[game.size.id] = { n: game.n, cells: game.cells.join(''), time: Math.floor(game.time), hints: game.hints };
  }
  try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* full or blocked */ }
}

// ---------- puzzle creation ----------
function puzzleFor(size, n) {
  const base = (size.R * 1000 + size.C) * 100003 + n * 7919;
  for (let k = 0; k < 50; k++) {
    const p = generate(size.R, size.C, base + k * 104729);
    if (p) return p;
  }
  throw new Error('could not generate puzzle');
}

// ---------- menu ----------
function renderMenu() {
  const box = $('sizes'); box.innerHTML = '';
  for (const s of SIZES) {
    const b = document.createElement('button');
    b.className = 'size-card';
    const prog = store.progress[s.id];
    const solved = store.solved[s.id] || 0;
    const mini = document.createElement('div'); mini.className = 'mini';
    const m = Math.min(5, s.C), mr = Math.min(5, s.R);
    mini.style.gridTemplateColumns = `repeat(${m}, 7px)`;
    for (let i = 0; i < m * mr; i++) { const c = document.createElement('i'); if ((i * 7 + s.R) % 3 === 0) c.className = 'f'; mini.append(c); }
    b.innerHTML = `<span class="big">${s.C}×${s.R}</span><span class="lbl">${s.label}</span>` +
      `<span class="st">${prog ? `<span class="cont">Continue #${prog.n + 1} · ${fmt(prog.time)}</span>` : `Puzzle #${(store.next[s.id] || 0) + 1}`}<br>${solved} solved</span>`;
    b.append(mini);
    b.onclick = () => startPuzzle(s);
    box.append(b);
  }
}
function showMenu() {
  if (game) { save(); game = null; }
  store.last = null; save();
  stopTimer();
  $('play').hidden = true; $('menu').hidden = false; $('win').hidden = true; $('sheet').hidden = true;
  renderMenu();
  history.replaceState(null, '', location.pathname);
}

// ---------- game state ----------
let game = null;
function startPuzzle(size, fresh = false) {
  let prog = fresh ? null : store.progress[size.id];
  const n = prog ? prog.n : (store.next[size.id] || 0);
  const p = puzzleFor(size, n);
  const N = size.R * size.C;
  let cells = new Uint8Array(N);
  if (prog && prog.cells && prog.cells.length === N) cells = Uint8Array.from(prog.cells, (ch) => +ch);
  game = {
    size, n, p, cells, R: size.R, C: size.C,
    sol: Uint8Array.from(p.grid.flat()),
    time: prog ? prog.time : 0, hints: prog ? prog.hints || 0 : 0,
    undo: [], redo: [], done: false, flash: null, hl: null,
  };
  if (!prog) store.progress[size.id] = { n, cells: cells.join(''), time: 0, hints: 0 };
  store.last = size.id;
  $('menu').hidden = true; $('play').hidden = false; $('win').hidden = true; $('sheet').hidden = true;
  document.querySelector('.tools').hidden = false;
  $('pTitle').textContent = `${size.C}×${size.R} · #${n + 1}`;
  history.replaceState(null, '', '#play');
  save();
  layout(); updateDone(); draw(); updateButtons(); startTimer();
}

// ---------- timer ----------
let timerId = 0, lastTick = 0;
function startTimer() {
  stopTimer(); lastTick = performance.now();
  timerId = setInterval(() => {
    const now = performance.now();
    if (game && !game.done && !document.hidden) { game.time += (now - lastTick) / 1000; showTime(); }
    lastTick = now;
    if (game && Math.floor(game.time) % 5 === 0) save();
  }, 1000);
  showTime();
}
function stopTimer() { clearInterval(timerId); timerId = 0; }
const fmt = (t) => { t = Math.floor(t || 0); const h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = t % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0'); };
function showTime() { if (game) $('pTime').textContent = fmt(game.time); }
document.addEventListener('visibilitychange', () => { lastTick = performance.now(); if (document.hidden) save(); });
addEventListener('pagehide', save);

// ---------- layout / drawing ----------
const cv = $('cv'), ctx = cv.getContext('2d');
let L = null; // layout
function layout() {
  if (!game) return;
  const wrap = $('wrap'); const W = wrap.clientWidth, H = wrap.clientHeight;
  const dpr = Math.min(3, devicePixelRatio || 1);
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  const { R, C, p } = game;
  const rd = Math.max(1, ...p.rows.map((r) => r.length));
  const cd = Math.max(1, ...p.cols.map((c) => c.length));
  const fw = 0.62, fh = 0.6, pad = 10;
  const cell = Math.max(8, Math.floor(Math.min((W - 2 * pad) / (C + rd * fw + 0.35), (H - 2 * pad) / (R + cd * fh + 0.35), 72)));
  const clueW = Math.ceil(cell * (rd * fw + 0.35)), clueH = Math.ceil(cell * (cd * fh + 0.35));
  const bw = clueW + C * cell, bh = clueH + R * cell;
  const x0 = Math.floor((W - bw) / 2), y0 = Math.floor((H - bh) / 2);
  L = { W, H, dpr, cell, clueW, clueH, gx: x0 + clueW, gy: y0 + clueH, x0, y0, fw, fh };
}
addEventListener('resize', () => { if (game) { layout(); draw(); } });

let rowDone = [], colDone = [];
const eq = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
function lineVals(kind, i) {
  const { R, C, cells } = game; const out = [];
  if (kind === 'r') for (let c = 0; c < C; c++) out.push(cells[i * C + c]);
  else for (let r = 0; r < R; r++) out.push(cells[r * C + i]);
  return out;
}
function updateDone() {
  const { R, C, p } = game;
  rowDone = []; colDone = [];
  for (let r = 0; r < R; r++) rowDone[r] = eq(clues(lineVals('r', r).map((v) => v === FILL)), p.rows[r]);
  for (let c = 0; c < C; c++) colDone[c] = eq(clues(lineVals('c', c).map((v) => v === FILL)), p.cols[c]);
}

const COL = { board: '#121a2e', cell: '#1a2440', alt: '#1d2847', fill: '#e8ecf7', x: '#6f7ca3', thin: '#2a3558', thick: '#56658f',
  clue: '#e8ecf7', clueDone: '#4a5576', hl: 'rgba(120,200,255,.07)', hlClue: 'rgba(120,200,255,.16)' };

function draw() {
  if (!game || !L) return;
  const { R, C, p, cells } = game; const { cell, gx, gy, clueW, clueH, dpr } = L;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, L.W, L.H);
  const gw = C * cell, gh = R * cell;
  const solved = game.done;
  // clue backgrounds
  ctx.fillStyle = COL.board;
  ctx.fillRect(gx - clueW, gy, clueW, gh);
  ctx.fillRect(gx, gy - clueH, gw, clueH);
  // pointer highlight lines
  const cur = drag && drag.cur;
  const hl = game.hl;
  if (!solved) {
    for (let r = 0; r < R; r++) if ((cur && cur.r === r) || (hl && hl.kind === 'r' && hl.i === r)) { ctx.fillStyle = COL.hlClue; ctx.fillRect(gx - clueW, gy + r * cell, clueW, cell); }
    for (let c = 0; c < C; c++) if ((cur && cur.c === c) || (hl && hl.kind === 'c' && hl.i === c)) { ctx.fillStyle = COL.hlClue; ctx.fillRect(gx + c * cell, gy - clueH, cell, clueH); }
  }
  // cells
  for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
    const v = cells[r * C + c];
    const x = gx + c * cell, y = gy + r * cell;
    if (solved) { ctx.fillStyle = game.sol[r * C + c] ? '#3fb592' : '#0f1626'; ctx.fillRect(x, y, cell, cell); continue; }
    ctx.fillStyle = (((r / 5) | 0) + ((c / 5) | 0)) % 2 ? COL.alt : COL.cell;
    ctx.fillRect(x, y, cell, cell);
    if ((cur && (cur.r === r || cur.c === c)) || (hl && ((hl.kind === 'r' && hl.i === r) || (hl.kind === 'c' && hl.i === c)))) { ctx.fillStyle = COL.hl; ctx.fillRect(x, y, cell, cell); }
    if (v === FILL) { ctx.fillStyle = COL.fill; const m = Math.max(1, cell * 0.06); ctx.fillRect(x + m, y + m, cell - 2 * m, cell - 2 * m); }
    else if (v === CROSS) {
      ctx.strokeStyle = COL.x; ctx.lineWidth = Math.max(1.5, cell * 0.07); ctx.lineCap = 'round';
      const m = cell * 0.3; ctx.beginPath(); ctx.moveTo(x + m, y + m); ctx.lineTo(x + cell - m, y + cell - m); ctx.moveTo(x + cell - m, y + m); ctx.lineTo(x + m, y + cell - m); ctx.stroke();
    }
  }
  // flashes
  if (game.flash) for (const [i, color] of game.flash) {
    const r = (i / C) | 0, c = i % C;
    ctx.strokeStyle = color; ctx.lineWidth = Math.max(2, cell * 0.12);
    ctx.strokeRect(gx + c * cell + ctx.lineWidth / 2, gy + r * cell + ctx.lineWidth / 2, cell - ctx.lineWidth, cell - ctx.lineWidth);
  }
  // grid lines
  if (!solved) {
    ctx.lineWidth = 1; ctx.strokeStyle = COL.thin; ctx.beginPath();
    for (let r = 1; r < R; r++) if (r % 5) { const y = Math.round(gy + r * cell) + 0.5; ctx.moveTo(gx - clueW, y); ctx.lineTo(gx + gw, y); }
    for (let c = 1; c < C; c++) if (c % 5) { const x = Math.round(gx + c * cell) + 0.5; ctx.moveTo(x, gy - clueH); ctx.lineTo(x, gy + gh); }
    ctx.stroke();
    ctx.lineWidth = 2; ctx.strokeStyle = COL.thick; ctx.beginPath();
    for (let r = 0; r <= R; r += 5) { const y = Math.round(gy + r * cell); ctx.moveTo(gx - (r ? clueW : 0), y); ctx.lineTo(gx + gw, y); }
    if (R % 5) { ctx.moveTo(gx, gy + gh); ctx.lineTo(gx + gw, gy + gh); }
    for (let c = 0; c <= C; c += 5) { const x = Math.round(gx + c * cell); ctx.moveTo(x, gy - (c ? clueH : 0)); ctx.lineTo(x, gy + gh); }
    if (C % 5) { ctx.moveTo(gx + gw, gy); ctx.lineTo(gx + gw, gy + gh); }
    ctx.stroke();
  }
  // clues
  const fs = Math.max(9, Math.min(cell * 0.5, 24));
  ctx.font = `600 ${fs}px -apple-system, "SF Pro Text", "Segoe UI", sans-serif`;
  ctx.textBaseline = 'middle';
  const stepX = cell * L.fw, stepY = cell * L.fh;
  for (let r = 0; r < R; r++) {
    const nums = p.rows[r].length ? p.rows[r] : [0];
    ctx.fillStyle = rowDone[r] || solved ? COL.clueDone : COL.clue; ctx.textAlign = 'center';
    const y = gy + r * cell + cell / 2;
    for (let k = 0; k < nums.length; k++) ctx.fillText(String(nums[k]), gx - cell * 0.2 - (nums.length - k - 0.5) * stepX, y + 1);
  }
  for (let c = 0; c < C; c++) {
    const nums = p.cols[c].length ? p.cols[c] : [0];
    ctx.fillStyle = colDone[c] || solved ? COL.clueDone : COL.clue; ctx.textAlign = 'center';
    const x = gx + c * cell + cell / 2;
    for (let k = 0; k < nums.length; k++) ctx.fillText(String(nums[k]), x, gy - cell * 0.18 - (nums.length - k - 0.5) * stepY);
  }
  // drag length bubble
  if (drag && drag.len > 1 && cur) {
    const bx = gx + cur.c * cell + cell / 2;
    let by = gy + cur.r * cell - cell * 0.9 - 22;
    if (by < 24) by = gy + cur.r * cell + cell * 1.9 + 22;
    const t = String(drag.len), bs = 22;
    ctx.fillStyle = 'rgba(63,181,146,.95)'; ctx.beginPath(); ctx.arc(bx, by, bs, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = `700 22px -apple-system, "Segoe UI", sans-serif`; ctx.textAlign = 'center'; ctx.fillText(t, bx, by + 1);
  }
}

// ---------- input ----------
let mode = FILL;
let drag = null;
function cellAt(ev, clamp) {
  const rect = cv.getBoundingClientRect();
  const x = ev.clientX - rect.left - L.gx, y = ev.clientY - rect.top - L.gy;
  let c = Math.floor(x / L.cell), r = Math.floor(y / L.cell);
  if (clamp) { c = Math.max(0, Math.min(game.C - 1, c)); r = Math.max(0, Math.min(game.R - 1, r)); }
  else if (c < 0 || r < 0 || c >= game.C || r >= game.R) return null;
  return { r, c };
}
cv.addEventListener('pointerdown', (ev) => {
  if (!game || game.done || drag) return;
  const at = cellAt(ev, false);
  if (!at) return;
  ev.preventDefault();
  try { cv.setPointerCapture(ev.pointerId); } catch { /* synthetic pointer */ }
  const i = at.r * game.C + at.c;
  const start = game.cells[i];
  const target = start === mode ? EMPTY : mode;
  drag = { id: ev.pointerId, start: at, cur: at, from: start, target, axis: null, orig: new Map(), len: 1 };
  game.hl = null; game.flash = null;
  paintSegment();
});
cv.addEventListener('pointermove', (ev) => {
  if (!drag || ev.pointerId !== drag.id) return;
  const at = cellAt(ev, true);
  let { r, c } = at;
  if (!drag.axis) {
    if (r === drag.start.r && c === drag.start.c) return;
    drag.axis = Math.abs(r - drag.start.r) > Math.abs(c - drag.start.c) ? 'v' : 'h';
  }
  if (drag.axis === 'h') r = drag.start.r; else c = drag.start.c;
  if (drag.cur.r === r && drag.cur.c === c) return;
  drag.cur = { r, c };
  paintSegment();
});
function paintSegment() {
  const { start, cur } = drag; const C = game.C;
  const seg = new Set();
  const r0 = Math.min(start.r, cur.r), r1 = Math.max(start.r, cur.r), c0 = Math.min(start.c, cur.c), c1 = Math.max(start.c, cur.c);
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) seg.add(r * C + c);
  drag.len = seg.size;
  for (const [i, v] of drag.orig) if (!seg.has(i)) { game.cells[i] = v; drag.orig.delete(i); }
  for (const i of seg) {
    const v = drag.orig.has(i) ? drag.orig.get(i) : game.cells[i];
    if (v !== drag.from) continue;
    if (!drag.orig.has(i)) drag.orig.set(i, v);
    game.cells[i] = drag.target;
  }
  updateDone(); draw();
}
function endDrag(ev) {
  if (!drag || ev.pointerId !== drag.id) return;
  const changes = [];
  for (const [i, v] of drag.orig) if (game.cells[i] !== v) changes.push([i, v, game.cells[i]]);
  drag = null;
  if (changes.length) commit(changes);
  else draw();
}
cv.addEventListener('pointerup', endDrag);
cv.addEventListener('pointercancel', endDrag);

function commit(changes, fromHint = false) {
  game.undo.push(changes); if (game.undo.length > 500) game.undo.shift();
  game.redo = [];
  if (store.autoX) autoCross(changes);
  afterChange();
  if (!fromHint) checkWin();
}
function autoCross(changes) {
  const { R, C } = game; const rows = new Set(), cols = new Set();
  for (const [i] of changes) { rows.add((i / C) | 0); cols.add(i % C); }
  updateDone();
  const extra = [];
  const mark = (i) => { if (game.cells[i] === EMPTY) { extra.push([i, EMPTY, CROSS]); game.cells[i] = CROSS; } };
  for (const r of rows) if (rowDone[r]) for (let c = 0; c < C; c++) mark(r * C + c);
  for (const c of cols) if (colDone[c]) for (let r = 0; r < R; r++) mark(r * C + c);
  if (extra.length) game.undo[game.undo.length - 1] = changes.concat(extra);
}
function afterChange() { updateDone(); draw(); updateButtons(); save(); }
function updateButtons() {
  $('btnUndo').disabled = !game || !game.undo.length;
  $('btnRedo').disabled = !game || !game.redo.length;
}
$('btnUndo').onclick = () => {
  const ch = game && game.undo.pop(); if (!ch) return;
  for (let k = ch.length - 1; k >= 0; k--) game.cells[ch[k][0]] = ch[k][1];
  game.redo.push(ch); game.flash = null; game.hl = null; afterChange();
};
$('btnRedo').onclick = () => {
  const ch = game && game.redo.pop(); if (!ch) return;
  for (const [i, , v] of ch) game.cells[i] = v;
  game.undo.push(ch); afterChange(); checkWin();
};
function setMode(m) { mode = m; $('mFill').classList.toggle('on', m === FILL); $('mCross').classList.toggle('on', m === CROSS); }
$('mFill').onclick = () => setMode(FILL);
$('mCross').onclick = () => setMode(CROSS);

// ---------- hint ----------
let flashTimer = 0;
function flash(list, hl, ms = 1800) {
  game.flash = list; game.hl = hl; draw();
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => { if (game) { game.flash = null; game.hl = null; draw(); } }, ms);
}
$('btnHint').onclick = () => {
  if (!game || game.done) return;
  const { R, C, cells, sol, p } = game;
  const wrong = [];
  for (let i = 0; i < cells.length; i++) if ((cells[i] === FILL && !sol[i]) || (cells[i] === CROSS && sol[i])) wrong.push([i, '#ff6b7a']);
  game.hints++;
  if (wrong.length) {
    flash(wrong, null, 2600);
    toast(wrong.length === 1 ? '1 mistake (outlined in red)' : `${wrong.length} mistakes (outlined in red)`);
    save(); return;
  }
  // find a line where logic proves something new, prefer lines with the most progress
  const asState = (vals) => vals.map((v) => (v === FILL ? 1 : v === CROSS ? 2 : 0));
  let best = null;
  const consider = (kind, i, clue) => {
    const st = asState(lineVals(kind, i));
    const out = solveLine(st, clue); if (!out) return;
    const newIdx = [];
    for (let k = 0; k < st.length; k++) if (st[k] === 0 && out[k] !== 0) newIdx.push([k, out[k]]);
    if (!newIdx.length) return;
    const known = st.filter((v) => v).length;
    const fillFirst = newIdx.find(([, v]) => v === 1) || newIdx[0];
    const score = known * 2 - newIdx.length * 0 + (fillFirst[1] === 1 ? 1 : 0);
    if (!best || score > best.score) best = { kind, i, k: fillFirst[0], v: fillFirst[1], score };
  };
  for (let r = 0; r < R; r++) consider('r', r, p.rows[r]);
  for (let c = 0; c < C; c++) consider('c', c, p.cols[c]);
  let idx, val, hl = null;
  if (best) {
    idx = best.kind === 'r' ? best.i * C + best.k : best.k * C + best.i;
    val = best.v === 1 ? FILL : CROSS; hl = { kind: best.kind, i: best.i };
  } else {
    const open = []; for (let i = 0; i < cells.length; i++) if (cells[i] === EMPTY) open.push(i);
    if (!open.length) return;
    idx = open[(Math.random() * open.length) | 0]; val = sol[idx] ? FILL : CROSS;
  }
  const before = cells[idx]; cells[idx] = val;
  commit([[idx, before, val]], true);
  flash([[idx, '#3fb592']], hl, 2200);
  if (hl) toast(`${hl.kind === 'r' ? 'Row' : 'Column'} ${hl.i + 1} proves this cell`);
  checkWin();
};

let toastTimer = 0;
function toast(msg) {
  const t = $('toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 2200);
}

// ---------- win ----------
function checkWin() {
  const { cells, sol } = game;
  for (let i = 0; i < cells.length; i++) if ((cells[i] === FILL) !== !!sol[i]) return;
  game.done = true; game.flash = null; game.hl = null;
  const id = game.size.id;
  store.solved[id] = (store.solved[id] || 0) + 1;
  store.next[id] = Math.max(store.next[id] || 0, game.n + 1);
  delete store.progress[id];
  save();
  draw(); updateButtons();
  $('winInfo').textContent = `${game.size.C}×${game.size.R} #${game.n + 1} · ${fmt(game.time)}` + (game.hints ? ` · ${game.hints} hint${game.hints > 1 ? 's' : ''}` : ' · no hints');
  $('toast').hidden = true;
  setTimeout(() => { if (game && game.done) { $('win').hidden = false; document.querySelector('.tools').hidden = true; layout(); draw(); } }, 400);
}
$('winNext').onclick = () => startPuzzle(game.size);
$('winMenu').onclick = showMenu;

// ---------- menus ----------
$('btnBack').onclick = showMenu;
$('btnMore').onclick = () => { $('optAutoX').checked = !!store.autoX; $('sheet').hidden = false; };
$('optAutoX').onchange = (e) => { store.autoX = e.target.checked; save(); };
$('sheet').addEventListener('click', (e) => {
  const act = e.target.dataset && e.target.dataset.act;
  if (e.target === $('sheet') || act === 'close') { $('sheet').hidden = true; return; }
  if (act === 'restart') {
    const changes = []; game.cells.forEach((v, i) => { if (v) changes.push([i, v, EMPTY]); });
    game.cells.fill(0); game.time = 0; game.hints = 0; game.undo = []; game.redo = [];
    $('sheet').hidden = true; afterChange(); showTime();
  } else if (act === 'skip') {
    const id = game.size.id;
    store.next[id] = Math.max(store.next[id] || 0, game.n + 1);
    delete store.progress[id];
    $('sheet').hidden = true; startPuzzle(game.size, true);
  }
});

// ---------- boot ----------
renderMenu();
if (location.hash === '#play') {
  // resume the most recently saved in-progress puzzle after a reload
  const last = store.last && SIZES.find((s) => s.id === store.last);
  if (last && store.progress[last.id]) startPuzzle(last);
}
window.__nonogram = { store, get game() { return game; } };
