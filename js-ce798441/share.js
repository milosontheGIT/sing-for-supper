// A share link holds the song itself: under a second of voice, a thumbnail and the recipe. Nothing is stored on a server.
import { resample } from './voice.js';
const STEP = [
  7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97,
  107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724,
  796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026,
  4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500,
  20350, 22385, 24623, 27086, 29794, 32767,
];
const IDX = [-1, -1, -1, -1, 2, 4, 6, 8];
const SR = 12000;
function step(st, code) {
  // IMA ADPCM, 4 bits a sample
  const s = STEP[st.i];
  let d = s >> 3;
  if (code & 4) d += s;
  if (code & 2) d += s >> 1;
  if (code & 1) d += s >> 2;
  st.p = Math.max(-32768, Math.min(32767, st.p + (code & 8 ? -d : d)));
  st.i = Math.max(0, Math.min(88, st.i + IDX[code & 7]));
  return st.p;
}
export function packAudio(x) {
  const st = { p: 0, i: 20 },
    out = new Uint8Array(x.length >> 1);
  for (let n = 0; n < out.length * 2; n++) {
    let d = Math.max(-1, Math.min(1, x[n])) * 32000 - st.p,
      c = d < 0 ? 8 : 0,
      s = STEP[st.i];
    d = Math.abs(d);
    if (d >= s) {
      c |= 4;
      d -= s;
    }
    if (d >= s >> 1) {
      c |= 2;
      d -= s >> 1;
    }
    if (d >= s >> 2) c |= 1;
    step(st, c);
    out[n >> 1] |= n & 1 ? c << 4 : c;
  }
  return out;
}
export function unpackAudio(b) {
  const st = { p: 0, i: 20 },
    x = new Float32Array(b.length * 2);
  for (let n = 0; n < x.length; n++) x[n] = step(st, n & 1 ? b[n >> 1] >> 4 : b[n >> 1] & 15) / 32000;
  return x;
}
const b64 = (u8) => {
  let s = '';
  for (const v of u8) s += String.fromCharCode(v);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const un64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

export function encodeCard({ name, species, partner, song, full, voice, photo, mouth }) {
  const pcm = resample(voice.pcm.subarray(0, Math.min(voice.pcm.length, 32000 * 0.8)), 32000, SR);
  return new URLSearchParams({
    c: '1',
    n: name.slice(0, 24),
    k: species,
    p: partner,
    s: song,
    f: full ? '1' : '0',
    m: mouth.map((v) => v.toFixed(3)).join('_'),
    a: b64(packAudio(pcm)),
    ...(photo ? { i: b64(photo) } : {}),
  }).toString();
}
/** Returns null for anything damaged, so a cut-off link opens the normal page instead of failing. */
export function decodeCard(hash) {
  try {
    const q = new URLSearchParams(hash.replace(/^#/, ''));
    if (q.get('c') !== '1') return null;
    const x = unpackAudio(un64(q.get('a')));
    if (x.length < SR * 0.08 || x.length > SR * 2) return null;
    const pad = Math.round(SR * 0.3),
      wav = new Float32Array(x.length + 2 * pad);
    wav.set(x, pad);
    const mouth = q.get('m').split('_').map(Number);
    if (mouth.length !== 3 || mouth.some((v) => !(v >= 0 && v <= 1))) return null;
    return {
      name: (q.get('n') || 'A pet').slice(0, 24),
      species: q.get('k') === 'dog' ? 'dog' : 'cat',
      partner: q.get('p'),
      song: q.get('s'),
      full: q.get('f') === '1',
      mouth,
      audio: wav,
      rate: SR,
      photo: q.get('i') ? un64(q.get('i')) : null,
    };
  } catch {
    return null;
  }
}
