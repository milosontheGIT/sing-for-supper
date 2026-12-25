// Writes public/band/starts.json: when the first note sounds in each track, so the app can line up any browser's MP3 decoder.
import fs from 'fs';
import { firstNote } from '../../public/js/band.js';
const [, , wavs] = process.argv,
  out = {};
for (const f of fs.readdirSync(wavs).filter((f) => f.endsWith('.wav'))) {
  const b = fs.readFileSync(`${wavs}/${f}`),
    rate = b.readUInt32LE(24),
    data = b.indexOf('data') + 8,
    left = Float32Array.from(
      { length: (b.length - data) >> 2 },
      (_, i) => b.readInt16LE(data + 4 * i) / 32768,
    );
  out[f.slice(0, -4)] = +(firstNote(left, rate) / rate).toFixed(4);
}
fs.writeFileSync(new URL('../../public/band/starts.json', import.meta.url), JSON.stringify(out));
