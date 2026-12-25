// Listens to 0.96 s windows and says: cat, dog, person or something else.
// Log-mel features follow YAMNet's features.py; the network is YAMNet's body with our own trained last layer.
const N = 512,
  WIN = 400,
  HOP = 160,
  MELS = 64,
  FRAMES = 96;
const hann = Float32Array.from({ length: WIN }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / WIN));
const mel = (f) => 1127 * Math.log(1 + f / 700);
const bank = (() => {
  const lo = mel(125),
    hi = mel(7500),
    edge = (i) => lo + ((hi - lo) * i) / (MELS + 1),
    rows = [];
  for (let b = 0; b < MELS; b++) {
    const w = [];
    for (let k = 1; k <= N / 2; k++) {
      const m = mel((k * 16000) / N),
        v = Math.min(
          (m - edge(b)) / (edge(b + 1) - edge(b)),
          (edge(b + 2) - m) / (edge(b + 2) - edge(b + 1)),
        );
      if (v > 0) w.push([k, v]);
    }
    rows.push(w);
  }
  return rows;
})();

function fftMag(re) {
  const im = new Float64Array(N);
  for (let i = 1, j = 0; i < N; i++) {
    let bit = N >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) [re[i], re[j]] = [re[j], re[i]];
  }
  for (let len = 2; len <= N; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    for (let i = 0; i < N; i += len)
      for (let k = 0; k < len / 2; k++) {
        const c = Math.cos(ang * k),
          s = Math.sin(ang * k),
          a = i + k,
          b = a + len / 2;
        const xr = re[b] * c - im[b] * s,
          xi = re[b] * s + im[b] * c;
        re[b] = re[a] - xr;
        im[b] = im[a] - xi;
        re[a] += xr;
        im[a] += xi;
      }
  }
  const out = new Float64Array(N / 2 + 1);
  for (let i = 0; i <= N / 2; i++) out[i] = Math.hypot(re[i], im[i]);
  return out;
}

/** 96 x 64 log-mel patch that starts at sample `from` (16 kHz). Silence outside the recording. */
export function logMelPatch(x16, from) {
  const out = new Float32Array(FRAMES * MELS),
    buf = new Float64Array(N);
  for (let f = 0; f < FRAMES; f++) {
    buf.fill(0);
    for (let i = 0; i < WIN; i++) buf[i] = (x16[from + f * HOP + i] || 0) * hann[i];
    const mag = fftMag(buf);
    for (let b = 0; b < MELS; b++) {
      let s = 0;
      for (const [k, w] of bank[b]) s += w * mag[k];
      out[f * MELS + b] = Math.log(s + 0.001);
    }
  }
  return out;
}

/** Where to look for a sound event: centred on it, but never past the ends if the clip is long enough. */
export function patchStart(ev, length) {
  const mid = ((ev.start + ev.end) / 2) * 16000;
  return Math.round(Math.max(0, Math.min(length - 15600, mid - 7800)));
}

/** Class probabilities for each event of a recording. */
export function classify(net, x16, events) {
  return events.map((ev) =>
    Object.fromEntries(
      net.run(logMelPatch(x16, patchStart(ev, x16.length))).map((p, i) => [net.classes[i], p]),
    ),
  );
}
