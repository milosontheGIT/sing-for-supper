// Fetches the recorded backing for a song in the key the singers need. Real instruments, played by training/band.py.
import { RATE } from './mix.js';
const cache = new Map();
let starts;

/** When the first note sounds. Browsers disagree on how much silence an MP3 starts with, so it is measured. */
export function firstNote(ch, rate) {
  const look = Math.min(ch.length, rate * 2);
  let top = 0;
  for (let i = 0; i < look; i++) top = Math.max(top, Math.abs(ch[i]));
  for (let i = 0; i < look; i++) if (Math.abs(ch[i]) > top * 0.1) return i;
  return 0;
}

export function loadBand(song, key) {
  const id = `${song.id}_${key}`;
  if (!cache.has(id)) {
    const job = (async () => {
      const at = (f) => new URL(`../band/${f}`, import.meta.url);
      starts ||= fetch(at('starts.json')).then((r) => r.json());
      const [bytes, start] = await Promise.all([
        fetch(at(`${id}.mp3`)).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('band')))),
        starts.then((s) => s[id]),
      ]);
      const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext,
        buf = await new Offline(2, 1, RATE).decodeAudioData(bytes),
        left = buf.getChannelData(0),
        shift = firstNote(left, RATE) - Math.round(start * RATE);
      const cut = (x) => (shift > 0 && shift < RATE * 0.12 ? x.slice(shift) : Float32Array.from(x));
      return { left: cut(left), right: cut(buf.getChannelData(1)) };
    })().catch((e) => {
      cache.delete(id);
      starts = null;
      throw e;
    });
    cache.set(id, job);
    if (cache.size > 6) cache.delete(cache.keys().next().value);
  }
  return cache.get(id);
}
