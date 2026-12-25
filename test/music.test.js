import test from 'node:test';
import assert from 'node:assert/strict';
import { meow } from './meow.js';
import fs from 'node:fs';
import { SONGS, KEYS, melody, parseChords } from '../public/js/songs.js';
import { render, chooseKey, RATE } from '../public/js/mix.js';
import { voicesFrom, trackPitch, resample, singNote } from '../public/js/voice.js';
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
    assert.ok(peak > 0.2 && peak <= 0.9, `${s.id} ${peak}`);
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
test('every song has its band recorded in every key', () => {
  const at = (f) => new URL('../public/band/' + f, import.meta.url),
    starts = JSON.parse(fs.readFileSync(at('starts.json')));
  for (const s of SONGS)
    for (const k of KEYS) {
      assert.ok(starts[`${s.id}_${k}`] >= 0, s.id);
      const seconds = fs.statSync(at(`${s.id}_${k}.mp3`)).size / (112000 / 8),
        want = (s.lead + melody(s).beats) * (60 / s.bpm) + s.tail;
      assert.ok(Math.abs(seconds - want) < 0.3, `${s.id}: ${seconds} s of band for ${want} s of song`);
    }
});
test('a sung meow keeps some of its own slide, and still centres on the note', () => {
  const v = voicesFrom(meow(600), 32000)[0],
    p = trackPitch(resample(singNote(v, 600, 0.6), 32000, 16000)),
    f = Array.from(p.f0).filter((h, i) => h > 0 && p.clarity[i] > 0.8),
    s = f.map((h) => 12 * Math.log2(h / 600)).sort((a, b) => a - b);
  assert.ok(s.at(-1) - s[0] > 0.5, 'too flat');
  assert.ok(Math.abs(s[s.length >> 1]) < 0.6, `centre is ${s[s.length >> 1]} semitones off`);
});
test('a howl that fills the whole recording is still heard', () => {
  const x = Float32Array.from(
    { length: 48000 },
    (_, i) =>
      0.4 * Math.sin((2 * Math.PI * 500 * i) / 32000) + 0.2 * Math.sin((2 * Math.PI * 1000 * i) / 32000),
  );
  assert.ok(voicesFrom(x, 32000).length > 0);
});
