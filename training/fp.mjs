import fs from 'fs';
import { highpass, resample, findEvents } from '../public/js/voice.js';
import { fingerprint } from '../public/js/fingerprint.js';
const [, , list, out] = process.argv,
  R = [];
for (const f of fs.readFileSync(list, 'utf8').trim().split('\n')) {
  const q = fs.readFileSync(f);
  const x = new Float32Array(q.buffer.slice(q.byteOffset, q.byteOffset + q.length));
  const y = resample(highpass(x, 32000), 32000, 16000),
    ev = findEvents(y);
  if (ev.length) R.push([f, [...fingerprint(y, ev[0].start)]]);
}
fs.writeFileSync(out, JSON.stringify(R));
