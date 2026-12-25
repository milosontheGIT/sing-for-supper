// Arranges a duet: picks the key that asks the least of both voices, then sings, accompanies and mixes to stereo.
import { singNote, naiveNote } from './voice.js';
import { melody, parseChords, CHORDS, KEYS } from './songs.js';
export const RATE = 32000;
const hz = (semi) => 261.6256 * 2 ** (semi / 12),
  semis = (f) => 12 * Math.log2(f / 261.6256);

/** Best key and octaves. Cost is the average distance, in semitones, each voice is moved from where it naturally sits. */
export function chooseKey(song, a, b) {
  const { notes } = melody(song),
    home = (v) => (v.role === 'lead' ? semis(v.hz) : v.rough ? semis(v.rough) : 7);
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
  for (const key of KEYS) {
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
    const t = (song.lead + n.at) * beat,
      dur = n.beats * beat,
      accent = (n.at - song.pickup) % song.meter === 0;
    if (n.turn !== 'B')
      ev.push({ who: 'A', t, dur, semi: key.key + key.octA + n.semi, phrase: n.phrase, accent });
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
      ev.push({ who: 'B', t, dur, semi: key.key + key.octB + s, phrase: n.phrase, harmony: both, accent });
    }
  }
  const half = notes.find(
    (n) => n.phrase === (song.phrases.length > 4 ? Math.ceil(song.phrases.length / 2) : 2),
  );
  const taster = (song.lead + half.at) * beat;
  return { ...key, beat, seconds: (song.lead + beats) * beat + song.tail, taster, events: ev, chords, beats };
}

const rms = (x) => {
  let s = 0,
    n = 0,
    top = 0;
  for (const v of x) top = Math.max(top, Math.abs(v));
  for (const v of x)
    if (Math.abs(v) > top * 0.05) {
      s += v * v;
      n++;
    }
  return n ? Math.sqrt(s / n) : 1e-6;
};

/** The take that needs the least bending for this note, avoiding the one just used, so no two notes are photocopies. */
export function pickTake(v, target, dur, last) {
  const takes = (v.takes || [v]).filter((t) => t.role === v.role);
  if (takes.length < 2) return takes[0] || v;
  const cost = (t) =>
    Math.abs(12 * Math.log2(target / (t.hz || t.rough || target))) * 0.5 +
    Math.abs(Math.log2(t.seconds / dur)) * 1.5 +
    (t === last ? 2.5 : 0) +
    (1 - (t.score || 0)) * 2;
  return takes.reduce((a, b) => (cost(b) < cost(a) ? b : a));
}

/** One sung note. A voice without a clear pitch is played at different speeds instead, the way barking-dog records did it. */
export function perform(v, semi, dur) {
  let y;
  if (v.role === 'lead') y = singNote(v, hz(semi), dur * 1.02, { vibrato: dur > 0.6 ? 0.18 : 0 });
  else {
    const from = v.rough ? semis(v.rough) : 7,
      step = ((((semi - from + 6) % 12) + 12) % 12) - 6; // nearest octave of the note
    y = naiveNote({ ...v, hz: hz(from) }, hz(from + step), Math.max(dur, 0.4));
    for (let i = 0; i < 1600 && i < y.length; i++) y[y.length - 1 - i] *= i / 1600;
  }
  const g = Math.min(8, 0.15 / Math.max(1e-4, rms(y)));
  for (let i = 0; i < y.length; i++) y[i] *= g;
  return y;
}
/** Seconds from the start of a note to where the ear hears it begin. Notes start early by this much, so they land on the beat. */
function onset(y) {
  let top = 0;
  for (const v of y) top = Math.max(top, Math.abs(v));
  const i = y.findIndex((v) => Math.abs(v) > top * 0.35);
  return Math.min(0.07, Math.max(0, i) / RATE);
}

/** Trim the boom below the voice and the glare above it. */
function tone(x) {
  let lo = 0,
    hi = 0;
  const a = 1 - Math.exp((-2 * Math.PI * 180) / RATE),
    b = 1 - Math.exp((-2 * Math.PI * 4200) / RATE);
  for (let i = 0; i < x.length; i++) {
    lo += a * (x[i] - lo);
    const v = x[i] - lo;
    hi += b * (v - hi);
    x[i] = 0.62 * hi + 0.38 * v;
  }
  return x;
}

/** A small hall: eight damped echoes and two diffusers a side, after Schroeder and Moorer. */
function hall(x, side) {
  const out = new Float32Array(x.length);
  for (const d of [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617]) {
    const n = Math.round((d + side * 23) * (RATE / 44100)),
      buf = new Float32Array(n);
    let k = 0,
      low = 0;
    for (let i = 0; i < x.length; i++) {
      const y = buf[k];
      low = y * 0.7 + low * 0.3;
      buf[k] = x[i] + low * 0.79;
      out[i] += y * 0.125;
      if (++k === n) k = 0;
    }
  }
  for (const d of [556, 225]) {
    const n = Math.round((d + side * 23) * (RATE / 44100)),
      buf = new Float32Array(n);
    let k = 0;
    for (let i = 0; i < out.length; i++) {
      const y = buf[k],
        v = out[i];
      buf[k] = v + y * 0.5;
      out[i] = y - v * 0.5;
      if (++k === n) k = 0;
    }
  }
  return out;
}

/** Hold peaks under the ceiling by turning the whole mix down for a moment, never by clipping it. */
function limit(L, R, ceiling = 0.89) {
  const n = L.length,
    ahead = Math.round(0.004 * RATE),
    fall = 1 / (0.12 * RATE);
  let g = 1;
  const need = new Float32Array(n + ahead).fill(1);
  for (let i = 0; i < n; i++) need[i] = Math.min(1, ceiling / Math.max(1e-6, Math.abs(L[i]), Math.abs(R[i])));
  const hold = new Float32Array(n),
    q = [];
  for (let i = 0; i < n + ahead; i++) {
    while (q.length && need[q[q.length - 1]] >= need[i]) q.pop();
    q.push(i);
    if (q[0] < i - 2 * ahead) q.shift();
    if (i >= ahead) hold[i - ahead] = need[q[0]];
  }
  for (let i = 0; i < n; i++) {
    g =
      hold[i] < g
        ? Math.max(hold[i], g - (1 - hold[i]) / (ahead * 0.5))
        : Math.min(hold[i], g + (1 - g) * fall * 4);
    const c = Math.min(g, need[i]);
    L[i] *= c;
    R[i] *= c;
  }
}

/** Returns {left, right, plan}. `band` is the recorded backing in the key `plan` chose: {left, right} at RATE. */
export function render(song, a, b, band) {
  const p = plan(song, a, b),
    n = Math.ceil(p.seconds * RATE),
    bus = { A: new Float32Array(n), B: new Float32Array(n) },
    cache = new Map(),
    last = {};
  for (const e of p.events) {
    const v = pickTake(e.who === 'A' ? a : b, hz(e.semi), e.dur, last[e.who]),
      id = [e.who, e.semi, e.dur.toFixed(3), v.start].join(':');
    last[e.who] = v;
    if (!cache.has(id)) {
      const y = perform(v, e.semi, e.dur);
      cache.set(id, { y, early: onset(y) });
    }
    const { y, early } = cache.get(id),
      o = Math.max(0, Math.round((e.t - early) * RATE)),
      g = (e.harmony ? 0.7 : 1) * (e.accent ? 1.08 : 0.97);
    for (let i = 0; i < y.length && o + i < n; i++) bus[e.who][o + i] += g * y[i];
  }
  const A = tone(bus.A),
    B = tone(bus.B),
    send = new Float32Array(n),
    L = new Float32Array(n),
    R = new Float32Array(n);
  for (let i = 0; i < n; i++) send[i] = 0.55 * (A[i] + B[i]);
  const wetL = hall(send, 0),
    wetR = hall(send, 1),
    bl = band?.left,
    br = band?.right;
  for (let i = 0; i < n; i++) {
    L[i] = 1.12 * A[i] + 0.8 * B[i] + 0.3 * wetL[i] + (bl && i < bl.length ? 1.35 * bl[i] : 0);
    R[i] = 0.8 * A[i] + 1.12 * B[i] + 0.3 * wetR[i] + (br && i < br.length ? 1.35 * br[i] : 0);
  }
  limit(L, R);
  for (let i = Math.max(0, n - 0.3 * RATE); i < n; i++) {
    const f = (n - i) / (0.3 * RATE);
    L[i] *= f;
    R[i] *= f;
  }
  return { left: L, right: R, plan: p };
}
