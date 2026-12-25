// Fetches files without ever waiting forever. Some browsers, extensions and networks swallow a request and never answer.
export const QUIET = 9000;

/** Rejects with a message that names what was being waited for. */
export function within(ms, what, job) {
  let timer;
  return Promise.race([
    job,
    new Promise((_, no) => (timer = setTimeout(() => no(new Error(`${what} did not answer`)), ms))),
  ]).finally(() => clearTimeout(timer));
}

async function once(url, options) {
  const stop = new AbortController(),
    name = new URL(url).pathname.split('/').pop();
  try {
    const r = await within(QUIET, name, fetch(url, { ...options, signal: stop.signal }));
    if (!r.ok) throw new Error(`${name} gave error ${r.status}`);
    // A slow download is fine as long as something keeps arriving.
    const reader = r.body.getReader(),
      parts = [];
    let size = 0;
    for (;;) {
      const { done, value } = await within(QUIET, name, reader.read());
      if (done) break;
      parts.push(value);
      size += value.length;
    }
    const all = new Uint8Array(size);
    let at = 0;
    for (const p of parts) {
      all.set(p, at);
      at += p.length;
    }
    return all.buffer;
  } catch (e) {
    stop.abort();
    throw e.message.startsWith(name) ? e : new Error(`${name} was blocked`);
  }
}
/** The bytes of a file. Tries twice, the second time past the browser's cache. */
export const bytes = (url) => once(url).catch(() => once(url, { cache: 'reload' }));
export const json = async (url) => JSON.parse(new TextDecoder().decode(await bytes(url)));
