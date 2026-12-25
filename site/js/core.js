/* Medicale: game logic with no page and no storage in it, so Node can test it. */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.Core = make();
})(typeof self !== 'undefined' ? self : this, function () {
'use strict';

/* ---------- names of things ---------- */

const GAMES = [
  { key: 'oncall', name: 'On Call', line: 'Ten quick pages from the ward.', unit: 'question', per: 10 },
  { key: 'rounds', name: 'Grand Rounds', line: 'Name one. The rarer your answer, the higher it ranks.', unit: 'prompt', per: 5 },
  { key: 'workup', name: 'Workup', line: 'One patient, one clue at a time.', unit: 'case', per: 1 },
  { key: 'dictation', name: 'Dictation', line: 'A word of the note is unreadable. Find it letter by letter.', unit: 'note', per: 3 },
  { key: 'tetrads', name: 'Tetrads', line: 'Sort sixteen tiles into four groups.', unit: 'board', per: 1 },
  { key: 'crossmatch', name: 'Crossmatch', line: 'A small medical crossword.', unit: 'clue', per: 10 },
  { key: 'referral', name: 'Referral', line: 'From one topic to another, in as few steps as you can.', unit: 'route', per: 1 },
  { key: 'assay', name: 'Assay', line: 'Test a guess and see which traits match.', unit: 'sample', per: 1 },
  { key: 'localize', name: 'Localize', line: 'Where is the lesion? Higher or lower.', unit: 'lesion', per: 1 },
  { key: 'cascade', name: 'Cascade', line: 'Put the steps in order.', unit: 'sequence', per: 1 },
];
const SUBJECTS = {
  path: 'Pathology', physio: 'Physiology', pharm: 'Pharmacology', micro: 'Microbiology', anat: 'Anatomy and embryology', biochem: 'Biochemistry',
  immuno: 'Immunology', histo: 'Histology and cell biology', gen: 'Genetics', nutr: 'Nutrition', behav: 'Behavioral science', stats: 'Biostatistics',
};
/* Which study resource covers what. First Aid spans the exam; the rest go by subject. */
const DECKS = {
  fa: { name: 'First Aid', line: 'the whole exam', has: null },
  bb: { name: 'Boards & Beyond', line: 'physiology and pathology', has: ['physio', 'path'] },
  pa: { name: 'Pathoma', line: 'pathology', has: ['path'] },
  sk: { name: 'Sketchy', line: 'microbiology', has: ['micro'] },
};
/* A medical career. at: career points that earn the rank. pts: answer or day scores (0 to 100) from here up carry its name. */
const RANKS = [
  { name: 'Pre-med', at: 0, pts: 0 }, { name: 'M1', at: 300, pts: 15 }, { name: 'M2', at: 1000, pts: 23 }, { name: 'M3', at: 2200, pts: 32 },
  { name: 'M4', at: 4000, pts: 41 }, { name: 'Intern', at: 7000, pts: 50 }, { name: 'Resident', at: 11500, pts: 59 }, { name: 'Chief Resident', at: 18000, pts: 68 },
  { name: 'Fellow', at: 27000, pts: 77 }, { name: 'Attending', at: 40000, pts: 86 }, { name: 'Head of Department', at: 60000, pts: 95 },
];
const last = (key, x) => { let i = RANKS.length - 1; while (i && RANKS[i][key] > x) i--; return i; };
const rankOf = score => last('pts', score);
/* {rank, points, from, to}: where a career stands and what the next step needs (to is 0 at the top). */
function career(points) { const rank = last('at', points); return { rank, points, from: RANKS[rank].at, to: rank + 1 < RANKS.length ? RANKS[rank + 1].at : 0 }; }

/* ---------- days ---------- */

const LAUNCH = '2026-12-24';
const pad = n => String(n).padStart(2, '0');
const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dayUTC = key => { const [y, m, d] = key.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const dayNumber = key => Math.round((dayUTC(key) - dayUTC(LAUNCH)) / 864e5) + 1;
const addDays = (key, n) => new Date(dayUTC(key) + n * 864e5).toISOString().slice(0, 10);
const weekOf = key => addDays(key, -((new Date(dayUTC(key)).getUTCDay() + 6) % 7));   /* the Monday it belongs to */
/* Minutes since launch: a short number that still tells which of two came later. */
const tickOf = ms => Math.max(1, Math.floor((ms - dayUTC(LAUNCH)) / 6e4));

/* ---------- repeatable randomness ---------- */

function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
function rng(seed) {
  let a = typeof seed === 'number' ? seed >>> 0 : hash(String(seed));
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffle(list, rand = Math.random) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/* ---------- reading what a person typed ---------- */

const GREEK = { 'α': 'alpha', 'β': 'beta', 'γ': 'gamma', 'δ': 'delta', 'ε': 'epsilon', 'κ': 'kappa', 'λ': 'lambda', 'μ': 'mu', 'µ': 'mu', 'ω': 'omega', 'ß': 'beta' };
function norm(s) {
  return String(s).normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f]/g, '')
    .replace(/[αβγδεκλμµωß]/g, c => GREEK[c]).replace(/['’`]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}
const ROMAN = { ii: '2', iii: '3', iv: '4', v: '5', vi: '6', vii: '7', viii: '8', ix: '9', x: '10', xi: '11', xii: '12', xiii: '13', i: '1' };
const setOf = s => new Set(s.split(' '));
const STOP = setOf('the of and or with in to by from due syndrome condition');
/* Words that change nothing when a person adds them. */
const BENIGN = setOf('infection virus viral bacterial severe mild drug medication therapy treatment use valve gene');
/* Words that may be left off, as long as what remains still points to one answer. "Deficiency", "overdose" and
   "inhibitor" are not here on purpose: insulin and insulin deficiency are opposites. */
const SOFT = setOf('nerve artery vein muscle gland cell cancer tumor hormone enzyme acid vitamin factor protein type injury valve bone ligament duct test sign infection virus viral bacterial drug therapy use');
/* May be added or left off, but one never stands in for the other. */
const COURSE = setOf('acute chronic');
const ORGAN = setOf('kidney renal liver hepatic lung pulmonary heart cardiac thyroid brain bone skin colon stomach pancreas bladder valve breast ovary prostate spleen bowel cns');
const SAME = {};
for (const line of ['cancer carcinoma malignancy neoplasm', 'kidney renal', 'disease disorder dz', 'hepatitis hep', 'vitamin vit', 'deficiency def', 'versus vs',
  'streptococcus strep streptococci streptococcal', 'staphylococcus staph staphylococci staphylococcal', 'pneumococcus pneumococcal', 'meningococcus meningococcal', 'gonococcus gonococcal',
  'toxicity poisoning intoxication overdose', 'bleeding bleed hemorrhage', 'opioid opiate', 'stone calculi calculus', 'blocker antagonist inhibitor',
  'high increased increase elevated raised', 'low decreased decrease reduced', 'cranialnerve cn', 'gastrointestinal gi', 'tuberculosis tb',
  'antibody ab', 'ssri ssris', 'snri snris', 'ppi ppis', 'maoi maois', 'nrti nrtis', 'nnrti nnrtis', 'uti utis', 'sti stis std']) {
  const [to, ...from] = line.split(' ');
  for (const w of from) SAME[w] = to;
}
const COMMON = [...new Set([...Object.keys(SAME), ...Object.values(SAME)])].filter(w => w.length > 5);

const seen = new Map();
function stem(w) {
  w = w.replace(/ae|oe/g, 'e').replace(/our$/, 'or').replace(/ours$/, 'ors');
  if (w.length > 3) {
    if (/sses$/.test(w)) w = w.slice(0, -2);
    else if (/ies$/.test(w) && w.length > 5) w = w.slice(0, -3) + 'y';
    else if (/[^siu]s$/.test(w)) w = w.slice(0, -1);
  }
  if (ROMAN[w] || SAME[w]) return ROMAN[w] || SAME[w];
  if (w.length < 6) return w;
  if (!seen.has(w)) seen.set(w, (k => k ? SAME[k] || k : w)(COMMON.find(k => (w[0] === k[0] || w.endsWith(k[k.length - 1])) && distance(w, k, 1) < 2)));   /* "inhibtor" is still an inhibitor */
  return seen.get(w);
}
/* The words that carry meaning. "Disease" is dropped unless it follows an organ: Wilson disease is Wilson, but
   kidney disease is not kidney. */
function words(s) {
  const raw = norm(s).split(' ').filter(Boolean), out = [];
  if (raw.length > 1 && /^an?$/.test(raw[0])) raw.shift();
  for (const w of raw.map(stem)) {
    if (STOP.has(w)) continue;
    if (w === 'antibody' && out.length) { if (!out.some(x => x.startsWith('anti'))) out.unshift('anti'); continue; }   /* Smith antibody is anti-Smith, but insulin antibody is not insulin */
    if (w !== 'disease') out.push(w);
    else if (ORGAN.has(out[out.length - 1])) out[out.length - 1] += 'disease';
  }
  return out.length ? out : raw;
}
const NONE = new Set();
const squash = list => list.join('');
const full = s => squash(words(s));
const core = list => list.filter(w => !BENIGN.has(w) && !COURSE.has(w));
const course = list => list.filter(w => COURSE.has(w));
const ones = list => list.filter(w => w.length === 1).join();   /* the A in hepatitis A is never a slip of the finger */
const bagOf = list => list.length > 1 ? [...new Set(list)].sort().join(' ') : '';
const flips = list => ['left right', 'high low'].some(p => p.split(' ').every(w => list.includes(w)));
const agree = (a, b) => !a.length || !b.length || a.some(w => b.includes(w));

/* Edit distance with swaps of neighbours, stopping early once it passes max. */
function distance(a, b, max = 3) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev2 = null, prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur[j] = v;
      if (v < best) best = v;
    }
    if (best > max) return max + 1;
    prev2 = prev;
    prev = cur;
  }
  return prev[b.length];
}
const digits = s => s.replace(/\D+/g, ',');
const OPPOSITE = ['hyper hypo', 'abduct adduct', 'inter intra', 'supra infra', 'afferent efferent', 'macro micro', 'ante anti', 'anterior posterior', 'superior inferior', 'medial lateral', 'internal external',
  'increas decreas', 'endocrin exocrin', 'nulli multi', 'overestim underestim', 'nephrit nephrot', 'inulin insulin', 'endogen exogen', 'prepartum postpartum', 'presynap postsynap', 'prerenal postrenal', 'prehepat posthepat', 'maternal paternal', 'ectomy otomy', 'ectomy ostomy', 'dsdna ssdna', 'woman male', 'blocker agonist'].map(p => p.split(' '));
const plainer = s => s.replace(/antagonist/g, 'blocker').replace(/female/g, 'woman');   /* so that neither word hides inside its opposite */
/* Short words are mostly abbreviations: TGF is no slip for TNF, nor IgG for IgA. */
const clash = (a, b) => a.length === b.length && a.some((w, i) => w !== b[i] && w.length < 4 && b[i].length < 4);
function closeEnough(typed, key) {
  typed = plainer(typed); key = plainer(key);
  const len = Math.min(typed.length, key.length);
  const max = len >= 14 ? 3 : len >= 9 ? 2 : len >= 5 ? 1 : 0;
  if (!max || digits(typed) !== digits(key)) return 0;
  for (const [a, b] of OPPOSITE) {
    if ((typed.includes(a) && key.includes(b) && !key.includes(a)) || (typed.includes(b) && key.includes(a) && !key.includes(b))) return 0;
  }
  const d = distance(typed, key, max);
  return d <= max ? 1 - d / 10 : 0;
}

/* "Carotid stenosis" is no slip for aortic stenosis: a real word stands for itself unless it grows from the same root.
   Even then the ending can carry the meaning. Pemphigoid is not pemphigus, and neutrophilia is not neutropenia. */
const ENDINGS = [/oid(osis)?$/, /oma$/, /ase$/, /ose$/, /iti[sc]$/, /o(sis|tic)$/, /emi[ac]$/, /uri[ac]$/, /peni[ac]$/, /phili[ac]$/, /ate$/];
const PLAIN = setOf('stroma release phase base case');
const ending = w => PLAIN.has(w) ? -1 : ENDINGS.findIndex(re => re.test(w));
function kin(a, b) {
  let n = 0;
  while (n < a.length && a[n] === b[n]) n++;
  const x = ending(a), y = ending(b);
  return n > 3 && n * 2 >= Math.min(a.length, b.length) && (x === y || Math.min(x, y) < 0 && Math.max(x, y) > 3);
}
/* Nobody adds "non", "un" or "sub" to a word by accident. */
const PREFIX = /^(non|un|in|im|ir|anti|ana|sub|de|dis|dys|pre|post|pro|per|peri|para|re|co|epi|exo|endo|ecto|extra|iso|hemi|meta|met|pseudo|hem|my|a(?=[^aeiou]|$)|an)$/;
const built = (long, short) => long.length > short.length && short.length > 3 && long.endsWith(short) && PREFIX.test(long.slice(0, -short.length));
function swapped(typed, key, real) {
  const mine = typed.filter(w => !key.includes(w)), rest = key.filter(w => !typed.includes(w)), whole = squash(rest), even = mine.length === rest.length;
  return typed.includes('non') !== key.includes('non')
    || mine.some(w => rest.some(k => built(w, k) || built(k, w))
      || w.length > 3 && real.has(w) && !rest.some(k => kin(w, k)) && (even || !whole.includes(w) && !rest.some(k => w.includes(k))));
}

/* Other names for the same thing, from content/synonyms.txt. Gives back a function: names => the other names that count.
   PCP is a drug and a pneumonia, so it may be typed for either but never leads from one to the other. Nor do the
   initials of the answer itself: APL is a leukemia, but not where it is short for abductor pollicis longus.
   The members of a class count only where the class is the answer itself, not just another spelling of it. */
function thesaurus({ same = [], kinds = [] } = {}) {
  const at = new Map(), members = new Map();
  for (const g of same) for (const k of new Set(g.map(full))) at.set(k, at.has(k) ? null : g);
  const others = n => at.get(full(n)) || [];
  for (const [top, ...list] of kinds) for (const n of [top, ...others(top)]) members.set(full(n), list.flatMap(m => [m, ...others(m)]));
  const initials = n => norm(n).split(' ').map(w => w[0]).join('');
  return names => ({ same: names.flatMap(n => names.some(m => m !== n && initials(m) === full(n)) ? [] : others(n)), kinds: members.get(full(names[0])) || [] });
}

/* names: [[name, alias, ...], ...]. lexicon: every known term, so a real word is never "corrected" into another. */
function matcher(names, lexicon) {
  const whole = new Map(), exact = new Map(), known = [];
  /* A name typed just as it is listed means that answer, whatever else its words may lead to: Cushing disease is not Cushing syndrome.
     What an answer is called goes before what another one is also called. */
  const write = (n, i) => { const at = norm(n); if (at && !whole.has(at)) whole.set(at, i); };
  names.forEach((list, i) => write(list[0], i)); names.forEach((list, i) => list.forEach(n => write(n, i)));
  const learn = (n, i, listed) => {
    const w = words(n), key = squash(w), kept = core(w), brief = squash(kept.filter(x => !SOFT.has(x)));
    if (key && !exact.has(key) && !/^syndrome [a-z]$/.test(norm(n))) exact.set(key, i);   /* "x" alone is not syndrome X */
    else if (!listed) return;
    known.push({ i, w, key, brief, listed, kept: new Set(kept), bag: bagOf(kept), ones: ones(w) });
  };
  names.forEach((list, i) => list.forEach(n => learn(n, i, true)));
  if (lexicon && lexicon.more) for (const kind of ['same', 'kinds']) names.forEach((list, i) => lexicon.more(list)[kind].forEach(n => learn(n, i, false)));
  /* Pancreatitis may be listed as a spelling of acute pancreatitis; chronic pancreatitis must still not pass. */
  const runs = names.map(list => list.flatMap(n => course(words(n))));
  return function match(text) {
    const w = words(text);
    if (!w.length) return { kind: 'empty' };
    if (whole.has(norm(text))) return { kind: 'hit', i: whole.get(norm(text)) };
    const typed = squash(w), kept = core(w), bare = squash(kept), when = course(w);
    if (exact.has(typed)) return { kind: 'hit', i: exact.get(typed) };
    if (bare && exact.has(bare) && agree(when, runs[exact.get(bare)])) return { kind: 'hit', i: exact.get(bare) };
    /* C. tetani for Clostridium tetani. Read before "a" can be taken for an article and "v" for a five. */
    const short = norm(text).match(/^([a-z]) ([a-z]{4,}( [a-z]+)*)$/);
    if (short && !words(short[2]).every(x => SOFT.has(x) || BENIGN.has(x))) {
      const rest = full(short[2]), like = known.filter(k => k.w.length > 1 && k.w[0].length > 3 && k.w[0][0] === short[1]).map(k => [k.i, squash(k.w.slice(1))]);
      const at = new Set(like.filter(([, r]) => r === rest).map(([i]) => i)), slip = new Set(like.filter(([, r]) => closeEnough(rest, r)).map(([i]) => i));
      const found = at.size ? at : slip;
      if (found.size === 1) return { kind: 'hit', i: [...found][0], fixed: !at.size };
      if (found.size) return { kind: 'vague', n: found.size };
    }
    if (!kept.length) return { kind: 'vague', n: 0 };
    const near = known.filter(k => agree(when, runs[k.i]) && agree(when, course(k.w))), plain = near.filter(k => k.listed), bag = flips(kept) ? '' : bagOf(kept);
    /* Cancer of the breast is breast cancer, but a left-to-right shunt is not a right-to-left one. */
    const turned = new Set(near.filter(k => bag && k.bag === bag).map(k => k.i));
    if (turned.size === 1) return { kind: 'hit', i: [...turned][0] };
    const same = new Set(plain.filter(k => bare.length >= 3 && (k.brief === bare || squash([...k.kept]) === bare)).map(k => k.i));
    const part = new Set(plain.filter(k => kept.every(x => k.kept.has(x) || k.kept.has(x + 'disease'))).map(k => k.i));
    const lone = kept.length === 1 && ORGAN.has(kept[0]);
    if (same.size === 1 && !lone && [...part].every(i => same.has(i))) return { kind: 'hit', i: [...same][0] };
    if (same.size || part.size) return { kind: 'vague', n: new Set([...same, ...part]).size };
    if (kept.every(x => SOFT.has(x))) return { kind: 'vague', n: 0 };
    if (!(lexicon && (lexicon.has(typed) || lexicon.has(bare)))) {
      let best = 0, at = new Set();
      for (const k of near) if (k.ones === ones(w) && !clash(w, k.w) && !swapped(w, k.w, (lexicon && lexicon.words) || NONE)) for (const c of [closeEnough(typed, k.key), k.brief.length >= 5 ? closeEnough(bare, k.brief) - 0.01 : 0]) {
        if (c > best) { best = c; at = new Set([k.i]); } else if (c > 0 && c === best) at.add(k.i);
      }
      if (at.size === 1) return { kind: 'hit', i: [...at][0], fixed: true };
      if (at.size > 1) return { kind: 'vague', n: at.size };
    }
    return { kind: 'miss' };
  };
}
function lexiconOf(lists, texts = [], synonyms) {
  const set = new Set();
  set.words = new Set();
  if (synonyms) { set.more = thesaurus(synonyms); lists = [...lists, ...synonyms.same || [], ...synonyms.kinds || []]; }
  for (const l of lists) for (const n of l) { const w = words(n); if (w.length) set.add(squash(w)); w.forEach(x => set.words.add(x)); }
  for (const t of texts) words(t).forEach(x => set.words.add(x));
  return set;
}

/* The same, worked out beforehand by tools/words.mjs. */
function lexiconFrom({ keys, words, same, kinds }) { const set = new Set(keys); set.words = new Set(words); set.more = thesaurus({ same, kinds }); return set; }

/* Suggestions while typing. options: [{id, names:[...], see:[...]}]. Each name is read once, not on every key press. A hit in the name itself
   comes before a hit in another name for it; then the suggestion says which one in `by`. The words under `see` are only related ("rpr" for
   VDRL). They lead to the option, marked `near`, but are never taken for its name. */
const forms = new WeakMap();
function suggest(options, text, limit = 6) {
  const q = norm(text);
  if (!q) return [];
  const qf = full(text), out = [];
  for (const o of options) {
    let best = 0, by = 0;
    if (!forms.has(o)) forms.set(o, [...o.names, ...o.see || []].map(n => [norm(n), full(n)]));
    for (const [i, [n, nf]] of forms.get(o).entries()) {
      let s = 0;
      const same = n === q || nf === qf, starts = n.startsWith(q), inside = ` ${n}`.includes(` ${q}`);
      if (i >= o.names.length) s = same ? 75 : q.length > 2 && starts ? 35 : q.length > 3 && inside ? 30 : 0;
      else if (same) s = 100;
      else if (starts) s = i ? 65 : 80;
      else if (inside) s = i ? 60 : 70;
      else if (q.length > 2 && n.includes(q)) s = 40;
      else if (q.length > 4) {
        const c = closeEnough(qf, nf.slice(0, qf.length + 1)) || closeEnough(qf, nf.slice(0, qf.length));
        if (c) s = 20 + c;
      }
      if (s && i) s -= 1;
      if (s > best) [best, by] = [s, i];
    }
    if (best) out.push([best, o, by]);
  }
  return out.sort((a, b) => b[0] - a[0] || a[1].names[0].localeCompare(b[1].names[0])).slice(0, limit)
    .map(([, o, i]) => ({ ...o, by: i ? [...o.names, ...o.see || []][i] : '', near: i >= o.names.length }));
}

/* ---------- rarity: what an answer in Grand Rounds is worth ---------- */

/* What share of players gives an answer: our own guess by tier, corrected by real answers as they come in.
   Forty imaginary players hold the guess in place, so one early oddball cannot swing it. */
const TIERS = [{ pts: 10, share: 0.20 }, { pts: 25, share: 0.08 }, { pts: 45, share: 0.03 }, { pts: 70, share: 0.01 }, { pts: 100, share: 0.003 }];
const PRIOR = 40;
const shareOf = (tier, said = 0, players = 0) => (said + PRIOR * TIERS[tier - 1].share) / (players + PRIOR);
function points(share) {
  if (share >= TIERS[0].share) return TIERS[0].pts;
  for (let i = 1; i < TIERS.length; i++) {
    const hi = TIERS[i - 1], lo = TIERS[i];
    if (share >= lo.share) return Math.round(hi.pts + Math.log(hi.share / share) / Math.log(hi.share / lo.share) * (lo.pts - hi.pts));
  }
  return 100;
}
const average = list => list.length ? Math.round(list.reduce((a, b) => a + b, 0) / list.length) : 0;

/* ---------- Crossmatch: fitting words together ---------- */

/* Fit words into a small criss-cross. words: [{id, w}]. Returns placed entries, numbered, or null. */
function layout(list, seed, { cols = 11, rows = 11, want = 10, tries = 160 } = {}) {
  const rand = rng(seed);
  let best = null;
  for (let t = 0; t < tries; t++) {
    const got = attempt(list, rand, cols, rows, want);
    if (got && (!best || got.score > best.score)) best = got;
  }
  if (!best) return null;
  const { placed } = best;
  const minX = Math.min(...placed.map(p => p.x)), minY = Math.min(...placed.map(p => p.y));
  const entries = placed.map(p => ({ id: p.id, w: p.w, x: p.x - minX, y: p.y - minY, d: p.d }));
  return number(entries);
}
function attempt(list, rand, cols, rows, want) {
  /* Long words first, more or less. Each word draws its luck once, before the sorting: a comparison that throws dice comes out differently in every browser. */
  const pool = shuffle(list, rand).filter(w => w.w.length <= Math.max(cols, rows)).map(w => [w.w.length + 3 * rand(), w]).sort((a, b) => b[0] - a[0]).map(x => x[1]);
  const W = cols * 2, H = rows * 2, g = new Map(), at = (x, y) => g.get(y * 99 + x), placed = [];
  let crossings = 0;
  const box = { x0: 99, y0: 99, x1: -1, y1: -1 };
  function fits(w, x, y, d) {
    const dx = d ? 0 : 1, dy = d ? 1 : 0, n = w.length;
    const ex = x + dx * (n - 1), ey = y + dy * (n - 1);
    if (Math.max(box.x1, ex) - Math.min(box.x0, x) >= cols || Math.max(box.y1, ey) - Math.min(box.y0, y) >= rows) return -1;
    if (at(x - dx, y - dy) || at(ex + dx, ey + dy)) return -1;
    let cross = 0;
    for (let i = 0; i < n; i++) {
      const cx = x + dx * i, cy = y + dy * i, c = at(cx, cy);
      if (c) {
        if (c.l !== w[i] || c.d[d]) return -1;
        cross++;
      } else if (at(cx + dy, cy + dx) || at(cx - dy, cy - dx)) return -1;
    }
    return cross;
  }
  function put(it, x, y, d) {
    for (let i = 0; i < it.w.length; i++) {
      const cx = x + (d ? 0 : i), cy = y + (d ? i : 0), k = cy * 99 + cx;
      const c = g.get(k) || { l: it.w[i], d: [false, false] };
      c.d[d] = true;
      g.set(k, c);
    }
    const ex = x + (d ? 0 : it.w.length - 1), ey = y + (d ? it.w.length - 1 : 0);
    box.x0 = Math.min(box.x0, x); box.y0 = Math.min(box.y0, y); box.x1 = Math.max(box.x1, ex); box.y1 = Math.max(box.y1, ey);
    placed.push({ id: it.id, w: it.w, x, y, d });
  }
  const first = pool.shift();
  if (!first) return null;
  const fd = first.w.length > cols ? 1 : 0;
  put(first, W >> 2, H >> 2, fd);
  for (let pass = 0; pass < 2 && placed.length < want; pass++) {
    for (let k = 0; k < pool.length && placed.length < want; k++) {
      const it = pool[k];
      let pick = null;
      for (const p of placed) {
        const d = p.d ? 0 : 1;
        for (let i = 0; i < p.w.length; i++) for (let j = 0; j < it.w.length; j++) {
          if (p.w[i] !== it.w[j]) continue;
          const px = p.x + (p.d ? 0 : i), py = p.y + (p.d ? i : 0);
          const x = px - (d ? 0 : j), y = py - (d ? j : 0);
          const c = fits(it.w, x, y, d);
          if (c < 1) continue;
          const s = c * 10 + rand();
          if (!pick || s > pick.s) pick = { s, c, x, y, d };
        }
      }
      if (pick) { put(it, pick.x, pick.y, pick.d); crossings += pick.c; pool.splice(k--, 1); }
    }
  }
  const area = (box.x1 - box.x0 + 1) * (box.y1 - box.y0 + 1);
  return { placed, score: placed.length * 100 + crossings * 12 - area };
}
function number(entries) {
  const starts = new Map();
  for (const e of entries) { const k = e.y * 99 + e.x; if (!starts.has(k)) starts.set(k, []); starts.get(k).push(e); }
  [...starts.keys()].sort((a, b) => a - b).forEach((k, i) => starts.get(k).forEach(e => { e.n = i + 1; }));
  entries.sort((a, b) => a.d - b.d || a.n - b.n);
  return entries;
}
/* A layout is kept as [index, x, y, down] beside the list of words. */
const packGrid = entries => entries.map(e => [e.id, e.x, e.y, e.d]);
const unpackGrid = (packed, words) => number(packed.map(([id, x, y, d]) => ({ ...words[id], name: words[id].n, tags: words[id].d, id, x, y, d })));

/* ---------- filters ---------- */

/* f: {deck: [], u: [], d: [], y: []}. u holds whole systems ("cardio") or single units ("cardio.valve"). An empty list means any.
   Choices inside one list widen it; the four lists narrow each other. item: {u: ['cardio.valve', ...], d: [...], y} */
const any = l => !l || !l.length;
function passes(item, f = {}) {
  if (!any(f.y) && !f.y.includes(item.y)) return false;
  if (!any(f.u) && !item.u.some(u => f.u.includes(u) || f.u.includes(u.split('.')[0]))) return false;
  if (!any(f.d) && !item.d.some(x => f.d.includes(x))) return false;
  if (!any(f.deck) && !f.deck.some(k => !DECKS[k].has || item.d.some(x => DECKS[k].has.includes(x)))) return false;
  return true;
}
const systemsOf = f => any(f.u) ? null : [...new Set(f.u.map(u => u.split('.')[0]))];

/* ---------- drawing without repeats ---------- */

/* Things with an id of their own (prompts, boards, sequences, lesions, written questions): never met first, then longest ago. */
function draw(items, k, seen = {}, rand = Math.random) {
  const when = x => Math.abs(seen[x.i] || 0);
  return shuffle(items, rand).sort((a, b) => when(a) - when(b)).slice(0, k);
}
/* Facts, cases and traits live on a topic. known[topic] = [met, missed, tick]: one bit per fact (0 to 11), per case (12 to 14)
   and one for its traits (15). parts(topic) lists the bits that would do. Every topic gets its first turn before any gets its second,
   and no bit comes back before all others in the pool are used up. Returns [[topic, bit], ...]. */
const TRAIT = 15, CASE = 12;
function drawParts(topics, k, known = {}, parts, rand = Math.random) {
  const bits = n => { let c = 0; while (n) { n &= n - 1; c++; } return c; };
  const rows = shuffle(topics, rand).map(t => { const [met = 0, , tick = 0] = known[t.i] || [], can = parts(t); return { t, tick, n: bits(met), old: can.filter(b => met >> b & 1), fresh: shuffle(can.filter(b => !(met >> b & 1)), rand) }; }).filter(r => r.fresh.length || r.old.length);
  const out = [];
  while (out.length < k) {
    const open = rows.filter(r => r.fresh.length);
    if (!open.length) break;
    open.sort((a, b) => a.n - b.n || a.tick - b.tick);
    for (const r of open.slice(0, k - out.length)) { out.push([r.t, r.fresh.pop()]); r.n++; }
  }
  if (out.length < k) for (const r of rows.sort((a, b) => a.tick - b.tick)) for (const b of shuffle(r.old, rand)) if (out.length < k && !out.some(([t, x]) => t === r.t && x === b)) out.push([r.t, b]);
  return out;
}
/* How much of a pool is still new to this player. */
function freshIn(topics, known = {}, parts) {
  let left = 0, all = 0;
  for (const t of topics) { const met = (known[t.i] || [0])[0]; for (const b of parts(t)) { all++; if (!(met >> b & 1)) left++; } }
  return { left, all };
}

/* ---------- a player's record ---------- */

/* days[day][game] = {s: score, at: ms, d: what the recap needs}
   units[day-unit][game] = the same for the puzzles of one unit or one organ system, units['2026-12-24-cardio.valve'].oncall, and k: which puzzle it was
   seen[game][id] = when it was last played, below zero if it was missed
   topic[id] = [met, missed, when]
   stat[device] = {pts, n, sys: {k: [right, all]}, d: {k: [right, all]}}: every device keeps its own tally, so tallies never clash
   prefs[key] = [when, value]: 'look', 'noclock' and, for the filters of each game, 'f.' and its name. Each is kept by itself, so that a
   change on one device never undoes another change on a second one */
const emptyState = () => ({ v: 2, days: {}, units: {}, seen: {}, topic: {}, stat: {}, prefs: {} });
/* A set is the puzzles of one day: of the whole exam, or of one unit. Its name is the day, or the day and the unit. */
const setName = (day, unit) => unit ? `${day}-${unit}` : day, bookOf = (state, set) => set.length > 10 ? state.units : state.days;

/* marks: [{game, i: id, bits?: which parts of a topic, u: units, d: subjects, ok: 0 to 1}] */
function addMarks(state, device, marks, now, points = 0) {
  const tick = tickOf(now), mine = state.stat[device] || (state.stat[device] = { pts: 0, n: 0, sys: {}, d: {} });
  const bump = (o, k, ok) => { const c = o[k] || (o[k] = [0, 0]); c[0] += ok; c[1] += 1; };
  mine.pts += points; mine.n += marks.length;
  for (const m of marks) {
    if (!m.i) { /* a board made on the spot: it only counts toward the tallies */ }
    else if (!m.bits) (state.seen[m.game] || (state.seen[m.game] = {}))[m.i] = m.ok >= 0.5 ? tick : -tick;
    else { const [met = 0, miss = 0] = state.topic[m.i] || [], b = m.bits.reduce((a, x) => a | 1 << x, 0); state.topic[m.i] = [met | b, m.ok >= 0.5 ? miss & ~b : miss | b, tick]; }
    for (const k of new Set(m.u.map(u => u.split('.')[0]))) bump(mine.sys, k, m.ok);
    for (const d of m.d) bump(mine.d, d, m.ok);
  }
}
function totals(state) {
  const out = { pts: 0, n: 0, sys: {}, d: {} };
  for (const dev of Object.values(state.stat)) {
    out.pts += dev.pts || 0; out.n += dev.n || 0;
    for (const g of ['sys', 'd']) for (const [k, [ok, n]] of Object.entries(dev[g] || {})) { const c = out[g][k] || (out[g][k] = [0, 0]); c[0] += ok; c[1] += n; }
  }
  return out;
}
/* Two copies of one person's record, from two devices. Every rule here gives the same answer in either order, and merging twice changes nothing. */
function merge(a, b) {
  const out = emptyState();
  for (const s of [a, b]) {
    if (!s) continue;
    for (const book of ['days', 'units']) for (const [set, games] of Object.entries(s[book] || {})) for (const [g, r] of Object.entries(games)) {
      const slot = out[book][set] || (out[book][set] = {}), had = slot[g];
      if (!had || r.at < had.at || (r.at === had.at && (r.s < had.s || !had.d && r.d))) slot[g] = r;
    }
    for (const [g, ids] of Object.entries(s.seen || {})) {
      const o = out.seen[g] || (out.seen[g] = {});
      for (const [id, t] of Object.entries(ids)) if (!o[id] || Math.abs(t) > Math.abs(o[id])) o[id] = t; else if (t === -o[id]) o[id] = -Math.abs(t);
    }
    for (const [id, [met, miss, tick]] of Object.entries(s.topic || {})) {
      const o = out.topic[id];
      out.topic[id] = !o ? [met, miss, tick] : [o[0] | met, tick > o[2] ? miss : tick < o[2] ? o[1] : o[1] | miss, Math.max(o[2], tick)];
    }
    for (const [dev, st] of Object.entries(s.stat || {})) if (!out.stat[dev] || st.n > out.stat[dev].n || (st.n === out.stat[dev].n && st.pts > out.stat[dev].pts)) out.stat[dev] = JSON.parse(JSON.stringify(st));
    for (const [k, p] of Object.entries(s.prefs || {})) if (Array.isArray(p)) { const had = out.prefs[k]; if (!had || p[0] > had[0] || (p[0] === had[0] && JSON.stringify(p) > JSON.stringify(had))) out.prefs[k] = p; }
  }
  return out;
}
/* What state holds that base lacks, as a small state of its own: merged into base it gives what merging all of state would. Null if there is nothing. */
function newsIn(state, base) {
  const out = emptyState(), known = { ...emptyState(), ...base }, same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
  let n = 0;
  for (const k of ['days', 'units', 'seen']) for (const [a, list] of Object.entries(state[k])) for (const [b, x] of Object.entries(list)) if (!same(x, (known[k][a] || {})[b])) { (out[k][a] || (out[k][a] = {}))[b] = x; n++; }
  for (const k of ['topic', 'stat', 'prefs']) for (const [id, x] of Object.entries(state[k])) if (!same(x, known[k][id])) { out[k][id] = x; n++; }
  return n ? out : null;
}
/* The answers of long ago are dropped, the scores stay. There can be many units a day, so of those only the answers of yesterday and
   today and the latest thousand sets are kept, or a record would grow without end. */
const KEEP_DAYS = 45, KEEP_SETS = 1000;
function trim(state, today) {
  const old = (book, cut) => { for (const [set, games] of Object.entries(book)) if (set < cut) for (const r of Object.values(games)) { delete r.d; delete r.k; } }, sets = Object.keys(state.units);
  old(state.days, addDays(today, -KEEP_DAYS)); old(state.units, addDays(today, -2));
  if (sets.length > KEEP_SETS) for (const set of sets.sort().slice(0, sets.length - KEEP_SETS)) delete state.units[set];
  return state;
}
const pref = (state, key) => (state.prefs[key] || [])[1];
const dayTotal = games => Object.values(games || {}).reduce((a, r) => a + r.s, 0);
/* What a record is worth on the leaderboards: [[period, points, puzzles], ...]. A period is a day (d-2026-12-24), a week (w- and its Monday)
   or all. With "-cardio.valve" at its end it is about the puzzles of that unit alone, which count for no other board but the points of all time.
   sets: only the days, weeks and units these belong to. last: days after it do not count yet. first: older sets change no day and no week any more. */
function scores(state, sets, last, first = '') {
  const rows = [], tail = set => set.slice(10), unique = list => [...new Set(list)];
  const sum = list => list.filter(set => set.slice(0, 10) <= last).map(set => bookOf(state, set)[set]).reduce(([s, g], games) => [s + dayTotal(games), g + Object.keys(games || {}).length], [0, 0]);
  const add = (period, list) => { const [s, g] = sum(list); if (g) rows.push([period, s, g]); };
  const open = sets.filter(set => set >= first);
  for (const set of open) add('d-' + set, [set]);
  for (const w of unique(open.map(set => weekOf(set.slice(0, 10)) + tail(set)))) add('w-' + w, Array.from({ length: 7 }, (_, i) => addDays(w.slice(0, 10), i) + tail(w)));
  for (const u of unique(sets.map(tail))) if (u) add('all' + u, Object.keys(state.units).filter(set => tail(set) === u));
  const pts = totals(state).pts, [, games] = sum([state.days, state.units].flatMap(Object.keys));
  if (pts || games) rows.push(['all', pts, games]);
  return rows;
}
const figure = n => n.toLocaleString('en-US');
/* How many daily puzzles were finished on each day, whether of the whole exam or of a unit: a Map without the days that had none. */
function dailies(state) {
  const n = new Map();
  for (const book of [state.days, state.units]) for (const [set, games] of Object.entries(book)) { const day = set.slice(0, 10), k = Object.keys(games).length; if (k) n.set(day, (n.get(day) || 0) + k); }
  return n;
}
function streak(state, today) {
  const on = dailies(state);
  let k = on.has(today) ? today : addDays(today, -1), n = 0;
  while (on.has(k)) { n++; k = addDays(k, -1); }
  return n;
}
function bestStreak(state) {
  let best = 0, run = 0, prev = null;
  for (const k of [...dailies(state).keys()].sort()) { run = prev && addDays(prev, 1) === k ? run + 1 : 1; prev = k; if (run > best) best = run; }
  return best;
}

/* ---------- a result to paste anywhere: how it went, never what the answers were ---------- */

const GOOD = '\u{1F7E9}', SOSO = '\u{1F7E8}', BAD = '\u{1F7E5}', NONE_ = '\u2B1B', BLUE = '\u{1F7E6}', GOLD = '\u{1F7E7}', PLUM = '\u{1F7EA}';
/* From each game's saved detail to a short row of squares. */
const SQUARES = {
  oncall: d => d.map(x => x[1] === 1 ? GOOD : x[1] ? SOSO : BAD).join(''),
  rounds: d => d.map(x => !x[1] ? NONE_ : x[2] >= 86 ? PLUM : x[2] >= 59 ? BLUE : x[2] >= 32 ? GOOD : x[2] >= 20 ? SOSO : GOLD).join(''),
  workup: d => BAD.repeat(d[0] ? d[0] - 1 : 5) + (d[0] ? GOOD : ''),
  tetrads: d => d[2].map(ok => ok ? GOOD : BAD).join(''),
  crossmatch: d => d[0].map(ok => ok ? GOOD : NONE_).join(''),
  assay: d => d[2].map(n => n >= 1 ? GOOD : n >= 0.5 ? SOSO : BAD).join(''),
  localize: d => d[2].map(w => w > 0 ? '\u2B07\uFE0F' : w < 0 ? '\u2B06\uFE0F' : '\u2194\uFE0F').join('') + (d[0] ? GOOD : BAD),
  cascade: d => d[2].map(x => x >= 1 ? GOOD : x >= 0.5 ? SOSO : BAD).join(''),
  dictation: d => d.map(([won, tries]) => !won ? BAD : tries.length < 4 ? GOOD : SOSO).join(''),
  referral: d => d[2].map(x => x > 0 ? GOOD : x ? BAD : SOSO).join(''),
};
function squares(game, r) { try { return r.d ? SQUARES[game](r.d) : ''; } catch { return ''; } }
/* unit: the name of the unit it was about, if it was one. of: how many games that unit has. */
function shareText(day, games, { site = '', rank = '', unit = '', of = GAMES.length } = {}) {
  const done = GAMES.filter(g => games[g.key]);
  if (done.length === 1) return shareOne(done[0].key, day, games[done[0].key], { site, unit });
  return [`Medicale #${dayNumber(day)}${unit && ', ' + unit}: ${figure(dayTotal(games))} of ${figure(of * 100)}${rank ? ', ' + rank : ''}`, ...done.map(g => `${g.name} ${games[g.key].s} ${squares(g.key, games[g.key])}`.trim()), site].filter(Boolean).join('\n');
}
function shareOne(game, day, r, { site = '', unit = '' } = {}) {
  const g = GAMES.find(x => x.key === game);
  return [`Medicale ${g.name} #${dayNumber(day)}${unit && ', ' + unit}: ${r.s} of 100, ${RANKS[rankOf(r.s)].name}`, squares(game, r), site].filter(Boolean).join('\n');
}

return {
  GAMES, SUBJECTS, DECKS, RANKS, TIERS, LAUNCH, TRAIT, CASE, rankOf, career, dayKey, dayNumber, addDays, weekOf, tickOf, hash, rng, shuffle,
  norm, full, distance, matcher, lexiconOf, lexiconFrom, thesaurus, suggest, shareOf, points, average, layout, packGrid, unpackGrid,
  passes, systemsOf, draw, drawParts, freshIn, emptyState, setName, bookOf, addMarks, totals, merge, newsIn, trim, pref, dayTotal, scores, figure, dailies, streak, bestStreak, squares, shareText, shareOne,
};
});
