/* A database of its own for the tests: a Postgres that lives in a new folder and is gone afterwards.
   It needs the Postgres programs on this machine (initdb and postgres). DATABASE_URL is never touched. */
import { execFileSync, spawn } from 'node:child_process';
import { chmodSync, chownSync, existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const homes = ['/usr/lib/postgresql', '/opt/homebrew/opt', '/usr/local/opt'].filter(existsSync).flatMap(d => readdirSync(d).filter(v => /^(\d+|postgresql.*)$/.test(v)).map(v => join(d, v, 'bin')));
const bin = [...(process.env.PATH || '').split(':'), ...homes].find(d => d && existsSync(join(d, 'initdb')) && existsSync(join(d, 'postgres')));
export const freePort = () => new Promise(ok => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });

export async function start() {
  if (!bin) throw new Error('These tests need Postgres on this machine: initdb and postgres were not found.');
  /* Postgres refuses to run as root. Then its own user does it. */
  const root = process.getuid && process.getuid() === 0, who = root ? { uid: +execFileSync('id', ['-u', 'postgres']), gid: +execFileSync('id', ['-g', 'postgres']) } : {};
  const dir = mkdtempSync(join(tmpdir(), 'medicale-pg-')), port = await freePort();
  if (root) chownSync(dir, who.uid, who.gid); chmodSync(dir, 0o700);
  execFileSync(join(bin, 'initdb'), ['-D', join(dir, 'data'), '-U', 'tester', '-A', 'trust', '-E', 'UTF8', '--no-sync', '--locale=C'], { ...who, cwd: dir, stdio: 'ignore' });
  let running = null;
  const up = () => new Promise((ok, no) => {
    running = spawn(join(bin, 'postgres'), ['-D', join(dir, 'data'), '-p', port, '-k', dir, '-c', 'listen_addresses=127.0.0.1', '-c', 'fsync=off'], { ...who, cwd: dir, stdio: ['ignore', 'ignore', 'pipe'] });
    let said = '';
    running.stderr.on('data', d => { said += d; if (/ready to accept connections/.test(said)) ok(); });
    running.on('exit', () => no(new Error(said)));
  });
  const down = () => new Promise(ok => { running.removeAllListeners('exit'); running.on('exit', ok); running.kill('SIGINT'); });
  await up();
  let n = 0;
  return {
    /* A new, empty database. */
    make() { const name = `t${++n}`; execFileSync(join(bin, 'createdb'), ['-h', '127.0.0.1', '-p', port, '-U', 'tester', name], { cwd: dir, stdio: 'ignore', ...who }); return `postgres://tester@127.0.0.1:${port}/${name}`; },
    async restart() { await down(); await up(); }, down, up,
    async stop() { await down(); rmSync(dir, { recursive: true, force: true }); },
  };
}
