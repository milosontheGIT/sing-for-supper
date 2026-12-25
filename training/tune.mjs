// Sings three notes with every pitched pet voice in three ways, for the pitch meter in test_tuning.py,
// and asks the model whether each sung note still sounds like the same animal.
import fs from 'fs';
import { singNote, naiveNote, resample } from '../public/js/voice.js';
import { Net } from '../public/js/net.js';
import { classify } from '../public/js/gate.js';
import { listen } from '../public/js/listen.js';
const M = new URL('../public/model/', import.meta.url),
  mb = fs.readFileSync(new URL('petgate.bin', M)),
  net = new Net(
    JSON.parse(fs.readFileSync(new URL('petgate.json', M))),
    mb.buffer.slice(mb.byteOffset, mb.byteOffset + mb.length),
  );
const [, , list, out] = process.argv;
const R = [];
for (const f of fs.readFileSync(list, 'utf8').trim().split('\n')) {
  const b = fs.readFileSync(f),
    dv = new DataView(b.buffer, b.byteOffset); // f32 raw 32k
  const x = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  const g = listen(net, x, 32000),
    v = g.voice;
  if (g.verdict !== 'pet') {
    R.push({ f, role: g.verdict });
    continue;
  }
  const r = {
    f,
    role: v.role,
    species: g.species,
    hz: v.hz,
    clarity: v.clarity,
    seconds: v.seconds,
    start: v.start,
    end: v.end,
  };
  r.own = v.probs[g.species]; // what the model says about the real recording
  if (v.role === 'lead') {
    const base = Math.round(12 * Math.log2(v.hz / 440));
    r.notes = [];
    for (const s of [-4, 0, 5]) {
      const hz = 440 * 2 ** ((base + s) / 12);
      const same = {};
      const id = f.split('/').pop().replace('.f32', '') + '_' + s;
      for (const [k, y] of [
        ['tuned', singNote(v, hz, 0.6)],
        ['flat', singNote(v, hz, 0.6, { natural: 0, ends: 0, body: 0 })],
        ['naive', naiveNote(v, hz, 0.6)],
      ]) {
        fs.writeFileSync(`${out}/${id}_${k}.f32`, Buffer.from(y.buffer, y.byteOffset, y.byteLength));
        const alone = new Float32Array(32000),
          peak = y.reduce((a, q) => Math.max(a, Math.abs(q)), 1e-6);
        for (let i = 0; i < y.length; i++) alone[i] = (0.5 * y[i]) / peak;
        const q = classify(net, resample(alone, 32000, 16000), [{ start: 0, end: 0.6, level: 0.2 }])[0];
        same[k] = +q[g.species].toFixed(4);
      }
      r.notes.push({ hz, id, same });
    }
  }
  R.push(r);
}
fs.writeFileSync(out + '/index.json', JSON.stringify(R));
