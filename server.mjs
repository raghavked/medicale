/* Serves the site: node server.mjs. PORT defaults to 5000. No dependencies. */
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';

const root = fileURLToPath(new URL('./site/', import.meta.url)), port = +process.env.PORT || 5000;
const TYPE = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8' };
const pack = { br: b => promisify(brotliCompress)(b, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }), gzip: promisify(gzip) };
const kept = new Map();   /* path -> {time, etag, plain, br, gzip}: every file is read and squeezed once */

async function file(path) {
  const { mtimeMs, size, ...s } = await stat(path);
  const old = kept.get(path);
  if (old && old.time === mtimeMs && old.size === size) return old;
  const plain = await readFile(path), one = { time: mtimeMs, size, plain, etag: `"${createHash('sha1').update(plain).digest('base64url').slice(0, 16)}"` };
  kept.set(path, one);
  return one;
}
createServer(async (req, res) => {
  const head = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin' };
  if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405, head).end();
  try {
    let name = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (name.endsWith(sep)) name += 'index.html';
    const path = join(root, name), type = TYPE[extname(path)];
    if (!path.startsWith(root) || !type || name.split(sep).some(p => p.startsWith('.'))) throw Object.assign(new Error('not here'), { code: 'ENOENT' });
    const f = await file(path), long = extname(path) === '.woff2';
    Object.assign(head, { 'Content-Type': type, ETag: f.etag, Vary: 'Accept-Encoding', 'Cache-Control': long ? 'public, max-age=31536000, immutable' : 'public, max-age=300, stale-while-revalidate=86400' });
    if (req.headers['if-none-match'] === f.etag) return res.writeHead(304, head).end();
    const how = /woff2|png/.test(type) || f.plain.length < 1000 ? null : ['br', 'gzip'].find(k => (req.headers['accept-encoding'] || '').includes(k));
    if (how) { f[how] = f[how] || pack[how](f.plain); head['Content-Encoding'] = how; }
    const body = how ? await f[how] : f.plain;
    res.writeHead(200, { ...head, 'Content-Length': body.length }).end(req.method === 'HEAD' ? undefined : body);
  } catch (e) {
    const gone = e.code === 'ENOENT' || e.code === 'EISDIR' || e instanceof URIError;
    if (!gone) console.error(e);
    res.writeHead(gone ? 404 : 500, { ...head, 'Content-Type': 'text/plain; charset=utf-8' }).end(gone ? 'Not found' : 'Something went wrong');
  }
}).listen(port, '0.0.0.0', () => console.log(`Medicale is on http://localhost:${port}`));
