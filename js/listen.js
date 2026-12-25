// One call from raw recording to verdict: which moment is the pet, and what part can it sing?
import { withTakes, highpass, resample, findEvents, makeVoice, quieten } from './voice.js';
import { classify } from './gate.js';

export function listen(net, x, sr) {
  const x32 = highpass(resample(x, sr, 32000), 32000),
    x16 = resample(x32, 32000, 16000),
    events = findEvents(x16);
  if (!events.length) return { verdict: 'silent', voices: [] };
  const clean = quieten(x32),
    probs = classify(net, x16, events);
  const voices = events.map((ev, i) => ({
    ...makeVoice(clean, x16, ev),
    probs: probs[i],
    pet: probs[i].cat + probs[i].dog,
    species: probs[i].dog > probs[i].cat ? 'dog' : 'cat',
  }));
  const rank = (v) => v.pet * (0.35 + v.score);
  voices.sort((a, b) => rank(b) - rank(a));
  const best = voices[0],
    top = voices.reduce((a, b) => (b.pet > a.pet ? b : a));
  if (top.pet >= net.accept) {
    const good = voices.filter((v) => v.pet >= net.accept);
    return {
      verdict: 'pet',
      voice: withTakes(good),
      voices: good,
      species: good[0].species,
      sure: good[0].pet,
    };
  }
  const human = Math.max(...probs.map((p) => p.human)),
    other = Math.max(...probs.map((p) => p.other));
  return {
    verdict: human > other ? 'human' : 'unsure',
    voice: withTakes(voices),
    voices,
    species: best.species,
    sure: top.pet,
  };
}
