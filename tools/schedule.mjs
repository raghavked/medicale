/* Deals the shared puzzles ahead of time: site/daily/<monday>.json holds the days of one week, site/units/<system>.json what the
   units of one organ system deal (tools/units.mjs).
     node tools/schedule.mjs [weeks]          make or lengthen the calendar (52 weeks unless told otherwise)
     node tools/schedule.mjs --from 2027-02-01   deal again from that Monday on, for example after the bank has grown
   Weeks that are there already keep their questions, because people may have played them. What those quote is brought up to date
   with the bank: new answers to a prompt, other units, the number of steps of the shortest way. Today and tomorrow are left alone. */
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { forDaily, wheels } from './units.mjs';
const need = createRequire(import.meta.url), site = new URL('../site/', import.meta.url), read = n => JSON.parse(readFileSync(new URL(n + '.json', site), 'utf8'));
const Core = need('../site/js/core.js'), Deal = need('../site/js/deal.js'), at = process.argv.indexOf('--from');
const from = at > 0 ? Core.weekOf(process.argv[at + 1]) : '9999', weeks = +process.argv.slice(2).find(a => /^\d+$/.test(a)) || 52;
const files = new Map(), get = (kind, s) => {
  const n = `bank/${kind}-${s}`;
  if (!files.has(n)) files.set(n, !existsSync(new URL(n + '.json', site)) ? [] : kind === 'cards' ? read(n).map(forDaily) : read(n));
  return files.get(n);
};
const ix = read('bank/index'), traits = read('bank/traits'), net = Deal.network(read('bank/links')), used = {}, take = (kind, x) => (used[kind] = used[kind] || new Set()).add(x);
mkdirSync(new URL('daily/', site), { recursive: true });
const save = (monday, week) => writeFileSync(new URL(`daily/${monday}.json`, site), '{\n' + Object.entries(week).map(([d, x]) => `${JSON.stringify(d)}: ${JSON.stringify(x)}`).join(',\n') + '\n}\n');
/* The record of the bank that a day has a copy of. */
const byId = new Map(), now = (kind, i) => { if (!byId.has(kind)) byId.set(kind, new Map(ix.systems.flatMap(s => get(kind, s.key)).map(x => [x.i, x]))); return byId.get(kind).get(i); };
const soon = Core.addDays(Core.dayKey(), 1);
function refresh(d, x) {
  const fresh = (kind, q) => now(kind, q.i) || q, r = x.referral, goal = net.at.get(r.i), start = net.at.get(r.from), n = goal === undefined || start === undefined ? 0 : Deal.stepsTo(net, goal)[start];
  if (n < 2 || n > 4) throw new Error(`${d}: no fair way to ${r.t} any more. Raise HUB in tools/bank/mentions.py, or deal again with --from`);
  return { ...x, rounds: x.rounds.map(q => fresh('rounds', q)), tetrads: fresh('tetrads', x.tetrads), localize: fresh('localize', x.localize), cascade: fresh('cascade', x.cascade), referral: { ...r, n } };
}
/* The weeks that stay: what they have used already, and what has changed in the bank since. */
const kept = readdirSync(new URL('daily/', site)).filter(f => /^\d{4}-\d\d-\d\d\.json$/.test(f)).map(f => f.slice(0, 10)).filter(w => w < from).sort();
let changed = 0;
for (const w of kept) {
  const week = read('daily/' + w), before = changed;
  for (const [day, d] of Object.entries(week)) {
    for (const q of d.oncall) take(q.bits ? 'facts' : 'calls', q.bits ? `${q.i}:${q.bits[0]}` : q.i);
    for (const r of d.rounds) take('rounds', r.i);
    take('cases', `${d.workup.i}:${d.workup.bits[0]}`);
    for (const x of d.crossmatch.words) take('words', `${x.i}:${x.bits[0]}`);
    for (const x of d.dictation) take('dictation', x.i);
    for (const k of ['tetrads', 'assay', 'localize', 'cascade', 'referral']) take(k, d[k].i);
    if (day <= soon) continue;
    const up = refresh(day, d);
    if (!isDeepStrictEqual(up, d)) { week[day] = up; changed++; }
  }
  if (changed > before) save(w, week);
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
  save(monday, week);
  made++;
}
console.log(`${made} weeks dealt, ${kept.length} kept; ${changed} of their days brought up to date with the bank`);

/* The units. Where it is still yesterday, yesterday's puzzles are being played: nothing changes before the day after that. */
mkdirSync(new URL('units/', site), { recursive: true });
let turned = 0;
for (const s of ix.systems) {
  const file = new URL(`units/${s.key}.json`, site), old = existsSync(file) ? readFileSync(file, 'utf8') : '{}';
  const all = wheels(s, JSON.parse(old), kind => get(kind, s.key), { traits, net }, Core.dayNumber(Core.dayKey()) - 1), text = '{\n' + Object.entries(all).map(([u, x]) => `${JSON.stringify(u)}: ${JSON.stringify(x)}`).join(',\n') + '\n}\n';
  if (text !== old) { writeFileSync(file, text); turned++; }
}
console.log(`units: ${turned} of ${ix.systems.length} files written`);
