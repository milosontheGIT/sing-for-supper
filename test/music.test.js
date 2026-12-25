import test from 'node:test';
import assert from 'node:assert/strict';
import { meow } from './meow.js';
import { SONGS, melody, parseChords } from '../public/js/songs.js';
import { render, chooseKey, RATE } from '../public/js/mix.js';
import { voicesFrom, trackPitch, resample } from '../public/js/voice.js';
test('melody and chords fill the same number of beats', () => {
  for (const s of SONGS) {
    const m = melody(s),
      c = parseChords(s),
      end = c.at(-1).at + c.at(-1).beats;
    assert.equal(m.beats, end, `${s.id}: melody ${m.beats}, chords ${end}`);
    assert.equal(s.phrases.length, s.turns.length);
  }
});
test('a meow becomes a lead voice with the right pitch', () => {
  const v = voicesFrom(meow(600), 32000)[0];
  assert.equal(v.role, 'lead');
  assert.ok(v.hz > 520 && v.hz < 760, v.hz);
});
test('every song renders without clipping or gaps, at several voice pitches', () => {
  const lo = voicesFrom(meow(300), 32000)[0],
    hi = voicesFrom(meow(900), 32000)[0];
  for (const s of SONGS) {
    const r = render(s, hi, lo);
    let peak = 0,
      bad = 0;
    for (const v of r.left) {
      if (!Number.isFinite(v)) bad++;
      peak = Math.max(peak, Math.abs(v));
    }
    assert.equal(bad, 0);
    assert.ok(peak > 0.2 && peak <= 0.86, `${s.id} ${peak}`);
    assert.ok(r.plan.taster > 3 && r.plan.taster < r.plan.seconds * 0.75);
  }
});
test('the key keeps both voices near home', () => {
  const a = voicesFrom(meow(620), 32000)[0],
    b = voicesFrom(meow(410), 32000)[0];
  for (const s of SONGS) assert.ok(chooseKey(s, a, b).cost < 16, s.id);
});
test('silence and noise do not crash', () => {
  assert.deepEqual(voicesFrom(new Float32Array(32000), 32000), []);
  const n = Float32Array.from({ length: 32000 }, (_, i) => Math.sin(i * i) * 0.3);
  for (const v of voicesFrom(n, 44100)) assert.ok(['lead', 'drum'].includes(v.role));
  assert.deepEqual(voicesFrom(new Float32Array(10), 48000), []);
});
test('resampling keeps a tone in tune', () => {
  const x = Float32Array.from({ length: 48000 }, (_, i) => Math.sin((2 * Math.PI * 440 * i) / 48000));
  const p = trackPitch(resample(x, 48000, 16000));
  const m = [...p.f0].sort((a, b) => a - b)[p.f0.length >> 1];
  assert.ok(Math.abs(m - 440) < 1.5, m);
});
