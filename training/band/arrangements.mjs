import fs from 'fs';
import { SONGS, melody, parseChords, CHORDS, KEYS } from '../../public/js/songs.js';
const g = (solo, both) => ({ solo, both });
const D = {
  birthday: {
    style: 'waltz',
    guide: g(
      [['glock', 12, 0.34, 0.2]],
      [
        ['clar', 0, 0.3, 0.15],
        ['glock', 12, 0.3, 0.2],
      ],
    ),
    hookwith: 'clar',
    hook: [
      [0, 1, 0],
      [1, 1, 2],
      [2, 1, 0],
      [3, 1, 5],
      [4, 1, 4],
    ].map(([a, b, n]) => [a, b, n + 0]),
    h: '4:1 3:1 1:1 2:1',
  },
  twinkle: {
    style: 'lullaby',
    guide: g(
      [['glock', 12, 0.36, 0.2]],
      [
        ['clar', 0, 0.26, 0.15],
        ['glock', 12, 0.32, 0.2],
      ],
    ),
    hookwith: 'clar',
    h: '4 3 2 1',
  },
  jingle: {
    style: 'sleigh',
    swing: 0.1,
    guide: g(
      [['glock', 12, 0.32, 0.2]],
      [
        ['clar', 0, 0.3, 0.15],
        ['glock', 12, 0.32, 0.2],
      ],
    ),
    hookwith: 'clar',
    h: '5 5 4 2 1:3',
  },
  jasmine: {
    style: 'garden',
    guide: g(
      [['pizz', 0, 0.3, 0.2]],
      [
        ['flute', 0, 0.32, 0.15],
        ['harp', 0, 0.4, 0.2],
      ],
    ),
    hookwith: 'flute',
    h: '3 2 1:2',
  },
  joy: {
    style: 'parade',
    guide: g(
      [['pizz', 0, 0.36, 0.2]],
      [
        ['clar', 0, 0.3, 0.15],
        ['glock', 12, 0.3, 0.2],
      ],
    ),
    hookwith: 'pizz',
    h: '1 1 2 3 2:1.5 1:.5 1:2',
  },
  lang: {
    style: 'hymn',
    guide: g(
      [['clar', 0, 0.2, 0.2]],
      [
        ['violin', 0, 0.3, 0.2],
        ['clar', 0, 0.18, 0.1],
      ],
    ),
    hookwith: 'clar',
    h: '2 3 1:1',
  },
};
import { parseNote } from '../../public/js/songs.js';
fs.writeFileSync(
  new URL('band.json', import.meta.url),
  JSON.stringify(
    SONGS.map((s) => {
      const d = D[s.id],
        { notes, beats } = melody(s);
      let at = 0;
      const hook = d.h.split(' ').map((t) => {
        const n = parseNote(t);
        const r = [at, n.beats, n.semi];
        at += n.beats;
        return r;
      });
      const pad = s.id === 'birthday' ? 0 : 0;
      delete d.h;
      return {
        ...d,
        hook,
        id: s.id,
        bpm: s.bpm,
        meter: s.meter,
        pickup: s.pickup,
        lead: s.lead,
        tail: s.tail,
        keys: KEYS,
        beats,
        notes,
        chords: parseChords(s).map((c) => ({ ...c, tones: CHORDS[c.name] })),
        turn: [7, 11, 14],
      };
    }),
  ),
);
