// Tiny IndexedDB wrapper. Stores: tracks (imported songs/levels), audio, images (level decorations), scores.
const DB = 'fa.orbitune';
let dbp = null;
function open() {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB, 2);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('tracks')) d.createObjectStore('tracks', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('audio')) d.createObjectStore('audio');
      if (!d.objectStoreNames.contains('scores')) d.createObjectStore('scores');
      if (!d.objectStoreNames.contains('images')) d.createObjectStore('images');
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
function tx(store, mode, fn) {
  return open().then((d) => new Promise((res, rej) => {
    const t = d.transaction(store, mode);
    const s = t.objectStore(store);
    let out;
    Promise.resolve(fn(s)).then((v) => { out = v; });
    t.oncomplete = () => res(out instanceof IDBRequest ? out.result : out);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error || new Error('transaction aborted'));
  }));
}
const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

export const db = {
  put: (store, value, key) => tx(store, 'readwrite', (s) => { s.put(value, key); }),
  get: (store, key) => open().then((d) => req(d.transaction(store).objectStore(store).get(key))),
  del: (store, key) => tx(store, 'readwrite', (s) => { s.delete(key); }),
  all: (store) => open().then((d) => req(d.transaction(store).objectStore(store).getAll())),
};

// Settings in localStorage
const SKEY = 'fa.orbitune.settings';
const DEFAULTS = { noFail: false, offsetMs: 0, hitsounds: true, hitVolume: 0.45, musicVolume: 0.9, zoom: 1, calibrated: false, effects: 'full' };
export function loadSettings() {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(SKEY) || '{}') }; } catch { return { ...DEFAULTS }; }
}
export function saveSettings(s) { try { localStorage.setItem(SKEY, JSON.stringify(s)); } catch { /* ignore */ } }
