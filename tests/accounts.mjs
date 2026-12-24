/* Accounts from end to end: the real server and the real pages against a real Postgres, all on this machine.
     node tests/accounts.mjs [server|pages] [part of a test's name]      needs Postgres, and Playwright for the pages */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer, request } from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { accounts } from '../accounts.mjs';
import { freePort, start } from './postgres.mjs';
const require = createRequire(import.meta.url), Core = require('../site/js/core.js'), [, , part = '', only = ''] = process.argv;
const today = new Date().toISOString().slice(0, 10), week = 'w-' + Core.weekOf(today), PASS = 'correct horse battery', wait = ms => new Promise(ok => setTimeout(ok, ms));
const db = await start(), closing = [];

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
/* A record with some finished puzzles: record({ '2026-12-24': { oncall: 80 } }) */
function record(days, { device = 'dev1', pts, marks = [] } = {}) {
  const r = Core.emptyState();
  let sum = 0;
  for (const [day, games] of Object.entries(days)) for (const [g, s] of Object.entries(games)) { (r.days[day] || (r.days[day] = {}))[g] = { s, at: 1766500000000, d: ['x'] }; sum += s; }
  r.stat[device] = { pts: pts ?? sum, n: Math.max(1, Math.ceil((pts ?? sum) / 50)), sys: { heme: [1, 2] }, d: {} };
  Core.addMarks(r, device, marks, Date.now(), 0);
  return r;
}
const mark = (i, ok = 1) => ({ game: 'oncall', i, u: ['heme.anemia'], d: ['path'], ok });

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
      "seen":{"__proto__":{"polluted":5},"oncall":{"good01":7,"__proto__":3,"<script>":1,"good02":1e12,"good06":-2e9}},"topic":{"__proto__":[1,2,3],"good03":[1,0,5],"good04":[1,2],"good05":"x"},"stat":{"__proto__":{"pts":1,"n":1},"dev1":{"pts":50,"n":1,"sys":{"__proto__":[1,1],"heme":[1,1]},"d":[]},"dev2":{"pts":1e9,"n":1}},"prefs":{"at":1,"__proto__":[1,2],"look":[7,{"skin":3,"hair":"<b>","beard":true}],"noclock":[9e13,true],"f.oncall":[8,"${'x'.repeat(5000)}"]},"more":1}}`;
    const local = accounts({ url: w.url, log: { log() {}, error() {} } }), here = createServer((q, s) => local.handle(q, s, new URL(q.url, 'http://x'))).listen(0);
    v.ask2 = visitor(`http://127.0.0.1:${here.address().port}/`); v.ask2.cookie = v.cookie;
    assert.equal((await v.ask2.post('save', bad)).rev, 1); assert.equal({}.polluted, undefined); assert.equal({}.oncall, undefined); assert.deepEqual(Object.keys(Object.prototype), []);
    here.close(); await local.close();
    const { record: r } = await v.get('me'), tick = r.seen.oncall.good06; assert.ok(tick < 0 && Math.abs(Math.abs(tick) - Core.tickOf(Date.now())) < 2, 'nothing was answered in the future');
    assert.deepEqual(r, { v: 2, days: { [today]: { oncall: { s: 100, at: 5 } } }, seen: { oncall: { good01: 7, good06: tick } }, topic: { good03: [1, 0, 5] }, stat: { dev1: { pts: 50, n: 1, sys: { heme: [1, 1] }, d: {} } }, prefs: { look: [7, { skin: 3, hair: '<b>', beard: true }], noclock: [1, true] } });
    assert.deepEqual((await v.get('board?period=all')).rows, [{ me: true, name: 'Mallory', rank: 0, look: { skin: 3, beard: true }, total: 50, games: 1, place: 1 }]);
    for (const x of [null, {}, { v: 1 }, 'x']) refused(await v.post('save', { rev: 0, record: x }), 400, 'bad-record');
    refused(await v.post('save', { rev: 0, record: { v: 2, topic: Object.fromEntries(Array.from({ length: 60001 }, (_, i) => ['t' + (10000 + i), 1])) } }), 413, 'too-big');
    const long = record({ '2026-01-05': { oncall: 10 }, [today]: { oncall: 100 } }); await v.post('save', { rev: 0, record: long });
    const after = (await v.get('me')).record; assert.deepEqual([after.days['2026-01-05'].oncall.d, after.days['2026-01-05'].oncall.s], [undefined, 10], 'old answers go, scores stay');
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
  async 'how often each answer was given'(w) {
    const bank = require(`../site/daily/${Core.weekOf(today)}.json`)[today].rounds, [q] = bank, [other] = require('../site/bank/rounds-heme.json').filter(x => !bank.some(y => y.i === x.i)), code = n => Core.hash(Core.norm(n)).toString(36), [x, y] = q.a.map(a => code(a[1]));
    const a = visitor(w.base), b = visitor(w.base); await a.join('Voter One'); await b.join('Voter Two');
    await a.post('vote', { picks: { [q.i]: x, nonsuch: x, [bank[1].i]: 'zzzzzz' } }); await a.post('vote', { picks: { [q.i]: y } }); await b.post('vote', { picks: { [q.i]: x } });
    await a.post('vote', { picks: { [other.i]: code(other.a[0][1]) } }); assert.equal((await w.sql('select * from votes')).length, 2, 'only the puzzles of these days are open');
    assert.deepEqual((await visitor(w.base).get(`counts?of=${q.i},${bank[1].i},nonsuch`)).counts, { [q.i]: { n: 2, by: { [x]: 2 } } });
    refused(await visitor(w.base).post('vote', { picks: { [q.i]: x } }), 401, 'signed-out');
    await a.post('report', { item: q.i, text: ' Should\ncount ' }); await a.post('report', { item: q.i, text: 'This should' }); refused(await a.post('report', { item: '../x', text: 'x' }), 400, 'bad-report');
    assert.deepEqual((await w.sql('select item, text from reports')), [{ item: q.i, text: 'This should' }]);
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
    for (const [p, how] of [['', 'no-cache'], ['js/core.js', 'no-cache'], ['style.css', 'no-cache'], [`daily/${Core.weekOf(today)}.json`, 'public, max-age=300, stale-while-revalidate=86400']]) { const r = await v.ask(p); assert.deepEqual([r.status, r.headers['cache-control']], [200, how], p); assert.equal((await v.ask(p, { headers: { 'if-none-match': r.headers.etag } })).status, 304); }
    for (const p of ['accounts.mjs', '../accounts.mjs', '%2e%2e/tables.sql', '..%2f.replit', '.env', 'js/', 'js/core.js/x.js', 'x'.repeat(300) + '.js', 'a%00.js', '%E0%A4%A']) assert.equal((await v.ask(p)).status, 404, p);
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
};

/* ---------- run ---------- */

let bad = 0, n = 0;
for (const [kind, tests] of [['server', server], ['pages', pages]]) {
  if (part && part !== kind) continue;
  for (const [name, f] of Object.entries(tests)) {
    if (!name.includes(only)) continue;
    n++;
    const url = db.make(), pool = new pg.Pool({ connectionString: url, max: 1 }), w = { url, sql: async (q, v) => (await pool.query(q, v)).rows };
    pool.on('error', () => {});
    try {
      Object.assign(w, await site({ DATABASE_URL: url })); while (!/Accounts are on/.test(w.said())) await wait(20);
      await f(w); if (problems.length) throw new Error(problems.splice(0).join('\n'));
      console.log(`ok   ${kind}: ${name}`);
    } catch (e) { bad++; problems.length = 0; console.log(`FAIL ${kind}: ${name}\n     ${(e.stack || e.message).split('\n').slice(0, 14).join('\n     ')}\n     ${w.said ? w.said().slice(-600) : ''}`); }
    if (w.stop) await w.stop().catch(() => {}); await pool.end();
    if (browser) for (const c of browser.contexts()) await c.close();
  }
}
if (browser) await browser.close();
for (const f of closing) f();
await db.stop();
console.log(bad ? `${bad} of ${n} failed` : `all ${n} passed`);
process.exit(bad ? 1 : 0);
