/* Accounts and group rounds from end to end: the real server and the real pages against a real Postgres, all on this machine.
     node tests/accounts.mjs [server|pages] [part of a test's name, or 1/2 and 2/2 to share the work]      needs Postgres, and Playwright for the pages */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { accounts } from '../accounts.mjs';
import { freePort, start } from './postgres.mjs';
const require = createRequire(import.meta.url), Core = require('../site/js/core.js'), Deal = require('../site/js/deal.js'), [, , part = '', only = ''] = process.argv;
const today = new Date().toISOString().slice(0, 10), week = 'w-' + Core.weekOf(today), PASS = 'correct horse battery', wait = ms => new Promise(ok => setTimeout(ok, ms));
const db = await start(), closing = [];
/* How many prompts of the bank belong to a system, whichever file they are in. */
const bank = readdirSync(new URL('../site/bank/', import.meta.url)).filter(f => f.startsWith('rounds-')).flatMap(f => require('../site/bank/' + f));
const fits = system => new Set(bank.filter(x => x.u.some(u => u.startsWith(system + '.'))).map(x => x.i)).size;

/* ---------- helpers ---------- */

async function site(env = {}) {
  const port = await freePort(), said = [];
  const run = async () => {
    const p = spawn(process.execPath, [fileURLToPath(new URL('../server.mjs', import.meta.url))], { env: { PATH: process.env.PATH, PORT: port, ...env }, stdio: 'pipe' });
    for (const s of [p.stdout, p.stderr]) s.on('data', d => said.push(String(d)));
    while (!/is on http/.test(said.join(''))) await wait(20);
    return p;
  };
  let server = await run();
  const it = { base: `http://127.0.0.1:${port}/`, said: () => said.join(''), stop: () => new Promise(ok => { server.once('exit', ok); server.kill(); }), async again() { said.length = 0; server = await run(); } };
  closing.push(() => server.kill());
  return it;
}
/* A browser as the server sees it: it keeps its cookie and has an address of its own. */
let address = 0;
function visitor(base) {
  const from = `10.0.0.${++address}`;
  const v = {
    cookie: '', set: '', from,
    ask: (path, { method = 'GET', body, headers = {} } = {}) => new Promise((ok, no) => {
      const r = request(base + path, { method, headers: { 'x-forwarded-for': v.from, ...(v.cookie && { cookie: v.cookie }), ...(body !== undefined && { 'content-type': 'application/json' }), ...headers } }, res => {
        const parts = [];
        res.on('data', d => parts.push(d)); res.on('end', () => {
          const text = Buffer.concat(parts).toString(), set = (res.headers['set-cookie'] || [])[0];
          if (set) { v.set = set; v.cookie = /Max-Age=0/.test(set) ? '' : set.split(';')[0]; }
          let x = {}; try { x = JSON.parse(text); } catch { /* not every answer is JSON */ }
          ok({ status: res.statusCode, headers: res.headers, text, ...x });
        });
      });
      r.on('error', no); r.end(body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body));
    }),
    get: path => v.ask('api/' + path), post: (path, body = {}, headers) => v.ask('api/' + path, { method: 'POST', body, headers }),
    join: async (name, password = PASS) => { const r = await v.post('join', { name, password }); assert.equal(r.status, 200, `${name}: ${r.error}`); return r; },
  };
  return v;
}
const refused = (r, status, error) => assert.deepEqual([r.status, r.error], [status, error]);
/* A record with some finished puzzles: record({ '2026-12-24': { oncall: 80 }, '2026-12-24-cardio.valve': { oncall: 60 } }) */
function record(days, { device = 'dev1', pts, marks = [] } = {}) {
  const r = Core.emptyState();
  let sum = 0;
  for (const [set, games] of Object.entries(days)) for (const [g, s] of Object.entries(games)) { const book = Core.bookOf(r, set); (book[set] || (book[set] = {}))[g] = { s, at: 1766500000000, d: ['x'] }; sum += s; }
  r.stat[device] = { pts: pts ?? sum, n: Math.max(1, Math.ceil((pts ?? sum) / 50)), sys: { heme: [1, 2] }, d: {} };
  Core.addMarks(r, device, marks, Date.now(), 0);
  return r;
}
const mark = (i, ok = 1) => ({ game: 'oncall', i, u: ['heme.anemia'], d: ['path'], ok });

/* Somebody who plays in a group. open() and sit() take a seat, and from then on every request shows its key. */
function doctor(base, name) {
  const v = visitor(base), p = { name, v }, key = () => ({ 'x-seat': p.seat || '' }), sat = r => { if (r.status === 200) Object.assign(p, { code: r.code, seat: r.seat, id: r.seat.slice(0, 6) }); return r; };
  return Object.assign(p, {
    open: async more => sat(await v.post('open', { name, rank: 2, look: { skin: 1, hair: '<b>' }, ...more })), sit: async (code, as = name) => sat(await v.post('sit', { name: as, code })),
    look: (seen = '') => v.ask(`api/room?code=${p.code}&v=${seen}`, { headers: key() }), do: (what, body) => v.post(what, { code: p.code, ...body }, key()),
  });
}
const prompts = new Map(readdirSync(new URL('../site/bank/', import.meta.url)).filter(f => /^rounds-/.test(f)).flatMap(f => require('../site/bank/' + f)).map(x => [x.i, x]));
/* Look into a room behind the server's back, or change something there. The server remembers a room for a third of a second. */
const inside = async (w, code) => JSON.parse((await w.sql('select state from rooms where code = $1', [code]))[0].state);
async function meddle(w, code, f) { const s = await inside(w, code); f(s); await w.sql('update rooms set state = $2, v = v + 1 where code = $1', [code, JSON.stringify(s)]); await wait(320); }
const seen = (w, seat, ago) => w.sql('update seats set seen = now() - make_interval(secs => $2) where seat = $1', [seat, ago]).then(() => wait(320));
/* A room with these doctors in it, and the match has begun: everybody sees the first prompt. */
async function table(w, names, filter) {
  const all = names.map(n => doctor(w.base, n)), { code } = await all[0].open(), who = id => all.find(p => p.id === id);
  for (const p of all.slice(1)) assert.equal((await p.sit(code)).status, 200, p.name);
  assert.equal((await all[0].do('start', { filter })).phase, 'pause'); await meddle(w, code, s => { s.next = 0; }); assert.equal((await all[0].look()).phase, 'play');
  return { all, code, who, now: async () => { const s = await inside(w, code), it = prompts.get(s.q); return { s, it, holder: who(s.turn), names: it && it.a.map(a => a[1]) }; } };
}

/* ---------- the server ---------- */

const server = {
  async 'joining, signing in, signing out'(w) {
    const a = visitor(w.base), r = await a.join('Dr. Kay');
    assert.match(r.code, /^[A-Z2-9]{4}(-[A-Z2-9]{4}){3}$/); assert.match(a.set, /^medicale=[\w-]{43}; Path=\/; HttpOnly; Max-Age=15552000; SameSite=Lax$/);
    const me = await a.get('me'); assert.deepEqual([me.name, me.rev, me.record], ['Dr. Kay', 0, {}]); assert.equal(me.headers['cache-control'], 'no-store');
    refused(await visitor(w.base).post('join', { name: 'DR KAY', password: PASS }), 409, 'name-taken');
    const b = visitor(w.base);
    refused(await b.post('enter', { name: 'Dr. Kay', password: 'something else' }), 403, 'no-match');
    refused(await b.post('enter', { name: 'Nobody', password: PASS }), 403, 'no-match');
    refused(await b.post('enter', { name: 'Dr. Kay' }), 403, 'no-match');
    assert.equal((await b.post('enter', { name: 'dr kay', password: PASS })).name, 'Dr. Kay'); assert.notEqual(a.cookie, b.cookie);
    await b.post('leave'); assert.equal(b.cookie, ''); assert.deepEqual((await b.get('me')).text, '{}'); assert.equal((await a.get('me')).name, 'Dr. Kay');
    const old = visitor(w.base); old.cookie = 'medicale=' + 'x'.repeat(43); assert.equal((await old.get('me')).text, '{}'); assert.match(old.set, /Max-Age=0/);
    /* What is stored would be of no use to a thief. */
    const [p] = await w.sql('select * from players'), [s] = await w.sql('select * from sessions');
    assert.ok(!JSON.stringify(p).includes(PASS) && !JSON.stringify(p).includes(r.code) && !a.cookie.includes(s.token));
  },
  async 'names and passwords that will not do'(w) {
    const v = visitor(w.base);
    for (const name of ['', 'K', '..', '<b>Kay</b>', 'x'.repeat(25), 'a\u202Eb', '\u3164\u3164', 'Kay\u0000', 'K\u00ADay', 'Ka\uFE0Fy', 'D\u0430ve', '\u039Annie', null, ['Kay']]) refused(await v.post('join', { name, password: PASS }), 400, 'bad-name');
    for (const password of ['short', 'password', 'PASSWORD123', 'aaaaaaaaaaaa', 'Dr Kay Kay', undefined, 12345678, 'x'.repeat(300)]) { const r = await v.post('join', { name: 'Dr Kay Kay', password }); assert.equal(r.status, 400, String(password)); assert.match(r.error, /password/); }
    for (const name of ['Zoë O’Neil', 'डॉ. राव', '王小明', 'Nguyễn Văn An']) assert.equal((await visitor(w.base).join(name)).name, name.replace('’', '\''));
    refused(await v.post('join', { name: 'Zoe ONeil', password: PASS }), 409, 'name-taken'); assert.equal((await v.post('enter', { name: 'zoë o\u02BCneil', password: PASS })).name, 'Zoë O\'Neil', 'whatever apostrophe the keyboard has');
  },
  async 'one record on two devices'(w) {
    const a = visitor(w.base), b = visitor(w.base);
    await a.join('Two Phones'); await b.post('enter', { name: 'Two Phones', password: PASS });
    let r = await a.post('save', { rev: 0, record: record({ [today]: { oncall: 80 } }, { marks: [mark('aaa111')] }) }); assert.deepEqual([r.rev, r.record], [1, undefined], 'nothing it does not know');
    r = await b.post('save', { rev: 0, record: record({ [today]: { workup: 60 } }, { device: 'dev2', marks: [mark('bbb222', 0)] }) });
    assert.equal(r.rev, 2); assert.deepEqual(Object.keys(r.record.days[today]).sort(), ['oncall', 'workup']); assert.deepEqual(Object.keys(r.record.seen.oncall).sort(), ['aaa111', 'bbb222']);
    r = await b.post('save', { rev: 2, record: record({ [today]: { workup: 60 } }, { device: 'dev2', marks: [] }) }); assert.equal(r.rev, 2, 'the same again changes nothing');
    assert.equal((await a.get('me?rev=1')).record.days[today].workup.s, 60); assert.equal((await a.get('me?rev=2')).record, undefined);
    /* Many at the same moment, and none gets lost. */
    await Promise.all(Array.from({ length: 24 }, (_, i) => (i % 2 ? a : b).post('save', { rev: 2, record: record({}, { device: 'dev' + i, pts: 0, marks: [mark('many' + (10 + i))] }) }).then(x => assert.equal(x.status, 200))));
    const me = await a.get('me'); assert.equal(Object.keys(me.record.seen.oncall).length, 26); assert.equal(me.rev, 26);
  },
  async 'a record holds only what belongs there'(w) {
    const v = visitor(w.base); await v.join('Mallory');
    const bad = `{"rev":0,"record":{"v":2,"days":{"__proto__":{"oncall":{"s":1,"at":1}},"${today}":{"oncall":{"s":100,"at":5},"workup":{"s":101,"at":5},"poker":{"s":50,"at":5},"assay":{"s":-1,"at":5},"tetrads":{"s":"9","at":5},"cascade":null},"2026-99-99":{"oncall":{"s":1,"at":1}}},
      "units":{"__proto__":{"oncall":{"s":1,"at":1}},"${today}-heme.anemia":{"oncall":{"s":60,"at":5,"k":"abc123"},"workup":{"s":61,"at":5,"k":"<b>"},"poker":{"s":1,"at":1}},"${today}-heme.nonsuch":{"oncall":{"s":1,"at":1}},"${today}-__proto__":{"oncall":{"s":1,"at":1}},"${today}":{"oncall":{"s":1,"at":1}},"2026-99-99-heme":{"oncall":{"s":1,"at":1}}},
      "seen":{"__proto__":{"polluted":5},"oncall":{"good01":7,"__proto__":3,"<script>":1,"good02":1e12,"good06":-2e9}},"topic":{"__proto__":[1,2,3],"good03":[1,0,5],"good04":[1,2],"good05":"x"},"stat":{"__proto__":{"pts":1,"n":1},"dev1":{"pts":50,"n":1,"sys":{"__proto__":[1,1],"heme":[1,1]},"d":[]},"dev2":{"pts":1e9,"n":1}},"prefs":{"at":1,"__proto__":[1,2],"look":[7,{"skin":3,"hair":"<b>","beard":true}],"noclock":[9e13,true],"f.oncall":[8,"${'x'.repeat(5000)}"]},"more":1}}`;
    const local = accounts({ url: w.url, log: { log() {}, error() {} } }), here = createServer((q, s) => local.handle(q, s, new URL(q.url, 'http://x'))).listen(0);
    v.ask2 = visitor(`http://127.0.0.1:${here.address().port}/`); v.ask2.cookie = v.cookie;
    assert.equal((await v.ask2.post('save', bad)).rev, 1); assert.equal({}.polluted, undefined); assert.equal({}.oncall, undefined); assert.deepEqual(Object.keys(Object.prototype), []);
    here.close(); await local.close();
    const { record: r } = await v.get('me'), tick = r.seen.oncall.good06; assert.ok(tick < 0 && Math.abs(Math.abs(tick) - Core.tickOf(Date.now())) < 2, 'nothing was answered in the future');
    assert.deepEqual(r, { v: 2, days: { [today]: { oncall: { s: 100, at: 5 } } }, units: { [`${today}-heme.anemia`]: { oncall: { s: 60, at: 5, k: 'abc123' }, workup: { s: 61, at: 5 } } }, seen: { oncall: { good01: 7, good06: tick } }, topic: { good03: [1, 0, 5] }, stat: { dev1: { pts: 50, n: 1, sys: { heme: [1, 1] }, d: {} } }, prefs: { look: [7, { skin: 3, hair: '<b>', beard: true }], noclock: [1, true] } });
    assert.deepEqual((await v.get('board?period=all')).rows, [{ me: true, name: 'Mallory', rank: 0, look: { skin: 3, beard: true }, total: 50, games: 3, place: 1 }]);
    for (const x of [null, {}, { v: 1 }, 'x']) refused(await v.post('save', { rev: 0, record: x }), 400, 'bad-record');
    refused(await v.post('save', { rev: 0, record: { v: 2, topic: Object.fromEntries(Array.from({ length: 60001 }, (_, i) => ['t' + (10000 + i), 1])) } }), 413, 'too-big');
    const past = Core.addDays(today, -3) + '-gi', long = record({ '2026-01-05': { oncall: 10 }, [today]: { oncall: 100 }, [past]: { oncall: 20 } }); await v.post('save', { rev: 0, record: long });
    const after = (await v.get('me')).record; for (const [x, s] of [[after.days['2026-01-05'], 10], [after.units[past], 20]]) assert.deepEqual([x.oncall.d, x.oncall.s], [undefined, s], 'old answers go, scores stay');
  },
  async 'the leaderboard'(w) {
    const people = [];
    for (const [name, s] of [['Ann', 300], ['Ben', 250], ['Cat', 250]]) { const v = visitor(w.base); await v.join(name); await v.post('save', { rev: 0, record: record({ [today]: { oncall: s - 200, workup: 100, assay: 100 }, '2026-01-05': { oncall: 90 } }) }); people.push(v); }
    const short = r => r.rows.map(x => [x.place, x.name, x.total, x.games, x.me]);
    assert.deepEqual(short(await visitor(w.base).get('board?period=d-' + today)), [[1, 'Ann', 300, 3, false], [2, 'Ben', 250, 3, false], [2, 'Cat', 250, 3, false]]);
    assert.deepEqual(short(await people[1].get('board?period=' + week)).map(x => x[4]), [false, true, false]);
    assert.deepEqual(short(await people[0].get('board?period=all'))[0], [1, 'Ann', 390, 4, true]);
    assert.deepEqual((await people[0].get('board?period=d-2026-01-05')).rows, [], 'a day long gone gets no new rows');
    await people[2].post('save', { rev: 1, record: record({ [today]: { rounds: 90 } }, { device: 'dev9' }) });
    assert.deepEqual(short(await people[2].get('board?period=d-' + today))[0], [1, 'Cat', 340, 4, true], 'a new score shows at once');
    await people[2].post('rename', { name: 'Catherine' }); assert.equal((await people[0].get('board?period=d-' + today)).rows[0].name, 'Catherine');
    await w.sql(`insert into players (id, name, handle, password, recovery) select 'x' || n, 'Many ' || n, 'many' || n, '', '' from generate_series(1, 70) n`); await w.sql(`insert into scores select 'd-${today}', 'x' || n, 600 + n, 8 from generate_series(1, 70) n`);
    await people[1].post('save', { rev: 1, record: record({ [today]: { cascade: 1 } }, { device: 'dev8' }) });
    const all = (await people[1].get('board?period=d-' + today)).rows; assert.equal(all.length, 51); assert.deepEqual([all[50].name, all[50].place, all[50].me], ['Ben', 73, true], 'your own place, however far down');
    /* Nobody gets ahead by making things up. */
    const eve = visitor(w.base), soon = Core.addDays(today, 3); await eve.join('Eve'); await eve.post('save', { rev: 0, record: record({ [soon]: { oncall: 100 }, [today]: { oncall: 1 } }, { pts: 4e8 }) });
    assert.deepEqual((await w.sql(`select period, points, games from scores s join players p on p.id = s.player where p.name = 'Eve' order by 1`)), [{ period: 'all', points: 1e5 * Core.dayNumber(Core.addDays(today, 1)), games: 1 }, { period: 'd-' + today, points: 1, games: 1 }, { period: week, points: 1, games: 1 }]);
    for (const p of ['', 'x', 'd-', 'd-2026-13-40', 'all;drop table players']) refused(await people[0].get('board?period=' + encodeURIComponent(p)), 400, 'bad-period');
  },
  async 'every unit has leaderboards of its own'(w) {
    const unit = 'cardio.valve', set = `${today}-${unit}`, a = visitor(w.base), b = visitor(w.base), short = async period => (await a.get('board?period=' + period)).rows.map(x => [x.place, x.name, x.total, x.games]); await a.join('Ann'); await b.join('Ben');
    await a.post('save', { rev: 0, record: record({ [today]: { oncall: 50 }, [set]: { oncall: 80, assay: 40 }, [`${today}-cardio`]: { oncall: 7 } }) }); await b.post('save', { rev: 0, record: record({ [set]: { oncall: 90 } }) });
    for (const p of ['d-' + set, `${week}-${unit}`, 'all-' + unit]) assert.deepEqual(await short(p), [[1, 'Ann', 120, 2], [2, 'Ben', 90, 1]], p);
    assert.deepEqual(await short(`d-${today}-cardio`), [[1, 'Ann', 7, 1]], 'a system is not the sum of its units'); assert.deepEqual(await short(`d-${today}-heme`), []);
    for (const p of ['d-' + today, week]) assert.deepEqual(await short(p), [[1, 'Ann', 50, 1]], 'and nothing of it counts among the scores of the whole exam'); assert.deepEqual(await short('all'), [[1, 'Ann', 177, 4], [2, 'Ben', 90, 1]], 'but for the points of all time');
    /* What comes in later adds up. A day long gone changes no row of that day, only the sum of all time. */
    await b.post('save', { rev: 1, record: record({ [set]: { workup: 35 }, [`2026-01-05-${unit}`]: { oncall: 11 } }, { device: 'dev2' }) }); assert.deepEqual(await short('d-' + set), [[1, 'Ben', 125, 2], [2, 'Ann', 120, 2]]); assert.deepEqual((await short('all-' + unit))[0], [1, 'Ben', 136, 3]); assert.deepEqual(await short(`d-2026-01-05-${unit}`), []);
    await b.post('save', { rev: 2, record: record({ '2026-01-06-heme.anemia': { oncall: 22 } }, { device: 'dev2' }) }); assert.deepEqual(await short('all-heme.anemia'), [[1, 'Ben', 22, 1]], 'also if nothing newer comes with it'); assert.deepEqual(await short('d-2026-01-06-heme.anemia'), []); assert.deepEqual(await short('w-2026-01-05-heme.anemia'), []);
    for (const p of [`d-${today}-cardio.nonsuch`, `d-${today}-`, `d-${today}cardio`, `all-${unit}x`, 'all-', 'd-' + unit, 'all-' + today, `d-${today}-constructor`, `w-2026-99-99-${unit}`]) refused(await a.get('board?period=' + p), 400, 'bad-period');
  },
  async 'how often each answer was given'(w) {
    const bank = require(`../site/daily/${Core.weekOf(today)}.json`)[today].rounds, [q] = bank, [other] = require('../site/bank/rounds-heme.json').filter(x => !bank.some(y => y.i === x.i)), code = n => Core.hash(Core.norm(n)).toString(36), [x, y] = q.a.map(a => code(a[1]));
    const a = visitor(w.base), b = visitor(w.base); await a.join('Voter One'); await b.join('Voter Two');
    await a.post('vote', { picks: { [q.i]: x, nonsuch: x, [bank[1].i]: 'zzzzzz' } }); await a.post('vote', { picks: { [q.i]: y } }); await b.post('vote', { picks: { [q.i]: x } });
    await a.post('vote', { picks: { [other.i]: code(other.a[0][1]) } }); assert.equal((await w.sql('select * from votes')).length, 2, 'only the puzzles of these days are open');
    assert.deepEqual((await visitor(w.base).get(`counts?of=${q.i},${bank[1].i},nonsuch`)).counts, { [q.i]: { n: 2, by: { [x]: 2 } } });
    refused(await visitor(w.base).post('vote', { picks: { [q.i]: x } }), 401, 'signed-out');
    await a.post('report', { item: q.i, text: ' Should\ncount ' }); await a.post('report', { item: q.i, text: 'This should' }); refused(await a.post('report', { item: '../x', text: 'x' }), 400, 'bad-report');
    assert.deepEqual((await w.sql('select item, text from reports')), [{ item: q.i, text: 'This should' }]);
    /* A unit has prompts of its own. Those it deals these days are open to whoever says that it was this unit. */
    const unit = 'heme.anemia', wheels = require('../site/units/heme.json')[unit], near = [-1, 0, 1].map(n => Core.addDays(today, n)), whole = near.flatMap(d => (require(`../site/daily/${Core.weekOf(d)}.json`)[d] || { rounds: [] }).rounds.map(x => x.i));
    const heme = require('../site/bank/rounds-heme.json').filter(x => !whole.includes(x.i)), due = near.flatMap(d => Deal.due('rounds', d, wheels)), mine = heme.find(x => due.includes(x.i)), shut = heme.find(x => x.u.includes(unit) && !due.includes(x.i)), first = x => ({ [x.i]: code(x.a[0][1]) }), n = async x => (await w.sql('select * from votes where prompt = $1', [x.i])).length;
    for (const other of [undefined, 'cardio.valve', 'heme.nonsuch', '../heme', 7]) await a.post('vote', { unit: other, picks: first(mine) }); assert.equal(await n(mine), 0);
    await a.post('vote', { unit, picks: { ...first(mine), ...first(shut) } }); assert.deepEqual([await n(mine), await n(shut)], [1, 0]);
  },
  async 'guessing is slowed down'(w) {
    const v = visitor(w.base); await visitor(w.base).join('Target');
    for (let i = 0; i < 10; i++) refused(await v.post('enter', { name: 'Target', password: 'guess number ' + i }), 403, 'no-match');
    refused(await v.post('enter', { name: 'Target', password: PASS }), 429, 'too-many');
    const other = visitor(w.base); assert.equal((await other.post('enter', { name: 'Target', password: PASS })).name, 'Target', 'the player is not locked out elsewhere');
    await w.sql('update tries set until = now() - interval \'1 second\''); assert.equal((await v.post('enter', { name: 'Target', password: PASS })).name, 'Target');
    /* Whoever knows the password may come as often as they like. */
    for (let i = 0; i < 12; i++) assert.equal((await v.post('enter', { name: 'Target', password: PASS })).status, 200);
  },
  async 'strangers cannot shut a player out'(w) {
    const owner = visitor(w.base); await owner.join('Popular'); const strangers = Array.from({ length: 7 }, () => visitor(w.base));
    let last; for (let i = 0; i < 61; i++) last = await strangers[i % 7].post('enter', { name: 'Popular', password: 'guess number ' + i });
    refused(last, 429, 'too-many'); assert.equal((await owner.post('password', { password: PASS, next: 'the next password' })).status, 200, 'signed in is signed in');
  },
  async 'an address made up in front of the real one'(w) {
    const via = (real, ...more) => { const v = visitor(w.base); v.from = [...more, real, '203.0.113.9'].join(', '); return v; }, owner = via('198.51.100.1'); await owner.join('Quarry');
    for (let i = 0; i < 10; i++) refused(await via('198.51.100.7', '9.9.9.' + i).post('enter', { name: 'Quarry', password: 'guess number ' + i }), 403, 'no-match');
    refused(await via('198.51.100.7', '8.8.8.8', '7.7.7.7').post('enter', { name: 'Quarry', password: PASS }), 429, 'too-many');
    assert.equal((await via('198.51.100.8').post('enter', { name: 'Quarry', password: PASS })).name, 'Quarry');
    /* Whoever has one IPv6 address has a whole street of them. */
    for (let i = 0; i < 10; i++) refused(await via(`2001:db8:1:2::${i + 1}`).post('enter', { name: 'Quarry', password: 'guess number ' + i }), 403, 'no-match');
    refused(await via('2001:db8:1:2:ffff::9').post('enter', { name: 'Quarry', password: PASS }), 429, 'too-many'); assert.equal((await via('2001:db8:1:3::1').post('enter', { name: 'Quarry', password: PASS })).name, 'Quarry');
  },
  async 'a page that was left open'(w) {
    /* Ann's tab is still there when Ben signs in, in the same browser. */
    const v = visitor(w.base), ann = await v.join('Ann'), ben = await v.join('Ben'), hers = { 'x-player': ann.id }, news = { rev: 0, record: record({ [today]: { oncall: 90 } }) };
    refused(await v.post('save', news, hers), 409, 'other-player'); refused(await v.post('leave', {}, hers), 409, 'other-player'); refused(await v.post('remove', { password: PASS }, hers), 409, 'other-player');
    assert.equal((await v.get('me')).name, 'Ben'); assert.equal((await v.post('save', news, { 'x-player': ben.id })).rev, 1);
    assert.deepEqual(await w.sql('select distinct p.name from scores s join players p on p.id = s.player'), [{ name: 'Ben' }]);
  },
  async 'one player cannot keep the server busy'(w) {
    const v = visitor(w.base); await v.join('Eager');
    const all = await Promise.all(Array.from({ length: 30 }, () => v.post('save', { rev: 0, record: record({ [today]: { oncall: 5 } }) }))); assert.ok(all.every(r => r.status === 200 && r.rev === 1));
    let n = 30; while (n < 200 && (await v.post('save', { rev: 1, record: record({ [today]: { oncall: 5 } }) })).status === 200) n++; assert.equal(n, 120);
    assert.equal((await v.get('me')).name, 'Eager');
  },
  async 'the recovery code'(w) {
    const a = visitor(w.base), b = visitor(w.base), { code } = await a.join('Forgetful');
    refused(await b.post('recover', { name: 'Forgetful', code: 'AAAA-BBBB-CCCC-DDDD', password: 'a brand new one' }), 403, 'no-code');
    refused(await b.post('recover', { name: 'Forgetful', code, password: 'short' }), 400, 'weak-password');
    const r = await b.post('recover', { name: 'forgetful', code: code.toLowerCase().replaceAll('-', ' '), password: 'a brand new one' }); assert.equal(r.name, 'Forgetful'); assert.notEqual(r.code, code);
    assert.equal((await a.get('me')).text, '{}', 'other devices are signed out'); assert.equal((await b.get('me')).name, 'Forgetful');
    refused(await a.post('enter', { name: 'Forgetful', password: PASS }), 403, 'no-match'); refused(await a.post('recover', { name: 'Forgetful', code, password: 'once more please' }), 403, 'no-code');
    assert.equal((await a.post('enter', { name: 'Forgetful', password: 'a brand new one' })).name, 'Forgetful');
  },
  async 'new password, new code, goodbye'(w) {
    const a = visitor(w.base), b = visitor(w.base), { code } = await a.join('Leaver'); await b.post('enter', { name: 'Leaver', password: PASS });
    refused(await a.post('password', { password: 'wrong one', next: 'the next password' }), 403, 'wrong-password');
    assert.equal((await a.post('password', { password: PASS, next: 'the next password' })).status, 200); assert.equal((await a.get('me')).name, 'Leaver'); assert.equal((await b.get('me')).text, '{}');
    const next = (await a.post('code', { password: 'the next password' })).code; assert.notEqual(next, code);
    await a.post('save', { rev: 0, record: record({ [today]: { oncall: 50 } }) }); await a.post('report', { item: 'abcdef', text: 'x' });
    refused(await a.post('remove', { password: PASS }), 403, 'wrong-password'); refused(await b.post('remove', { password: 'the next password' }), 401, 'signed-out');
    assert.equal((await a.post('remove', { password: 'the next password' })).status, 200);
    for (const t of ['players', 'sessions', 'scores', 'votes', 'reports']) assert.deepEqual(await w.sql(`select * from ${t}`), [], t);
    assert.equal((await a.get('me')).text, '{}'); await b.join('Leaver');
  },
  async 'other sites are kept out'(w) {
    const v = visitor(w.base); await v.join('Careful');
    refused(await v.post('leave', {}, { 'content-type': 'text/plain' }), 403, 'wrong-origin'); refused(await v.post('leave', {}, { 'sec-fetch-site': 'cross-site' }), 403, 'wrong-origin'); refused(await v.post('leave', {}, { 'sec-fetch-site': 'same-site' }), 403, 'wrong-origin');
    refused(await v.get('leave'), 404, 'not-here'); refused(await v.get('constructor'), 404, 'not-here'); refused(await v.post('save', '{'), 400, 'bad-request'); refused(await v.post('save', '[]'), 400, 'bad-record');
    refused(await v.post('save', '"' + 'x'.repeat(2.1e6) + '"'), 413, 'too-big'); refused(await v.post('report', { item: 'abcdef', text: 'x'.repeat(3e4) }), 413, 'too-big'); refused(await visitor(w.base).post('save', '{'), 401, 'signed-out'); assert.equal((await v.ask('', { method: 'POST', body: '{}' })).status, 405);
    assert.equal((await v.get('me')).name, 'Careful');
    const page = await v.ask(''); assert.match(page.headers['content-security-policy'], /default-src 'self'.*frame-ancestors 'self'/); assert.equal((await v.ask('config.js')).text, 'window.MEDICALE = { accounts: true };\n');
    for (const [p, how] of [['', 'no-cache'], ['js/core.js', 'no-cache'], ['style.css', 'no-cache'], [`daily/${Core.weekOf(today)}.json`, 'no-cache'], ['units/cardio.json', 'no-cache'], ['bank/index.json', 'no-cache']]) { const r = await v.ask(p); assert.deepEqual([r.status, r.headers['cache-control']], [200, how], p); assert.equal((await v.ask(p, { headers: { 'if-none-match': r.headers.etag } })).status, 304); }
    for (const p of ['accounts.mjs', '../accounts.mjs', '%2e%2e/tables.sql', '..%2f.replit', '.env', 'js/', 'js/core.js/x.js', 'x'.repeat(300) + '.js', 'a%00.js', '%E0%A4%A']) assert.equal((await v.ask(p)).status, 404, p);
  },
  async 'what a player has met in every game is kept'(w) {
    const v = visitor(w.base), r = record({}); await v.join('Collector');
    for (const g of [...Core.GAMES.map(g => g.key), 'calls']) r.seen[g] = { abc123: 700, hepatitis: -701, abcdefghijkl: 702 };
    await v.post('save', { rev: 0, record: r }); assert.deepEqual((await v.get('me')).record.seen, r.seen);
  },
  async 'a group match, from the first seat to the last cup'(w) {
    const [ann, ben, cy] = ['Ann', 'Ben', 'Cy'].map(n => doctor(w.base, n)), all = [ann, ben, cy], { code } = await ann.open(), eve = doctor(w.base, 'ANN');
    assert.match(code, /^[B-Z]{4}$/); assert.doesNotMatch(code, /[EIOU]/); assert.equal((await ben.sit(code.toLowerCase())).status, 200); await cy.sit(` ${code} `);
    refused(await eve.sit(code), 409, 'name-here'); refused(await eve.sit(code, '<b>'), 400, 'bad-name'); refused(await eve.sit('ZZZZZ'), 404, 'no-room'); refused(await eve.sit(code === 'BBBB' ? 'CCCC' : 'BBBB'), 404, 'no-room');
    let r = await cy.look(); assert.deepEqual([r.phase, r.you, r.host, r.seats.map(p => [p.name, p.here])], ['lobby', cy.id, ann.id, [['Ann', true], ['Ben', true], ['Cy', true]]]); assert.deepEqual(r.seats[0].look, { skin: 1 }); assert.ok(!all.some(p => r.text.includes(p.seat.slice(7))));
    assert.deepEqual((({ v, here, phase }) => ({ v, here, phase }))(await cy.look(r.v)), { v: r.v, here: all.map(p => p.id), phase: undefined }, 'nothing new is a short answer');
    refused(await ben.do('start'), 403, 'not-host'); r = await ann.do('start', { filter: { deck: ['fa', 'nonsense', '__proto__'], u: ['heme'], d: 'path', more: 1 } });
    assert.deepEqual([r.phase, r.last.what, r.match, r.filter, r.seats.map(p => p.cups)], ['pause', 'start', 1, { deck: ['fa'], u: ['heme'], d: [], y: [] }, [3, 3, 3]]); assert.ok(r.wait > 5000); assert.equal((await ben.look()).ask, '');
    await meddle(w, code, s => { s.next = 0; }); r = await ben.look(); let s = await inside(w, code), it = prompts.get(s.q); const who = () => all.find(p => p.id === s.turn), next = () => all[(all.indexOf(who()) + 1) % 3], rare = it.a.length - 1;
    assert.deepEqual([r.phase, r.ask, r.round, r.used], ['play', it.q, 1, []]); assert.ok(it.u.some(u => u.startsWith('heme.'))); assert.ok(it.a[rare][0] === 5 && s.ring - Date.now() < 46000 && s.ring - Date.now() > 15000);
    assert.ok(!/"ring"/.test(r.text) && !it.a.some(a => r.text.includes(`"${a[1]}"`)), 'neither the time nor an answer is given away');
    /* Whoever holds the pager answers, nobody else. */
    assert.equal((await next().do('say', { text: it.a[0][1] })).got, 'late'); assert.equal((await who().do('say', { text: 'qqq nonsense' })).got, 'miss'); assert.equal((await inside(w, code)).used.length, 0);
    const [first, second] = [who(), next()]; r = await first.do('say', { text: it.a[0][1] }); assert.equal(r.got, 'hit'); assert.deepEqual(r.room.used, [{ name: it.a[0][1], pts: Core.TIERS[it.a[0][0] - 1].pts, who: first.id }]); assert.equal(r.room.turn, second.id);
    assert.equal((await second.do('say', { text: it.a[0][2][0] || it.a[0][1] })).got, 'taken'); r = await second.do('say', { text: it.a[rare][1] }); assert.equal(r.got, 'hit'); assert.deepEqual((({ beans, pts, said }) => [beans, pts, said])(r.room.seats.find(p => p.id === second.id)), [1, 100, 1]);
    /* It rings: one cup less, and everybody sees what else would have been right. */
    s = await inside(w, code); const third = who(); await meddle(w, code, s => { s.ring = 0; }); r = await first.look(); assert.deepEqual([r.phase, r.last.what, r.last.who, r.last.q, r.last.w, r.last.used.length], ['pause', 'ring', third.id, it.q, it.w, 2]); assert.equal(r.seats.find(p => p.id === third.id).cups, 2);
    assert.ok(r.last.more.length && !r.last.more.includes(it.a[0][1])); assert.equal(r.last.more.length + r.last.left, it.a.length - 2); assert.equal((await third.do('say', { text: it.a[1][1] })).got, 'late');
    /* On until one is left. Nobody sees a prompt twice. */
    for (let k = 0; k < 9 && r.phase !== 'over'; k++) { await meddle(w, code, s => { s.next = 0; }); assert.equal((await ben.look()).phase, 'play'); await meddle(w, code, s => { s.ring = 0; }); r = await ben.look(); }
    s = await inside(w, code); assert.equal(r.phase, 'over'); assert.equal(new Set(s.asked).size, s.round); assert.deepEqual(s.seats.map(p => [p.id === r.winner, p.cups > 0, p.out > 0]).sort(), [[false, false, true], [false, false, true], [true, true, false]]);
    r = await ann.do('start'); assert.deepEqual([r.match, r.filter.u, r.seats.map(p => [p.cups, p.beans, p.pts, p.out])], [2, ['heme'], Array(3).fill([3, 0, 0, 0])]);
    /* Whoever leaves hands on what they hold, the host too. */
    await meddle(w, code, s => { s.next = 0; s.turn = ann.id; }); await ben.look(); assert.equal((await ann.do('stand')).status, 200); r = await ben.look(); assert.deepEqual([r.phase, r.host, r.turn, r.seats.length], ['play', ben.id, ben.id, 2]); refused(await ann.look(), 404, 'no-room');
    await cy.do('stand'); r = await ben.look(); assert.deepEqual([r.phase, r.winner, r.last.what], ['over', ben.id, 'left']); refused(await ben.do('start'), 409, 'too-few'); await ben.do('stand'); assert.deepEqual(await w.sql('select * from rooms'), []); assert.deepEqual(await w.sql('select * from seats'), []);
  },
  async 'three beans make a cup'(w) {
    const { code, now } = await table(w, ['Ann', 'Ben']); let { s, it, holder, names } = await now(); const me = r => r.seats.find(p => p.id === holder.id), rarest = k => names[names.length - 1 - k];
    await meddle(w, code, s => { Object.assign(s.seats.find(p => p.id === s.turn), { cups: 2, beans: 2 }); }); let r = (await holder.do('say', { text: rarest(0) })).room; assert.deepEqual([me(r).cups, me(r).beans], [3, 0], 'at once if a cup is missing');
    await meddle(w, code, s => { s.turn = holder.id; Object.assign(s.seats.find(p => p.id === holder.id), { cups: 3, beans: 2 }); }); assert.equal(it.a[names.length - 2][0], 5); r = (await holder.do('say', { text: rarest(1) })).room; assert.deepEqual([me(r).cups, me(r).beans], [3, 3], 'kept while there is no room for one');
    await meddle(w, code, s => { s.turn = holder.id; s.ring = 0; }); r = await holder.look(); assert.deepEqual([r.last.what, r.last.saved, me(r).cups, me(r).beans], ['ring', true, 3, 0]);
    /* Every answer found: nobody loses anything. */
    await meddle(w, code, s => { s.next = 0; }); await holder.look(); ({ s, it, holder, names } = await now()); await meddle(w, code, s => { s.used = names.slice(1).map((_, i) => [i + 1, holder.id]); }); r = (await holder.do('say', { text: names[0] })).room; assert.deepEqual([r.phase, r.last.what, r.last.more, r.seats.map(p => p.cups)], ['pause', 'empty', [], [3, 3]]);
  },
  async 'away for a moment, away for good'(w) {
    const { all, code, who, now } = await table(w, ['Ann', 'Ben', 'Cy']), { s: { turn } } = await now(), holder = who(turn), [next, last] = [1, 2].map(k => all[(all.indexOf(holder) + k) % 3]);
    await seen(w, holder.id, 20); let r = await next.look(); assert.equal(r.turn, next.id, 'handed on'); assert.deepEqual(r.seats.map(p => p.cups), [3, 3, 3]); assert.ok(!r.seats.find(p => p.id === holder.id).here);
    /* The same name gets the same seat back, and the old key is worth nothing. */
    const old = holder.seat, id = holder.id; refused(await doctor(w.base, 'x').sit(code, next.name), 409, 'name-here'); await holder.sit(code, holder.name.toUpperCase()); assert.equal(holder.id, id); assert.notEqual(holder.seat, old); assert.equal((await holder.look()).seats.find(p => p.id === id).cups, 3); refused(await holder.v.ask(`api/room?code=${code}`, { headers: { 'x-seat': old } }), 404, 'no-room');
    /* Whoever comes during a match watches. If only they are left, the pager does not run in circles. */
    const dee = doctor(w.base, 'Dee'); await dee.sit(code); assert.equal((await dee.look()).seats[3].plays, false); await meddle(w, code, s => { s.turn = holder.id; }); for (const p of all) await seen(w, p.id, 20);
    const { v } = await dee.look(); await wait(320); assert.equal((await dee.look()).v, v); assert.equal((await dee.look()).turn, holder.id);
    /* A minute is too long: out. */
    await seen(w, holder.id, 70); r = await dee.look(); assert.equal(r.seats.find(p => p.id === holder.id).cups, 0); assert.equal(r.phase, 'play'); assert.notEqual(r.turn, holder.id); assert.ok((await now()).s.ring > Date.now() + 5000, 'and the next one has time');
    await seen(w, next.id, 70); r = await dee.look(); assert.deepEqual([r.phase, r.winner, r.last.what], ['over', last.id, 'left']);
    /* As long as the host is there, nobody else starts. When the host is away, anybody may, and only those who are there play. */
    const there = [next, last].find(p => p !== all[0]); await seen(w, all[0].id, 1); await seen(w, there.id, 1); refused(await dee.do('start'), 403, 'not-host'); await seen(w, all[0].id, 20);
    refused(await dee.do('start', { code: 'BCDF' }), 404, 'no-room'); r = await dee.do('start'); assert.deepEqual([r.host, r.phase], [dee.id, 'pause']); assert.deepEqual(r.seats.map(p => p.id).sort(), [there.id, dee.id].sort());
  },
  async 'one answer counts once'(w) {
    const { now, code } = await table(w, ['Ann', 'Ben']), { holder, names } = await now(), got = (await Promise.all(Array.from({ length: 8 }, () => holder.do('say', { text: names[0] })))).map(r => r.got);
    assert.equal(got.filter(g => g === 'hit').length, 1); const { s } = await now(); assert.deepEqual([s.used.length, s.seats.find(p => p.id === holder.id).said], [1, 1]);
    let n = 8; while (n < 40 && (await holder.do('say', { text: 'x' })).status === 200) n++; assert.equal(n, 20, 'nobody types that fast'); assert.equal((await inside(w, code)).used.length, 1);
  },
  async 'the prompts of a room are new, and not the daily ones'(w) {
    const { all: [ann], code, now } = await table(w, ['Ann', 'Ben']), daily = new Set([-1, 0, 7].flatMap(n => { try { return Object.values(require(`../site/daily/${Core.weekOf(Core.addDays(today, n))}.json`)); } catch { return []; } }).flatMap(d => d.rounds.map(x => x.i)));
    const one = prompts.get(require(`../site/daily/${Core.weekOf(today)}.json`)[today].rounds[0].i), filter = { deck: [], u: [one.u[0].split('.')[0]], d: [], y: [] }, fit = [...prompts.values()].filter(x => Core.passes(x, filter)), fresh = fit.find(x => !daily.has(x.i) && x.a.length < 20) || fit.find(x => !daily.has(x.i));
    const deal = async asked => { await meddle(w, code, s => Object.assign(s, { filter, asked, phase: 'pause', next: 0 })); assert.equal((await ann.look()).phase, 'play'); return (await now()).s; };
    assert.ok(daily.size > 30); assert.equal((await deal(fit.map(x => x.i).filter(i => i !== one.i && i !== fresh.i))).q, fresh.i, 'today’s prompt comes last'); assert.equal((await deal(fit.map(x => x.i).filter(i => i !== one.i))).q, one.i);
    const s = await deal(fit.map(x => x.i)); assert.ok(!daily.has(s.q)); assert.deepEqual(s.asked, [fit[fit.length - 1].i, s.q], 'when all have been had, they start over');
  },
  async 'twelve at a table, and no way to guess a room'(w) {
    const all = Array.from({ length: 13 }, (_, i) => doctor(w.base, 'Doctor ' + (i + 1))), { code } = await all[0].open(); for (const p of all.slice(1, 12)) assert.equal((await p.sit(code)).status, 200); refused(await all[12].sit(code), 409, 'room-full');
    assert.deepEqual((await all[0].do('start')).seats.map(p => p.cups), Array(12).fill(2)); await seen(w, all[5].id, 70); assert.equal((await all[12].sit(code)).status, 409, 'whoever plays keeps the seat');
    /* A made-up seat hears the same of every code, and wrong codes run out. */
    const eve = visitor(w.base), fake = { 'x-seat': 'abcdef.' + 'x'.repeat(24) }, other = code === 'BBBB' ? 'CCCC' : 'BBBB', plain = r => [r.status, r.error];
    for (const c of [code, other]) { refused(await eve.ask('api/room?code=' + c, { headers: fake }), 404, 'no-room'); for (const what of ['start', 'say', 'stand']) assert.deepEqual(plain(await eve.post(what, { code: c, text: 'x' }, fake)), [404, 'no-room']); refused(await eve.get('room?code=' + c), 404, 'no-room'); }
    for (let i = 0; i < 300; i += 25) for (const r of await Promise.all(Array.from({ length: 25 }, () => eve.post('sit', { name: 'Eve', code: other })))) refused(r, 404, 'no-room');
    refused(await eve.post('sit', { name: 'Eve', code }), 429, 'too-many'); refused(await all[12].sit(code), 409, 'room-full');
    /* Rooms that nobody has touched for hours go when the next one opens. */
    await w.sql('update rooms set at = now() - interval \'7 hours\''); await all[12].open(); assert.deepEqual((await w.sql('select code from rooms')).map(r => r.code), [all[12].code]); refused(await all[0].look(), 404, 'no-room');
  },
  async 'the database takes a break'(w) {
    const v = visitor(w.base); await v.join('Patient');
    await db.restart(); assert.equal((await v.get('me')).name, 'Patient', 'a line that went dead is replaced');
    await db.restart(); assert.equal((await v.post('save', { rev: 0, record: record({ [today]: { oncall: 70 } }) })).rev, 1);
    await db.down(); refused(await v.get('me'), 503, 'unavailable'); assert.equal((await v.ask('')).status, 200, 'the games go on'); assert.equal((await v.ask('config.js')).text, 'window.MEDICALE = { accounts: true };\n');
    await db.up(); assert.equal((await v.get('me')).record.days[today].oncall.s, 70);
  },
  async 'on Replit'() {
    /* Published before Run was ever pressed: no tables, and it does not make any. The games work all the same. */
    const url = db.make(), live = await site({ DATABASE_URL: url, REPLIT_DEPLOYMENT: '1' }), v = visitor(live.base);
    refused(await v.get('board?period=all'), 503, 'unavailable'); assert.match(live.said(), /Press Run once/); assert.equal((await v.ask('config.js')).text, 'window.MEDICALE = { accounts: false };\n'); await live.stop();
    /* In the workspace: Run makes them, and the page may be shown in the editor's frame. */
    const work = await site({ DATABASE_URL: url, REPLIT_DEV_DOMAIN: 'x.replit.dev' }), u = visitor(work.base);
    while (!/Accounts are on/.test(work.said())) await wait(50);
    await u.post('join', { name: 'Editor', password: PASS }, { 'x-forwarded-proto': 'https' }); assert.match(u.set, /Secure; SameSite=None; Partitioned$/); assert.doesNotMatch((await u.ask('')).headers['content-security-policy'], /frame-ancestors/); await work.stop();
    /* Published after that. */
    await live.again(); assert.equal((await v.get('board?period=all')).status, 200);
    await v.post('enter', { name: 'Editor', password: PASS }, { 'x-forwarded-proto': 'https' }); assert.match(v.set, /Secure; SameSite=Lax$/); await live.stop();
    /* Published before there were group rounds: the accounts go on, and the rooms wait for the next Run. */
    const early = db.make(), pool = new pg.Pool({ connectionString: early, max: 1 }), made = await site({ DATABASE_URL: early }); pool.on('error', () => {}); while (!/Accounts are on/.test(made.said())) await wait(50); await made.stop(); await pool.query('drop table seats, rooms');
    const was = await site({ DATABASE_URL: early, REPLIT_DEPLOYMENT: '1' }), kay = doctor(was.base, 'Kay'); await kay.v.join('Kay'); assert.match(was.said(), /Group rounds are off.*Press Run once/); refused(await kay.open(), 503, 'no-rooms'); refused(await kay.sit('BCDF'), 503, 'no-rooms');
    const run = await site({ DATABASE_URL: early, REPLIT_DEV_DOMAIN: 'x.replit.dev' }); while (!/made the tables/.test(run.said())) await wait(50); assert.equal((await pool.query('select name from players')).rows[0].name, 'Kay'); await run.stop(); await was.stop(); await was.again(); assert.equal((await kay.open()).status, 200); assert.doesNotMatch(was.said(), /Group rounds are off/); await was.stop(); await pool.end();
    /* No database at all. */
    const none = await site(); assert.equal((await visitor(none.base).ask('config.js')).text, 'window.MEDICALE = { accounts: false };\n'); assert.equal((await visitor(none.base).ask('api/me')).status, 404); await none.stop();
  },
};

/* ---------- the pages ---------- */

let browser = null;
const problems = [];
async function device(w, { phone = false, beside } = {}) {
  const { chromium, devices } = require('playwright');
  browser = browser || await chromium.launch();
  const { defaultBrowserType, ...small } = devices['iPhone 13'], ctx = beside ? beside.context() : await browser.newContext({ ...(phone ? small : { viewport: { width: 1200, height: 900 } }), reducedMotion: 'reduce', permissions: ['clipboard-read', 'clipboard-write'], extraHTTPHeaders: { 'x-forwarded-for': `10.1.0.${++address}` } });
  const p = await ctx.newPage();
  p.setDefaultTimeout(12000); if (!beside) await p.clock.install();
  p.on('pageerror', e => problems.push(e.stack || e.message));
  p.on('console', m => { if (m.type() === 'error' && !/api\/|daily\//.test(m.location().url)) problems.push(`${m.text()} ${m.location().url}`); });
  Object.assign(p, {
    go: async hash => { await p.goto(w.base + (hash ? '#' + hash : '')); await p.waitForFunction(() => Store.auth && Store.status !== 'connecting'); },
    is: s => p.waitForFunction(s => Store.status === s, s),
    finish: (game, s) => p.evaluate(([g, s]) => { Store.finish(Core.dayKey(), g, s, [['x', 1]], [{ game: g, i: 'abc123', u: ['heme.anemia'], d: ['path'], ok: 1 }]); }, [game, s]),
    scores: () => p.evaluate(() => Object.fromEntries(Object.entries(Store.state.days[Core.dayKey()] || {}).map(([g, r]) => [g, r.s]))),
    fits: async what => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${what} is too wide`),
    async signIn(name, password = PASS) { await p.go('account'); await p.fill('#signin-name', name); await p.fill('#signin-password', password); await p.click('#signin-go'); await p.waitForSelector('#whoami'); },
    async join(name) { await p.go('account'); await p.click('#to-up'); await p.fill('#join-name', name); await p.fill('#join-password', PASS); await p.click('#join-go'); await p.waitForSelector('#recovery-code'); },
  });
  return p;
}
const pages = {
  async 'joining brings along what was played, and shows the code once'(w) {
    const p = await device(w, { phone: true }); await p.go(''); await p.finish('oncall', 88); assert.equal(await p.textContent('#who'), 'Sign in');
    await p.join('Dr Rao'); await p.fits('the recovery code'); if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/account-code.png', fullPage: true });
    const code = await p.textContent('#recovery-code'); await p.click('#copy-code'); assert.equal(await p.evaluate(() => navigator.clipboard.readText()), code);
    await p.is('synced'); assert.equal(await p.textContent('#who'), 'Rao'); assert.equal((await w.sql('select points from scores where period = $1', ['d-' + today]))[0].points, 88);
    await p.click('#code-done'); assert.equal(await p.locator('#recovery-code').count(), 0); await p.reload(); await p.waitForSelector('#whoami'); assert.equal(await p.locator('#recovery-code').count(), 0);
    if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/account-mine.png', fullPage: true });
    await p.go('board'); await p.waitForSelector('.table .me'); assert.match(await p.textContent('.table .me'), /Dr Rao \(you\).*88/); await p.fits('the leaderboard');
    const q = await device(w); await q.go('board'); await q.waitForSelector('.table li'); assert.match(await q.textContent('.table'), /Dr Rao.*88.*Sign in and your score goes up here too/);
  },
  async 'a unit of the day, on two devices and against somebody else'(w) {
    const a = await device(w, { phone: true }), b = await device(w), ben = visitor(w.base), set = `${today}-cardio.valve`; await ben.join('Ben'); await ben.post('save', { rev: 0, record: record({ [set]: { oncall: 30 }, [today]: { oncall: 99 } }) });
    await a.join('Ann'); await a.click('#code-done'); await a.is('synced'); await a.evaluate(set => { Store.finish(set, 'oncall', 45, [['x', 1]], [{ game: 'oncall', i: 'abc123', u: ['cardio.valve'], d: ['path'], ok: 1 }], 'k1'); }, set); await a.is('synced');
    await a.go('unit-cardio.valve'); await a.waitForSelector('#room-oncall.done'); assert.match(await a.textContent('#room-oncall'), /45 of 100/); await a.click('#go-board'); await a.waitForSelector('.table .me'); assert.deepEqual(await a.locator('.table .who b').allTextContents(), ['Ann (you)', 'Ben']); assert.equal(await a.getAttribute('#set-cardio-valve', 'aria-current'), 'true'); await a.fits('the leaderboard of a unit'); if (process.env.SHOTS) await a.screenshot({ path: process.env.SHOTS + '/account-unit.png', fullPage: true });
    await a.click('#set-exam'); await a.waitForFunction(() => location.hash === '#board' && document.querySelectorAll('.table .who').length === 1); assert.match(await a.textContent('.table'), /Ben.*99/, 'the whole exam is another matter');
    /* The other device knows of it, and a unit is played only once a day. */
    await b.signIn('Ann'); await b.is('synced'); await b.go('oncall-cardio.valve'); await b.waitForSelector('.score .figure'); assert.match(await b.textContent('.score'), /45 of 100/); await b.go('board-cardio.valve'); await b.click('#span-all'); await b.waitForSelector('.table .me'); assert.match(await b.textContent('.table .me'), /45/); assert.equal(await b.locator('.table .who').count(), 2);
  },
  async 'two devices keep each other up to date'(w) {
    const a = await device(w), b = await device(w); await a.join('Both Hands'); await a.finish('oncall', 40); await a.is('synced');
    await b.signIn('both hands'); await b.is('synced'); assert.deepEqual(await b.scores(), { oncall: 40 });
    await b.finish('workup', 77); await b.is('synced'); await a.finish('assay', 66); await a.waitForFunction(() => Store.status === 'synced' && Object.keys(Store.state.days[Core.dayKey()]).length === 3);
    /* Back to a page that was left open. */
    await b.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => window.away }); window.away = true; document.dispatchEvent(new Event('visibilitychange')); });
    await a.finish('cascade', 55); await a.is('synced'); await b.clock.fastForward(120000); await b.evaluate(() => { window.away = false; document.dispatchEvent(new Event('visibilitychange')); });
    await b.waitForFunction(() => (Store.state.days[Core.dayKey()] || {}).cascade); assert.deepEqual(await b.scores(), { oncall: 40, workup: 77, assay: 66, cascade: 55 });
    /* Someone else on the same browser starts with a clean sheet. */
    await b.go('account'); await b.click('#signout'); await b.waitForSelector('#signin'); assert.deepEqual(await b.scores(), {}); await b.join('Other Person'); assert.deepEqual(await b.scores(), {});
  },
  async 'settings of two devices come together'(w) {
    const a = await device(w), b = await device(w); await a.join('Tidy'); await b.signIn('Tidy'); await a.is('synced'); await b.is('synced');
    await a.evaluate(() => Store.setPref('f.oncall', { deck: ['fa'] })); await b.evaluate(() => { Store.setPref('look', { skin: 3 }); Store.setPref('f.rounds', { deck: ['sk'] }); });
    for (const p of [a, b]) { await p.finish(p === a ? 'oncall' : 'workup', 50); await p.is('synced'); }
    await a.finish('assay', 50); await a.waitForFunction(() => Store.status === 'synced' && Store.pref('look'));
    assert.deepEqual(await a.evaluate(() => [Store.pref('f.oncall'), Store.pref('look'), Store.pref('f.rounds')]), [{ deck: ['fa'] }, { skin: 3 }, { deck: ['sk'] }]);
  },
  async 'two tabs of one browser'(w) {
    const a = await device(w), b = await device(w, { beside: a }), name = (p, x) => p.waitForFunction(x => (Store.user ? Store.user.name : '') === x, x); await a.go(''); await b.go('');
    await a.finish('oncall', 40); await b.waitForFunction(() => Store.state.days[Core.dayKey()]); assert.deepEqual(await b.scores(), { oncall: 40 }, 'what one tab knows, the other knows');
    await a.join('First Tab'); await a.is('synced'); await name(b, 'First Tab'); await b.is('synced');
    await b.finish('workup', 60); await b.is('synced'); await a.waitForFunction(() => Object.keys(Store.state.days[Core.dayKey()]).length === 2); await a.finish('assay', 70); await a.is('synced');
    assert.equal((await w.sql('select points from scores where period = $1', ['d-' + today]))[0].points, 170);
    /* The next player at this computer. The first one's tab does not mix the two. */
    await a.go('account'); await a.click('#signout'); await a.waitForSelector('#signin'); await name(b, ''); assert.deepEqual(await b.scores(), {});
    await a.join('Second Tab'); await a.is('synced'); await name(b, 'Second Tab'); await b.is('synced'); await b.finish('oncall', 9); await b.is('synced');
    assert.deepEqual(await w.sql('select p.name, s.points from scores s join players p on p.id = s.player where period = $1 order by 1', ['d-' + today]), [{ name: 'First Tab', points: 170 }, { name: 'Second Tab', points: 9 }]);
  },
  async 'signing out loses nothing'(w) {
    const p = await device(w); await p.join('Careful'); await p.click('#code-done'); await p.is('synced'); await p.finish('oncall', 40); await p.is('synced');
    await w.stop(); await p.finish('workup', 50); await p.is('offline'); await p.click('#signout'); await p.waitForFunction(() => /not saved yet/.test(document.querySelector('main').textContent)); assert.deepEqual(await p.scores(), { oncall: 40, workup: 50 });
    await w.again(); await p.click('#signout'); await p.waitForSelector('#signin'); assert.deepEqual(await p.scores(), {});
    /* What is played before signing in again counts as well. */
    await p.finish('assay', 60); await p.signIn('Careful'); await p.is('synced'); assert.deepEqual(await p.scores(), { oncall: 40, workup: 50, assay: 60 });
    assert.equal((await w.sql('select points from scores where period = \'all\''))[0].points, 150);
  },
  async 'signed out from afar'(w) {
    const p = await device(w); await p.join('Far Away'); await p.click('#code-done'); await p.finish('oncall', 30); await p.is('synced');
    await w.sql('delete from sessions'); await p.finish('workup', 60); await p.waitForSelector('#signin'); assert.match(await p.textContent('main'), /You were signed out/); assert.deepEqual(await p.scores(), { oncall: 30, workup: 60 }, 'nothing is lost');
    await p.fill('#signin-name', 'Far Away'); await p.fill('#signin-password', PASS); await p.click('#signin-go'); await p.waitForSelector('#whoami'); await p.is('synced');
    assert.equal((await w.sql('select points from scores where period = $1', ['d-' + today]))[0].points, 90);
    await w.sql('delete from sessions'); await p.reload(); await p.waitForSelector('#signin'); assert.match(await p.textContent('main'), /You were signed out/);
  },
  async 'the server goes away and comes back'(w) {
    const p = await device(w); await p.join('Night Shift'); await p.click('#code-done'); await p.is('synced'); await w.stop();
    await p.finish('oncall', 91); await p.is('offline'); assert.match(await p.textContent('#status'), /offline/);
    await w.again(); await p.clock.fastForward(40000); await p.is('synced'); assert.equal((await w.sql('select points from scores where period = \'all\''))[0].points, 91);
  },
  async 'mistakes are explained'(w) {
    await visitor(w.base).join('Taken'); const p = await device(w), note = f => p.waitForFunction(f => { const t = document.querySelector(`#${f} .note`).textContent; return t && !/moment/.test(t); }, f).then(() => p.textContent(`#${f} .note`));
    await p.go('account'); await p.fill('#signin-name', 'Taken'); await p.fill('#signin-password', 'not this one'); await p.click('#signin-go'); assert.match(await note('signin'), /do not match/);
    await p.click('#to-up'); await p.fill('#join-name', 'taken'); await p.fill('#join-password', PASS); await p.click('#join-go'); assert.match(await note('join'), /already has that name/);
    await p.fill('#join-name', 'New One'); await p.fill('#join-password', 'password'); await p.click('#join-go'); assert.match(await note('join'), /too easy/);
    await p.click('#to-in'); await p.click('#to-forgot'); await p.fill('#forgot-name', 'Taken'); await p.fill('#forgot-code', 'ABCD'); await p.fill('#forgot-password', 'a brand new one'); await p.click('#forgot-go'); assert.match(await note('forgot'), /recovery code do not match/);
  },
  async 'a forgotten password, a new one, a new name, and the end'(w) {
    const { code } = await visitor(w.base).join('Old Name'), p = await device(w); await p.go('account'); await p.click('#to-forgot');
    await p.fill('#forgot-name', 'Old Name'); await p.fill('#forgot-code', code.toLowerCase()); await p.fill('#forgot-password', 'second password'); await p.click('#forgot-go'); await p.waitForSelector('#recovery-code'); assert.notEqual(await p.textContent('#recovery-code'), code); await p.click('#code-done');
    await p.fill('#rename-name', 'New Name'); await p.click('#rename-go'); await p.waitForFunction(() => /New Name/.test(document.getElementById('whoami').textContent)); assert.equal(await p.textContent('#who'), 'New');
    await p.click('.keys summary'); await p.fill('#newpass-password', 'second password'); await p.fill('#newpass-next', 'third password'); await p.click('#newpass-go'); await p.waitForFunction(() => /Changed/.test(document.querySelector('#newpass .note').textContent));
    await p.fill('#newcode-password', 'third password'); await p.click('#newcode-go'); await p.waitForSelector('#recovery-code'); await p.click('#code-done');
    await p.finish('oncall', 10); await p.is('synced'); await p.click('#erase'); await p.fill('#erase-form-password', 'third password'); await p.click('#erase-form-go'); await p.waitForSelector('#signin');
    assert.deepEqual(await w.sql('select * from players'), []); assert.deepEqual(await p.scores(), {});
  },
  async 'a group match in three browsers'(w) {
    const [ann, ben, cy] = [await device(w), await device(w, { phone: true }), await device(w)], all = [ann, ben, cy], shot = async (p, n) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/group-${n}.png`, fullPage: true }); };
    /* Ann comes from the front page, Ben has an account and gets the link, Cy types the code. */
    await ann.go(''); await ann.click('#go-group'); await ann.waitForSelector('#group-name'); await ann.click('#group-open'); assert.match(await ann.textContent('#group-note'), /Type a name/); await ann.fill('#group-name', 'Ann'); await ann.click('#group-open'); await ann.waitForSelector('#room-code');
    const code = await ann.textContent('#room-code'); assert.equal(await ann.evaluate(() => location.hash), '#group-' + code); await ann.click('#copy-link'); assert.equal(await ann.evaluate(() => navigator.clipboard.readText()), w.base + '#group-' + code); assert.ok(await ann.isDisabled('#group-start'));
    await ben.join('Dr Rao'); await ben.click('#code-done'); await ben.go('group-' + code); await ben.reload(); await ben.waitForSelector('#group-name'); await ben.waitForFunction(() => document.getElementById('group-name').value === 'Dr Rao'); await ben.fits('the invitation'); await shot(ben, 'invited'); await ben.click('#group-join'); await ben.waitForSelector('#room-code'); await ben.fits('the lobby');
    await cy.go('group'); await cy.waitForSelector('#group-name'); await cy.fill('#group-name', 'Ann'); await cy.fill('#group-code', code.toLowerCase()); await cy.click('#group-join'); await cy.waitForFunction(() => /has this name/.test(document.getElementById('group-note').textContent)); await cy.fill('#group-name', 'Cy'); await cy.click('#group-join'); await cy.waitForSelector('#room-code');
    await ann.waitForFunction(() => document.querySelectorAll('.seats li').length === 3); assert.equal(await cy.locator('#group-start').count(), 0); assert.match(await cy.textContent('.stage'), /Ann chooses the questions/); await shot(ann, 'lobby');
    /* The host chooses, and the choice is remembered. */
    await ann.click('#group-choose'); await ann.click('#f-u-heme'); assert.match(await ann.textContent('.fits'), new RegExp(`Blood and lymph\\. ${fits('heme')} prompts fit`)); await ann.click('#group-start'); await ben.waitForSelector('#rang'); assert.match(await ben.textContent('.turnline'), /3 doctors at the table, 3 cups each\. Questions: Blood and lymph/); await meddle(w, code, s => { s.next = 0; });
    await Promise.all(all.map(p => p.waitForSelector('#group-ask'))); let s = await inside(w, code), it = prompts.get(s.q); for (const p of all) { assert.equal(await p.textContent('#group-ask'), it.q); await p.fits('a prompt'); }
    const who = id => ({ Ann: ann, 'Dr Rao': ben, Cy: cy })[s.seats.find(p => p.id === id).name], holder = who(s.turn), others = all.filter(p => p !== holder), second = who(s.seats[(s.seats.findIndex(p => p.id === s.turn) + 1) % 3].id);
    /* What is typed while waiting is still there when the pager comes. */
    assert.match(await holder.textContent('#turn'), /Your turn/); assert.match(await second.textContent('.turnline'), /You are next/); await second.fill('#group-answer', it.a[1][1]); await second.press('#group-answer', 'Enter'); assert.match(await second.textContent('.answer .note'), /Keep it ready/); await holder.fill('#group-answer', 'qqq nonsense'); await holder.press('#group-answer', 'Enter'); await holder.waitForFunction(() => /not on the list/.test(document.querySelector('.answer .note').textContent)); await shot(holder, 'turn');
    await holder.fill('#group-answer', it.a[0][1]); await holder.click('#group-go'); await second.waitForSelector('.turnline.mine'); assert.equal(await second.inputValue('#group-answer'), it.a[1][1]); await second.press('#group-answer', 'Enter'); for (const p of all) await p.waitForFunction(() => document.querySelectorAll('.heard li').length === 2); assert.deepEqual(await ben.locator('.heard b').allTextContents(), [it.a[1][1], it.a[0][1]]);
    /* A reload keeps the seat. Then it rings. */
    await ben.reload(); await ben.waitForSelector('#group-ask'); assert.equal((await inside(w, code)).seats.length, 3); s = await inside(w, code); const third = who(s.turn); await meddle(w, code, s => { s.ring = 0; }); for (const p of all) await p.waitForSelector('#rang'); assert.match(await third.textContent('.turnline'), /went off on you.*You have 2 cups left/); assert.match(await holder.textContent('.turnline'), /went off on .* has 2 cups left/); assert.match(await ann.textContent('.looked'), /Nobody said:/); await ben.fits('between two prompts'); await shot(ben, 'rang');
    /* The end, and what stays when the winner gets up. */
    const last = s.seats.map(p => p.id).filter(id => id !== s.host)[0], won = who(last), lost = all.filter(p => p !== won);
    for (const id of s.seats.map(p => p.id).filter(id => id !== last)) { await meddle(w, code, s => { s.next = 0; }); await won.waitForSelector('#group-ask'); await meddle(w, code, s => { s.turn = id; s.ring = 0; s.seats.find(p => p.id === id).cups = 1; }); await won.waitForSelector('#rang,#won'); }
    for (const p of all) { await p.waitForSelector('#won'); await p.fits('the end'); } assert.match(await won.textContent('.won'), /You stayed awake/); assert.match(await lost[0].textContent('.won'), /stayed awake.*The last of 3 doctors, after 3 prompts/); assert.equal(await lost[1].locator('.results li').count(), 3); await shot(lost[0], 'over'); await shot(ben, 'over-phone');
    await won.click('#group-leave'); await won.waitForSelector('#group-open'); assert.equal(await won.evaluate(() => location.hash), '#group'); assert.equal(await ann.locator('.results li').count(), 3); assert.equal(await ann.locator('#group-start').textContent(), 'Play again');
    const rest = lost.find(p => p !== ann); await ann.click('#group-leave'); await rest.waitForSelector('#group-start'); assert.equal(await rest.locator('.results li').count(), 3, 'whoever has left stays on the list'); assert.match(await rest.textContent('.won'), /stayed awake/); assert.ok(await rest.isDisabled('#group-start'));
    /* The choice of the last time is there again. */
    await ann.waitForSelector('#group-open'); assert.equal(await ann.inputValue('#group-name'), 'Ann'); await ann.click('#group-open'); await ann.waitForSelector('#room-code'); assert.match(await ann.textContent('.fits'), /Blood and lymph/); assert.deepEqual(await ben.scores(), {}, 'it does not count anywhere');
  },
  async 'a room that is gone, and a server that is away'(w) {
    const p = await device(w), q = doctor(w.base, 'Guest'); await p.go('group'); await p.waitForSelector('#group-name'); await p.fill('#group-name', 'Ann'); await p.click('#group-open'); await p.waitForSelector('#room-code'); const code = await p.textContent('#room-code'); await q.sit(code); await p.waitForFunction(() => document.querySelectorAll('.seats li').length === 2);
    await w.stop(); await p.waitForFunction(() => /connection is lost/.test(document.getElementById('group-lost').textContent)); assert.equal(await p.locator('.seats li').count(), 2, 'the table stays on show'); await w.again(); await p.waitForFunction(() => document.getElementById('group-lost').textContent === '');
    await w.sql('delete from rooms'); await p.waitForSelector('#group-open'); assert.match(await p.textContent('#group-note'), /closed, or you were away too long/); assert.equal(await p.inputValue('#group-code'), code); await p.click('#group-join'); await p.waitForFunction(() => /no room with that code/.test(document.getElementById('group-note').textContent));
    /* Off to another page and back: the seat is still there. */
    await p.click('#group-open'); await p.waitForSelector('#room-code'); const next = await p.textContent('#room-code'); await p.click('#mode-daily'); await p.waitForSelector('#rounds-start'); await p.click('#mode-group'); await p.waitForFunction(c => (document.getElementById('room-code') || {}).textContent === c, next); assert.equal((await inside(w, next)).seats.length, 1);
  },
};

/* ---------- run ---------- */

let bad = 0, n = 0;
const share = /^(\d)\/(\d)$/.exec(only);
for (const [kind, tests] of [['server', server], ['pages', pages]]) {
  if (part && part !== kind) continue;
  for (const [i, [name, f]] of Object.entries(tests).entries()) {
    if (share ? i % share[2] !== share[1] - 1 : !name.includes(only)) continue;
    n++;
    const url = db.make(), pool = new pg.Pool({ connectionString: url, max: 1 }), w = { url, sql: async (q, v) => (await pool.query(q, v)).rows };
    pool.on('error', () => {});
    try {
      Object.assign(w, await site({ DATABASE_URL: url })); while (!/Accounts are on/.test(w.said())) await wait(20);
      await f(w); if (problems.length) throw new Error(problems.splice(0).join('\n'));
      console.log(`ok   ${kind}: ${name}`);
    } catch (e) { bad++; problems.length = 0; console.log(`FAIL ${kind}: ${name}\n     ${(e.stack || e.message).split('\n').slice(0, 14).join('\n     ')}\n     ${w.said ? w.said().slice(-600) : ''}`); }
    /* The pages first: one that is still loading would blame the next test for a server that is gone. */
    if (browser) for (const c of browser.contexts()) await c.close();
    if (w.stop) await w.stop().catch(() => {}); await pool.end();
  }
}
if (browser) await browser.close();
for (const f of closing) f();
await db.stop();
console.log(bad ? `${bad} of ${n} failed` : `all ${n} passed`);
process.exit(bad ? 1 : 0);
