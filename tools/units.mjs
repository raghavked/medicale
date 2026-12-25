/* The puzzles of the units: site/units/<system>.json holds the wheels of one organ system and of each of its units, from which every
   day takes its next few places (see "the day of a unit" in site/js/deal.js). tools/schedule.mjs makes them together with the calendar.
   A wheel that is there already goes on where it stands, so that a new bank never changes what is being played: what the bank has gained
   joins at the end, what it has lost drops out. To deal a system afresh, delete its file first. */
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const need = createRequire(import.meta.url), Core = need('../site/js/core.js'), Deal = need('../site/js/deal.js');

/* The Dictation of the day, whoever it is for, asks only for words that a reader has found worth asking for (content/read-mentions.txt). */
const readers = new Set(readFileSync(new URL('../content/read-mentions.txt', import.meta.url), 'utf8').split('\ngaps\n')[1].split('\n').map(l => l.split(' ')[0]));
export const forDaily = c => readers.has(c.i) ? c : { ...c, g: [] };

/* A game is open in a unit that has at least so many different things for it. */
export const FEW = 5;
/* How many places a wheel turns each day. Where a unit has little, it deals fewer, so that at least so many days go by before anything comes back. */
const most = (many, days) => n => Math.max(1, Math.min(many, Math.floor(n / days)));
const PLACES = { rounds: most(5, 10), notes: most(3, 14), words: () => 14 };
/* On Call has ten questions. Written ones are the better part, but only as many as last for two months, or as long as the facts do. */
function halves(calls, facts) {
  let k = 1;
  while (k < 5 && calls / (k + 1) >= Math.min(60, facts / (9 - k))) k++;
  return [k, 10 - k];
}

/* What the bank has for a unit: {wheel: [[id, its parts, yield], ...]}. files(kind) is the file of the unit's organ system.
   asked: which facts make a question, found out once for the system and all of its units. */
export function stock(unit, files, { traits, net }, asked = new Map()) {
  const mine = kind => files(kind).filter(x => Core.passes(x, { u: [unit] })), cards = mine('cards'), all = files('cards'), letter = l => l.map(b => b.toString(36)).join('');
  const parts = (list, bits) => list.map(c => [c.i, letter(bits(c)), c.y]).filter(x => x[1]), plain = list => list.map(x => [x.i, '', x.y]);
  const askable = (c, b) => { const id = c.i + b; if (!asked.has(id)) asked.set(id, [0, 1, 2, 3].some(k => Deal.fromFact(c, b, all, Core.rng(id + k)))); return asked.get(id); };
  const cases = parts(cards, Deal.caseBits), written = new Set(cases.map(x => x[0])), traited = new Set(Object.values(traits).flatMap(t => Deal.settled(t).map(r => r[0])));
  const words = new Map();
  for (const c of cards) for (const g of Deal.gapsOf(c)) if (c.f[g.bit][0] > 2) words.set(g.i, (words.get(g.i) || new Map()).set(c.i, c.y));
  return {
    calls: plain(mine('calls')), facts: parts(cards, c => c.f.map((f, b) => f[0] > 2 && askable(c, b) ? b : -1).filter(b => b >= 0)),
    rounds: plain(mine('rounds')), tetrads: plain(mine('tetrads')), localize: plain(mine('localize')), cascade: plain(mine('cascade')),
    /* Where few cases are written, patients made of five facts join them. */
    cases: [...cases, ...cases.length < 30 ? cards.filter(c => !written.has(c.i) && c.f.length > 4).map(c => [c.i, '', c.y]) : []],
    words: parts(cards, Deal.wordBits), assay: plain(cards.filter(c => traited.has(c.i))), goals: plain(cards.filter(c => net.at.has(c.i))),
    notes: [...words].map(([w, at]) => [w, [...at.keys()].slice(0, 4).join(''), [...at.values()].includes('H') ? 'H' : 'L']),
  };
}

/* Shuffled, with what is high yield nearer to the front. */
const mixed = (list, rand) => list.map(x => [Math.pow(rand(), x[2] === 'H' ? 1 / 3 : 1), x]).sort((a, b) => b[0] - a[0]).map(x => x[1]);
const pieces = (text, long) => text.match(long ? /.{6}/g : /./g) || [], entry = (i, parts) => parts.length ? `${i}:${parts.join('')}` : i;
/* A new wheel, or an old one that goes on from the day `now` with what the bank has for it today. */
export function wheel(had, list, per, seed, now, long = false) {
  const rand = Core.rng('wheel ' + seed), fresh = l => mixed(l, rand).map(([i, parts]) => entry(i, Core.shuffle(pieces(parts, long), rand)));
  if (!had) return [1, per, fresh(list).join(' ')];
  const [from, places, text] = had, old = text.split(' ').map(e => e.split(':')), has = new Map(list.map(x => [x[0], pieces(x[1], long)])), known = new Set(old.map(e => e[0]));
  const alike = (a, b) => [...a].sort().join() === [...b].sort().join();
  if (old.length === list.length && old.every(([i, parts = '']) => has.has(i) && alike(pieces(parts, long), has.get(i)))) return had;
  /* Whoever comes next stands first, and each topic with the part that is next. */
  const at = (now - from) * Math.min(places, old.length), round = Math.floor(at / old.length), first = at - round * old.length;
  const next = (p, r) => { const k = p.length && (r % p.length + p.length) % p.length; return [...p.slice(k), ...p.slice(0, k)]; };
  const kept = [...old.slice(first).map(e => [e, round]), ...old.slice(0, first).map(e => [e, round + 1])].filter(([[i]]) => has.has(i)).map(([[i, parts = ''], r]) => {
    const had = pieces(parts, long), now = has.get(i);
    return entry(i, [...next(had, r).filter(x => now.includes(x)), ...Core.shuffle(now.filter(x => !had.includes(x)), rand)]);
  });
  return [now, places, [...kept, ...fresh(list.filter(x => !known.has(x[0])))].join(' ')];
}

/* All wheels of one organ system. had: those it has already. more: {traits, net}. now: the day from which on something may change. */
export function wheels(system, had, files, more, now) {
  const out = {}, asked = new Map();
  for (const unit of [system.key, ...system.units.map(([k]) => `${system.key}.${k}`)]) {
    const all = stock(unit, files, more, asked), old = had[unit] || {}, sum = l => l.reduce((a, x) => a + x[1].length, 0), [calls, facts] = halves(all.calls.length, sum(all.facts));
    out[unit] = {};
    for (const [kind, list] of Object.entries(all)) if (list.length >= FEW || old[kind] && list.length) out[unit][kind] = wheel(old[kind], list, { calls, facts }[kind] || (PLACES[kind] || (() => 1))(list.length), `${unit} ${kind}`, now, kind === 'notes');
  }
  return out;
}
