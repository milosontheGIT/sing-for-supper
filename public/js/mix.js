// Arranges a duet: picks the key that asks the least of both voices, then sings, accompanies and mixes to stereo.
import { singNote, naiveNote } from './voice.js';
import { melody, parseChords, CHORDS } from './songs.js';
export const RATE = 32000;
const hz = (semi) => 261.6256 * 2 ** (semi / 12),
  semis = (f) => 12 * Math.log2(f / 261.6256);

/** Best key and octaves. Cost is the average distance, in semitones, each voice is moved from where it naturally sits. */
export function chooseKey(song, a, b) {
  const { notes } = melody(song),
    home = (v) => (v.role === 'lead' ? semis(v.hz) : 7);
  const cost = (v, who, key) => {
    let best = { c: 1e9 };
    for (const oct of [-24, -12, 0, 12, 24]) {
      let c = 0,
        w = 0;
      for (const n of notes)
        if (n.turn === who || n.turn === 'both') {
          const d = Math.abs(key + oct + n.semi - home(v));
          c += n.beats * (d + Math.max(0, d - 7) * 2);
          w += n.beats;
        }
      if (c / w < best.c) best = { c: c / w, oct };
    }
    return best;
  };
  let out = null;
  for (let key = -6; key < 6; key++) {
    const p = cost(a, 'A', key),
      q = cost(b, 'B', key),
      c = p.c + q.c;
    if (!out || c < out.cost) out = { cost: c, key, octA: p.oct, octB: q.oct };
  }
  return out;
}

export const RANGE = (f) => (f >= 700 ? 'soprano' : f >= 500 ? 'alto' : f >= 330 ? 'tenor' : 'bass');

/** Who sings what and when, in seconds. Also drives the mouths on screen. */
export function plan(song, a, b) {
  const key = chooseKey(song, a, b),
    beat = 60 / song.bpm,
    { notes, beats } = melody(song),
    chords = parseChords(song),
    ev = [];
  const chordAt = (t) =>
    chords.find((c) => t >= c.at && t < c.at + c.beats) || chords[t < chords[0].at ? 0 : chords.length - 1];
  for (const n of notes) {
    const t = n.at * beat,
      dur = n.beats * beat;
    if (n.turn !== 'B') ev.push({ who: 'A', t, dur, semi: key.key + key.octA + n.semi, phrase: n.phrase });
    if (n.turn !== 'A') {
      let s = n.semi;
      const both = n.turn === 'both';
      if (both) {
        // harmony: nearest chord note at least a minor third under the tune
        const tones = CHORDS[chordAt(n.at).name]
          .flatMap((c) => [c - 24, c - 12, c, c + 12])
          .filter((c) => c <= n.semi - 3)
          .sort((x, y) => y - x);
        s = tones[0];
      }
      ev.push({ who: 'B', t, dur, semi: key.key + key.octB + s, phrase: n.phrase, harmony: both });
    }
  }
  const taster =
    notes.find((n) => n.phrase === (song.phrases.length > 4 ? Math.ceil(song.phrases.length / 2) : 2)).at *
    beat;
  return { ...key, beat, seconds: beats * beat + 0.8, taster, events: ev, chords, beats };
}

function pluck(out, at, f, dur, gain) {
  // Karplus-Strong string
  const N = Math.round(RATE / f),
    buf = new Float32Array(N),
    n = Math.min(out.length - at, Math.round(dur * RATE));
  let seed = N * 7919;
  for (let i = 0; i < N; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    buf[i] = seed / 0x40000000 - 1;
  }
  for (let pass = 0; pass < 2; pass++) for (let i = 0; i < N; i++) buf[i] = 0.5 * (buf[i] + buf[(i + 1) % N]);
  let mean = 0;
  for (const v of buf) mean += v / N;
  for (let i = 0; i < N; i++) buf[i] -= mean;
  for (let i = 0, k = 0; i < n; i++, k = (k + 1) % N) {
    const v = buf[k];
    out[at + i] += gain * v * Math.min(1, (n - i) / 400);
    buf[k] = 0.996 * (0.5 * v + 0.5 * buf[(k + 1) % N]);
  }
}
function bass(out, at, f, dur, gain) {
  const n = Math.min(out.length - at, Math.round(dur * RATE));
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    out[at + i] +=
      gain *
      Math.min(1, i / 200, (n - i) / 800) *
      Math.exp(-t * 2.4) *
      (Math.sin(2 * Math.PI * f * t) + 0.35 * Math.sin(4 * Math.PI * f * t));
  }
}
const loud = (x) => {
  let s = 0,
    n = 0;
  for (const v of x)
    if (Math.abs(v) > 0.004) {
      s += v * v;
      n++;
    }
  return n ? Math.sqrt(s / n) : 1e-6;
};

/** One sung note. A voice without a clear pitch is played at different speeds instead, the way barking-dog records did it. */
export function perform(v, semi, dur) {
  const target = hz(semi);
  const y =
    v.role === 'lead'
      ? singNote(v, target, dur * 0.97, { vibrato: dur > 0.55 ? 0.22 : 0 })
      : naiveNote({ ...v, hz: hz(7) }, hz(7 + ((semi - 7 + 6 + 120) % 12) - 6), Math.max(dur, 0.35));
  const g = 0.16 / Math.max(1e-4, loud(y));
  for (let i = 0; i < y.length; i++) y[i] *= Math.min(g, 6);
  return y;
}

/** Returns {left, right, plan}. */
export function render(song, a, b) {
  const p = plan(song, a, b),
    n = Math.ceil(p.seconds * RATE),
    A = new Float32Array(n),
    B = new Float32Array(n),
    band = new Float32Array(n),
    cache = new Map();
  for (const e of p.events) {
    const id = e.who + e.semi + ':' + e.dur.toFixed(3),
      v = e.who === 'A' ? a : b;
    if (!cache.has(id)) cache.set(id, perform(v, e.semi, e.dur));
    const y = cache.get(id),
      o = Math.round(e.t * RATE),
      bus = e.who === 'A' ? A : B,
      g = e.harmony ? 0.72 : 1;
    for (let i = 0; i < y.length && o + i < n; i++) bus[o + i] += g * y[i];
  }
  const waltz = song.meter === 3;
  for (const c of p.chords) {
    const tones = CHORDS[c.name],
      low = p.key + tones[0] - 24;
    for (let q = 0; q < c.beats; q++) {
      const beat = c.at + q,
        o = Math.round(beat * p.beat * RATE);
      if (o >= n) continue;
      const pos = (beat - song.pickup) % song.meter;
      if (pos === 0 || (!waltz && pos === 2) || q === 0)
        bass(band, o, hz(low + (pos === 2 && !waltz ? 7 : 0)), p.beat * 1.6, 0.13);
      if (waltz ? pos !== 0 : pos % 2 === 1)
        tones.forEach((t, i) =>
          pluck(band, o + i * 260, hz(p.key + t + (t + p.key > 9 ? -12 : 0)), p.beat * 1.3, 0.085),
        );
    }
  }
  const L = new Float32Array(n),
    R = new Float32Array(n),
    d1 = Math.round(0.031 * RATE),
    d2 = Math.round(0.043 * RATE);
  for (let i = 0; i < n; i++) {
    const el = i >= d1 ? L[i - d1] : 0,
      er = i >= d2 ? R[i - d2] : 0;
    L[i] = A[i] * 1.0 + B[i] * 0.62 + band[i] + er * 0.16;
    R[i] = A[i] * 0.62 + B[i] * 1.0 + band[i] + el * 0.16;
  }
  for (let i = 0; i < n; i++) {
    const f = Math.min(1, (n - i) / (0.4 * RATE));
    L[i] = Math.tanh(L[i] * 1.9) * 0.85 * f;
    R[i] = Math.tanh(R[i] * 1.9) * 0.85 * f;
  }
  return { left: L, right: R, plan: p };
}
