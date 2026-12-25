// Runs the small MobileNet in plain JavaScript.
// Convolution weights are int8 with one scale per output channel, so the whole model is a 3.2 MB download and needs no server.
export class Net {
  constructor(meta, buffer) {
    this.classes = meta.classes;
    this.accept = meta.accept;
    this.layers = meta.layers.map((l) => {
      const [out, inn, kh = 1, kw = 1] = l.shape,
        size = out * inn * kh * kw;
      if (l.t === 'fc')
        return {
          ...l,
          out,
          inn,
          W: new Float32Array(buffer, l.f, size),
          B: new Float32Array(buffer, l.b, out),
        };
      const q = new Int8Array(buffer, l.w, size),
        s = new Float32Array(buffer, l.s, out),
        w = new Float32Array(size),
        per = size / out;
      for (let o = 0; o < out; o++) for (let i = 0; i < per; i++) w[o * per + i] = q[o * per + i] * s[o];
      return { ...l, out, inn, kh, kw, W: w, B: new Float32Array(buffer, l.b, out) };
    });
  }
  static async load(base = 'model/') {
    const [meta, bin] = await Promise.all([
      fetch(base + 'petgate.json').then((r) => r.json()),
      fetch(base + 'petgate.bin').then((r) => r.arrayBuffer()),
    ]);
    return new Net(meta, bin);
  }
  /** patch: 96 x 64 log-mel. Returns class probabilities. Activations are stored height, width, channel. */
  run(patch) {
    let H = 96,
      W = 64,
      C = 1,
      x = patch;
    for (const l of this.layers) {
      if (l.t === 'fc') {
        const mean = new Float64Array(C);
        for (let i = 0; i < x.length; i++) mean[i % C] += x[i];
        const z = Array.from(l.B, (b, o) => {
          let s = b;
          for (let c = 0; c < C; c++) s += (l.W[o * C + c] * mean[c]) / (H * W);
          return s;
        });
        const top = Math.max(...z),
          e = z.map((v) => Math.exp(v - top)),
          sum = e.reduce((a, b) => a + b);
        return e.map((v) => v / sum);
      }
      const [sh, sw] = l.strides,
        [pt, pl, pb, pr] = l.pads,
        h = Math.floor((H + pt + pb - l.kh) / sh) + 1,
        w = Math.floor((W + pl + pr - l.kw) / sw) + 1;
      const y = new Float32Array(h * w * l.out),
        K = l.W,
        B = l.B;
      if (l.t === 'pw') {
        const O = l.out;
        for (let p = 0; p < H * W; p++) {
          const a = p * C,
            d = p * O;
          for (let o = 0; o < O; o++) {
            let s0 = B[o],
              s1 = 0,
              s2 = 0,
              s3 = 0;
            const k = o * C;
            let c = 0;
            for (; c + 3 < C; c += 4) {
              s0 += x[a + c] * K[k + c];
              s1 += x[a + c + 1] * K[k + c + 1];
              s2 += x[a + c + 2] * K[k + c + 2];
              s3 += x[a + c + 3] * K[k + c + 3];
            }
            for (; c < C; c++) s0 += x[a + c] * K[k + c];
            const v = s0 + s1 + s2 + s3;
            y[d + o] = v > 0 ? v : 0;
          }
        }
      } else {
        const depth = l.t === 'dw',
          kk = l.kh * l.kw;
        for (let i = 0; i < h; i++)
          for (let j = 0; j < w; j++)
            for (let o = 0; o < l.out; o++) {
              let s = B[o];
              for (let u = 0; u < l.kh; u++) {
                const r = i * sh + u - pt;
                if (r < 0 || r >= H) continue;
                for (let v = 0; v < l.kw; v++) {
                  const q = j * sw + v - pl;
                  if (q >= 0 && q < W) s += x[(r * W + q) * C + (depth ? o : 0)] * K[o * kk + u * l.kw + v];
                }
              }
              y[(i * w + j) * l.out + o] = s > 0 ? s : 0;
            }
      }
      x = y;
      H = h;
      W = w;
      C = l.out;
    }
  }
}
