/* Deals the shared puzzles ahead of time: site/daily/<monday>.json holds the days of one week.
     node tools/schedule.mjs [weeks]          make or lengthen the calendar (52 weeks unless told otherwise)
     node tools/schedule.mjs --from 2027-02-01   deal again from that Monday on, for example after the bank has grown
   Weeks that are there already stay exactly as they are, because people may have played them. */
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
const need = createRequire(import.meta.url), site = new URL('../site/', import.meta.url), read = n => JSON.parse(readFileSync(new URL(n + '.json', site), 'utf8'));
const Core = need('../site/js/core.js'), Deal = need('../site/js/deal.js'), at = process.argv.indexOf('--from');
const from = at > 0 ? Core.weekOf(process.argv[at + 1]) : '9999', weeks = +process.argv.slice(2).find(a => /^\d+$/.test(a)) || 52;
/* The shared Dictation asks only for words that a reader has found worth asking for (content/read-mentions.txt). */
const readers = new Set(readFileSync(new URL('../content/read-mentions.txt', import.meta.url), 'utf8').split('\ngaps\n')[1].split(/\s+/));
const files = new Map(), get = (kind, s) => {
  const n = `bank/${kind}-${s}`;
  if (!files.has(n)) files.set(n, !existsSync(new URL(n + '.json', site)) ? [] : kind === 'cards' ? read(n).map(c => readers.has(c.i) ? c : { ...c, g: [] }) : read(n));
  return files.get(n);
};
const ix = read('bank/index'), traits = read('bank/traits'), net = Deal.network(read('bank/links')), used = {}, take = (kind, x) => (used[kind] = used[kind] || new Set()).add(x);
mkdirSync(new URL('daily/', site), { recursive: true });
/* What the weeks that stay have used already. */
const kept = readdirSync(new URL('daily/', site)).filter(f => /^\d{4}-\d\d-\d\d\.json$/.test(f)).map(f => f.slice(0, 10)).filter(w => w < from).sort();
for (const w of kept) for (const d of Object.values(read('daily/' + w))) {
  for (const q of d.oncall) take(q.bits ? 'facts' : 'calls', q.bits ? `${q.i}:${q.bits[0]}` : q.i);
  for (const r of d.rounds) take('rounds', r.i);
  take('cases', `${d.workup.i}:${d.workup.bits[0]}`);
  for (const x of d.crossmatch.words) take('words', `${x.i}:${x.bits[0]}`);
  for (const x of d.dictation) take('dictation', x.i);
  for (const k of ['tetrads', 'assay', 'localize', 'cascade', 'referral']) take(k, d[k].i);
}
let made = 0;
for (let k = 0, monday = Core.weekOf(Core.LAUNCH); k < weeks; k++, monday = Core.addDays(monday, 7)) {
  if (kept.includes(monday)) continue;
  const week = {};
  for (let i = 0; i < 7; i++) {
    const d = Core.addDays(monday, i);
    if (d < Core.LAUNCH) continue;
    week[d] = await Deal.day(d, ix, get, traits, net, used);
    for (const g of Core.GAMES) if (!week[d][g.key]) throw new Error(`${d}: nothing to deal for ${g.key}`);
  }
  writeFileSync(new URL(`daily/${monday}.json`, site), '{\n' + Object.entries(week).map(([d, x]) => `${JSON.stringify(d)}: ${JSON.stringify(x)}`).join(',\n') + '\n}\n');
  made++;
}
console.log(`${made} weeks dealt, ${kept.length} kept as they were`);
