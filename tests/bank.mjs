/* The bank and the dealing: shared days are fixed and do not repeat, the calendar says what the bank says, every unit has days of its own,
   practice never repeats before it has to, filters hold.      node tests/bank.mjs [days]  */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';
const need = createRequire(import.meta.url), root = new URL('../site/', import.meta.url), read = n => JSON.parse(readFileSync(new URL(n + '.json', root), 'utf8'));
const Core = need('../site/js/core.js'), Deal = need('../site/js/deal.js');
const { FEW, forDaily, stock, wheel } = await import('../tools/units.mjs');
const files = new Map(), get = (kind, s) => { const n = `bank/${kind}-${s}`; if (!files.has(n)) files.set(n, existsSync(new URL(n + '.json', root)) ? read(n) : []); return files.get(n); };
const ix = read('bank/index'), traits = read('bank/traits'), maps = read('bank/maps'), net = Deal.network(read('bank/links')), days = +process.argv[2] || 60;
let ran = 0;
const test = async (name, f) => { const t = performance.now(); await f(); ran++; console.log(`ok   ${name}  (${Math.round(performance.now() - t)} ms)`); };

/* Browsers sort by methods of their own, and so compare the same things in another order. None of that may show in what everybody gets. */
async function elsewhere(f) {
  const own = Array.prototype.sort;
  Array.prototype.sort = function (by = (a, b) => (String(a) < String(b) ? -1 : +(String(a) > String(b)))) { const out = []; for (const x of this) { let k = out.length; while (k && by(out[k - 1], x) > 0) k--; out.splice(k, 0, x); } out.forEach((x, k) => { this[k] = x; }); return this; };
  try { return await f(); } finally { Array.prototype.sort = own; }
}
const says = (text, name) => ` ${Core.norm(text)} `.includes(` ${Core.norm(name)} `);
/* Everything the pages rely on in the puzzles of one game, whether of the whole exam or of a unit. */
function fair(at, game, x) {
  assert.ok(x.length, `${at}: no ${game}`); const [it] = x;
  if (game === 'oncall') { assert.equal(x.length, 10, at); for (const q of x) { assert.equal(q.o.length, 4, q.q); assert.equal(new Set(q.o).size, 4, `${at}: ${q.q} ${q.o}`); assert.ok(q.k >= 0 && q.k < 4); assert.ok(q.w || q.t, q.q); if (q.lead) assert.ok(!says(q.q, q.o[q.k]), q.q); } }
  if (game === 'rounds') { assert.ok(x.length < 6); for (const q of x) assert.ok(q.a.length > 2, `${at}: ${q.q}`); }
  if (game === 'workup') { assert.equal(it.c.length, 5); for (const c of it.c) assert.ok(!says(c, it.a), c); }
  if (game === 'tetrads') { assert.equal(it.g.length, 4); assert.equal(new Set(it.g.flatMap(g => g[1]).map(Core.norm)).size, 16, `${at}: ${it.g}`); }
  if (game === 'crossmatch') { assert.ok(it.words.length >= 6, `${at}: ${it.words.length} words`); for (const w of it.words) assert.ok(!says(w.c, w.n), `${w.n}: ${w.c}`); }
  if (game === 'assay') { assert.ok(traits[it.deck].rows.some(r => r[0] === it.i)); assert.equal(it.c.length, 5); }
  if (game === 'localize') assert.ok(maps[it.m].sites.some(s => s.k === it.p));
  if (game === 'cascade') assert.ok(it.o.length > 3, `${at}: ${it.o}`);
  /* Neither the topic nor the rest of the note gives the word away. */
  if (game === 'dictation') for (const { a, q, t } of x) { assert.match(a, /^[a-z]{5,9}$/i, at); assert.ok(!says(t, a) && !says(q.join(' … '), a), `${at}: ${t}: ${q.join(a)}`); }
  if (game === 'referral') { const { i, from, n } = it, far = Deal.stepsTo(net, net.at.get(i)); assert.equal(far[net.at.get(from)], n, `${at}: the way to ${it.t}`); assert.ok(n > 1 && n < 5); assert.ok(!says(it.q, it.t), it.q); }
}
/* The ten puzzles of a day of the whole exam. */
function sound(d, x) {
  for (const g of Core.GAMES) fair(d, g.key, [].concat(x[g.key] || []));
  assert.equal(x.rounds.length, 5);
  /* A short word, a middling one and a long one, each from another system. */
  const sys = n => n.u.map(u => u.split('.')[0]), before = k => x.dictation.slice(0, k).flatMap(sys);
  assert.equal(x.dictation.length, 3); assert.ok(x.dictation.every((n, k) => sys(n).some(s => !before(k).includes(s))), `${d}: ${x.dictation.map(n => n.u)}`);
  for (const [k, [lo, hi]] of [[5, 6], [7, 7], [8, 9]].entries()) { const { a } = x.dictation[k]; assert.ok(a.length >= lo && a.length <= hi, `${d}: ${a}`); }
}
/* What a day deals: no two days may have the same. */
const parts = x => [...x.oncall.map(q => q.bits ? `fact ${q.i}:${q.bits}` : `call ${q.i}`), ...x.rounds.map(r => 'rounds ' + r.i), `case ${x.workup.i}:${x.workup.bits}`, 'tetrads ' + x.tetrads.i, ...x.crossmatch.words.map(w => `word ${w.i}:${w.bits}`), 'assay ' + x.assay.i, 'localize ' + x.localize.i, 'cascade ' + x.cascade.i, ...x.dictation.map(n => 'note ' + n.i), 'route ' + x.referral.i];
function once(list) {
  const seen = new Map(), again = [];
  list.forEach((x, i) => { for (const id of parts(x)) { if (seen.has(id)) again.push(`${id} on days ${seen.get(id)} and ${i}`); else seen.set(id, i); } });
  const kinds = again.reduce((m, a) => ({ ...m, [a.split(' ')[0]]: (m[a.split(' ')[0]] || 0) + 1 }), {});
  console.log('     repeats:', Object.keys(kinds).length ? kinds : 'none');
  if (!process.argv.includes('--partial')) assert.equal(again.length, 0, again.slice(0, 5).join('; '));
}

const span = Array.from({ length: days }, (_, i) => Core.addDays(Core.LAUNCH, i)), used = {}, made = [];
await test(`${days} days are dealt, each with all ten games`, async () => { for (const d of span) { const x = await Deal.day(d, ix, get, traits, net, used); sound(d, x); made.push(x); } });
await test('the same day comes out the same for everyone, in every browser', async () => { assert.deepEqual(await Deal.day(span[0], ix, get, traits, net, {}), made[0]); assert.deepEqual(await elsewhere(() => Deal.day(span[0], ix, get, traits, net, {})), made[0]); });
await test('no question comes back among them', () => once(made));

/* The calendar in site/daily is what players really get. */
const calendar = readdirSync(new URL('daily/', root)).sort().flatMap(f => Object.entries(read('daily/' + f.slice(0, -5))));
await test(`the calendar: ${calendar.length} days without a gap, each with all ten games`, () => { calendar.forEach(([d, x], i) => { assert.equal(d, Core.addDays(Core.LAUNCH, i)); sound(d, x); }); });
await test('no question comes back within the calendar', () => once(calendar.map(x => x[1])));
await test('the calendar says what the bank says', () => {
  const all = kind => new Map(ix.systems.flatMap(s => get(kind, s.key)).map(x => [x.i, x])), [cards, calls, rounds, tetrads, localize, cascade] = ['cards', 'calls', 'rounds', 'tetrads', 'localize', 'cascade'].map(all), named = new Map([...cards.values()].map(c => [`${c.k} ${c.n}`, c]));
  for (const [d, x] of calendar) {
    for (const q of x.oncall) if (q.bits) { const c = cards.get(q.i), fact = c.f[q.bits[0]][1]; assert.ok(q.lead ? q.q === fact && q.o[q.k] === c.n : q.o[q.k] === fact, `${d}: ${q.q}`); } else { const c = calls.get(q.i); assert.deepEqual([q.q, q.o[q.k], q.w], [c.q, c.o[0], c.w], d); }
    for (const r of x.rounds) assert.deepEqual(r, rounds.get(r.i), `${d}: ${r.q}`);
    for (const [k, from] of [['tetrads', tetrads], ['localize', localize], ['cascade', cascade]]) assert.deepEqual(x[k], from.get(x[k].i), `${d}: ${k}`);
    const w = cards.get(x.workup.i); assert.deepEqual([x.workup.a, x.workup.c], [w.n, w.c[x.workup.bits[0] - Core.CASE]], `${d}: workup`);
    for (const e of x.crossmatch.words) { const c = cards.get(e.i); assert.equal(e.c, c.f[e.bits[0]][1], `${d}: crossmatch, ${e.n}`); assert.ok(c.z.some(z => z[0] === e.w), `${d}: ${e.w}`); }
    const a = cards.get(x.assay.i); assert.equal(x.assay.n, a.n); for (const t of x.assay.c) assert.ok(a.f.some(f => f[1] === t), `${d}: assay, ${t}`);
    for (const n of x.dictation) { const c = named.get(`${n.k} ${n.t}`); assert.ok(c && Deal.gapsOf(c).some(g => g.i === n.i && c.f[g.bit][1] === n.q.join(n.a)), `${d}: ${n.t}: ${n.q.join(n.a)}`); }
    const g = cards.get(x.referral.i); assert.equal(x.referral.t, g.n); assert.ok(g.f.some(f => f[1] === x.referral.q), `${d}: referral, ${x.referral.q}`);
  }
});
await test('Grand Rounds: every name on the list, typed as it stands, means the answer it is listed for', () => {
  const lexicon = Core.lexiconFrom(read('bank/words')), all = ix.systems.flatMap(s => get('rounds', s.key)), wrong = []; let n = 0;
  for (const x of new Map(all.map(x => [x.i, x])).values()) {
    const names = x.a.map(a => [a[1], ...a[2]]), match = Core.matcher(names, lexicon), own = names.map(l => new Set(l.map(Core.norm)));
    names.forEach(l => l.forEach((name, k) => { const r = match(name); n++; if (r.kind !== 'hit' || !own[r.i].has(Core.norm(name)) || !k && names[r.i] !== l && Core.norm(names[r.i][0]) !== Core.norm(name)) wrong.push(`${x.q}: ${name} -> ${r.i === undefined ? r.kind : names[r.i][0]}`); }));
    const sx = names.findIndex(l => l.some(y => Core.norm(y) === 'syndrome x')); if (sx >= 0 && !own.some(o => o.has('x'))) { assert.equal(match('Syndrome X').i, sx); assert.notEqual(match('x').kind, 'hit', x.q); }
  }
  console.log(`     ${n} names`); assert.deepEqual(wrong, []);
});
await test('Referral: wherever a player goes, a way leads nearer, and the doors stay the same', () => {
  for (const [d, { referral: it }] of calendar) {
    const goal = net.at.get(it.i), far = Deal.stepsTo(net, goal), rand = Core.rng('walk ' + d);
    let here = net.at.get(it.from), back;
    for (let k = 0; k < 12 && here !== goal; k++) {
      const ways = Deal.doors(net, here, far, it.seed, back); assert.deepEqual(Deal.doors(net, here, far, it.seed, back), ways);
      assert.ok(ways.length <= 8 && new Set(ways).size === ways.length && !ways.includes(back)); assert.ok(ways.every(b => net.near[here].has(b)));
      assert.ok(back !== undefined && far[back] < far[here] || ways.some(b => far[b] < far[here]), `${d}: stuck at ${net.names[here]}`);
      [back, here] = [here, ways.length ? ways[Math.floor(rand() * ways.length)] : back];
    }
  }
});

/* Whoever picks a single unit still gets something to play, and what belongs to two units turns up under both. */
await test('every unit has five or more of each written game', () => {
  for (const kind of ['rounds', 'tetrads', 'cascade', 'localize']) {
    const all = new Map(ix.systems.flatMap(s => get(kind, s.key)).map(x => [x.i, x]));
    for (const s of ix.systems) for (const [key] of s.units) {
      const u = `${s.key}.${key}`, there = get(kind, s.key).filter(x => Core.passes(x, { u: [u] }));
      assert.ok(there.length >= 5, `${kind}: ${there.length} in ${u}`); assert.equal(there.length, [...all.values()].filter(x => x.u.includes(u)).length, `${kind}: ${u}`);
    }
  }
});

/* ---------- the units: each has puzzles of its own every day (site/units) ---------- */

const units = ix.systems.map(s => [s.key, ...s.units.map(([k]) => `${s.key}.${k}`)]), turning = Object.assign({}, ...ix.systems.map(s => read('units/' + s.key))), games = Core.GAMES.map(g => g.key);
const entries = w => w[2].split(' ').map(e => { const [i, parts = ''] = e.split(':'); return [i, parts]; }), dealt = (g, d, u) => Deal.unitDay(g, d, u, turning[u], kind => get(kind, u.split('.')[0]), { traits, net });
await test(`${units.flat().length} systems and units: each has on its lists whatever the bank has for it, once`, () => {
  assert.deepEqual(Object.keys(turning), units.flat(), 'npm run daily makes the lists'); const shut = {};
  for (const own of units) {
    const s = own[0], asked = new Map(), files = kind => kind === 'cards' ? get(kind, s).map(forDaily) : get(kind, s);
    for (const u of own) {
      const w = turning[u];
      for (const [kind, list] of Object.entries(stock(u, files, { traits, net }, asked))) {
        const sorted = p => (p.match(kind === 'notes' ? /.{6}/g : /./g) || []).sort().join(), by = l => l.map(([i, p]) => `${i}:${sorted(p)}`).sort();
        if (w[kind]) assert.deepEqual(by(entries(w[kind])), by(list), `${u}: ${kind}. Has npm run daily been run since the bank was built?`); else assert.ok(list.length < FEW, `${u}: ${kind}`);
      }
      for (const g of games) if (!Deal.opens(w).includes(g)) (shut[g] = shut[g] || []).push(u);
    }
  }
  console.log(`     closed in some units: ${Object.entries(shut).map(([g, l]) => `${g} in ${l.length} (${l.join(' ')})`).join(', ') || 'nothing'}`); assert.ok(Object.keys(shut).every(g => g === 'assay'), 'only Assay may be missing in a unit');
});
await test('nothing comes back in a unit before its list has gone round, and then with another question if there is one', () => {
  const left = {};
  for (const [u, all] of Object.entries(turning)) for (const [kind, w] of Object.entries(all)) {
    const [from, places] = w, list = entries(w), per = Math.min(places, list.length), all = Array.from({ length: Math.ceil(3 * list.length / per) }, (_, n) => Deal.turned(w, from + n)).flat();
    all.forEach((e, k) => { assert.equal(e.i, list[k % list.length][0], `${u}: ${kind}`); assert.equal(e.round, Math.floor(k / list.length)); });
    (left[kind] = left[kind] || []).push(Math.floor(list.length / per));
  }
  console.log(`     days until a list has gone round, least and middle: ${Object.entries(left).map(([k, l]) => `${k} ${l.sort((a, b) => a - b)[0]}/${l[l.length >> 1]}`).join(', ')}`);
  for (const kind of ['calls', 'rounds', 'tetrads', 'localize', 'cascade', 'cases', 'assay', 'goals', 'notes']) assert.ok(left[kind][0] >= FEW, `${kind}: ${left[kind][0]} days`);
});
const trial = [Core.dayKey(), Core.addDays(Core.dayKey(), 40)], seen = new Map();
await test('every game of every unit deals sound puzzles from the unit alone', async () => {
  for (const u of units.flat()) for (const [k, d] of trial.entries()) for (const g of Deal.opens(turning[u])) {
    if (k && (g === 'referral' || g === 'crossmatch')) continue;   /* the slow ones only once */
    const x = await dealt(g, d, u), at = `${u}, ${d}`, due = Deal.due(g, d, turning[u]); fair(at, g, x); seen.set(`${u} ${d} ${g}`, JSON.stringify(x));
    /* due() names what is dealt, so that practice can keep away from it. */
    for (const it of g === 'crossmatch' ? x[0].words : x) { assert.ok(Core.passes(it, { u: [u] }), `${at}: ${g} ${it.i}`); assert.ok(due.some(i => i === it.i || i === `${it.i}:${it.bits}` || g === 'oncall' && i.startsWith(it.i)), `${at}: ${g} ${it.i}`); }
  }
});
await test('and the same ones for everybody who picks the unit that day, in every browser, but others in another unit', async () => {
  for (const u of ['heme.anemia', 'cardio', 'stats.design']) for (const g of Deal.opens(turning[u])) assert.equal(JSON.stringify(await dealt(g, trial[0], u)), seen.get(`${u} ${trial[0]} ${g}`), `${u}: ${g}`);
  for (const u of units.flat()) for (const g of Deal.opens(turning[u])) assert.equal(await elsewhere(async () => JSON.stringify(await dealt(g, trial[0], u))), seen.get(`${u} ${trial[0]} ${g}`), `${u}: ${g} in another browser`);
  const oncall = units.flat().map(u => seen.get(`${u} ${trial[0]} oncall`)); assert.equal(new Set(oncall).size, oncall.length);
});
await test('a bank that has grown changes nothing that is being played', () => {
  const list = Array.from({ length: 23 }, (_, k) => ['topic' + (k + 10), 'abcd', k % 3 ? 'H' : 'L']), had = wheel(undefined, list, 3, 'test', 5), now = 5 + 9;   /* in the second round */
  assert.equal(wheel(had, list, 3, 'test', now), had, 'nothing new, nothing written');
  const lost = ['topic14', 'topic25'], more = [...list.filter(([i]) => !lost.includes(i)).map(([i, p, y]) => i === 'topic20' ? [i, 'abcde', y] : [i, p, y]), ['new1', 'ab', 'H'], ['new2', '', 'L']], next = wheel(had, more, 3, 'test', now);
  const line = (w, n) => Array.from({ length: n }, (_, k) => Deal.turned(w, now + k)).flat().map(e => [e.i, e.parts && e.parts[(e.round % e.parts.length + e.parts.length) % e.parts.length]]);
  const before = line(had, 8).slice(0, 23).filter(([i]) => !lost.includes(i)), after = line(next, 8).slice(0, 23); assert.deepEqual(after.slice(0, 21), before); assert.deepEqual(after.slice(21).map(x => x[0]).sort(), ['new1', 'new2']);
  /* The day that is being played, when it has lost nothing, is the very same. */
  const today = Deal.turned(had, now).map(e => e.i), kept = list.filter(([i]) => today.includes(i) || i < 'topic22'); assert.deepEqual(Deal.turned(wheel(had, kept, 3, 'test', now), now).map(e => e.i), today);
});

/* Practice runs in a small copy of the page: a fake fetch over the same files, and a store without a browser. */
const page = () => {
  const box = { Core, Deal, performance, console, setTimeout, fetch: async n => existsSync(new URL(n, root)) ? { ok: true, json: async () => JSON.parse(readFileSync(new URL(n, root), 'utf8')) } : { ok: false, status: 404 }, Store: { state: Core.emptyState(), get canSave() { return false; } } };
  vm.createContext(box);
  vm.runInContext(readFileSync(new URL('js/bank.js', root), 'utf8') + '\nthis.Bank = Bank;', box);
  return box;
};
const all = f => ({ deck: [], u: [], d: [], y: [], miss: false, ...f });
const play = async (box, game, f, rounds, k = 1) => {
  const { next, size } = await box.Bank.practice(game, all(f)), out = [];
  for (let i = 0; i < rounds; i++) {
    const items = await next(k); assert.ok(items.length, `${game}: nothing left after ${i} rounds`); out.push(items);
    for (const it of items) Core.addMarks(box.Store.state, 'test', game === 'crossmatch' ? it.words.map(w => ({ game, i: w.i, bits: w.bits, u: w.u, d: w.d, ok: 1 })) : [{ game: game === 'oncall' ? 'calls' : game, i: it.i, bits: it.bits, u: it.u, d: it.d, ok: 1 }], Date.now());
  }
  return { out, size };
};
const idOf = x => x.i + (x.bits ? ':' + x.bits : '');
for (const [game, f, rounds, k] of [['oncall', {}, 30, 10], ['oncall', { u: ['heme.anemia'] }, 12, 10], ['rounds', { u: ['heme'] }, 12, 1], ['workup', {}, 40, 1], ['workup', { u: ['heme'] }, 25, 1], ['tetrads', { u: ['heme'] }, 14, 1], ['crossmatch', { u: ['heme'] }, 10, 1], ['crossmatch', { u: ['heme.anemia'] }, 4, 1], ['assay', { d: ['micro'] }, 20, 1], ['localize', { u: ['neuro'] }, 30, 1], ['cascade', {}, 8, 1], ['dictation', { u: ['heme'] }, 60, 1], ['dictation', { d: ['micro'], y: ['H'] }, 40, 1], ['referral', { u: ['heme'] }, 25, 1], ['referral', {}, 25, 1]]) {
  await test(`practice: ${game} ${JSON.stringify(f)}`, async () => {
    const box = page(), { out, size } = await play(box, game, f, rounds, k), flat = out.flat(), ids = game === 'crossmatch' ? flat.flatMap(x => x.words.map(idOf)) : flat.filter(x => x.i).map(idOf);
    const twice = ids.length - new Set(ids).size;
    console.log(`     ${ids.length} dealt, ${twice} twice, ${size} in the bank for this choice`);
    if (ids.length < size * 0.6) assert.equal(twice, 0, 'came back too early');
    if (game !== 'crossmatch') for (const x of flat) if (x.i) assert.ok(Core.passes(x, all(f)), 'outside the filter');
  });
}
/* Until it is played, what a unit deals today stays out of practice in that unit. */
await test('practice keeps away from what the chosen unit deals today', async () => {
  const today = Core.dayKey(), week = calendar.filter(([d]) => d >= today && Core.weekOf(d) === Core.weekOf(today)); let tried = 0;
  for (const u of ['heme.anemia', 'cardio.valve', 'neuro.tumor']) for (const g of ['localize', 'cascade', 'tetrads', 'rounds']) {
    const box = page(), items = await box.Bank.ofUnit(today, u, g), list = get(g, u.split('.')[0]).filter(x => Core.passes(x, { u: [u] })), old = Core.tickOf(Date.now()) - 9000, state = box.Store.state;
    if (items.some(it => week.some(([, x]) => [].concat(x[g]).some(y => y.i === it.i)))) continue;   /* it is one of the whole exam's as well */
    state.seen[g] = Object.fromEntries(list.filter(x => !items.some(it => it.i === x.i)).map(x => [x.i, old])); tried++;
    for (let k = 0; k < 6; k++) { const [x] = await (await box.Bank.practice(g, all({ u: [u] }))).next(1); assert.ok(!items.some(it => it.i === x.i), `${u}: ${g}`); }
    state.units[Core.setName(today, u)] = { [g]: { s: 50, at: Date.now() } }; const [x] = await (await box.Bank.practice(g, all({ u: [u] }))).next(1); assert.ok(items.some(it => it.i === x.i), `${u}: ${g}, now the only one that is new`);
  }
  assert.ok(tried > 8, `${tried} tried`);
});
console.log(`\n${ran} passed`);
