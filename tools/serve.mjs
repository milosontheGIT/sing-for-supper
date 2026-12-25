// Tiny static server for local use: npm start, then open http://localhost:8080
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const root = fileURLToPath(new URL('../public/', import.meta.url)),
  port = process.env.PORT || 8080;
const type = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.wav': 'audio/wav',
  '.webmanifest': 'application/manifest+json',
};
http
  .createServer((q, r) => {
    const p = path.normalize(path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname)));
    const f = p.endsWith(path.sep) ? p + 'index.html' : p;
    if (!f.startsWith(root) || !fs.existsSync(f)) {
      r.writeHead(404);
      return r.end('Not found');
    }
    r.writeHead(200, { 'content-type': type[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(r);
  })
  .listen(port, () => console.log(`Sing for Supper: http://localhost:${port}`));
