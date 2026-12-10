import { unlock, decode, audio, ctxNow, ctxAtPerf, playClick, tickClock } from './audio.js';
import { parseLevel, compileLevel } from './chart.js';
import { analyze, toMono, generateLevel } from './beatgen.js';
import { Game } from './engine.js';
import { db, loadSettings, saveSettings } from './db.js';
import { readZip } from './zip.js';
import { VISUAL_EVENTS, VISUAL_SETTINGS } from './fx.js';
import { DECO_EVENTS, imageKey } from './deco.js';

const $ = (s) => document.querySelector(s);
const settings = loadSettings();
const params = new URLSearchParams(location.search);
let tab = 'builtin';
let builtin = [];
const bufferCache = new Map();
let game = null;

const DIFF_LABEL = { easy: 'Easy', normal: 'Normal', hard: 'Hard' };
const GAMEPLAY_EVENTS = new Set(['Twirl', 'SetSpeed', 'Pause', 'Hold', 'MultiPlanet', 'FreeRoam', 'FreeRoamTwirl', 'FreeRoamRemove', 'Checkpoint', 'PositionTrack', 'AutoPlayTiles']);
const KEEP_EVENTS = new Set([...GAMEPLAY_EVENTS, ...VISUAL_EVENTS, ...DECO_EVENTS, 'RepeatEvents', 'SetConditionalEvents', 'SetHitsound', 'PlaySound']);

// image names a level uses (decorations and background), as written in the level
function levelImageNames(level) {
  const out = new Set();
  if (level.settings.bgImage) out.add(String(level.settings.bgImage));
  for (const a of level.actions) {
    if ((a.eventType === 'AddDecoration' || a.eventType === 'MoveDecorations') && a.decorationImage) out.add(String(a.decorationImage));
    if (a.eventType === 'CustomBackground' && a.bgImage) out.add(String(a.bgImage));
  }
  return [...out];
}

// decode stored/fetched images: entries [{ name, get: () => Promise<Blob>, w, h }] -> Map imageKey -> { img, w, h }
let liveImages = null;
async function decodeImages(entries) {
  if (liveImages) { for (const v of liveImages.values()) try { v.img.close && v.img.close(); } catch { /* ignore */ } liveImages = null; }
  const map = new Map();
  let done = 0;
  const one = async (e) => {
    try {
      const blob = await e.get();
      if (!blob) return;
      let img;
      try { img = await createImageBitmap(blob); } catch {
        img = new Image(); const url = URL.createObjectURL(blob); img.src = url;
        try { await img.decode(); } finally { URL.revokeObjectURL(url); }
      }
      map.set(imageKey(e.name), { img, w: e.w || img.width, h: e.h || img.height });
    } catch (err) { console.warn('image', e.name, err); }
    if (++done % 8 === 0) busy(`Loading images… ${done}/${entries.length}`);
  };
  for (let i = 0; i < entries.length; i += 6) await Promise.all(entries.slice(i, i + 6).map(one));
  liveImages = map;
  return map;
}

// ---------------- helpers ----------------
function busy(text) { $('#busy-text').textContent = text || 'Working…'; $('#busy').hidden = !text; }
let toastT;
function toast(msg, ms = 3500) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, ms); }
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const stripTags = (s) => String(s ?? '').replace(/<[^>]*>/g, '').trim();
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const pct = (a) => (a * 100).toFixed(2) + '%';
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));

async function scoreFor(key) { try { return await db.get('scores', key); } catch { return null; } }

// ---------------- home ----------------
function setTab(t) {
  tab = t;
  document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
  $('#act-songs').hidden = t !== 'songs';
  $('#act-levels').hidden = t !== 'levels';
  renderList();
}
document.querySelectorAll('.tabs button').forEach((b) => { b.onclick = () => setTab(b.dataset.tab); });

function updateCalLabel() {
  $('#cal-label').textContent = settings.calibrated ? `Offset ${settings.offsetMs > 0 ? '+' : ''}${Math.round(settings.offsetMs)} ms` : 'Calibrate';
  $('#btn-cal').classList.toggle('warn', !settings.calibrated);
  $('#cal-warn').hidden = !!settings.calibrated;
}

function diffButton(cls, label, key, score) {
  const sub = score ? pct(score.best) : '—';
  return `<button class="diff ${cls} ${score ? 'done' : ''}" data-play="${esc(key)}"><b>${label}</b><small>${sub}</small></button>`;
}

async function renderList() {
  const list = $('#list');
  if (tab === 'builtin') {
    if (!builtin.length) { list.innerHTML = '<div class="empty">Loading…</div>'; return; }
    const rows = await Promise.all(builtin.map(async (s) => {
      const btns = await Promise.all(['easy', 'normal', 'hard'].map(async (d) => diffButton(d, DIFF_LABEL[d], `b:${s.id}:${d}`, await scoreFor(`b:${s.id}:${d}`))));
      return `<div class="track"><div><div class="t">${esc(s.title)}</div><div class="s">${esc(s.artist)} · ${Math.round(s.bpm)} BPM · ${fmtLen(s.length)}</div></div><div class="diffs">${btns.join('')}</div></div>`;
    }));
    list.innerHTML = rows.join('');
  } else {
    const tracks = (await db.all('tracks')).filter((t) => t.kind === (tab === 'songs' ? 'song' : 'level')).sort((a, b) => b.created - a.created);
    if (!tracks.length) {
      list.innerHTML = tab === 'songs'
        ? '<div class="empty">No songs yet. Tap <b>＋ Add songs</b> and choose music files from the Files app.</div>'
        : '<div class="empty">No imported levels yet. Run the PC pack script on your Steam Workshop folder, copy the .zip to the iPad, then tap <b>＋ Import levels</b>.</div>';
      return;
    }
    const rows = await Promise.all(tracks.map(async (t) => {
      let btns;
      if (t.kind === 'song') btns = await Promise.all(['easy', 'normal', 'hard'].map(async (d) => diffButton(d, DIFF_LABEL[d], `u:${t.id}:${d}`, await scoreFor(`u:${t.id}:${d}`))));
      else btns = [diffButton('lvl', t.difficulty ? `Lv ${t.difficulty}` : 'Play', `l:${t.id}`, await scoreFor(`l:${t.id}`))];
      const sub = t.kind === 'song' ? `${Math.round(t.bpm)} BPM · ${fmtLen(t.length)}` : [t.artist, t.author && `by ${t.author}`, `${t.tiles} tiles`].filter(Boolean).join(' · ');
      const warn = (t.warnings || []).length ? `<div class="warn">${esc(t.warnings.join('; '))}</div>` : '';
      return `<div class="track"><div><div class="t">${esc(t.title)}</div><div class="s">${esc(sub)}</div>${warn}</div><div class="diffs">${btns.join('')}<button class="del" data-del="${esc(t.id)}" aria-label="Delete">✕</button></div></div>`;
    }));
    list.innerHTML = rows.join('');
  }
}
const fmtLen = (s) => (s ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : '');

$('#list').addEventListener('click', async (e) => {
  const p = e.target.closest('[data-play]');
  if (p) { unlock(); play(p.dataset.play); return; }
  const d = e.target.closest('[data-del]');
  if (d && confirm('Delete this from the iPad?')) {
    const gone = await db.get('tracks', d.dataset.del);
    await db.del('tracks', d.dataset.del); await db.del('audio', d.dataset.del);
    // drop images no other level uses
    const keys = new Set(Object.values(gone?.imgs || {}).map((m) => m.key));
    if (keys.size) {
      for (const t of await db.all('tracks')) for (const m of Object.values(t.imgs || {})) keys.delete(m.key);
      for (const k of keys) await db.del('images', k);
    }
    bufferCache.delete(d.dataset.del);
    renderList();
  }
});

// ---------------- import: songs ----------------
$('#in-song').addEventListener('change', async (e) => {
  const files = [...e.target.files]; e.target.value = '';
  unlock();
  let ok = 0;
  for (const [i, f] of files.entries()) {
    try {
      busy(`Analyzing ${f.name} (${i + 1}/${files.length})…`);
      await nextFrame();
      const ab = await f.arrayBuffer();
      const buf = await decode(ab);
      await nextFrame();
      const chans = []; for (let c = 0; c < buf.numberOfChannels; c++) chans.push(buf.getChannelData(c));
      const an = analyze(toMono(chans), buf.sampleRate);
      const title = f.name.replace(/\.[^.]+$/, '');
      const levels = {};
      for (const d of ['easy', 'normal', 'hard']) levels[d] = generateLevel(an, d, { title });
      const id = uid();
      await db.put('audio', new Blob([ab], { type: f.type || 'audio/mpeg' }), id);
      await db.put('tracks', { id, kind: 'song', title, bpm: an.bpm, length: an.duration, levels, created: Date.now() });
      bufferCache.set(id, buf);
      ok++;
    } catch (err) {
      console.error(err);
      toast(`${f.name}: ${err.message || err}`, 6000);
    }
  }
  busy(null);
  if (ok) toast(`Added ${ok} song${ok > 1 ? 's' : ''}`);
  renderList();
});

// ---------------- import: .adofai levels ----------------
const AUDIO_EXT = /\.(mp3|m4a|aac|wav|ogg|flac|caf|aiff?)$/i;
$('#in-level').addEventListener('change', async (e) => {
  const files = [...e.target.files]; e.target.value = '';
  unlock();
  // Collect a virtual file list: {path, blob}
  const all = [];
  try {
    for (const f of files) {
      if (/\.zip$/i.test(f.name)) {
        busy(`Reading ${f.name}…`); await nextFrame();
        for (const en of await readZip(f)) all.push({ path: en.name, get: () => en.blob() });
      } else all.push({ path: f.name, get: async () => f });
    }
  } catch (err) { busy(null); toast(`Could not read: ${err.message}`, 6000); return; }
  const levelsFound = all.filter((x) => /\.adofai$/i.test(x.path));
  const existing = (await db.all('tracks')).filter((t) => t.kind === 'level');
  if (!levelsFound.length) { busy(null); toast('No .adofai file found in what you picked.', 5000); return; }
  let ok = 0; const problems = [];
  for (const [i, lf] of levelsFound.entries()) {
    const name = lf.path.split('/').pop();
    try {
      busy(`Importing ${name} (${i + 1}/${levelsFound.length})…`); await nextFrame();
      const text = await (await lf.get()).text();
      const level = parseLevel(text);
      const chart = compileLevel(level);
      if (!chart.hits.length) throw new Error('level has no tiles to hit');
      const dir = lf.path.includes('/') ? lf.path.slice(0, lf.path.lastIndexOf('/') + 1) : '';
      const want = String(level.settings.songFilename || '').toLowerCase();
      const inDir = all.filter((x) => AUDIO_EXT.test(x.path) && (dir ? x.path.startsWith(dir) && !x.path.slice(dir.length).includes('/') : !x.path.includes('/')));
      let au = inDir.find((x) => x.path.split('/').pop().toLowerCase() === want)
        || inDir.find((x) => x.path.split('/').pop().replace(/\.[^.]+$/, '').toLowerCase() === want.replace(/\.[^.]+$/, ''))
        || (inDir.length === 1 ? inDir[0] : null);
      const warnings = [...chart.warnings];
      // re-importing the same level replaces it (keeps its id, so its best score stays)
      const s0 = level.settings;
      const same = existing.find((t) => (t.src && t.src === lf.path) || (!t.src && t.title === (stripTags(s0.song) || name.replace(/\.adofai$/i, '')) && t.tiles === level.angles.length && (t.author || '') === stripTags(s0.author)));
      const id = same ? same.id : uid();
      if (same) existing.splice(existing.indexOf(same), 1);
      if (au) {
        const blob = await au.get();
        try { await decode(await blob.arrayBuffer()); } catch {
          warnings.push(`audio "${au.path.split('/').pop()}" can't be played on this device — convert it with the PC pack script`);
        }
        await db.put('audio', blob, id);
      } else warnings.push(`song file "${level.settings.songFilename || '?'}" not found — plays without music`);
      // decoration / background images: stored once per file, shared by the levels of a pack
      const imgs = {};
      let missingImg = 0;
      for (const nm of levelImageNames(level)) {
        const meta = level.images && level.images[nm];
        const want = (dir + (meta ? meta.file : nm).replace(/\\/g, '/')).toLowerCase();
        const f = all.find((x) => x.path.toLowerCase() === want) || all.find((x) => x.path.toLowerCase().startsWith(dir.toLowerCase()) && x.path.toLowerCase().endsWith('/' + want.split('/').pop()));
        if (!f) { missingImg++; continue; }
        const key = 'img:' + f.path.toLowerCase();
        if (!(await db.get('images', key).catch(() => null))) await db.put('images', await f.get(), key);
        imgs[imageKey(nm)] = { key, w: meta?.w, h: meta?.h };
      }
      if (missingImg) warnings.push(`${missingImg} decoration image${missingImg > 1 ? 's' : ''} missing`);
      const s = level.settings;
      await db.put('tracks', {
        id, kind: 'level', created: same ? same.created : Date.now() + i, src: lf.path,
        title: stripTags(s.song) || name.replace(/\.adofai$/i, ''), artist: stripTags(s.artist), author: stripTags(s.author),
        difficulty: s.difficulty, tiles: level.angles.length, length: chart.length, hasAudio: !!au, warnings, imgs,
        level: { settings: pickSettings(s), angles: level.angles, actions: level.actions.filter((a) => KEEP_EVENTS.has(a.eventType)) },
      });
      ok++;
    } catch (err) {
      console.error(err);
      problems.push(`${name}: ${err.message || err}`);
    }
  }
  busy(null);
  toast(`Imported ${ok} level${ok === 1 ? '' : 's'}${problems.length ? ` · ${problems.length} failed: ${problems[0]}` : ''}`, problems.length ? 8000 : 3500);
  renderList();
});
function pickSettings(s) {
  const keep = ['bpm', 'offset', 'pitch', 'volume', 'countdownTicks', 'songFilename', 'song', 'artist', 'author', 'separateCountdownTime',
    'hitsound', 'hitsoundVolume', 'bgImage', 'bgImageColor', 'bgDisplayMode', ...VISUAL_SETTINGS];
  const o = {}; for (const k of keep) if (k in s) o[k] = s[k]; return o;
}

// ---------------- play ----------------
async function loadBuffer(id, url) {
  if (bufferCache.has(id)) return bufferCache.get(id);
  let ab;
  if (url) ab = await (await fetch(url)).arrayBuffer();
  else { const blob = await db.get('audio', id); if (!blob) return null; ab = await blob.arrayBuffer(); }
  const buf = await decode(ab);
  bufferCache.clear(); // keep memory low: one decoded song at a time
  bufferCache.set(id, buf);
  return buf;
}

async function play(key) {
  const [kind, id, diff] = key.split(':');
  try {
    busy('Loading…');
    let level, buffer = null, title;
    if (kind === 'b') {
      const s = builtin.find((x) => x.id === id);
      const text = await (await fetch(s.charts[diff])).text();
      level = parseLevel(text);
      buffer = await loadBuffer('b:' + id, s.audio);
      title = `${s.title} · ${DIFF_LABEL[diff]}`;
    } else {
      const t = await db.get('tracks', id);
      level = kind === 'u' ? parseLevel(t.levels[diff]) : parseLevel(t.level);
      try { buffer = await loadBuffer(id); } catch { buffer = null; toast('This song\'s audio could not be decoded — playing without music.'); }
      title = kind === 'u' ? `${t.title} · ${DIFF_LABEL[diff]}` : t.title;
    }
    const chart = compileLevel(level);
    chart.level = level; // visual events and settings for the effects
    if (kind === 'l') {
      const t = await db.get('tracks', id);
      const ent = Object.entries(t.imgs || {});
      if (ent.length && settings.effects !== 'off') {
        busy(`Loading images… 0/${ent.length}`);
        chart.images = await decodeImages(ent.map(([nm, m]) => ({ name: nm, w: m.w, h: m.h, get: () => db.get('images', m.key) })));
      }
    }
    busy(null);
    startGame(chart, buffer, title, key);
  } catch (err) {
    busy(null); console.error(err);
    toast(`Could not start: ${err.message || err}`, 6000);
  }
}

function startGame(chart, buffer, title, key, startHit = 0) {
  $('#home').hidden = true; $('#play').hidden = false;
  $('#overlay').hidden = true;
  $('#hud-title').textContent = title;
  $('#acc').textContent = '100.00%'; $('#combo').textContent = ''; $('#bar').style.width = '0';
  if (game) game.stop();
  let lastUi = 0;
  game = new Game($('#cv'), chart, buffer, settings, {
    autoplay: params.has('auto'),
    startHit,
    autoUntil: params.has('autoUntil') ? Number(params.get('autoUntil')) : undefined,
    onFail(info) { failed(info, chart, buffer, title, key); },
    onFrame(g) {
      const now = performance.now();
      if (now - lastUi < 100) return; lastUi = now;
      $('#bar').style.width = (g.progress() * 100).toFixed(1) + '%';
      $('#acc').textContent = pct(g.accuracy());
      $('#combo').textContent = g.combo > 2 ? `${g.combo} combo` : '';
    },
    onFinish(res) { if (!game.failed) finish(res, chart, buffer, title, key, startHit > 0); },
    onPauseRequest() { pauseMenu(chart, buffer, title, key); },
  });
  game.start();
  if (params.has('level')) window.__game = game; // dev/test hook
  $('#btn-pause').onclick = () => pauseMenu(chart, buffer, title, key);
}

async function pauseMenu(chart, buffer, title, key) {
  if (!game || game.finished) return;
  await game.pause();
  const o = $('#overlay');
  o.innerHTML = `<div class="panel"><h2>Paused</h2><p>${esc(title)}</p>
    <div class="row"><button class="btn" id="p-resume">Resume</button><button class="btn ghost" id="p-restart">Restart</button><button class="btn ghost" id="p-quit">Quit</button></div></div>`;
  o.hidden = false;
  $('#p-resume').onclick = () => {
    o.innerHTML = '<div class="panel"><h2 id="cd">3</h2><p>Get ready…</p></div>';
    let n = 3;
    const it = setInterval(() => {
      n--; if (n > 0) { $('#cd').textContent = n; return; }
      clearInterval(it); o.hidden = true; game.resume();
    }, 600);
  };
  $('#p-restart').onclick = () => { unlock(); game.stop(); startGame(chart, buffer, title, key, 0); };
  $('#p-quit').onclick = () => quit();
}
document.addEventListener('visibilitychange', () => { if (document.hidden && game && !$('#play').hidden) $('#btn-pause').click(); });

function quit() {
  if (game) { game.stop(); game = null; }
  $('#play').hidden = true; $('#home').hidden = false; $('#overlay').hidden = true;
  renderList();
}

function gradeFor(res) {
  const c = res.counts;
  if (c.miss === 0 && c.fearly === 0 && c.flate === 0 && c.tooearly === 0) return c.early + c.late === 0 ? 'Pure Perfect!' : 'Full Combo!';
  return res.accuracy >= 0.95 ? 'Excellent' : res.accuracy >= 0.85 ? 'Great' : res.accuracy >= 0.7 ? 'Clear' : 'Keep practicing';
}

function failed(info, chart, buffer, title, key) {
  const o = $('#overlay');
  const cp = info.checkpoint;
  setTimeout(() => {
    o.innerHTML = `<div class="panel"><h2 style="color:#ff6b7a">Missed!</h2><p>${esc(title)}</p>
      <div class="big-acc">${Math.floor(info.progress * 100)}%</div>
      <div class="grade">of the level cleared · accuracy so far ${pct(info.accuracy)}</div>
      <div class="row">
        ${cp ? '<button class="btn" id="f-cp">Retry from checkpoint</button>' : ''}
        <button class="btn ${cp ? 'ghost' : ''}" id="f-retry">Retry</button>
        <button class="btn ghost" id="f-quit">Song list</button></div>
      <p class="hint" style="margin-top:12px">Settings ⚙︎ has a No-fail mode if you just want to play through.</p></div>`;
    o.hidden = false;
    if (cp) $('#f-cp').onclick = () => { unlock(); startGame(chart, buffer, title, key, cp); };
    $('#f-retry').onclick = () => { unlock(); startGame(chart, buffer, title, key, 0); };
    $('#f-quit').onclick = () => quit();
  }, 650);
}

async function finish(res, chart, buffer, title, key, fromCheckpoint) {
  const prev = await scoreFor(key);
  const best = fromCheckpoint ? (prev?.best ?? 0) : Math.max(res.accuracy, prev?.best ?? 0);
  if (!params.has('auto') && !fromCheckpoint && !settings.noFail) await db.put('scores', { best, combo: Math.max(res.maxCombo, prev?.combo ?? 0), plays: (prev?.plays ?? 0) + 1 }, key);
  const c = res.counts;
  const o = $('#overlay');
  o.innerHTML = `<div class="panel"><h2>${esc(gradeFor(res))}</h2><p>${esc(title)}</p>
    <div class="big-acc">${pct(res.accuracy)}</div>
    <div class="grade">${fromCheckpoint ? 'Cleared from a checkpoint (not saved)' : settings.noFail ? 'No-fail mode (not saved)' : res.accuracy > (prev?.best ?? 0) && prev ? 'New best!' : prev ? `Best ${pct(best)}` : ''} · max combo ${res.maxCombo}/${res.total}</div>
    <div class="counts">
      <div><b style="color:#5ee6a8">${c.perfect}</b>Perfect</div>
      <div><b style="color:#ffd76a">${c.early + c.late}</b>Early/Late</div>
      <div><b style="color:#ff9f5a">${c.fearly + c.flate}</b>Far</div>
      <div><b style="color:#ff6b7a">${c.miss}</b>Miss</div>
      <div><b style="color:#c59bff">${c.tooearly}</b>Too early</div>
      <div><b>${c.early - 0}/${c.late - 0}</b>Early/Late split</div>
    </div>
    <div class="row"><button class="btn" id="r-again">Again</button><button class="btn ghost" id="r-quit">Song list</button></div></div>`;
  o.hidden = false;
  $('#r-again').onclick = () => { unlock(); startGame(chart, buffer, title, key); };
  $('#r-quit').onclick = () => quit();
}

// ---------------- calibration ----------------
$('#btn-cal').onclick = () => { unlock(); calibrate(); };
function calibrate() {
  const panel = document.createElement('div');
  panel.className = 'overlay';
  panel.style.position = 'fixed';
  panel.innerHTML = `<div class="panel"><h2>Timing calibration</h2>
    <p>Put on the headphones you'll use on the plane. Tap the circle on every click you <b>hear</b>, for about 20 seconds.</p>
    <div class="cal-ring" id="ring">Start</div>
    <div id="cal-info" class="hint">Tap the circle to begin</div>
    <div class="stepper"><button data-d="-10">−10</button><button data-d="-1">−1</button><output id="cal-out"></output><button data-d="1">+1</button><button data-d="10">+10</button></div>
    <div class="hint" style="margin-top:6px">Positive = sound arrives late (Bluetooth is usually +150 to +250 ms)</div>
    <div class="row"><button class="btn" id="cal-done">Done</button></div></div>`;
  document.body.appendChild(panel);
  const out = panel.querySelector('#cal-out');
  const show = () => { out.textContent = `${settings.offsetMs > 0 ? '+' : ''}${Math.round(settings.offsetMs)} ms`; };
  show();
  panel.querySelectorAll('[data-d]').forEach((b) => { b.onclick = () => { settings.offsetMs += Number(b.dataset.d); settings.calibrated = true; saveSettings(settings); show(); }; });
  const ring = panel.querySelector('#ring'), info = panel.querySelector('#cal-info');
  const PERIOD = 0.6, COUNT = 32, WARM = 4;
  let t0 = null; const deltas = [];
  let raf;
  ring.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (t0 === null) {
      unlock(); tickClock();
      t0 = ctxNow() + 0.6;
      const c = audio();
      for (let i = 0; i < COUNT; i++) playClick(c.currentTime + 0.6 + i * PERIOD, { high: i % 4 === 0, gain: 0.8 });
      ring.textContent = '';
      info.textContent = 'Tap along with the clicks…';
      const loop = () => {
        const n = Math.floor((ctxNow() - t0) / PERIOD);
        if (n >= COUNT + 1) { finishCal(); return; }
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
      return;
    }
    const t = ctxAtPerf(e.timeStamp) - t0;
    const k = Math.round(t / PERIOD);
    const d = t - k * PERIOD;
    ring.classList.add('hit'); setTimeout(() => ring.classList.remove('hit'), 90);
    if (k >= WARM && k < COUNT) { deltas.push(d); ring.textContent = deltas.length; }
  });
  function finishCal() {
    cancelAnimationFrame(raf);
    if (deltas.length < 8) { info.textContent = 'Not enough taps — tap the circle to try again.'; t0 = null; deltas.length = 0; ring.textContent = 'Start'; return; }
    deltas.sort((a, b) => a - b);
    const mid = deltas.slice(Math.floor(deltas.length * 0.2), Math.ceil(deltas.length * 0.8));
    const avg = mid.reduce((s, x) => s + x, 0) / mid.length;
    const spread = (mid[mid.length - 1] - mid[0]) * 1000;
    settings.offsetMs = Math.round(avg * 1000); settings.calibrated = true; saveSettings(settings); show();
    info.textContent = `Measured ${settings.offsetMs} ms (spread ±${Math.round(spread / 2)} ms). Tap the circle to measure again, or Done.`;
    t0 = null; deltas.length = 0; ring.textContent = 'Again';
  }
  panel.querySelector('#cal-done').onclick = () => { cancelAnimationFrame(raf); panel.remove(); updateCalLabel(); };
}

// ---------------- settings ----------------
$('#btn-settings').onclick = () => {
  const panel = document.createElement('div');
  panel.className = 'overlay'; panel.style.position = 'fixed';
  panel.innerHTML = `<div class="panel"><h2>Settings</h2>
    <label class="setting"><span>No-fail mode <small class="hint">(misses don't end the run; scores aren't saved)</small></span><input type="checkbox" id="s-nf" ${settings.noFail ? 'checked' : ''}></label>
    <label class="setting"><span>Hit sounds</span><input type="checkbox" id="s-hs" ${settings.hitsounds ? 'checked' : ''}></label>
    <label class="setting"><span>Hit sound volume</span><input type="range" id="s-hv" min="0" max="1" step="0.05" value="${settings.hitVolume}"></label>
    <label class="setting"><span>Music volume</span><input type="range" id="s-mv" min="0" max="1" step="0.05" value="${settings.musicVolume}"></label>
    <label class="setting"><span>Effects <small class="hint">(camera moves, flashes, glow · Light saves battery)</small></span>
      <select id="s-fx"><option value="full">Full</option><option value="lite">Light</option><option value="off">Off</option></select></label>
    <label class="setting"><span>Zoom</span><input type="range" id="s-z" min="0.6" max="1.6" step="0.05" value="${settings.zoom}"></label>
    <div class="row"><button class="btn" id="s-done">Done</button></div></div>`;
  document.body.appendChild(panel);
  panel.querySelector('#s-fx').value = settings.effects || 'full';
  panel.querySelector('#s-done').onclick = () => {
    settings.noFail = panel.querySelector('#s-nf').checked;
    settings.hitsounds = panel.querySelector('#s-hs').checked;
    settings.hitVolume = Number(panel.querySelector('#s-hv').value);
    settings.musicVolume = Number(panel.querySelector('#s-mv').value);
    settings.zoom = Number(panel.querySelector('#s-z').value);
    settings.effects = panel.querySelector('#s-fx').value;
    saveSettings(settings); panel.remove();
  };
};

// dev/test hook: ?level=<url of .adofai>&song=<url>&auto
async function devLevel(url, song) {
  $('#home').hidden = true;
  const level = parseLevel(await (await fetch(url)).text());
  const chart = compileLevel(level); chart.level = level;
  let buffer = null; try { if (song) buffer = await loadBuffer('dev', song); } catch (e) { console.error(e); }
  const names = levelImageNames(level);
  if (names.length) {
    const base = new URL(url, location.href);
    chart.images = await decodeImages(names.map((nm) => {
      const m = level.images && level.images[nm];
      return { name: nm, w: m?.w, h: m?.h, get: async () => { const r = await fetch(new URL(m ? m.file : nm, base)); return r.ok ? r.blob() : null; } };
    }));
    busy(null);
  }
  if (params.has('from')) { const t = Number(params.get('from')); const k = chart.hits.findIndex((h) => h.time >= t); startGame(chart, buffer, 'dev', 'dev:' + url, Math.max(0, k)); }
  else startGame(chart, buffer, 'dev', 'dev:' + url);
}

// ---------------- boot ----------------
(async function boot() {
  updateCalLabel();
  try { builtin = await (await fetch('levels/index.json')).json(); } catch { builtin = []; }
  renderList();
  if (params.get('play')) { $('#home').hidden = true; play(params.get('play')); }
  if (params.get('level')) devLevel(params.get('level'), params.get('song'));
})();
