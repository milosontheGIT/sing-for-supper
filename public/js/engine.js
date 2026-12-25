// Runs the heavy work in a background thread, or on the page if the browser refuses one.
let worker,
  seq = 0;
const waiting = new Map();
try {
  worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = (e) => {
    const w = waiting.get(e.data.id);
    waiting.delete(e.data.id);
    if (w) e.data.err ? w.no(new Error(e.data.err)) : w.yes(e.data.ok);
  };
  worker.onerror = () => {
    const all = [...waiting.values()];
    waiting.clear();
    worker = null;
    all.forEach((w) => w.retry());
  };
} catch {
  worker = null;
}
const here = async (msg) => (await import('./worker.js')).handle(msg);
export function run(kind, data) {
  if (!worker) return here({ kind, ...data });
  return new Promise((yes, no) => {
    const id = ++seq;
    waiting.set(id, { yes, no, retry: () => here({ kind, ...data }).then(yes, no) });
    worker.postMessage({ id, kind, ...data });
  });
}
