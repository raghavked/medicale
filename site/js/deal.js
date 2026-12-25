/* Medicale: turning entries of the bank into something to play. No page and no storage here, so the site and
   tools/schedule.mjs (the calendar everyone shares) deal in exactly the same way. */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make(require('./core.js'));
  else root.Deal = make(root.Core);
})(typeof self !== 'undefined' ? self : this, function (Core) {
'use strict';
const { shuffle, norm } = Core;
const tags = x => ({ d: x.d, y: x.y, u: x.u, s: x.s });

/* ---------- On Call: one question, four choices ---------- */

const WHICH = { dx: 'Which condition is this?', drug: 'Which drug is this?', bug: 'Which organism is this?', body: 'Which structure or cell is this?', mol: 'Which molecule is this?', sign: 'Which finding or test is this?', idea: 'Which term fits?' };
function options(right, wrong, rand) { const o = shuffle([right, ...wrong.slice(0, 3)], rand); return { o, k: o.indexOf(right) }; }
/* A question somebody wrote as a question. */
const fromCall = (x, rand) => ({ i: x.i, q: x.q, ...options(x.o[0], x.o.slice(1), rand), w: x.w, ...tags(x) });
/* A fact of a topic, asked as "which one is this?" with its look-alikes, or turned round: "which is true of X?" with telling facts of
   others. Vague facts can only be asked the second way. near: other topics of the same system. */
function fromFact(c, bit, near, rand) {
  const [level, text] = c.f[bit], said = ` ${norm(text)} `, wrong = c.x.filter(n => !said.includes(` ${norm(n)} `));
  if (level > 2 && wrong.length > 2 && (level > 3 || rand() < 0.6)) return { i: c.i, bits: [bit], lead: WHICH[c.k], q: text, ...options(c.n, shuffle(wrong, rand), rand), w: c.w, t: c.n, ...tags(c) };
  const mine = new Set(c.u), own = ` ${norm([c.n, ...c.a, ...c.x, ...c.f.map(f => f[1])].join(' '))} `;
  const others = shuffle(near.filter(o => o.i !== c.i && o.k === c.k && !o.u.some(u => mine.has(u)) && !own.includes(` ${norm(o.n)} `)), rand), lines = [];
  for (const o of others) {
    const f = shuffle(o.f.filter(f => f[0] > 3 && Math.abs(f[1].length - text.length) < 45), rand)[0];
    if (f) lines.push(f[1]);
    if (lines.length === 3) return { i: c.i, bits: [bit], q: `Which of these is true of ${c.n}?`, ...options(text, lines, rand), w: c.w, t: c.n, ...tags(c) };
  }
  return null;
}
const factBits = c => c.f.map((_, b) => b);

/* ---------- Workup: five clues, from vague to telling ---------- */

const caseBits = c => (c.c || []).map((_, b) => Core.CASE + b);
const fromCase = (c, bit) => ({ i: c.i, bits: [bit], k: c.k, a: c.n, c: c.c[bit - Core.CASE], w: c.w, ...tags(c) });
/* When the written cases are used up, or for a drug, a bug or a molecule: five facts in rising order. */
function ladder(c, met = 0, rand = Math.random) {
  const by = level => shuffle(c.f.map((f, b) => [f[0], b]).filter(([l]) => l === level), rand).sort((a, b) => (met >> a[1] & 1) - (met >> b[1] & 1)).map(x => x[1]);
  const rows = [1, 2, 3, 4, 5].map(by), bits = [];
  for (const r of rows) if (r.length) bits.push(r.shift());
  const rest = rows.flat();
  while (bits.length < 5 && rest.length) bits.push(rest.shift());
  bits.sort((a, b) => c.f[a][0] - c.f[b][0]);
  return bits.length < 5 ? null : { i: c.i, bits, k: c.k, a: c.n, c: bits.map(b => c.f[b][1]), w: c.w, ...tags(c) };
}

/* ---------- Crossmatch: words from topic names, clues from their facts ---------- */

/* picks: [[card, bit], ...] in order of preference. Returns {words, grid} or null if too few cross. */
function crossword(picks, seed, want = 10) {
  const words = picks.map(([c, bit]) => { const [w, note] = c.z[Core.hash(seed + c.i) % c.z.length]; return { i: c.i, bits: [bit], w, n: c.n, note, c: c.f[bit][1], why: c.w, ...tags(c) }; });
  const seen = new Set(), list = words.map((w, id) => ({ id, w: w.w })).filter(x => !seen.has(x.w) && seen.add(x.w));
  const placed = Core.layout(list, seed, { want });
  if (!placed || placed.length < Math.min(6, want)) return null;
  const used = placed.map(e => words[e.id]);
  return { words: used, grid: placed.map((e, k) => [k, e.x, e.y, e.d]) };
}
/* A clue in a crossword has crossing letters to help, so only the vaguest facts are left out. */
const wordBits = c => c.z ? c.f.map((f, b) => f[0] > 1 && f[1].length <= 100 ? b : -1).filter(b => b >= 0) : [];

/* ---------- Tetrads: boards made from the bank when the written ones are used up ---------- */

/* Four topics each from four units of one system. A topic filed under two of the four units never gets in. */
function madeBoard(cards, unitName, rand) {
  const kind = shuffle(['dx', 'dx', 'drug', 'sign', 'body', 'mol', 'bug'], rand), short = c => c.n.length <= 24;
  for (const k of kind) {
    const by = new Map();
    for (const c of cards) if (c.k === k && short(c)) for (const u of c.u) by.set(u, [...(by.get(u) || []), c]);
    const units = shuffle([...by].filter(([, l]) => l.length >= 4), rand);
    if (units.length < 4) continue;
    const four = units.slice(0, 4), names = four.map(([u]) => u);
    const g = four.map(([u, l]) => [unitName(u), shuffle(l.filter(c => c.u.filter(x => names.includes(x)).length === 1), rand).slice(0, 4)]);
    if (g.every(([, l]) => l.length === 4)) return { i: '', g: g.map(([n, l]) => [n, l.map(c => c.n)]), w: '', cards: g.flatMap(([, l]) => l), d: g[0][1][0].d, y: 'H', u: names, s: [] };
  }
  return null;
}

/* ---------- Dictation: a fact with one word missing ---------- */

/* Nerve and nerves count as one word: whoever found the first knows the second. */
const root = w => /(ss|us|is)$/.test(w) ? w : w.replace(/s$/, '');
/* The gaps of a topic. i: the word, by which a player's record knows it; bit: which fact; at and n: where the word stands in it. */
const gapsOf = c => (c.g || []).map(([bit, at, n]) => ({ i: root(c.f[bit][1].slice(at, at + n).toLowerCase()), bit, at, n }));
function toNote(c, { i, bit, at, n }) {
  const [, text, from] = c.f[bit];
  return { i, t: c.n, k: c.k, q: [text.slice(0, at), text.slice(at + n)], a: text.slice(at, at + n), w: c.w, d: c.d, y: c.y, u: c.u, s: from.map(k => c.s[k]) };
}

/* ---------- Referral: from one topic to another along the facts that join them ---------- */

const DOORS = 8, SPARE = 4;   /* doors that stand open in one place; steps a player may take beyond the shortest way */
/* bank/links.json made ready to walk on. near[a] maps every neighbor of a to the fact that joins the two: [whose it is, which]. */
function network({ ids, kinds, names, near }) {
  const all = names.map(() => new Map()), id = k => ids.slice(6 * k, 6 * k + 6);
  near.forEach((list, a) => { for (const x of list) { const b = Math.floor(x / 24), c = x % 24, fact = [c < 12 ? a : b, c % 12]; all[a].set(b, fact); all[b].set(a, fact); } });
  return { id, names, kinds, near: all, at: new Map(names.map((_, k) => [id(k), k])) };
}
/* How many steps every place is from the goal. */
function stepsTo(net, goal) {
  const far = new Uint8Array(net.names.length).fill(255), todo = [goal];
  far[goal] = 0;
  for (const a of todo) for (const b of net.near[a].keys()) if (far[b] === 255) { far[b] = far[a] + 1; todo.push(b); }
  return far;
}
/* The doors of a place, the same for everyone who walks the same route: one or two that lead nearer to the goal, the rest do not.
   back: where the player came from, which is always open and is not counted here. */
function doors(net, here, far, seed, back) {
  const rand = Core.rng(`${seed} ${net.id(here)}`), all = [...net.near[here].keys()].filter(b => b !== back).sort((a, b) => net.id(a) < net.id(b) ? -1 : 1);
  const mixed = shuffle(all, rand), nearer = mixed.filter(b => far[b] < far[here]).slice(0, 2);
  return shuffle([...nearer, ...mixed.filter(b => far[b] >= far[here]).slice(0, DOORS - nearer.length)], rand);
}
/* A route to a topic from one of the likely places, three or four steps away if there is such a one. */
function route(net, c, likely, seed, rand) {
  const goal = net.at.get(c.i), far = stepsTo(net, goal), at = d => likely.filter(k => far[k] === d);
  const order = rand() < 0.3 ? [4, 3, 2] : [3, 4, 2], from = order.map(at).find(l => l.length) || net.names.map((_, k) => k).filter(k => far[k] === 3);
  if (!from.length) return null;
  const start = from[Math.floor(rand() * from.length)], f = [...c.f].sort((a, b) => b[0] - a[0])[0];
  return { i: c.i, t: c.n, k: c.k, q: f[1], from: net.id(start), n: far[start], seed, w: c.w, ...tags(c) };
}

/* ---------- the day everyone shares ---------- */

const LETTERS = [[5, 6], [7, 7], [8, 9]];   /* the three notes of a day: a short word, a middling one, a long one */
const DECK_OF_DAY = ['bacteria', 'drug', 'virus', 'dx', 'eukaryote', 'drug'];
/* get(kind, system) gives (or promises) a file of the bank; ix is bank/index.json; traits is bank/traits.json; net is what network() makes
   of bank/links.json. used[kind] is a set of what earlier days took: ids, or "id:bit" for parts of a topic. The same day always comes
   out the same for the same bank. */
async function day(key, ix, get, traits, net, used = {}) {
  const rand = Core.rng('medicale ' + key), n = Core.dayNumber(key), out = {}, unit = u => { const [s, k] = u.split('.'); return ix.systems.find(x => x.key === s).units.find(x => x[0] === k)[1]; };
  const took = k => used[k] || (used[k] = new Set()), free = (kind, x) => !took(kind).has(x.i), per = g => Core.GAMES.find(x => x.key === g).per,
    /* Everything of a kind was dealt: the half that was dealt first may come back. */
    renew = k => { const l = [...took(k)]; for (const x of l.slice(0, Math.ceil(l.length / 2))) took(k).delete(x); }, has = (kind, s) => ix.count[kind].some(r => r[0].some(u => ix.unit[u].startsWith(s + '.')));
  /* Systems in random order, the ones that weigh more on the exam more often first. */
  const systems = kind => ix.systems.filter(s => has(kind, s.key)).map(s => [Math.pow(rand(), 1 / s.share), s.key]).sort((a, b) => b[0] - a[0]).map(x => x[1]);
  const high = list => { const h = list.filter(x => x.y === 'H'); return h.length && rand() < 0.85 ? h : list; }, any = list => list[Math.floor(rand() * list.length)];
  async function one(kind, ok = () => true) {
    for (let t = 0; t < 2; t++, renew(kind)) for (const s of systems(kind)) {
      const list = high((await get(kind, s)).filter(x => free(kind, x) && ok(x)));
      if (list.length) { const x = any(list); took(kind).add(x.i); return x; }
    }
    return null;
  }
  /* A topic with a part nobody was dealt yet. */
  async function part(tag, parts, order = systems('cards')) {
    for (let t = 0; t < 2; t++, renew(tag)) for (const s of order) {
      const open = c => parts(c).filter(b => !took(tag).has(c.i + ':' + b)), list = high((await get('cards', s)).filter(c => open(c).length));
      if (!list.length) continue;
      const c = any(list), b = shuffle(open(c), rand)[0];
      took(tag).add(c.i + ':' + b);
      return [c, b, s];
    }
    return null;
  }
  out.oncall = [];
  for (let i = 0; i < per('oncall'); i++) {
    let q = null;
    if (i % 2 === 0) { const x = await one('calls'); q = x && fromCall(x, rand); }
    for (let k = 0; !q && k < 20; k++) { const got = await part('facts', c => c.f.map((f, b) => f[0] > 2 ? b : -1).filter(b => b >= 0)); if (!got) break; q = fromFact(got[0], got[1], await get('cards', got[2]), rand); }
    if (q && !out.oncall.some(x => x.i === q.i)) out.oncall.push(q); else if (q) i--;
  }
  out.rounds = [];
  for (let k = 0; out.rounds.length < per('rounds') && k < 40; k++) { const x = await one('rounds'); if (x && (k > 30 || !out.rounds.some(y => y.u[0].split('.')[0] === x.u[0].split('.')[0]))) out.rounds.push(x); else if (x) took('rounds').delete(x.i); }
  const w = await part('cases', caseBits);
  if (w) out.workup = fromCase(w[0], w[1]);
  const t = await one('tetrads');
  if (t) out.tetrads = t;
  for (let k = 0; !out.crossmatch && k < 12; k++) {
    const picks = [], order = systems('cards');
    for (let i = 0; i < 26; i++) { const got = await part('words', wordBits, [order[i % 6], ...order]); if (got && !picks.some(([c]) => c.i === got[0].i)) picks.push([got[0], got[1]]); }
    const x = crossword(picks, 'grid ' + key + k);
    if (x) out.crossmatch = x;
    const kept = new Set(x ? x.words.map(e => e.i) : []);
    for (const [c, b] of picks) if (!kept.has(c.i)) took('words').delete(c.i + ':' + b);
  }
  /* The kinds of sample take turns; a kind that is used up passes its turn on. */
  const turn = [...DECK_OF_DAY.slice(n % DECK_OF_DAY.length), ...DECK_OF_DAY];
  for (const t of [0, 1]) for (const deck of out.assay ? [] : turn) {
    if (out.assay) break;
    if (t && deck === turn[0]) renew('assay');   /* there is not one left */
    for (const i of shuffle(settled(traits[deck]).map(r => r[0]).filter(i => !took('assay').has(i)), rand).slice(0, 60)) {
      const c = (await get('cards', ix.systems[parseInt(i[0], 36)].key)).find(x => x.i === i);
      if (c && (c.y === 'H' || t)) { took('assay').add(i); out.assay = sample(c, deck, rand); break; }
    }
  }
  for (const kind of ['localize', 'cascade']) { const x = await one(kind); if (x) out[kind] = x; }
  out.dictation = [];
  for (const [lo, hi] of LETTERS) {
    const open = c => gapsOf(c).filter(g => g.n >= lo && g.n <= hi && c.f[g.bit][0] > 2 && !took('dictation').has(g.i)), had = out.dictation.length;
    for (let t = 0; t < 2 && out.dictation.length === had; t++, out.dictation.length === had && renew('dictation')) for (const s of systems('cards')) {
      const list = out.dictation.some(x => x.u.some(u => u.startsWith(s + '.'))) ? [] : high((await get('cards', s)).filter(c => open(c).length));
      if (list.length) { const c = any(list), g = any(open(c)); took('dictation').add(g.i); out.dictation.push(toNote(c, g)); break; }
    }
  }
  /* From a well-known topic of one system to a well-known one, mostly of another. */
  const known = async s => (await get('cards', s)).filter(c => c.y === 'H' && net.at.has(c.i));
  for (let t = 0; t < 2 && !out.referral; t++, out.referral || renew('referral')) for (const s of systems('cards')) {
    const goals = (await known(s)).filter(c => !took('referral').has(c.i));
    if (goals.length) out.referral = route(net, any(goals), (await known(systems('cards')[0])).map(c => net.at.get(c.i)), 'day ' + key, rand);
    if (out.referral) { took('referral').add(out.referral.i); break; }
  }
  return out;
}

/* ---------- the day of a unit ---------- */

/* Every organ system and every unit has puzzles of its own each day, the same for everyone who picks it. What they are stands on wheels
   (site/units, made by tools/units.mjs): lists that turn a few places a day, so that nothing comes back before the whole wheel has gone round.
   A wheel is [the day it began, how many places a day, its entries]. An entry is an id, or a topic and those of its facts, clues or cases
   that will do, one letter each ("7abc12:0358"): every round takes the next one. On the wheel of Dictation it is a word and the topics it stands in. */
const WHEELS = { oncall: ['calls', 'facts'], rounds: ['rounds'], workup: ['cases'], dictation: ['notes'], tetrads: ['tetrads'], crossmatch: ['words'], referral: ['goals'], assay: ['assay'], localize: ['localize'], cascade: ['cascade'] };
function turned([from, per, list], n) {
  const l = list.split(' '), k = l.length, step = Math.min(k, per), at = (n - from) * step;
  return Array.from({ length: step }, (_, j) => { const round = Math.floor((at + j) / k), [i, parts = ''] = l[at + j - round * k].split(':'); return { i, round, parts }; });
}
const nth = (l, round) => l[(round % l.length + l.length) % l.length], bitOf = e => e.parts ? parseInt(nth(e.parts, e.round), 36) : null, topicOf = e => nth(e.parts.match(/.{6}/g), e.round);
/* The games a unit has something for. */
const opens = wheels => Core.GAMES.map(g => g.key).filter(g => WHEELS[g].every(w => wheels[w]));
/* What a game deals on a day, by id, or by topic and part ("7abc12:3"). */
const due = (game, day, wheels) => WHEELS[game].flatMap(w => wheels[w] ? turned(wheels[w], Core.dayNumber(day)) : []).map(e => e.parts && game !== 'dictation' ? `${e.i}:${bitOf(e)}` : e.i);
/* The items of one game. get(kind) gives (or promises) the file of the unit's organ system. */
async function unitDay(game, day, unit, wheels, get, { traits, net } = {}) {
  const [on, more] = WHEELS[game].map(w => turned(wheels[w], Core.dayNumber(day))), name = Core.setName(day, unit), rand = tag => Core.rng(`medicale ${name} ${tag}`);
  const from = async kind => new Map((await get(kind)).map(x => [x.i, x])), found = (map, list) => list.map(e => map.get(e.i)).filter(Boolean);
  if (['rounds', 'tetrads', 'localize', 'cascade'].includes(game)) return found(await from(game), on);
  const cards = await from('cards'), all = [...cards.values()], [e] = on, c = cards.get(e.i);
  if (game === 'oncall') {
    const out = found(await from('calls'), on).map(x => fromCall(x, rand(x.i)));
    for (const e of more) {
      const c = cards.get(e.i);
      for (let q = null, k = 0; c && !q && k < 4 * e.parts.length; k++) if ((q = fromFact(c, parseInt(nth(e.parts, e.round + (k >> 2)), 36), all, rand(e.i + k)))) out.push(q);
    }
    return shuffle(out, rand('order'));
  }
  if (game === 'crossmatch') {
    const own = on.map(e => [cards.get(e.i), bitOf(e)]).filter(([c]) => c && c.z);
    let best = null;
    for (let k = 0; k < 8 && !(best && best.words.length > 9); k++) { const x = crossword(own, `${name} ${k}`); if (x && !(best && best.words.length >= x.words.length)) best = x; }
    return best ? [best] : [];
  }
  if (game === 'dictation') return on.map(e => { const c = cards.get(topicOf(e)), g = c && shuffle(gapsOf(c).filter(g => g.i === e.i && c.f[g.bit][0] > 2), rand(e.i))[0]; return g && toNote(c, g); }).filter(Boolean).sort((a, b) => a.a.length - b.a.length);
  if (!c) return [];
  if (game === 'workup') { const x = e.parts ? fromCase(c, bitOf(e)) : ladder(c, 0, rand('workup')); return x ? [x] : []; }
  if (game === 'assay') return [sample(c, Object.keys(traits).find(d => traits[d].rows.some(r => r[0] === c.i)), rand('assay'))];
  const x = route(net, c, all.filter(c => net.at.has(c.i) && Core.passes(c, { u: [unit] })).map(c => net.at.get(c.i)), name, rand('referral'));
  return x ? [x] : [];
}

/* ---------- Assay: guess by traits, with a clue after every miss ---------- */

/* What can be the sample: at most one of its traits varies. */
const settled = t => t.rows.filter(r => r.slice(1).filter((v, c) => t.vals[c][v] === 'Varies').length < 2);
function sample(c, deck, rand) {
  const hints = [2, 2, 3, 4, 4], left = shuffle(c.f.filter(f => f[1].length < 110), rand), out = [];
  for (const h of hints) { left.sort((a, b) => Math.abs(a[0] - h) - Math.abs(b[0] - h)); if (left.length) out.push(left.shift()); }
  return { i: c.i, bits: [Core.TRAIT], deck, n: c.n, c: out.sort((a, b) => a[0] - b[0]).map(f => f[1]), w: c.w, ...tags(c) };
}

return { day, unitDay, turned, opens, due, sample, settled, fromCall, fromFact, factBits, caseBits, fromCase, ladder, crossword, wordBits, madeBoard, gapsOf, toNote, network, stepsTo, doors, route, SPARE, WHICH };
});
