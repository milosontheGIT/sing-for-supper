// Background thread for work.js.
import { handle } from './work.js';
self.onmessage = async (e) => {
  try {
    self.postMessage({ id: e.data.id, ok: await handle(e.data) });
  } catch (err) {
    self.postMessage({ id: e.data.id, err: String(err) });
  }
};
self.postMessage({ hello: true });
