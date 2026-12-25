// Public-domain tunes. Notes are scale degrees: "5," is below the tonic, "1'" above it. ":2" lasts two beats.
// `turns` says who sings each phrase: A = your pet, B = the shelter pet, both = together.
// `lead` is the band's introduction in beats, and `tail` the last chord ringing out, in seconds.
export const SONGS = [
  {
    id: 'birthday',
    title: 'Happy Birthday',
    when: 'Birthdays and gotcha days',
    bpm: 112,
    lead: 5,
    tail: 2.6,
    meter: 3,
    pickup: 1,
    chords: 'I:3 V:3 V:3 I:3 I:3 IV:3 I:2 V:1 I:3',
    phrases: [
      '5,:.75 5,:.25 6, 5, 1 7,:2',
      '5,:.75 5,:.25 6, 5, 2 1:2',
      '5,:.75 5,:.25 5 3 1 7, 6,',
      '4:.75 4:.25 3 1 2 1:3',
    ],
    turns: ['A', 'B', 'both', 'both'],
  },
  {
    id: 'twinkle',
    title: 'Twinkle Twinkle Little Star',
    when: 'Any day',
    bpm: 108,
    lead: 4,
    tail: 2.8,
    meter: 4,
    pickup: 0,
    chords: 'I:4 IV:2 I:2 IV:2 I:2 V:2 I:2 I:2 IV:2 I:2 V:2 I:2 IV:2 I:2 V:2 I:4 IV:2 I:2 IV:2 I:2 V:2 I:2',
    phrases: [
      '1 1 5 5 6 6 5:2',
      '4 4 3 3 2 2 1:2',
      '5 5 4 4 3 3 2:2',
      '5 5 4 4 3 3 2:2',
      '1 1 5 5 6 6 5:2',
      '4 4 3 3 2 2 1:2',
    ],
    turns: ['A', 'B', 'A', 'B', 'both', 'both'],
  },
  {
    id: 'jingle',
    title: 'Jingle Bells',
    when: 'December',
    bpm: 156,
    lead: 8,
    tail: 2.4,
    meter: 4,
    pickup: 0,
    chords: 'I:16 IV:4 I:4 II:4 V:4 I:16 IV:4 I:4 V:4 I:4',
    phrases: [
      '3 3 3:2 3 3 3:2 3 5 1:1.5 2:.5 3:4',
      '4 4 4:1.5 4:.5 4 3 3 3:.5 3:.5 3 2 2 3 2:2 5:2',
      '3 3 3:2 3 3 3:2 3 5 1:1.5 2:.5 3:4',
      '4 4 4:1.5 4:.5 4 3 3 3:.5 3:.5 5 5 4 2 1:4',
    ],
    turns: ['A', 'B', 'both', 'both'],
  },
  {
    id: 'jasmine',
    title: 'Mo Li Hua (Jasmine Flower)',
    when: 'Lunar New Year',
    bpm: 84,
    lead: 4,
    tail: 3,
    meter: 4,
    pickup: 0,
    chords: 'I:8 I:8 I:4 IV:2 I:2 I:4 I:4 V:4 I:4 V:4 V:2 IV:2 V:4 I:4',
    phrases: [
      "3 3:.5 5:.5 6:.5 1':.5 1':.5 6:.5 5 5:.5 6:.5 5:2",
      "3 3:.5 5:.5 6:.5 1':.5 1':.5 6:.5 5 5:.5 6:.5 5:2",
      '5 5 5 3:.5 5:.5 6 6 5:2',
      '3 2:.5 3:.5 5 3:.5 2:.5 1 1:.5 2:.5 1:2',
      "3:.5 2:.5 1:.5 3:.5 2:1.5 3:.5 5 6:.5 1':.5 5:2",
      '2 3:.5 5:.5 2:.5 3:.5 1:.5 6,:.5 5,:2 6, 1',
      '2:1.5 3:.5 1:.5 2:.5 1:.5 6,:.5 5,:4',
    ],
    turns: ['A', 'B', 'A', 'B', 'A', 'both', 'both'],
  },
  {
    id: 'joy',
    title: 'Ode to Joy',
    when: 'Adoption days',
    bpm: 120,
    lead: 8,
    tail: 2.6,
    meter: 4,
    pickup: 0,
    chords: 'I:4 V:4 I:4 V:4 I:4 V:4 I:4 V:2 I:2',
    phrases: ['3 3 4 5 5 4 3 2', '1 1 2 3 3:1.5 2:.5 2:2', '3 3 4 5 5 4 3 2', '1 1 2 3 2:1.5 1:.5 1:2'],
    turns: ['A', 'B', 'both', 'both'],
  },
  {
    id: 'lang',
    title: 'Auld Lang Syne',
    when: 'New Year',
    bpm: 92,
    lead: 3,
    tail: 3,
    meter: 4,
    pickup: 1,
    chords: 'I:4 V:4 I:4 IV:4 I:4 V:4 IV:2 V:2 I:4',
    phrases: [
      '5, 1:1.5 1:.5 1 3 2:1.5 1:.5 2 3',
      '1:1.5 1:.5 3 5 6:3',
      '6 5:1.5 3:.5 3 1 2:1.5 1:.5 2 3',
      '1:1.5 6,:.5 6, 5, 1:4',
    ],
    turns: ['A', 'B', 'both', 'both'],
  },
];
const SCALE = [0, 2, 4, 5, 7, 9, 11];
export function parseNote(tok) {
  const m = /^(\d)([,']*)(?::([\d.]+))?$/.exec(tok);
  if (!m) throw new Error('bad note ' + tok);
  let semi = SCALE[m[1] - 1];
  for (const c of m[2]) semi += c === ',' ? -12 : 12;
  return { semi, beats: m[3] ? +m[3] : 1 };
}
/** Flat list of melody notes with start beat, phrase number and singer. */
export function melody(song) {
  const out = [];
  let at = 0;
  song.phrases.forEach((p, i) => {
    for (const t of p.split(' ')) {
      const n = parseNote(t);
      out.push({ ...n, at, phrase: i, turn: song.turns[i] });
      at += n.beats;
    }
  });
  return { notes: out, beats: at };
}
export const parseChords = (song) => {
  let at = song.pickup;
  return song.chords.split(' ').map((c) => {
    const [name, b] = c.split(':');
    const o = { name, at, beats: +b };
    at += +b;
    return o;
  });
};
export const CHORDS = { I: [0, 4, 7], IV: [5, 9, 12], V: [7, 11, 14], II: [2, 6, 9] };

/** The band was recorded in three keys, four semitones apart, so no singer moves far. Semitones from C. */
export const KEYS = [-4, 0, 4];
