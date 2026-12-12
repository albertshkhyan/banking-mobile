#!/usr/bin/env node
/**
 * Serves dist-pages/ the way GitHub Pages does: under PAGES_BASE (/banking-mobile), with
 * extensionless paths resolved to .html and 404.html for the rest.
 *
 *   npm run preview:pages   →   http://localhost:4173/banking-mobile/
 */
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist-pages');
const base = (process.env.PAGES_BASE ?? '/banking-mobile').replace(/\/$/, '');
const port = Number(process.env.PORT ?? 4173);
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.glb': 'model/gltf-binary',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
  '.map': 'application/json',
};

/** Streams a file; a rebuild can delete it mid-request, so a failed read ends the response. */
function send(res, file, status, type) {
  createReadStream(file)
    .on('open', () => res.writeHead(status, { 'Content-Type': type }))
    .on('error', () => {
      if (!res.headersSent) res.writeHead(503);
      res.end();
    })
    .pipe(res);
}

function resolve(urlPath) {
  const rel = normalize(decodeURIComponent(urlPath)).replace(/^(\.\.[/\\])+/, '');
  const file = join(root, rel);
  if (!file.startsWith(root)) return null;
  const candidates = [file, join(file, 'index.html'), `${file}.html`];
  return candidates.find((c) => existsSync(c) && statSync(c).isFile()) ?? null;
}

createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/' || url.pathname === base) {
    res.writeHead(302, { Location: `${base}/` });
    return res.end();
  }
  if (!url.pathname.startsWith(`${base}/`)) {
    res.writeHead(404);
    return res.end('Not under the site path');
  }
  const file = resolve(url.pathname.slice(base.length));
  if (!file) {
    return send(res, join(root, '404.html'), 404, types['.html']);
  }
  send(res, file, 200, types[extname(file)] ?? 'application/octet-stream');
}).listen(port, () => console.log(`Serving dist-pages at http://localhost:${port}${base}/`));
