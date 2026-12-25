import fs from 'fs';
import { difference } from '../public/js/fingerprint.js';
const [, , p, o] = process.argv;
const { fp, pairs } = JSON.parse(fs.readFileSync(p));
const F = fp.map((a) => Uint32Array.from(a));
fs.writeFileSync(o, JSON.stringify(pairs.map(([a, b]) => difference(F[a], F[b]))));
