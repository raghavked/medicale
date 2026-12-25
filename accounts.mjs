/* Accounts, the leaderboard and the answer counts, kept in Postgres. server.mjs hands every request under /api/ to this file.

     GET  me?rev=            who is signed in, with their record if it is newer than rev
     GET  board?period=      a leaderboard: of a day (d-2026-12-24), of a week (w- and its Monday) or of all time (all), and with a
                             unit at its end (d-2026-12-24-cardio.valve) of the puzzles of that unit
     GET  counts?of=a,b      how often players gave each answer to these Grand Rounds questions
     POST join, enter, recover, leave, save, rename, password, code, remove, vote, report      JSON in, JSON out
     and the group rounds, which are in rooms.mjs

   A player signs in with a name and a password. The site has no way to send mail, so nobody is asked for an address, and a
   recovery code, shown once, stands in for the usual "forgot my password" mail. */
import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import { rooms } from './rooms.mjs';
const need = createRequire(import.meta.url), Core = need('./site/js/core.js'), Deal = need('./site/js/deal.js');
/* The organ systems (cardio) and their units (cardio.valve). */
const UNITS = new Set(need('./site/bank/index.json').systems.flatMap(s => [s.key, ...s.units.map(([k]) => `${s.key}.${k}`)]));

const STAY = 180, TOP = 50, LONGEST = 1.5e6, MOST = 60000, TABLES = ['players', 'sessions', 'scores', 'votes', 'reports', 'tries', 'about'], NEWER = ['rooms', 'seats'];
const fail = (status, code) => Object.assign(new Error(code), { status, code });
const sha = s => createHash('sha256').update(s).digest('base64url');

/* ---------- names, passwords, recovery codes ---------- */

/* Letters of any script, digits, spaces and . _ ' - are allowed. Slips that are easy to mend are mended. Signs nobody can see are not
   allowed, nor a Greek or Cyrillic letter among Latin ones: both would make a second name that looks just like somebody else's. */
function nameOf(raw) {
  const s = (typeof raw === 'string' ? raw.slice(0, 200) : '').normalize('NFC').replace(/[\u2018\u2019\u02B9-\u02BD\u00B4`]/g, '\'').replace(/[\u2010-\u2015\u2212]/g, '-').replace(/\s+/g, ' ').trim();
  const mixed = /\p{Script=Latin}/u.test(s) && /[\p{Script=Greek}\p{Script=Cyrillic}]/u.test(s);
  if (s.length > 24 || mixed || !/^(\p{L}\p{M}{0,3}|[\p{Nd} ._'-])+$/u.test(s) || /\p{DI}/u.test(s) || [...handleOf(s)].length < 2) throw fail(400, 'bad-name');
  return s;
}
/* Two names with the same handle are the same name. */
const handleOf = name => (typeof name === 'string' ? name : '').slice(0, 100).normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{M}\p{Nd}]|[\u02B0-\u036F]/gu, '');

const COMMON = new Set('password password1 password12 password123 passw0rd 12345678 123456789 1234567890 87654321 11111111 00000000 12341234 qwertyui qwertyuiop qwerty12 qwerty123 1q2w3e4r iloveyou abcdefgh abcd1234 abc12345 baseball football sunshine princess superman letmein1 welcome1 admin123 trustno1 medicale medicine'.split(' '));
function passwordOf(raw, name) {
  if (typeof raw !== 'string' || raw.length > 200) throw fail(400, 'bad-password');
  if (raw.length < 8 || new Set(raw).size < 3 || COMMON.has(raw.toLowerCase()) || handleOf(raw) === handleOf(name)) throw fail(400, 'weak-password');
  return raw;
}
/* One hash takes 32 MB and a good part of a second, on purpose. Never more than two at a time. */
const derive = promisify(scrypt), COST = { N: 32768, r: 8, p: 3, maxmem: 48 << 20 }, line = [];
let busy = 0;
async function derived(password, salt) {
  if (busy > 1) { if (line.length > 100) throw fail(503, 'unavailable'); await new Promise(ok => line.push(ok)); }
  busy++;
  try { return await derive(password.normalize('NFKC'), salt, 32, COST); } finally { busy--; if (line.length) line.shift()(); }
}
async function hashed(password) { const salt = randomBytes(16); return `${salt.toString('base64url')}.${(await derived(password, salt)).toString('base64url')}`; }
async function matches(password, kept) {
  if (typeof password !== 'string' || password.length > 200) return false;
  const [salt, hash] = kept.split('.').map(x => Buffer.from(x, 'base64url'));
  return timingSafeEqual(await derived(password, salt), hash);
}
const SIGNS = 'ABCDEFGHJKMNPQRSTVWXYZ23456789';   /* none that can be mistaken for another */
const newCode = () => Array.from({ length: 16 }, (_, i) => (i && i % 4 === 0 ? '-' : '') + SIGNS[randomInt(SIGNS.length)]).join('');
const codeHash = raw => sha('code ' + String(raw || '').slice(0, 100).toUpperCase().replace(/[^A-Z0-9]/g, ''));

/* ---------- a player's record ---------- */

/* A fresh copy that holds nothing but what the page writes. What a browser sends may be anything, and its clock may be wrong: what
   seems to come from the future happened now, and a setting made then gives way to every other. */
const GAMES = new Set(Core.GAMES.map(g => g.key)), LISTS = new Set([...GAMES, 'calls']), pairs = x => x && typeof x === 'object' && !Array.isArray(x) ? Object.entries(x) : [];
const between = (x, lo, hi) => typeof x === 'number' && x >= lo && x <= hi, whole = (x, hi) => Number.isInteger(x) && Math.abs(x) <= hi, isId = s => /^[a-z0-9]{4,12}$/.test(s);
const isDay = s => /^20\d\d-\d\d-\d\d$/.test(s) && !isNaN(Date.parse(s)), isSet = s => isDay(s.slice(0, 10)) && s[10] === '-' && UNITS.has(s.slice(11));
const isPeriod = s => { const [, day, unit] = /^(?:all|[dw]-([\d-]{10}))(?:-([a-z\d.]+))?$/.exec(s) || [0, 'no day']; return (!day || isDay(day)) && (!unit || UNITS.has(unit)); };
function clean(r) {
  if (!r || r.v !== 2) throw fail(400, 'bad-record');
  if (size(r) > MOST) throw fail(413, 'too-big');
  const out = Core.emptyState(), now = Core.tickOf(Date.now()), when = t => Math.abs(t) > now + 2880 ? Math.sign(t) * now : t, sane = t => whole(t, 2 ** 31);
  for (const [book, fits] of [['days', isDay], ['units', isSet]]) for (const [set, games] of pairs(r[book])) if (fits(set)) for (const [g, x] of pairs(games)) if (GAMES.has(g) && x && between(x.s, 0, 100) && between(x.at, 1, 1e14)) {
    const one = (out[book][set] || (out[book][set] = {}))[g] = { s: Math.round(x.s), at: x.at };
    if (x.d !== undefined && JSON.stringify(x.d).length < 4000) one.d = x.d;
    if (/^[a-z0-9]{1,8}$/.test(x.k)) one.k = x.k;
  }
  for (const [g, ids] of pairs(r.seen)) if (LISTS.has(g)) for (const [id, t] of pairs(ids)) if (isId(id) && sane(t)) (out.seen[g] || (out.seen[g] = {}))[id] = when(t);
  for (const [id, t] of pairs(r.topic)) if (isId(id) && Array.isArray(t) && t.length === 3 && t.every(sane)) out.topic[id] = [t[0], t[1], when(t[2])];
  const tally = x => Object.fromEntries(pairs(x).filter(([k, v]) => /^[a-z]{2,12}$/.test(k) && Array.isArray(v) && between(v[0], 0, 1e7) && between(v[1], 0, 1e7)).slice(0, 60).map(([k, v]) => [k, [v[0], v[1]]]));
  for (const [dev, s] of pairs(r.stat).slice(0, 300)) if (/^[a-z0-9]{1,12}$/.test(dev) && s && between(s.n, 0, 1e7) && between(s.pts, 0, 100 * s.n)) out.stat[dev] = { pts: s.pts, n: s.n, sys: tally(s.sys), d: tally(s.d) };
  for (const [k, p] of pairs(r.prefs).slice(0, 40)) if (/^[a-z.]{1,20}$/.test(k) && Array.isArray(p) && p.length === 2 && between(p[0], 1, 1e14) && JSON.stringify(p).length < 4000) out.prefs[k] = [p[0] > Date.now() + 1728e5 ? 1 : p[0], p[1]];
  return out;
}
/* How many questions a record remembers. */
const size = r => pairs(r.topic).length + pairs(r.seen).reduce((a, [, x]) => a + pairs(x).length, 0);
const face = look => Object.fromEntries(['skin', 'hair', 'style', 'glasses', 'beard'].map(k => [k, (look || {})[k]]).filter(([, v]) => typeof v === 'boolean' || (Number.isInteger(v) && v >= 0 && v < 100)));
/* The rows a record earns. sets: what has come in, days (2026-12-24) and units of a day (2026-12-24-cardio.valve). Days that are over keep
   the row they had: only what came in for the last week can still change one. Days to come do not count yet, and nobody earns more than
   100,000 points a day. */
function rowsOf(record, sets) {
  const now = new Date().toISOString().slice(0, 10), last = Core.addDays(now, 1), first = Core.addDays(now, -8), most = Math.min(1e5 * Math.max(1, Core.dayNumber(last)), 2e9);
  return Core.scores(record, sets.filter(set => set.slice(0, 10) >= first && set.slice(0, 10) <= last), last).map(([period, points, games]) => [period, Math.min(Math.round(points), most), games]);
}

/* ---------- the server's side ---------- */

/* url: the database. published: on Replit's live server, where only publishing may make tables. preview: shown inside Replit's editor. */
export function accounts({ url, published = false, preview = false, log = console }) {
  let pool = null, opening = null, broken = null;

  /* A line to the database dies when the site or the database has slept. That is no reason to fail: the second try gets a new one. */
  const cut = e => !e.status && (/^(57P0\d|08\w{3}|ECONN\w+|EPIPE|ETIMEDOUT)$/.test(e.code) || /terminated|timeout|closed/i.test(e.message));
  const twice = async f => { try { return await f(); } catch (e) { if (!cut(e)) throw e; return f(); } };
  async function connect() {
    const { default: pg } = await import('pg'), made = new pg.Pool({ connectionString: url, max: 5, idleTimeoutMillis: 20000, connectionTimeoutMillis: 8000, query_timeout: 8000 });
    made.on('error', () => {}); made.on('connect', c => c.on('error', () => {}));
    try {
      const { rows } = await twice(() => made.query('select table_name as name from information_schema.tables where table_schema = \'public\''));
      const without = list => list.some(t => !rows.some(r => r.name === t));
      if (published && !without(TABLES)) { if (without(NEWER)) log.error('Group rounds are off: the live database has not got their tables yet. Press Run once in the Replit workspace, then publish again'); }
      else if (without([...TABLES, ...NEWER])) {
        if (published) throw Object.assign(new Error('the live database has no tables yet. Press Run once in the Replit workspace, then publish again'), { lasting: true });
        await made.query(readFileSync(new URL('./tables.sql', import.meta.url), 'utf8'));
        log.log('Accounts: made the tables');
      }
      await made.query('delete from sessions where until < now()');
    } catch (e) { made.end().catch(() => {}); throw e; }
    return made;
  }
  /* The first request that needs the database opens it, so that visitors without an account never wake it up. After a failure there is one new attempt every ten seconds. */
  function ready() {
    if (broken && Date.now() - broken.at > 10000) { opening = null; broken.at = Date.now(); }
    return opening = opening || connect().then(made => { pool = made; broken = null; }, e => {
      const alone = e.code === 'ERR_MODULE_NOT_FOUND';
      broken = { at: Date.now(), lasting: alone || !!e.lasting };
      log.error(`Accounts are off: ${alone ? 'the database client is missing. Run npm install' : e.message || e.code}`);
      throw fail(503, 'unavailable');
    });
  }
  const ask = async (text, values) => { await ready(); return (await twice(() => pool.query(text, values))).rows; };
  /* All of it happens, or none. */
  async function together(f) {
    await ready();
    return twice(async () => {
      const c = await pool.connect();
      let bad;
      try { await c.query('begin'); const x = await f(async (text, values) => (await c.query(text, values)).rows); await c.query('commit'); return x; }
      catch (e) { bad = cut(e) && e; if (!bad) await c.query('rollback').catch(x => { bad = x; }); throw e; }
      finally { c.release(bad); }
    });
  }

  /* Asked once, then told from memory for a while. */
  const kept = new Map(), recent = (key, ms) => { const had = kept.get(key); return had && Date.now() - had.at < ms ? had.answer : null; };
  function keep(key, answer) {
    if (kept.size > 5000) kept.clear();
    kept.set(key, { at: Date.now(), answer });
    answer.catch(() => { if (kept.has(key) && kept.get(key).answer === answer) kept.delete(key); });
    return answer;
  }

  /* ---------- who is asking ---------- */

  const tokenOf = req => (/(?:^|;\s*)medicale=([\w-]{43})(?:;|$)/.exec(req.headers.cookie || '') || [])[1];
  const secure = req => (req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';
  /* Replit's editor shows the site in a frame, where browsers only accept a cookie that says it is meant for that. */
  const cookie = (req, token, days) => `medicale=${token}; Path=/; HttpOnly; Max-Age=${days * 86400}; ${secure(req) ? preview ? 'Secure; SameSite=None; Partitioned' : 'Secure; SameSite=Lax' : 'SameSite=Lax'}`;
  async function player(req) {
    const token = tokenOf(req), [p] = token ? await ask('select p.id, p.name, p.handle, p.password, p.rev, extract(epoch from s.until - now())::int as secs from sessions s join players p on p.id = s.player where s.token = $1 and s.until > now()', [sha(token)]) : [];
    if (!p) throw fail(401, 'signed-out');
    /* A tab that was left open may still show the player who was here before. */
    if ((req.headers['x-player'] || p.id) !== p.id) throw fail(409, 'other-player');
    return p;
  }
  async function welcome(req, res, id, more) {
    const token = randomBytes(32).toString('base64url');
    await ask('insert into sessions (token, player, until) values ($1, $2, now() + make_interval(days => $3))', [sha(token), id, STAY]);
    res.setHeader('Set-Cookie', cookie(req, token, STAY));
    const [p] = await ask('select id, name, rev, record from players where id = $1', [id]);
    return full(p, more);
  }
  /* The record goes out as it is stored: no need to read half a megabyte only to write it again. */
  const full = (p, more) => ({ raw: `${JSON.stringify({ id: p.id, name: p.name, rev: p.rev, ...more }).slice(0, -1)},"record":${p.record}}` });

  /* Where a request comes from. The host's proxies write that at the end of x-forwarded-for, and a visitor can only put something in
     front of it. How many entries are the host's own shows in the shortest list that has come in for this site name. Of an IPv6
     address the first half counts: the rest is free to choose. */
  const hops = new Map();
  function address(req) {
    const list = (req.headers['x-forwarded-for'] || '').split(',').map(x => x.trim()).filter(Boolean), site = req.headers.host || '';
    if (!list.length) return req.socket.remoteAddress || '';
    if (hops.size > 200) hops.clear();
    hops.set(site, Math.min(list.length, hops.get(site) || 99));
    const at = list[Math.max(0, list.length - hops.get(site))], [head, tail] = at.split('::');
    if (!at.includes(':') || at.includes('.')) return at;
    const parts = head.split(':').filter(Boolean), end = (tail || '').split(':').filter(Boolean);
    return [...parts, ...tail === undefined ? [] : Array(Math.max(0, 8 - parts.length - end.length)).fill('0'), ...end].slice(0, 4).join(':');
  }
  const from = req => sha('from ' + address(req)).slice(0, 24);

  /* Every try is counted before it is looked at, and taken back if it was right. Too many in a quarter of an hour, and the next ones are
     turned away. limits: [who, how many], the widest net last. The first one that is full ends it, so that a try that was turned
     away does not count for the others. */
  async function limited(limits, f) {
    await ask('delete from tries where until < now()');
    for (const [who, most] of limits) if ((await ask('insert into tries (who, n, until) values ($1, 1, now() + interval \'15 minutes\') on conflict (who) do update set n = tries.n + 1 returning n', [who]))[0].n > most) throw fail(429, 'too-many');
    return f(() => ask('update tries set n = greatest(0, n - 1) where who = any($1)', [limits.map(l => l[0])]));
  }
  /* A stranger may try ten times for one name, a hundred times for all names together, and all strangers together sixty times for one
     name. Who is signed in already is never held up by what strangers do. */
  const guesses = (req, handle, known) => [[from(req), 100], [`${sha(handle).slice(0, 24)} ${from(req)}`, 10], ...known ? [] : [[sha(handle).slice(0, 24), 60]]];
  const again = (req, p, password) => limited(guesses(req, p.handle, true), async right => { if (!await matches(password, p.password)) throw fail(403, 'wrong-password'); await right(); });

  /* One player's saves wait for each other, and there is an end to them: each one reads and writes the whole record. */
  const turns = new Map();
  function inTurn(id, f) {
    let t = turns.get(id);
    if (!t || Date.now() - t.from > 9e5) { if (turns.size > 5000) turns.clear(); turns.set(id, t = { from: Date.now(), n: 0, waiting: 0, last: null }); }
    if (t.waiting > 30 || ++t.n > 120) throw fail(429, 'too-many');
    t.waiting++;
    return t.last = Promise.resolve(t.last).catch(() => {}).then(f).finally(() => { t.waiting--; });
  }
  const taken = e => { throw e.code === '23505' ? fail(409, 'name-taken') : e; };

  /* ---------- what can be asked ---------- */

  const GET = {
    async me(req, res, q) {
      if (!tokenOf(req)) return {};   /* a visitor without an account */
      const p = await player(req).catch(e => { if (e.status === 401) res.setHeader('Set-Cookie', cookie(req, '', 0)); else throw e; });
      if (!p) return {};
      if (p.secs < (STAY - 30) * 86400) { const t = tokenOf(req); await ask('update sessions set until = now() + make_interval(days => $2) where token = $1', [sha(t), STAY]); res.setHeader('Set-Cookie', cookie(req, t, STAY)); }
      if (q.get('rev') === String(p.rev)) return { id: p.id, name: p.name, rev: p.rev };
      return full((await ask('select id, name, rev, record from players where id = $1', [p.id]))[0]);
    },
    async board(req, res, q) {
      const period = q.get('period') || '';
      if (!isPeriod(period)) throw fail(400, 'bad-period');
      const best = await (recent('board ' + period, 20000) || keep('board ' + period, ask(`select p.id, p.name, p.rank, p.look, s.points, s.games, (rank() over (order by s.points desc))::int as place
        from scores s join players p on p.id = s.player where s.period = $1 order by s.points desc, p.joined limit ${TOP}`, [period])));
      const me = tokenOf(req) ? await player(req).catch(e => { if (e.status !== 401) throw e; }) : null;
      let rows = best;
      if (me && !best.some(r => r.id === me.id)) rows = [...best, ...await ask(`select p.id, p.name, p.rank, p.look, s.points, s.games, 1 + (select count(*) from scores where period = $1 and points > s.points)::int as place
        from scores s join players p on p.id = s.player where s.period = $1 and s.player = $2`, [period, me.id])];
      return { rows: rows.map(r => ({ me: !!me && r.id === me.id, name: r.name, rank: r.rank, look: JSON.parse(r.look), total: r.points, games: r.games, place: r.place })) };
    },
    async counts(req, res, q) {
      const of = [...new Set((q.get('of') || '').split(',').filter(isId))].slice(0, 60), got = {}, missing = of.filter(id => !recent('counts ' + id, 6e5));
      if (missing.length) {
        const rows = ask('select prompt, answer, count(*)::int as n from votes where prompt = any($1) group by 1, 2', [missing]);
        for (const id of missing) keep('counts ' + id, rows.then(all => all.filter(r => r.prompt === id)));
      }
      const answers = await Promise.all(of.map(id => recent('counts ' + id, 7e5) || []));
      of.forEach((id, i) => { if (answers[i].length) got[id] = { n: answers[i].reduce((a, r) => a + r.n, 0), by: Object.fromEntries(answers[i].map(r => [r.answer, r.n])) }; });
      return { counts: got };
    },
  };

  const POST = {
    async join(req, res, b) {
      const name = nameOf(b.name), password = passwordOf(b.password, name), code = newCode(), id = randomBytes(9).toString('base64url');
      await limited([['join ' + from(req), 200]], async () => {   /* a whole lecture hall may share one address */
        if ((await ask('select 1 from players where handle = $1', [handleOf(name)])).length) throw fail(409, 'name-taken');
        await ask('insert into players (id, name, handle, password, recovery) values ($1, $2, $3, $4, $5)', [id, name, handleOf(name), await hashed(password), codeHash(code)]).catch(taken);
      });
      return welcome(req, res, id, { code });
    },
    async enter(req, res, b) {
      const handle = handleOf(b.name);
      return limited(guesses(req, handle), async right => {
        const [p] = await ask('select id, password from players where handle = $1', [handle]);
        if (!p || !await matches(b.password, p.password)) throw fail(403, 'no-match');
        await right();
        return welcome(req, res, p.id);
      });
    },
    async recover(req, res, b) {
      const handle = handleOf(b.name), next = passwordOf(b.password, b.name);
      return limited(guesses(req, 'code ' + handle), async right => {
        const [p] = await ask('select id, recovery from players where handle = $1', [handle]);
        if (!p || !timingSafeEqual(Buffer.from(codeHash(b.code)), Buffer.from(p.recovery))) throw fail(403, 'no-code');
        const code = newCode(), password = await hashed(next);
        await together(async q => { await q('update players set password = $2, recovery = $3 where id = $1', [p.id, password, codeHash(code)]); await q('delete from sessions where player = $1', [p.id]); });
        await right();
        return welcome(req, res, p.id, { code });
      });
    },
    async leave(req, res) {
      await player(req);
      await ask('delete from sessions where token = $1', [sha(tokenOf(req))]);
      res.setHeader('Set-Cookie', cookie(req, '', 0));
      return {};
    },
    /* rev: the last state of the account this browser knows. record: what it has done since. If other devices added something meanwhile, it gets everything back. */
    async save(req, res, b, p) {
      const news = clean(b.record);
      return inTurn(p.id, () => together(async q => {
        const [had] = await q('select rev, record from players where id = $1 for update', [p.id]);
        if (!had) throw fail(401, 'signed-out');
        const old = JSON.parse(had.record), both = Core.merge(old.v ? old : null, news);
        Core.trim(both, new Date().toISOString().slice(0, 10));
        const text = JSON.stringify(both), changed = text !== had.record;
        if (text.length > LONGEST || size(both) > MOST) throw fail(413, 'too-big');
        if (changed) {
          const rows = rowsOf(both, [news.days, news.units].flatMap(Object.keys));
          await q('update players set record = $2, rev = rev + 1, rank = $3, look = $4 where id = $1', [p.id, text, Core.career(Core.totals(both).pts).rank, JSON.stringify(face(Core.pref(both, 'look')))]);
          await q('insert into scores (period, player, points, games) select x.period, $1, x.points, x.games from unnest($2::text[], $3::int[], $4::int[]) as x (period, points, games) on conflict (period, player) do update set points = excluded.points, games = excluded.games', [p.id, ...[0, 1, 2].map(i => rows.map(r => r[i]))]);
          for (const [period] of rows) kept.delete('board ' + period);
        }
        return { rev: had.rev + (changed ? 1 : 0), ...(b.rev === had.rev ? {} : { record: both }) };
      }));
    },
    async rename(req, res, b) {
      const p = await player(req), name = nameOf(b.name);
      await ask('update players set name = $2, handle = $3 where id = $1', [p.id, name, handleOf(name)]).catch(taken);
      kept.clear();
      return { name };
    },
    /* A new password signs out every other device. */
    async password(req, res, b) {
      const p = await player(req), next = passwordOf(b.next, p.name);
      await again(req, p, b.password);
      const hash = await hashed(next);
      await together(async q => { await q('update players set password = $2 where id = $1', [p.id, hash]); await q('delete from sessions where player = $1 and token <> $2', [p.id, sha(tokenOf(req))]); });
      return {};
    },
    async code(req, res, b) {
      const p = await player(req), code = newCode();
      await again(req, p, b.password);
      await ask('update players set recovery = $2 where id = $1', [p.id, codeHash(code)]);
      return { code };
    },
    async remove(req, res, b) {
      const p = await player(req);
      await again(req, p, b.password);
      await ask('delete from players where id = $1', [p.id]);   /* everything else of theirs goes with it */
      kept.clear();
      res.setHeader('Set-Cookie', cookie(req, '', 0));
      return {};
    },
    async vote(req, res, b) {
      const p = await player(req), known = prompts(UNITS.has(b.unit) ? b.unit : ''), picks = pairs(b.picks).filter(([id, a]) => known.has(id) && known.get(id).has(a)).slice(0, 60);
      if (picks.length) await ask('insert into votes (prompt, player, answer) select x.prompt, $1, x.answer from unnest($2::text[], $3::text[]) as x (prompt, answer) on conflict do nothing', [p.id, picks.map(x => x[0]), picks.map(x => x[1])]);
      return {};
    },
    async report(req, res, b) {
      const p = await player(req), item = String(b.item || ''), text = String(b.text || '').replace(/[\0-\x1f]/g, ' ').trim().slice(0, 200);
      if (!isId(item) || !text) throw fail(400, 'bad-report');
      await ask('insert into reports (player, item, text) select $1, $2, $3 where (select count(*) from reports where player = $1) < 1000 on conflict (player, item) do update set text = excluded.text, at = now()', [p.id, item, text]);
      return {};
    },
  };
  /* The questions that may be voted on are those of the daily puzzles of these days, wherever on earth it is, each with its answers. So
     nobody can fill the table with nonsense or make up the numbers of a puzzle to come. unit: whose puzzles, '' for the whole exam. */
  let ballot = { day: '', of: new Map() };
  function prompts(unit) {
    const now = new Date().toISOString().slice(0, 10), days = [-1, 0, 1].map(n => Core.addDays(now, n)), json = path => JSON.parse(readFileSync(new URL('./site/' + path, import.meta.url), 'utf8'));
    if (ballot.day !== now) ballot = { day: now, of: new Map() };
    if (ballot.of.has(unit)) return ballot.of.get(unit);
    const list = new Map(), add = x => list.set(x.i, new Set(x.a.map(a => Core.hash(Core.norm(a[1])).toString(36)))), system = unit.split('.')[0];
    if (unit) { const wheels = json(`units/${system}.json`)[unit], due = days.flatMap(day => Deal.due('rounds', day, wheels)); json(`bank/rounds-${system}.json`).filter(x => due.includes(x.i)).forEach(add); }
    else for (const day of days) try { json(`daily/${Core.weekOf(day)}.json`)[day].rounds.forEach(add); } catch { /* past the end of the calendar */ }
    ballot.of.set(unit, list);
    return list;
  }

  const group = rooms({ ask, together, limited, from, fail, nameOf, face });
  Object.assign(GET, group.GET); Object.assign(POST, group.POST);

  /* ---------- one request ---------- */

  async function body(req, most) {
    let size = 0; const parts = [];
    for await (const part of req) { size += part.length; if (size > most) throw fail(413, 'too-big'); parts.push(part); }
    try { const b = JSON.parse(Buffer.concat(parts).toString('utf8')); if (b && typeof b === 'object') return b; } catch { /* below */ }
    throw fail(400, 'bad-request');
  }
  async function handle(req, res, at) {
    let status = 200, out;
    try {
      const name = at.pathname.slice(5), all = req.method === 'POST' ? POST : req.method === 'GET' ? GET : {};
      if (!Object.hasOwn(all, name)) throw fail(404, 'not-here');
      if (all === GET) out = await GET[name](req, res, at.searchParams);
      else {
        /* A form or script on another site can send neither of these. */
        if (!/^application\/json\b/.test(req.headers['content-type'] || '') || !['same-origin', undefined].includes(req.headers['sec-fetch-site'])) throw fail(403, 'wrong-origin');
        /* Only a player's record is long, and nobody sends one without being signed in. */
        const long = name === 'save', p = long ? await player(req) : null;
        out = await POST[name](req, res, await body(req, long ? 2e6 : 20000), p);
      }
    } catch (e) {
      if (!e.status) log.error(`${at.pathname}:`, e.code || '', e.message);
      status = e.status || 503; out = { error: e.status ? e.code : 'unavailable' };
      if (status === 413) res.setHeader('Connection', 'close');
    }
    let text = Buffer.from(out.raw || JSON.stringify(out));
    res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.setHeader('Cache-Control', 'no-store'); res.setHeader('Vary', 'Accept-Encoding, Cookie');
    if (text.length > 1400 && /gzip/.test(req.headers['accept-encoding'] || '')) { text = await promisify(gzip)(text); res.setHeader('Content-Encoding', 'gzip'); }
    res.setHeader('Content-Length', text.length); res.writeHead(status).end(text);
  }
  /* on: false while there is something to set right first, true if it is worth asking. */
  return { handle, open: ready, on: () => !(broken && broken.lasting && Date.now() - broken.at < 60000), close: async () => { if (pool) await pool.end(); } };
}
