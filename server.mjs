/* Serves the site: npm start. PORT defaults to 5000.
   With a Postgres database in DATABASE_URL, as on Replit, there are accounts and a leaderboard (accounts.mjs). Without one,
   the site works the same and every record stays in the player's own browser. */
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';
import { accounts } from './accounts.mjs';

const root = fileURLToPath(new URL('./site/', import.meta.url)), port = +process.env.PORT || 5000;
const { DATABASE_URL, REPLIT_DEPLOYMENT, REPLIT_DEV_DOMAIN } = process.env, published = !!REPLIT_DEPLOYMENT, preview = !!REPLIT_DEV_DOMAIN && !published;
const db = DATABASE_URL ? accounts({ url: DATABASE_URL, published, preview }) : null;
/* Nothing on the page comes from anywhere else. Replit's editor shows it in a frame, so there it may be framed. */
const POLICY = `default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'self'${preview ? '' : "; frame-ancestors 'self'"}`;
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
/* Nobody may take longer than 25 seconds to send a request. Lines to the host's proxy stay open for longer than the proxy keeps them, so that it never uses one that is just being closed. */
createServer({ requestTimeout: 25000, connectionsCheckingInterval: 5000, keepAliveTimeout: 620000 }, async (req, res) => {
  const head = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin' };
  try {
    const at = new URL(req.url, 'http://x');
    if (db && at.pathname.startsWith('/api/')) return await db.handle(req, res, at);
    if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405, head).end();
    if (at.pathname === '/config.js') return res.writeHead(200, { ...head, 'Content-Type': TYPE['.js'], 'Cache-Control': 'no-cache' }).end(`window.MEDICALE = { accounts: ${!!db && db.on()} };\n`);
    let name = normalize(decodeURIComponent(at.pathname));
    if (name.endsWith(sep)) name += 'index.html';
    const path = join(root, name), type = TYPE[extname(path)];
    if (!path.startsWith(root) || !type || name.split(sep).some(p => p.startsWith('.'))) throw Object.assign(new Error('not here'), { code: 'ENOENT' });
    const f = await file(path), long = extname(path) === '.woff2';
    Object.assign(head, { 'Content-Type': type, ETag: f.etag, Vary: 'Accept-Encoding', 'Cache-Control': long ? 'public, max-age=31536000, immutable' : /html|css|javascript/.test(type) ? 'no-cache' : 'public, max-age=300, stale-while-revalidate=86400' });   /* a page never runs with the scripts of the version before */
    if (type === TYPE['.html']) head['Content-Security-Policy'] = POLICY;
    if (req.headers['if-none-match'] === f.etag) return res.writeHead(304, head).end();
    const how = /woff2|png/.test(type) || f.plain.length < 1000 ? null : ['br', 'gzip'].find(k => (req.headers['accept-encoding'] || '').includes(k));
    if (how) { f[how] = f[how] || pack[how](f.plain); head['Content-Encoding'] = how; }
    const body = how ? await f[how] : f.plain;
    res.writeHead(200, { ...head, 'Content-Length': body.length }).end(req.method === 'HEAD' ? undefined : body);
  } catch (e) {
    const gone = ['ENOENT', 'EISDIR', 'ENOTDIR', 'ENAMETOOLONG', 'ERR_INVALID_ARG_VALUE', 'ERR_INVALID_URL'].includes(e.code) || e instanceof URIError;
    if (!gone) console.error(e);
    res.writeHead(gone ? 404 : 500, { ...head, 'Content-Type': 'text/plain; charset=utf-8' }).end(gone ? 'Not found' : 'Something went wrong');
  }
}).listen(port, '0.0.0.0', () => {
  console.log(`Medicale is on http://localhost:${port}`);
  if (!db) console.log('There is no DATABASE_URL, so there are no accounts: records stay in each browser');
  else if (!published) db.open().then(() => console.log('Accounts are on'), () => {});
});
