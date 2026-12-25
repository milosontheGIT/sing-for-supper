// A synthetic meow with a known pitch
export function meow(f0 = 600, sec = 0.7, sr = 32000) {
  // a rising and falling harmonic tone with breath noise
  const n = Math.round(sr * (sec + 0.6)),
    x = new Float32Array(n);
  let ph = 0,
    s = 1;
  for (let i = 0; i < n; i++) {
    const t = i / sr - 0.3;
    s = (s * 16807) % 2147483647;
    const noise = (s / 1073741824 - 1) * 0.004;
    if (t < 0 || t > sec) {
      x[i] = noise * 0.2;
      continue;
    }
    const u = t / sec;
    ph += (2 * Math.PI * f0 * (0.85 + 0.35 * Math.sin(Math.PI * u))) / sr;
    x[i] =
      (0.4 *
        Math.min(1, u * 12, (1 - u) * 8) *
        (Math.sin(ph) + 0.6 * Math.sin(2 * ph) + 0.35 * Math.sin(3 * ph) + 0.2 * Math.sin(4 * ph))) /
        2 +
      noise;
  }
  return x;
}
