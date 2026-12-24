/* The bank and the dealing: shared days are fixed and do not repeat, practice never repeats before it has to, filters hold.
   node tests/bank.mjs [days]  */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import vm from 'node:vm';
const need = createRequire(import.meta.url), root = new URL('../site/', import.meta.url), read = n => JSON.parse(readFileSync(new URL(n + '.json', root), 'utf8'));
const Core = need('../site/js/core.js'), Deal = need('../site/js/deal.js');
const files = new Map(), get = (kind, s) => { const n = `bank/${kind}-${s}`; if (!files.has(n)) files.set(n, existsSync(new URL(n + '.json', root)) ? read(n) : []); return files.get(n); };
const ix = read('bank/index'), traits = read('bank/traits'), maps = read('bank/maps'), days = +process.argv[2] || 60;
let ran = 0;
const test = async (name, f) => { const t = performance.now(); await f(); ran++; console.log(`ok   ${name}  (${Math.round(performance.now() - t)} ms)`); };

const span = Array.from({ length: days }, (_, i) => Core.addDays(Core.LAUNCH, i)), used = {}, made = [];
await test(`${days} days are dealt, each with all eight games`, async () => {
  for (const d of span) {
    const x = await Deal.day(d, ix, get, traits, used);
    for (const g of Core.GAMES) assert.ok(x[g.key], `${d}: no ${g.key}`);
    assert.equal(x.oncall.length, 10); assert.equal(x.rounds.length, 5); assert.equal(x.workup.c.length, 5); assert.equal(x.tetrads.g.length, 4);
    for (const q of x.oncall) { assert.equal(q.o.length, 4, q.q); assert.equal(new Set(q.o).size, 4, `${d}: ${q.q} ${q.o}`); assert.ok(q.k >= 0 && q.k < 4); assert.ok(q.w || q.t, q.q); }
    assert.ok(x.crossmatch.words.length >= 6, `${d}: ${x.crossmatch.words.length} words`);
    assert.ok(traits[x.assay.deck].rows.some(r => r[0] === x.assay.i)); assert.ok(x.assay.c.length === 5);
    assert.ok(maps[x.localize.m].sites.some(s => s.k === x.localize.p));
    made.push(x);
  }
});
await test('the same day comes out the same for everyone', async () => assert.deepEqual(await Deal.day(span[0], ix, get, traits, {}), made[0]));
await test('no question comes back within the calendar', () => {
  const seen = new Map(), again = [];
  made.forEach((x, i) => {
    const ids = [...x.oncall.map(q => q.bits ? `fact ${q.i}:${q.bits}` : `call ${q.i}`), ...x.rounds.map(r => 'rounds ' + r.i), `case ${x.workup.i}:${x.workup.bits}`, 'tetrads ' + x.tetrads.i, ...x.crossmatch.words.map(w => `word ${w.i}:${w.bits}`), 'assay ' + x.assay.i, 'localize ' + x.localize.i, 'cascade ' + x.cascade.i];
    for (const id of ids) { if (seen.has(id)) again.push(`${id} on days ${seen.get(id)} and ${i}`); else seen.set(id, i); }
  });
  const kinds = again.reduce((m, a) => ({ ...m, [a.split(' ')[0]]: (m[a.split(' ')[0]] || 0) + 1 }), {});
  console.log('     repeats:', Object.keys(kinds).length ? kinds : 'none');
  if (!process.argv.includes('--partial')) assert.equal(again.length, 0, again.slice(0, 5).join('; '));
});
await test('a clue never names its answer', () => {
  for (const x of made) {
    const has = (text, names) => names.some(n => ` ${Core.norm(text)} `.includes(` ${Core.norm(n)} `));
    for (const q of x.oncall) if (q.lead) assert.ok(!has(q.q, [q.o[q.k]]), q.q);
    for (const c of x.workup.c) assert.ok(!has(c, [x.workup.a]), c);
    for (const w of x.crossmatch.words) assert.ok(!has(w.c, [w.n]), `${w.n}: ${w.c}`);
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
for (const [game, f, rounds, k] of [['oncall', {}, 30, 10], ['oncall', { u: ['heme.anemia'] }, 12, 10], ['rounds', { u: ['heme'] }, 12, 1], ['workup', {}, 40, 1], ['workup', { u: ['heme'] }, 25, 1], ['tetrads', { u: ['heme'] }, 14, 1], ['crossmatch', { u: ['heme'] }, 10, 1], ['crossmatch', { u: ['heme.anemia'] }, 4, 1], ['assay', { d: ['micro'] }, 20, 1], ['localize', { u: ['neuro'] }, 30, 1], ['cascade', {}, 8, 1]]) {
  await test(`practice: ${game} ${JSON.stringify(f)}`, async () => {
    const box = page(), { out, size } = await play(box, game, f, rounds, k), flat = out.flat(), ids = game === 'crossmatch' ? flat.flatMap(x => x.words.map(idOf)) : flat.filter(x => x.i).map(idOf);
    const twice = ids.length - new Set(ids).size;
    console.log(`     ${ids.length} dealt, ${twice} twice, ${size} in the bank for this choice`);
    if (ids.length < size * 0.6) assert.equal(twice, 0, 'came back too early');
    if (game !== 'crossmatch') for (const x of flat) if (x.i) assert.ok(Core.passes(x, all(f)), 'outside the filter');
  });
}
console.log(`\n${ran} passed`);
