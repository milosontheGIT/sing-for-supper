import fs from 'fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { admit, emptyChoir } from '../public/js/choir.js';
import { split, parseAmount, daysText } from '../public/js/money.js';
import { encodeCard, decodeCard, packAudio, unpackAudio } from '../public/js/share.js';
import { voicesFrom, findEvents, resample } from '../public/js/voice.js';
import { fingerprint, difference } from '../public/js/fingerprint.js';
import { meow } from './meow.js';
const fp = (f) => fingerprint(resample(meow(f, 0.8), 32000, 16000), 0.3),
  base = { verdict: 'pet', device: 'd1', day: '2027-01-01', name: 'Biscuit' };
const word = (n) => {
  let s = (n * 2654435761) | 1;
  return Uint32Array.from({ length: 120 }, () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return s >>> 0;
  });
};
test('a new pet voice earns the sponsor coin once', () => {
  const a = admit(emptyChoir(), { ...base, fp: fp(600) });
  assert.ok(a.ok);
  assert.equal(a.pays, 2);
  const b = admit(a.choir, { ...base, fp: fp(600) });
  assert.equal(b.reason, 'repeat');
  assert.equal(b.choir.paid, 2);
});
test('people, silence and unsure sounds earn nothing', () => {
  for (const v of ['human', 'silent', 'unsure'])
    assert.equal(admit(emptyChoir(), { ...base, verdict: v, fp: fp(600) }).ok, false);
});
test('device limit and sponsor cap hold', () => {
  let c = emptyChoir();
  for (let i = 0; i < 3; i++) c = admit(c, { ...base, fp: word(i + 1) }).choir;
  assert.equal(admit(c, { ...base, fp: word(9) }).reason, 'limit');
  assert.equal(admit(c, { ...base, day: '2027-01-02', fp: word(9) }).ok, true);
  c = { voices: [], paid: 999 };
  const last = admit(c, { ...base, fp: word(4) });
  assert.equal(last.pays, 1);
  assert.equal(admit(last.choir, { ...base, device: 'd2', fp: word(5) }).pays, 0);
});
test('fees and amounts', () => {
  assert.deepEqual(split(5, 'card'), { amount: 5, fee: 1.15, arrives: 3.85 });
  assert.deepEqual(split(5, 'wallet'), { amount: 5, fee: 0.15, arrives: 4.85 });
  assert.equal(parseAmount('RM 12.50'), 12.5);
  for (const bad of ['', 'abc', '-5', '0', '1e9', '1.99']) assert.equal(parseAmount(bad), null);
  assert.equal(daysText(15, 'cat'), '5 days');
  assert.equal(daysText(15, 'dog'), '3 days');
  assert.equal(daysText(2, 'dog'), 'part of a day');
});
test('a share link carries a singable voice', () => {
  const v = voicesFrom(meow(600), 32000)[0],
    h = encodeCard({
      name: 'Bìscuit & co',
      species: 'cat',
      partner: 'kopi',
      song: 'joy',
      full: true,
      voice: v,
      photo: new Uint8Array(1500),
      mouth: [0.5, 0.7, 0.2],
    });
  assert.ok(h.length < 9000, h.length);
  const d = decodeCard('#' + h);
  assert.equal(d.name, 'Bìscuit & co');
  assert.equal(d.photo.length, 1500);
  const w = voicesFrom(d.audio, d.rate)[0];
  assert.equal(w.role, 'lead');
  assert.ok(Math.abs(1200 * Math.log2(w.hz / v.hz)) < 60, `${w.hz} ${v.hz}`);
  for (const bad of ['', '#c=1', '#' + h.slice(0, 60), '#c=1&a=%%%&m=1_1_1'])
    assert.equal(decodeCard(bad), null);
});
const wav = (n) => {
  const b = fs.readFileSync(new URL(`../public/samples/${n}.bin`, import.meta.url)),
    v = new Int16Array(b.buffer.slice(b.byteOffset + 44, b.byteOffset + b.length));
  return resample(
    Float32Array.from(v, (q) => q / 32768),
    32000,
    16000,
  );
};
test('fingerprints match copies of a real recording, not other pets', () => {
  const a = wav('kopi'),
    at = findEvents(a)[0].start,
    f = fingerprint(a, at),
    copy = a.map((v, i) => v * 0.4 + Math.sin(i * i) * 0.002).slice(900);
  assert.ok(difference(f, fingerprint(copy, findEvents(copy)[0].start)) < 0.36);
  for (const o of ['teh', 'roti', 'satay', 'biscuit']) {
    const x = wav(o);
    assert.ok(difference(f, fingerprint(x, findEvents(x)[0].start)) > 0.36, o);
  }
});
