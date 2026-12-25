import { Net } from './net.js';
import { listen } from './listen.js';
import { render } from './mix.js';
import { fingerprint } from './fingerprint.js';
import { highpass, resample, voicesFrom, withTakes } from './voice.js';
let net;
export async function handle({ kind, ...m }) {
  if (kind === 'listen') {
    net ||= Net.load(new URL('../model/', import.meta.url).href).catch((e) => {
      net = null;
      throw e;
    });
    const r = listen(await net, m.audio, m.rate);
    if (r.voice)
      r.fp = fingerprint(
        resample(highpass(resample(m.audio, m.rate, 32000), 32000), 32000, 16000),
        r.voice.start,
      );
    return r;
  }
  if (kind === 'voice') return withTakes(voicesFrom(m.audio, m.rate));
  if (kind === 'render') return render(m.song, m.a, m.b, m.band);
}
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope)
  self.onmessage = async (e) => {
    try {
      self.postMessage({ id: e.data.id, ok: await handle(e.data) });
    } catch (err) {
      self.postMessage({ id: e.data.id, err: String(err) });
    }
  };
