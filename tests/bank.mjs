/* The bank and the dealing: shared days are fixed and do not repeat, the calendar says what the bank says, practice never repeats
   before it has to, filters hold.      node tests/bank.mjs [days]  */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';
const need = createRequire(import.meta.url), root = new URL('../site/', import.meta.url), read = n => JSON.parse(readFileSync(new URL(n + '.json', root), 'utf8'));
const Core = need('../site/js/core.js'), Deal = need('../site/js/deal.js');
const files = new Map(), get = (kind, s) => { const n = `bank/${kind}-${s}`; if (!files.has(n)) files.set(n, existsSync(new URL(n + '.json', root)) ? read(n) : []); return files.get(n); };
const ix = read('bank/index'), traits = read('bank/traits'), maps = read('bank/maps'), net = Deal.network(read('bank/links')), days = +process.argv[2] || 60;
let ran = 0;
const test = async (name, f) => { const t = performance.now(); await f(); ran++; console.log(`ok   ${name}  (${Math.round(performance.now() - t)} ms)`); };

const says = (text, name) => ` ${Core.norm(text)} `.includes(` ${Core.norm(name)} `);
/* Everything the pages rely on in the ten puzzles of a day. */
function sound(d, x) {
  for (const g of Core.GAMES) assert.ok(x[g.key], `${d}: no ${g.key}`);
  assert.equal(x.oncall.length, 10); assert.equal(x.rounds.length, 5); assert.equal(x.workup.c.length, 5); assert.equal(x.tetrads.g.length, 4);
  for (const q of x.oncall) { assert.equal(q.o.length, 4, q.q); assert.equal(new Set(q.o).size, 4, `${d}: ${q.q} ${q.o}`); assert.ok(q.k >= 0 && q.k < 4); assert.ok(q.w || q.t, q.q); if (q.lead) assert.ok(!says(q.q, q.o[q.k]), q.q); }
  for (const c of x.workup.c) assert.ok(!says(c, x.workup.a), c);
  assert.ok(x.crossmatch.words.length >= 6, `${d}: ${x.crossmatch.words.length} words`);
  for (const w of x.crossmatch.words) assert.ok(!says(w.c, w.n), `${w.n}: ${w.c}`);
  assert.ok(traits[x.assay.deck].rows.some(r => r[0] === x.assay.i)); assert.ok(x.assay.c.length === 5);
  assert.ok(maps[x.localize.m].sites.some(s => s.k === x.localize.p));
  /* A short word, a middling one and a long one, each from another system, and neither the topic nor the rest of the note gives it away. */
  const sys = n => n.u.map(u => u.split('.')[0]), before = k => x.dictation.slice(0, k).flatMap(sys);
  assert.equal(x.dictation.length, 3); assert.ok(x.dictation.every((n, k) => sys(n).some(s => !before(k).includes(s))), `${d}: ${x.dictation.map(n => n.u)}`);
  for (const [k, [lo, hi]] of [[5, 6], [7, 7], [8, 9]].entries()) { const { a, q, t } = x.dictation[k]; assert.match(a, /^[a-z]+$/i, `${d}: ${a}`); assert.ok(a.length >= lo && a.length <= hi, `${d}: ${a}`); assert.ok(!says(t, a) && !says(q.join(' … '), a), `${d}: ${t}: ${q.join(a)}`); }
  const { i, from, n } = x.referral, far = Deal.stepsTo(net, net.at.get(i)); assert.equal(far[net.at.get(from)], n, `${d}: the way to ${x.referral.t}`); assert.ok(n > 1 && n < 5); assert.ok(!says(x.referral.q, x.referral.t), x.referral.q);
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
await test('the same day comes out the same for everyone', async () => assert.deepEqual(await Deal.day(span[0], ix, get, traits, net, {}), made[0]));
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
console.log(`\n${ran} passed`);
