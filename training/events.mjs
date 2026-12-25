import fs from 'fs';
import { highpass, resample, findEvents } from '../public/js/voice.js';
import { logMelPatch, patchStart } from '../public/js/gate.js';
const [, , list, out] = process.argv;
const I = [],
  P = [];
for (const f of fs.readFileSync(list, 'utf8').trim().split('\n')) {
  const q = fs.readFileSync(f);
  const x = new Float32Array(q.buffer.slice(q.byteOffset, q.byteOffset + q.length));
  const y = resample(highpass(x, 32000), 32000, 16000),
    ev = findEvents(y);
  const id = +f.split('/').pop().slice(0, -4);
  ev.forEach((e, k) => {
    const m = logMelPatch(y, patchStart(e, y.length));
    P.push(Buffer.from(m.buffer));
    I.push([id, k, e.level, e.start, e.end]);
  });
}
fs.writeFileSync(out + '.f32', Buffer.concat(P));
fs.writeFileSync(out + '.json', JSON.stringify(I));
