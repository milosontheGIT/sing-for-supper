// Exports naive and tuned notes for independent pitch measurement in Python
import fs from 'fs';
import { singNote, naiveNote } from '../public/js/voice.js';
import { Net } from '../public/js/net.js';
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
  if (v.role === 'lead') {
    const base = Math.round(12 * Math.log2(v.hz / 440));
    r.notes = [];
    for (const s of [-4, 0, 5]) {
      const hz = 440 * 2 ** ((base + s) / 12);
      const id = f.split('/').pop().replace('.f32', '') + '_' + s;
      for (const [k, y] of [
        ['tuned', singNote(v, hz, 0.6)],
        ['naive', naiveNote(v, hz, 0.6)],
      ])
        fs.writeFileSync(`${out}/${id}_${k}.f32`, Buffer.from(y.buffer, y.byteOffset, y.byteLength));
      r.notes.push({ hz, id });
    }
  }
  R.push(r);
}
fs.writeFileSync(out + '/index.json', JSON.stringify(R));
