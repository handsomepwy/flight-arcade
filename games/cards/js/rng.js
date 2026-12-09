// Seeded RNG (mulberry32). Each stream is a plain {s} object stored in the run,
// so saving the run saves the exact RNG position.
export function rnd(r) {
  let t = (r.s = (r.s + 0x6D2B79F5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const int = (r, n) => Math.floor(rnd(r) * n);
export const range = (r, a, b) => a + int(r, b - a + 1);
export const pick = (r, arr) => arr[int(r, arr.length)];
export const chance = (r, p) => rnd(r) < p;
export function shuffle(r, arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = int(r, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
// entries: [[item, weight], ...]
export function weighted(r, entries) {
  const total = entries.reduce((s, e) => s + e[1], 0);
  let x = rnd(r) * total;
  for (const e of entries) { if ((x -= e[1]) < 0) return e[0]; }
  return entries[entries.length - 1][0];
}
export const newSeed = () => (Math.random() * 4294967296) >>> 0;
export function stream(seed, salt) {
  const r = { s: (seed ^ Math.imul(salt + 1, 0x9E3779B1)) | 0 };
  rnd(r); rnd(r);
  return r;
}
