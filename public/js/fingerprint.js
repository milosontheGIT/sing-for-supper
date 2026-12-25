// Has this exact recording been used before? A Philips-style audio fingerprint: one 32-bit word every 10 ms,
// each bit says whether energy rose or fell between neighbouring bands. It survives compression, noise and trimming,
// and it is only ~0.6 KB, so a ledger can keep millions. It cannot be turned back into sound.
const FRAME = 2048,
  HOP = 160,
  BANDS = 33;
const edges = Array.from(
  { length: BANDS + 1 },
  (_, i) => (300 * (6000 / 300) ** (i / BANDS) * FRAME) / 16000,
);
const win = Float64Array.from({ length: FRAME }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / FRAME));

function spectrum(x, o) {
  const N = FRAME,
    re = new Float64Array(N),
    im = new Float64Array(N);
  for (let i = 0; i < N; i++) re[i] = (x[o + i] || 0) * win[i];
  for (let i = 1, j = 0; i < N; i++) {
    let b = N >> 1;
    for (; j & b; b >>= 1) j ^= b;
    j ^= b;
    if (i < j) {
      const t = re[i];
      re[i] = re[j];
      re[j] = t;
    }
  }
  for (let len = 2; len <= N; len <<= 1) {
    const a = (-2 * Math.PI) / len,
      wr = Math.cos(a),
      wi = Math.sin(a),
      h = len >> 1;
    for (let i = 0; i < N; i += len)
      for (let k = 0, cr = 1, ci = 0; k < h; k++) {
        const p = i + k,
          q = p + h,
          xr = re[q] * cr - im[q] * ci,
          xi = re[q] * ci + im[q] * cr;
        re[q] = re[p] - xr;
        im[q] = im[p] - xi;
        re[p] += xr;
        im[p] += xi;
        const t = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = t;
      }
  }
  const e = new Float64Array(BANDS);
  for (let b = 0; b < BANDS; b++) {
    let s = 1e-12;
    const lo = edges[b],
      hi = Math.max(edges[b + 1], lo + 1);
    for (let k = Math.floor(lo); k < hi; k++) s += re[k] ** 2 + im[k] ** 2;
    e[b] = Math.log(s);
  }
  return e;
}

/** x at 16 kHz, start in seconds of the pet sound. Returns Uint32Array of about 150 words. */
export function fingerprint(x16, start) {
  const o = Math.max(0, Math.floor((start - 0.25) * 16000)),
    end = Math.min(x16.length, o + 1.6 * 16000),
    out = [];
  let prev = null;
  for (let p = o; p + FRAME / 2 < end; p += HOP) {
    const e = spectrum(x16, p);
    if (prev) {
      let w = 0;
      for (let b = 0; b < 32; b++) if (e[b] - e[b + 1] - (prev[b] - prev[b + 1]) > 0) w |= 1 << b;
      out.push(w >>> 0);
    }
    prev = e;
  }
  return Uint32Array.from(out);
}

const bits = (v) => {
  v -= (v >>> 1) & 0x55555555;
  v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
  return (((v + (v >>> 4)) & 0xf0f0f0f) * 0x1010101) >>> 24;
};

/** Share of bits that differ at the best alignment. Same recording: low. Two different sounds: about 0.5. */
export function difference(a, b) {
  const need = Math.min(40, Math.floor(Math.min(a.length, b.length) * 0.7));
  let best = 1;
  if (need < 12) return best;
  for (let s = -(a.length - need); s <= b.length - need; s++) {
    let d = 0,
      n = 0;
    for (let i = Math.max(0, -s); i < a.length && i + s < b.length; i++) {
      d += bits(a[i] ^ b[i + s]);
      n++;
    }
    if (n >= need && d / (32 * n) < best) best = d / (32 * n);
  }
  return best;
}
export const SAME_RECORDING = 0.36;
