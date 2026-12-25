/* Medicale: fetching the bank, one file per system, and dealing endless practice from it. */
const Bank = (() => {
'use strict';
const files = new Map();
function load(name) {
  if (!files.has(name)) {
    /* no-cache: the browser asks whether its copy still holds. After an update it must not mix this page with the questions of the version before. */
    const p = fetch(`${name}.json`, { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error(`${name}: ${r.status}`); return r.json(); });
    p.catch(() => files.delete(name));
    files.set(name, p);
  }
  return files.get(name);
}
const index = () => load('bank/index'), part = (kind, sys) => load(`bank/${kind}-${sys}`);

/* ---------- the puzzles everyone shares ---------- */

async function daily(day) {
  const week = await load('daily/' + Core.weekOf(day)).catch(() => ({}));
  if (week[day]) return week[day];
  /* Past the end of the calendar: dealt here, by a rule that gives everybody the same. */
  if (!files.has('day ' + day)) files.set('day ' + day, Promise.all([index(), load('bank/traits'), net()]).then(([ix, traits, n]) => Deal.day(day, ix, part, traits, n)));
  return files.get('day ' + day);
}

/* The wheels of a unit or a whole organ system: what it deals on which day. Undefined if there is no such unit. */
const wheels = unit => load('units/' + unit.split('.')[0]).then(all => all[unit]);
/* The puzzles of one game in one unit on one day. */
async function ofUnit(day, unit, game) {
  const [w, traits, n] = await Promise.all([wheels(unit), game === 'assay' ? load('bank/traits') : null, game === 'referral' ? net() : null]);
  return Deal.unitDay(game, day, unit, w, kind => part(kind, unit.split('.')[0]), { traits, net: n });
}

/* ---------- the net of links between topics ---------- */

let ready = null;
const net = () => load('bank/links').then(raw => ready = ready || Deal.network(raw));
/* A fact of the topic with this number on the net: [text, sources, {the other topic: where the text names it}]. */
const line = (whose, bit) => load('bank/lines-' + whose % 16).then(all => all[`${whose}:${bit}`]);

/* ---------- filters and counts ---------- */

/* Which column of the index counts what a game can deal: entries, facts, cases, crossword clues, trait lines, facts with a gap, topics on the net. */
const FROM = { dictation: [['cards', 8]], referral: [['cards', 9]], oncall: [['calls', 3], ['cards', 4]], rounds: [['rounds', 3]], workup: [['cards', 5]], tetrads: [['tetrads', 3]], crossmatch: [['cards', 6]], assay: [['cards', 7]], localize: [['localize', 3]], cascade: [['cascade', 3]] };
function rowsThatFit(ix, kind, f) {
  return ix.count[kind].filter(r => Core.passes({ u: r[0].map(u => ix.unit[u]), d: ix.subjects.filter((_, b) => r[1] >> b & 1), y: r[2] }, f));
}
/* How many questions a filter leaves for a game. */
const fits = (ix, game, f) => FROM[game].reduce((a, [kind, col]) => a + rowsThatFit(ix, kind, f).reduce((b, r) => b + r[col], 0), 0);
const missedTopics = () => Object.entries(Store.state.topic).filter(([, t]) => t[1]).map(([i]) => i);
const missedIds = kind => Object.entries(Store.state.seen[kind] || {}).filter(([, t]) => t < 0).map(([i]) => i);
/* Dictation remembers words and Referral goals, each under its own name; the other games that draw on topics share what is known of them. */
const missed = game => game === 'dictation' || game === 'referral' ? missedIds(game) : FROM[game].flatMap(([kind]) => kind === 'cards' ? missedTopics() : missedIds(kind));

/* ---------- practice ---------- */

/* A never-ending source of questions for one game under one filter: next(k) gives k more, and says whether they are new to the player.
   Files are fetched as they are needed, system by system, so the first question is quick even on a phone. */
async function practice(game, f) {
  const ix = await index(), unit = u => { const [s, k] = u.split('.'); return ix.systems.find(x => x.key === s).units.find(x => x[0] === k)[1]; };
  const chosen = Core.systemsOf(f), rand = Math.random, letters = '0123456789abcdefghijklmnopqrstuvwxyz';
  const away = new Set(), today = Core.dayKey(), known = () => Store.state.topic, seen = kind => Store.state.seen[kind] || {};
  /* What this week's daily puzzles use stays out of practice until it has been played. */
  const week = await load('daily/' + Core.weekOf(today)).catch(() => ({}));
  for (const [day, all] of Object.entries(week)) for (const [g, x] of Object.entries(all)) if (day >= today && !(Store.state.days[day] || {})[g]) for (const it of g === 'crossmatch' ? x.words : [].concat(x)) away.add(it.i);
  /* So does what the chosen units deal today: a record as a whole, a topic only with the fact or case it is asked about ("7abc12:3"). */
  for (const u of f.u.slice(0, 6)) if (!(Store.state.units[Core.setName(today, u)] || {})[game]) for (const x of await wheels(u).then(w => Deal.due(game, today, w)).catch(() => [])) away.add(x);
  const only = f.miss ? new Set(missed(game)) : null, byWord = game === 'dictation', wanted = x => Core.passes(x, f) && (!only || byWord || only.has(x.i));
  const has = kind => { const got = new Set(rowsThatFit(ix, kind, f).flatMap(r => r[0].map(u => ix.unit[u].split('.')[0]))); return s => got.has(s) && (!chosen || chosen.includes(s)) && (!only || byWord || [...only].some(i => i[0] === letters[ix.systems.findIndex(x => x.key === s)] || chosen)); };
  const order = kind => { const ok = has(kind); return ix.systems.filter(s => ok(s.key)).map(s => [Math.pow(rand(), 1 / (chosen ? 1 : s.share)), s.key]).sort((a, b) => b[0] - a[0]).map(x => x[1]); };
  /* Read files until enough unseen things are at hand, then deal the least seen first. */
  async function gather(kind, count, need, first = 1) {
    const list = order(kind), pool = new Map();
    for (let k = 0; k < list.length; k += k ? 1 : first) {
      for (const items of await Promise.all(list.slice(k, k + (k ? 1 : first)).map(s => part(kind, s)))) for (const x of items) if (wanted(x) && !away.has(x.i)) pool.set(x.i, x);
      if (count([...pool.values()]) >= need) break;
    }
    if (!pool.size && away.size) { away.clear(); return gather(kind, count, need, first); }
    return [...pool.values()];
  }
  const cards = (parts, k, first) => gather('cards', l => Core.freshIn(l, known(), parts).left, k * 3, first).then(l => l.filter(c => parts(c).length));
  /* Asked for what was missed: only the parts of a topic that went wrong. */
  const slips = parts => c => { const own = parts(c).filter(b => !away.has(`${c.i}:${b}`)); return only ? own.filter(b => (known()[c.i] || [0, 0])[1] >> b & 1) : own; };
  const things = async (kind, k) => { const l = await gather(kind, l => l.filter(x => !seen(kind)[x.i]).length, k * 3); return Core.draw(l, k, seen(kind)); };
  const near = async c => part('cards', ix.systems[letters.indexOf(c.i[0])].key);

  const deal = {
    async oncall(k) {
      const out = [], facts = slips(Deal.factBits), calls = has('calls'), some = ix.systems.some(s => calls(s.key)) ? await things('calls', Math.ceil(k / 2)) : [];
      const written = some.filter(x => !seen('calls')[x.i] || only).slice(0, Math.ceil(k * 0.4));
      const list = await cards(facts, k, 3);
      for (const [c, bit] of Core.drawParts(list, k * 2, known(), facts)) { const q = out.length + written.length < k && Deal.fromFact(c, bit, await near(c), rand); if (q) out.push(q); }
      const all = [...out, ...written.map(x => Deal.fromCall(x, rand))];
      for (const x of some) if (all.length < k && !written.includes(x)) all.push(Deal.fromCall(x, rand));
      return Core.shuffle(all);
    },
    rounds: k => things('rounds', k),
    async workup() {
      const parts = slips(Deal.caseBits), list = await cards(parts, 1);
      const [got] = Core.drawParts(list, 1, known(), parts);
      if (got && !((known()[got[0].i] || [0])[0] >> got[1] & 1 && !only)) return [Deal.fromCase(...got)];
      /* Every written case has been played: build one from facts, for any kind of topic. */
      const any = await cards(Deal.factBits, 5), one = Core.drawParts(any.filter(c => c.f.length > 4), 1, known(), Deal.factBits)[0];
      return one ? [Deal.ladder(one[0], (known()[one[0].i] || [0])[0])] : got ? [Deal.fromCase(...got)] : [];
    },
    async tetrads() {
      const [t] = await things('tetrads', 1);
      if (t && !seen('tetrads')[t.i]) return [t];
      if (!only) { const l = await gather('cards', l => l.length, 40), b = Deal.madeBoard(l, unit, rand) || Deal.madeBoard(await near(l[0] || { i: '0' }), unit, rand); if (b) return [b]; }
      return t ? [t] : [];
    },
    async crossmatch() {
      const parts = slips(Deal.wordBits);
      let list = await cards(parts, 14, 2), wide = false;
      for (let t = 0; t < 4; t++) {
        if (list.length < 14) {   /* a small unit has too few short names: fill up with neighbours from the same system */
          const more = new Map(list.map(c => [c.i, c]));
          for (const s of new Set(list.length ? list.map(c => c.u[0].split('.')[0]) : order('cards').slice(0, 1))) for (const c of await part('cards', s)) if (!away.has(c.i) && Deal.wordBits(c).length) more.set(c.i, c);
          wide = more.size > list.length;
          const extra = Core.drawParts([...more.values()].filter(c => !list.includes(c)), 26 - Math.min(26, list.length), known(), Deal.wordBits);
          const x = Deal.crossword([...Core.drawParts(list, list.length, known(), parts), ...extra], 'p' + rand());
          if (x) return [{ ...x, wide }];
        } else { const x = Deal.crossword(Core.drawParts(list, 26, known(), parts), 'p' + rand()); if (x) return [x]; }
      }
      return [];
    },
    async assay(k, deck) {
      const traits = await load('bank/traits'), rows = new Map(Object.entries(traits).flatMap(([d, t]) => Deal.settled(t).map(r => [r[0], d]))), parts = c => rows.has(c.i) && (!deck || rows.get(c.i) === deck) ? [Core.TRAIT] : [];
      const own = slips(parts), list = await cards(own, 1);
      const [got] = Core.drawParts(list, 1, known(), own);
      return got ? [Deal.sample(got[0], rows.get(got[0].i), rand)] : [];
    },
    localize: () => things('localize', 1),
    cascade: () => things('cascade', 1),
    /* By word, not by fact: no word comes back before every other one of the choice has had its turn. */
    async dictation() {
      const kept = seen('dictation'), open = c => Deal.gapsOf(c).filter(g => !away.has(g.i) && (!only || only.has(g.i))), by = new Map();
      const list = await gather('cards', l => new Set(l.flatMap(open).map(g => g.i).filter(w => only || !kept[w])).size, only ? Math.min(3, only.size) : 40);
      for (const c of list) for (const g of open(c)) if (by.has(g.i)) by.get(g.i).push([c, g]); else by.set(g.i, [[c, g]]);
      const [word] = Core.draw([...by.keys()].map(i => ({ i })), 1, kept);
      return word ? [Deal.toNote(...Core.shuffle(by.get(word.i), rand)[0])] : [];
    },
    async referral() {
      const n = await net(), kept = seen('referral'), on = l => l.filter(c => n.at.has(c.i)), list = on(await gather('cards', l => on(l).filter(c => only || !kept[c.i]).length, only ? 1 : 12));
      for (const goal of Core.draw(list, 6, kept)) { const x = Deal.route(n, goal, list.map(c => n.at.get(c.i)), 'practice ' + rand(), rand); if (x) return [x]; }
      return [];
    },
  };
  return { next: (k = 1, extra) => deal[game](k, extra), size: only ? only.size : fits(ix, game, f) };
}

return { load, index, part, net, line, daily, wheels, ofUnit, fits, missed, practice };
})();
