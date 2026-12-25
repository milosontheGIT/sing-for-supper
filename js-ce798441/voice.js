// Voice engine: finds the singable part of a pet recording and sings notes with it.
// Pure functions on Float32Array, so the same file runs in the browser and in tests.

export function resample(x, from, to) {
  if (from === to) return Float32Array.from(x);
  const ratio = from / to,
    n = Math.floor(x.length / ratio),
    out = new Float32Array(n);
  const cut = Math.min(1, to / from),
    half = Math.ceil(12 / cut);
  const gcd = (p, q) => (q ? gcd(q, p % q) : p),
    phases = to / gcd(from, to),
    table = [];
  for (let p = 0; p < phases; p++) {
    // one filter per repeating position between samples
    const frac = p * ratio - Math.floor(p * ratio),
      k = [],
      at = Math.ceil(frac - half);
    for (let j = at; j <= Math.floor(frac + half); j++) {
      const d = frac - j,
        u = Math.PI * d * cut;
      k.push((Math.abs(u) < 1e-6 ? 1 : Math.sin(u) / u) * (0.5 + 0.5 * Math.cos((Math.PI * d) / (half + 1))));
    }
    const sum = k.reduce((q, v) => q + v, 0);
    table.push([at, Float32Array.from(k, (v) => v / sum)]);
  }
  for (let i = 0; i < n; i++) {
    const [at, k] = table[i % phases],
      o = Math.floor((i * from) / to + 1e-9) + at;
    let s = 0;
    for (let j = 0; j < k.length; j++) s += k[j] * (x[o + j] || 0);
    out[i] = s;
  }
  return out;
}

/** Remove rumble below ~90 Hz (hand noise, traffic) with a one-pole filter run twice. */
export function highpass(x, sr, hz = 90) {
  const a = Math.exp((-2 * Math.PI * hz) / sr);
  let y = Float32Array.from(x);
  for (let pass = 0; pass < 2; pass++) {
    let px = 0,
      py = 0;
    for (let i = 0; i < y.length; i++) {
      const v = y[i];
      py = a * (py + v - px);
      px = v;
      y[i] = py;
    }
  }
  return y;
}

export const PITCH_HOP = 128; // 8 ms at 16 kHz

/** Pitch track at 16 kHz. Normalised cross-correlation candidates, joined by a Viterbi path. */
export function trackPitch(x) {
  const W = 320,
    LO = 9,
    HI = 160,
    frames = Math.max(0, Math.floor((x.length - W - HI) / PITCH_HOP));
  const f0 = new Float32Array(frames),
    clarity = new Float32Array(frames),
    rms = new Float32Array(frames);
  const cands = [];
  for (let f = 0; f < frames; f++) {
    const o = f * PITCH_HOP,
      r = new Float32Array(HI + 1);
    let e0 = 1e-9;
    for (let i = 0; i < W; i++) e0 += x[o + i] ** 2;
    rms[f] = Math.sqrt(e0 / W);
    let eT = 1e-9;
    for (let i = 0; i < W; i++) eT += x[o + LO - 1 + i] ** 2;
    let best = 0;
    for (let t = LO - 1; t <= HI; t++) {
      if (t >= LO) eT += x[o + t + W - 1] ** 2 - x[o + t - 1] ** 2;
      let s = 0;
      for (let i = 0; i < W; i++) s += x[o + i] * x[o + i + t];
      r[t] = s / Math.sqrt(e0 * Math.max(eT, 1e-9));
      if (t > LO && r[t] > best) best = r[t];
    }
    const list = [];
    for (let t = LO; t < HI; t++) {
      if (r[t] > r[t - 1] && r[t] >= r[t + 1] && r[t] > 0.3) {
        const d = r[t - 1] - 2 * r[t] + r[t + 1],
          shift = d < 0 ? (0.5 * (r[t - 1] - r[t + 1])) / d : 0;
        // a small penalty on long lags avoids answers one octave too low
        list.push({
          hz: 16000 / (t + shift),
          r: Math.min(1, r[t]),
          score: r[t] - (0.12 * Math.log2(t / LO)) / 4,
        });
      }
    }
    list.sort((a, b) => b.score - a.score);
    cands.push(list.slice(0, 6));
  }
  let prev = null;
  const back = [];
  for (const list of cands) {
    if (!list.length) {
      back.push(null);
      prev = null;
      continue;
    }
    const cur = list.map((c) => {
      let from = -1,
        bestS = -1e9;
      if (prev)
        prev.forEach((p, i) => {
          const s = p.total - 0.9 * Math.min(1, Math.abs(Math.log2(c.hz / p.hz)));
          if (s > bestS) {
            bestS = s;
            from = i;
          }
        });
      return { ...c, from, total: c.score + (prev ? bestS : 0) };
    });
    back.push(cur);
    prev = cur;
  }
  let k = -1;
  for (let f = frames - 1; f >= 0; f--) {
    const cur = back[f];
    if (!cur) {
      k = -1;
      continue;
    }
    if (k < 0) k = cur.reduce((b, c, i) => (c.total > cur[b].total ? i : b), 0);
    f0[f] = cur[k].hz;
    clarity[f] = cur[k].r;
    k = cur[k].from;
  }
  return { f0, clarity, rms };
}

const median = (a) => {
  const s = Array.from(a).sort((p, q) => p - q);
  return s.length ? s[s.length >> 1] : 0;
};

/** Loudest separate moments of a recording, in seconds. */
export function findEvents(x16, max = 4) {
  const found = searchEvents(x16, max);
  if (found.length) return found;
  const padded = new Float32Array(Math.ceil(x16.length * 1.5)); // a howl that fills the clip needs some silence to stand out from
  padded.set(x16);
  return searchEvents(padded, max).map((e) => ({ ...e, end: Math.min(e.end, x16.length / 16000) }));
}
function searchEvents(x16, max) {
  const hop = 160,
    n = Math.floor(x16.length / hop),
    e = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = 0; j < hop; j++) s += x16[i * hop + j] ** 2;
    e[i] = Math.sqrt(s / hop);
  }
  const sorted = Array.from(e).sort((a, b) => a - b),
    floor = sorted[Math.floor(n * 0.2)] || 0,
    peak = sorted[n - 1] || 0;
  if (peak < 0.003) return [];
  const gate = Math.max(peak * 0.12, floor * 2, 0.002),
    used = new Uint8Array(n),
    events = [];
  const order = Array.from(e.keys()).sort((a, b) => e[b] - e[a]);
  for (const p of order) {
    if (events.length >= max || e[p] < Math.max(gate, peak * 0.2)) break;
    if (used[p]) continue;
    let a = p,
      b = p,
      quiet = 0;
    while (a > 0 && p - a < 120 && !used[a - 1]) {
      quiet = e[a - 1] < gate ? quiet + 1 : 0;
      if (quiet > 5) break;
      a--;
    }
    quiet = 0;
    while (b < n - 1 && b - p < 120 && !used[b + 1]) {
      quiet = e[b + 1] < gate ? quiet + 1 : 0;
      if (quiet > 5) break;
      b++;
    }
    for (let i = a; i <= b; i++) used[i] = 1;
    if (b - a >= 6) events.push({ start: a * 0.01, end: (b + 1) * 0.01, level: e[p] });
  }
  return events;
}

const roughPitch = (p, loud) =>
  median(p.f0.filter((f, i) => f > 0 && p.clarity[i] > 0.45 && p.rms[i] > loud * 0.35));

/**
 * Turn one event into a playable voice.
 * role "lead": it holds a pitch and can carry the tune. role "drum": it is a thump, woof or hiss.
 */
export function makeVoice(x32, x16, ev) {
  const a16 = Math.max(0, Math.floor(ev.start * 16000)),
    b16 = Math.min(x16.length, Math.ceil(ev.end * 16000) + 480);
  const p = trackPitch(x16.subarray(a16, b16)),
    hopS = PITCH_HOP / 16000;
  const loud = Math.max(...p.rms, 1e-6);
  const ok = Array.from(p.f0, (f, i) => f > 0 && p.clarity[i] > 0.72 && p.rms[i] > loud * 0.12);
  let best = [0, 0],
    s = -1,
    gap = 0;
  for (let i = 0; i <= ok.length; i++) {
    const jump = i > 0 && ok[i] && ok[i - 1] && Math.abs(Math.log2(p.f0[i] / p.f0[i - 1])) > 0.25;
    if (ok[i] && !jump) {
      if (s < 0) s = i;
      gap = 0;
      continue;
    }
    if (s >= 0 && (++gap > 1 || jump || i === ok.length)) {
      const e = i - gap + 1;
      if (e - s > best[1] - best[0]) best = [s, e];
      s = jump ? i : -1;
      gap = 0;
    }
  }
  const [i0, i1] = best,
    seconds = (i1 - i0) * hopS;
  const f = p.f0.subarray(i0, i1),
    clarity = i1 > i0 ? median(p.clarity.subarray(i0, i1)) : 0;
  const lead = seconds >= 0.16 && clarity >= 0.8;
  const t0 = a16 / 16000 + (lead ? i0 * hopS : 0),
    t1 = lead ? a16 / 16000 + i1 * hopS + 0.02 : ev.end;
  const from = Math.max(0, Math.floor(t0 * 32000)),
    pcm = Float32Array.from(x32.subarray(from, Math.min(x32.length, Math.ceil(t1 * 32000))));
  let peak = 1e-6;
  for (const v of pcm) peak = Math.max(peak, Math.abs(v));
  for (let i = 0; i < pcm.length; i++) pcm[i] *= 0.9 / peak;
  const voice = {
    role: lead ? 'lead' : 'drum',
    pcm,
    f0: Array.from(f),
    seconds: pcm.length / 32000,
    clarity,
    hz: lead ? median(f) : 0,
    rough: lead ? 0 : roughPitch(p, loud), // a bark has no steady pitch, only a rough one
    start: t0,
    end: t1,
  };
  if (lead) voice.marks = pitchMarks(voice);
  voice.score = lead
    ? clarity * Math.min(1, seconds / 0.45) * (0.6 + 0.4 * Math.min(1, ev.level / 0.1))
    : 0.2;
  return voice;
}

/** One mark per vibration, each nudged so that it lines up with the one before. */
export function pitchMarks(v) {
  const x = v.pcm,
    sr = 32000,
    hop = PITCH_HOP * 2,
    half0 = 320; // f0 frames describe a window 20 ms long
  const period = (pos) => {
    const i = Math.max(0, Math.min(v.f0.length - 1, (pos - half0) / hop)),
      a = Math.floor(i),
      b = Math.min(v.f0.length - 1, a + 1);
    return sr / (v.f0[a] + (v.f0[b] - v.f0[a]) * (i - a));
  };
  let pos = 0,
    peak = 0;
  const first = period(0);
  for (let i = Math.floor(first); i < Math.min(x.length, first * 2.2); i++)
    if (Math.abs(x[i]) > peak) {
      peak = Math.abs(x[i]);
      pos = i;
    }
  const marks = [{ pos, period: period(pos) }];
  for (;;) {
    const m = marks[marks.length - 1],
      P = period(m.pos),
      c = m.pos + P;
    if (c + P >= x.length) break;
    const w = Math.max(8, Math.round(P)),
      slack = Math.max(1, Math.round(P * 0.12));
    let best = -1e9,
      arg = 0;
    for (let d = -slack; d <= slack; d++) {
      let s = 0,
        e = 1e-9;
      const o = Math.round(c) + d,
        q = Math.round(m.pos);
      for (let i = -(w >> 1); i < w >> 1; i++) {
        const u = x[o + i] || 0;
        s += u * (x[q + i] || 0);
        e += u * u;
      }
      s = s / Math.sqrt(e) - Math.abs(d) * 1e-4;
      if (s > best) {
        best = s;
        arg = d;
      }
    }
    marks.push({ pos: Math.round(c) + arg, period: P });
  }
  return marks;
}

/**
 * Sing one note: overlap-add of pitch-synchronous grains, so pitch and length are set independently.
 * `natural` keeps that share of the animal's own rise and fall in the middle of the note, and all of it at the ends.
 * Flattened completely, a meow no longer sounds like a cat: training/test_tuning.py measures it.
 * `body` lets the size of the voice follow the note a little, as it does when an animal really calls higher.
 */
export function singNote(v, hz, seconds, { vibrato = 0, natural = 0.4, ends = 1, body = 0.5 } = {}) {
  const sr = 32000,
    M = v.marks,
    x = v.pcm;
  if (!M || M.length < 3) return new Float32Array(Math.round(seconds * sr));
  const L = M[M.length - 1].pos - M[0].pos,
    n = Math.round(Math.min(seconds, (L / sr) * 1.7 + 0.05) * sr), // stretched further than this, a meow turns into a buzz
    out = new Float32Array(n),
    win = new Float32Array(n),
    att = Math.min(0.06 * sr, L * 0.25, n * 0.3),
    rel = Math.min(0.09 * sr, L * 0.25, n * 0.3),
    size = Math.max(0.7, Math.min(1.45, (hz / v.hz) ** body));
  const warp = (t) =>
    t < att ? t : t > n - rel ? L - (n - t) : att + ((t - att) * (L - att - rel)) / (n - att - rel);
  const level = M.map((m) => {
    let s = 0;
    const h = Math.round(m.period);
    for (let i = -h; i < h; i++) s += (x[m.pos + i] || 0) ** 2;
    return Math.sqrt(s / (2 * h)) + 1e-4;
  });
  const top = Math.max(...level),
    mid = sr / v.hz;
  let t = 0,
    k = 0,
    bend = 0;
  while (t < n) {
    const want = M[0].pos + warp(t);
    while (k < M.length - 1 && Math.abs(M[k + 1].pos - want) <= Math.abs(M[k].pos - want)) k++;
    const m = M[k],
      edge = Math.max(0, 1 - Math.min(t, n - t) / (0.2 * n)),
      keep = natural + (ends - natural) * edge,
      own = Math.max(-2.5, Math.min(2.5, 12 * Math.log2(mid / m.period) * keep));
    bend += (own - bend) * 0.4;
    const depth = vibrato * Math.min(1, Math.max(0, (t / sr - 0.2) / 0.25));
    const T = sr / (hz * 2 ** ((bend + depth * Math.sin((2 * Math.PI * 5.4 * t) / sr)) / 12));
    const h = Math.min(m.period / size, T * 1.6),
      g = Math.min(2.5, (top / level[k]) ** 0.35);
    for (let i = Math.ceil(t - h); i <= t + h; i++) {
      if (i < 0 || i >= n) continue;
      const u = i - t,
        w = 0.5 + 0.5 * Math.cos((Math.PI * u) / h),
        q = m.pos + u * size,
        a = Math.floor(q),
        fr = q - a;
      out[i] += g * w * ((x[a] || 0) * (1 - fr) + (x[a + 1] || 0) * fr);
      win[i] += w;
    }
    t += T;
  }
  for (let i = 0; i < n; i++) {
    out[i] /= Math.max(0.6, win[i]);
    out[i] *= Math.min(1, i / (0.01 * sr)) * Math.min(1, (n - i) / (0.07 * sr)) ** 1.5;
  }
  return out;
}

function fft(re, im, inverse) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let b = n >> 1;
    for (; j & b; b >>= 1) j ^= b;
    j ^= b;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const h = len >> 1,
      w = ((inverse ? 2 : -2) * Math.PI) / len;
    for (let k = 0; k < h; k++) {
      const c = Math.cos(w * k),
        s = Math.sin(w * k);
      for (let i = k; i < n; i += len) {
        const a = re[i + h] * c - im[i + h] * s,
          b = re[i + h] * s + im[i + h] * c;
        re[i + h] = re[i] - a;
        im[i + h] = im[i] - b;
        re[i] += a;
        im[i] += b;
      }
    }
  }
}

/** Take out steady background hiss and hum, learned from the quietest tenth of the recording. */
export function quieten(x) {
  const N = 1024,
    hop = 256,
    F = Math.floor((x.length - N) / hop);
  if (F < 24) return x;
  const win = Float32Array.from({ length: N }, (_, i) =>
    Math.sqrt(0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N)),
  );
  const energy = new Float32Array(F);
  for (let f = 0; f < F; f++) for (let i = 0; i < N; i++) energy[f] += x[f * hop + i] ** 2;
  const live = Array.from(energy.keys()).filter((f) => energy[f] > 1e-9); // digital silence teaches nothing
  const quiet = live
    .sort((a, b) => energy[a] - energy[b])
    .slice(0, Math.max(4, Math.floor(live.length / 10)));
  const mean = quiet.reduce((a, f) => a + energy[f], 0) / quiet.length;
  if (mean > 0.03 * Math.max(...energy)) return x; // one long howl has no quiet part to learn from
  const re = new Float32Array(N),
    im = new Float32Array(N),
    noise = new Float32Array(N / 2 + 1);
  const load = (f) => {
    for (let i = 0; i < N; i++) re[i] = x[f * hop + i] * win[i];
    im.fill(0);
    fft(re, im, false);
  };
  for (const f of quiet) {
    load(f);
    for (let k = 0; k <= N / 2; k++) noise[k] += (re[k] ** 2 + im[k] ** 2) / quiet.length;
  }
  const out = new Float32Array(x.length),
    sum = new Float32Array(x.length),
    gain = new Float32Array(N / 2 + 1).fill(1);
  for (let f = 0; f < F; f++) {
    load(f);
    const want = gain.map((_, k) => Math.max(0.08, 1 - (2.5 * noise[k]) / (re[k] ** 2 + im[k] ** 2 + 1e-12)));
    for (let k = 0; k <= N / 2; k++) {
      const g = (want[Math.max(0, k - 1)] + want[k] + want[Math.min(N / 2, k + 1)]) / 3;
      gain[k] = g > gain[k] ? 0.7 * g + 0.3 * gain[k] : 0.4 * g + 0.6 * gain[k];
      re[k] *= gain[k];
      im[k] *= gain[k];
      if (k && k < N / 2) {
        re[N - k] = re[k];
        im[N - k] = -im[k];
      }
    }
    fft(re, im, true);
    for (let i = 0; i < N; i++) {
      out[f * hop + i] += (re[i] / N) * win[i];
      sum[f * hop + i] += win[i] ** 2;
    }
  }
  for (let i = 0; i < x.length; i++) out[i] = sum[i] > 0.3 ? out[i] / sum[i] : x[i] * 0.2;
  return out;
}

/** What a phone's "change playback speed" would do. Kept as the baseline for the tuning test. */
export function naiveNote(v, hz, seconds) {
  const r = hz / v.hz,
    n = Math.min(Math.round(seconds * 32000), Math.floor(v.pcm.length / r)),
    out = new Float32Array(Math.max(0, n));
  for (let i = 0; i < n; i++) {
    const q = i * r,
      a = Math.floor(q);
    out[i] = v.pcm[a] + ((v.pcm[a + 1] || 0) - v.pcm[a]) * (q - a);
  }
  return out;
}

/** Everything a recording can give: voices ranked best first. */
export function voicesFrom(x, sr) {
  const x32 = highpass(resample(x, sr, 32000), 32000),
    x16 = resample(x32, 32000, 16000),
    clean = quieten(x32);
  return findEvents(x16)
    .map((ev) => makeVoice(clean, x16, ev))
    .sort((a, b) => b.score - a.score);
}

/** The best voice, carrying up to four good takes from the same recording, so the singer isn't one clip on repeat. */
export function withTakes(voices) {
  const v = voices[0];
  if (!v) return null;
  const like = (t) =>
    t.role === v.role && t.score > v.score * 0.55 && (!v.hz || Math.abs(Math.log2(t.hz / v.hz)) < 0.6);
  return { ...v, takes: voices.filter(like).slice(0, 4) };
}
