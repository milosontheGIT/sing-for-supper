// Runs the heavy work in a background thread, or on the page if the browser refuses one.
import { within } from './load.js';
let worker,
  seq = 0;
const waiting = new Map();
function giveUp() {
  const all = [...waiting.values()];
  waiting.clear();
  worker?.terminate();
  worker = null;
  all.forEach((w) => w.retry());
}
try {
  worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  // A worker that never reports in would leave the page waiting for good.
  const silent = setTimeout(giveUp, 8000);
  worker.onmessage = (e) => {
    clearTimeout(silent);
    if (e.data.hello) return;
    const w = waiting.get(e.data.id);
    waiting.delete(e.data.id);
    if (w) e.data.err ? w.no(new Error(e.data.err)) : w.yes(e.data.ok);
  };
  worker.onerror = () => {
    clearTimeout(silent);
    giveUp();
  };
} catch {
  worker = null;
}
const here = async (msg) => (await within(20000, 'work.js', import('./work.js'))).handle(msg);
export function run(kind, data) {
  if (!worker) return here({ kind, ...data });
  return new Promise((yes, no) => {
    const id = ++seq;
    waiting.set(id, { yes, no, retry: () => here({ kind, ...data }).then(yes, no) });
    worker.postMessage({ id, kind, ...data });
  });
}
