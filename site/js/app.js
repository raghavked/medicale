/* Medicale: pages, routes and everything around the games. */
(() => {
'use strict';
const { h, mount, pic, icon, plural, longDate, say, copy, pct, calm } = UI;
const G = Core.GAMES, GAME = Object.assign(Object.create(null), Object.fromEntries(G.map(g => [g.key, g]))), main = document.getElementById('main');
const SITE = window.claude ? '' : (location.origin + location.pathname).replace(/index\.html$/, '').replace(/\/$/, '');
let today = Core.dayKey(), page = '', turn = 0, live = null, playing = null;

/* ---------- the whole exam, or one unit ---------- */

/* Every day has puzzles for the whole exam, and others for each organ system and each unit. What the pages need to know of either:
   {unit: '' or 'cardio' or 'cardio.valve', name, of: the system of a unit, games: those it has something for}. */
const EXAM = { unit: '', name: 'Whole exam', of: '', games: G }, known = new Map([['', EXAM]]);
let ix = null, here = EXAM;   /* the index of the bank, as soon as it is here, and what the page is about */
const nameOf = u => { const [k, own] = u.split('.'), s = ix && ix.systems.find(x => x.key === k), x = s && own && s.units.find(x => x[0] === own); return !s || own && !x ? null : { name: x ? x[1] : s.name, of: x ? s.name : '' }; };
/* Null if there is no such unit. */
async function about(unit) {
  ix = await Bank.index();
  const n = nameOf(unit), wheels = n && await Bank.wheels(unit);
  if (!wheels) return null;
  const open = Deal.opens(wheels), set = { unit, ...n, games: G.filter(g => open.includes(g.key)) };
  known.set(unit, set);
  return set;
}
const day = set => Core.setName(today, set.unit), results = set => Store.results(day(set)), points = set => Core.dayTotal(results(set)), most = set => Core.figure(set.games.length * 100);
const nextUp = set => set.games.find(g => !results(set)[g.key]), underWay = (set, key) => Store.progress(day(set), key);
const to = (set, first) => set.unit ? `${first || 'unit'}-${set.unit}` : first || '';
const link = set => SITE && (set.unit ? `${SITE}/#unit-${set.unit}` : SITE), whole = set => set.of ? `${set.name} (${set.of})` : set.unit && set.name;
const count = n => ['None', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'][n];
/* The units played lately. One that is there already keeps its place, so that nothing jumps about under the finger. */
const lately = () => [].concat(Store.pref('units') || []).filter(u => typeof u === 'string');
function remember(set) { const had = lately(); if (set.unit && !had.includes(set.unit)) Store.setPref('units', [set.unit, ...had].slice(0, 4)); }
/* The row that chooses between them. first: the page a choice leads to, '' for the day itself. On a phone it is one line that slides. */
function filter(set, first = '') {
  const chip = (x, n) => h('a.chip', { href: '#' + to(x, first), id: 'set-' + (x.unit.replace('.', '-') || 'exam'), 'aria-current': x.unit === set.unit ? 'true' : null }, n ? n.name : '…', n && n.of ? h('small', n.of) : null);
  const row = h('nav.chips.filter', { 'aria-label': 'The whole exam or one unit' });
  function draw() {
    mount(row, chip(EXAM, EXAM), h('a.chip#set-other', { href: '#units' + (first && '-' + first) }, 'Choose a unit'), lately().filter(u => !ix || nameOf(u)).map(u => chip({ unit: u }, nameOf(u))));
    requestAnimationFrame(() => { const at = row.querySelector('[aria-current]'); if (at) row.scrollLeft = at.offsetLeft + at.offsetWidth - row.clientWidth + 24; });
  }
  draw();
  if (!ix && lately().length) Bank.index().then(x => { ix = x; draw(); }).catch(() => {});
  return row;
}

/* ---------- pieces used on several pages ---------- */

const go = (to, label, cls = 'big', id) => h('a.' + cls, { href: '#' + to, id: id || 'go-' + to }, label);
const me = (pose = 'idle') => ({ rank: Store.career().rank, look: Store.pref('look') || {}, pose });
const top = (title, sub, extra) => h('section.top', h('div.wide', h('h1', title), sub ? h('p', sub) : null, extra));
const sheet = (...kids) => h('section.sheet', h('div.wide', kids));
const share = text => [h('button.quiet#share', { onclick: e => copy(text, e.currentTarget) }, 'Copy my result'),
  navigator.share && !window.claude ? h('button.quiet#send', { onclick: () => navigator.share({ text }).catch(() => {}) }, 'Send it') : null];
const dayText = set => Core.shareText(today, results(set), { site: link(set), rank: Core.RANKS[Core.rankOf(points(set) / set.games.length)].name, unit: whole(set), of: set.games.length });

/* ---------- today ---------- */

function home(set) {
  const got = results(set), left = nextUp(set), n = Object.keys(got).length, run = Core.streak(Store.state, today), c = Store.career(), all = count(set.games.length);
  remember(set);
  const lead = !n ? set.unit ? `${longDate(today)}. ${all} short puzzles on this ${set.of ? 'unit' : 'organ system'} alone, the same ${all.toLowerCase()} for everyone who picks it today.` : 'Ten short Step 1 puzzles. Everyone gets the same ten today.'
    : left ? `${points(set)} points so far, with ${plural(set.games.length - n, 'puzzle')} to go.` : `All ${all.toLowerCase()} done: ${Core.figure(points(set))} of ${most(set)}. New ones come at midnight.`;
  const act = left ? go(to(set, left.key), underWay(set, left.key) ? `Carry on with ${left.name}` : n ? `Next: ${left.name}` : `Start with ${left.name}`, 'big', 'start') : h('button.big#share-day', { onclick: e => copy(dayText(set), e.currentTarget) }, 'Copy my result');
  const room = g => {
    const r = got[g.key], next = left && g.key === left.key;
    if (!set.games.includes(g)) return h('li', h('div.room.shut', { id: 'room-' + g.key }, pic('room-' + g.key), h('span.door', h('b', g.name), h('span', 'Not in this unit'))));
    return h('li', h('a.room', { href: '#' + to(set, g.key), id: 'room-' + g.key, class: r ? 'done' : next ? 'here' : '' },
      pic('room-' + g.key, next ? { who: me(underWay(set, g.key) ? 'think' : 'idle') } : {}),
      h('span.door', h('b', g.name), h('span', r ? [h('strong', String(r.s)), ' of 100'] : underWay(set, g.key) ? 'Carry on' : 'Play'))));
  };
  mount(main,
    h('section.outside', pic('sky-tall', {}, 'sky slim'), pic('sky-wide', {}, 'sky broad'),
      h('div.hello', { class: set.unit ? 'unit' : '' }, h('h1', set.unit ? set.name : longDate(today)), h('p', lead), h('div.row', act, run > 1 ? h('p.streak', icon('flame'), `${run} days in a row`) : null), filter(set)),
      h('div.tower', pic('roof', {}, 'roof slim'), pic('roof-wide', {}, 'roof broad'), h('ol.rooms', G.map(room)),
        h('a.room.lobby', { href: '#progress', id: 'lobby' }, pic('lobby', { who: left ? null : me('cheer') }, 'slim'), pic('lobby-wide', { who: left ? null : me('cheer') }, 'broad'),
          h('span.door', h('b', Core.RANKS[c.rank].name), h('span', c.to ? `${Core.figure(c.to - c.points)} points to ${Core.RANKS[c.rank + 1].name}` : `${Core.figure(c.points)} points`)))),
      h('div.street', Array.from({ length: 5 }, () => pic('street')))),
    sheet(Store.auth ? h('div.together', pic('night-shift', {}, 'shift'), h('div', h('h2', 'Grand Rounds in a group'),
      h('p', 'One prompt, one pager, two to twelve doctors. Name something nobody has said yet and pass the pager on, before it goes off in your hands. The last one awake wins.'), go('group', 'Open or join a room'))) : null,
    h('div.pitch', h('div', h('h2', 'Practice without end'), h('p', 'Every game also runs endlessly, for free. In each one you choose the deck, the organ system or a single unit, and nothing comes back until you have met everything in it.'), go('practice', 'Choose a game to practice')),
      h('div', h('h2', 'Compare with friends'), h('p', `Your result copies as a few lines with no answers in it, ready for any chat. Whoever ${set.unit ? 'picks this unit' : 'opens the site'} today gets the same ${all.toLowerCase()} puzzles.`), n || set.unit ? h('div.row', n ? share(dayText(set)) : null, set.unit ? go(to(set, 'board'), 'Scores for this unit', 'quiet', 'go-board') : null) : null),
      h('div#bank-note', h('h2', 'Where the questions come from')))));
  Bank.index().then(x => { ix = x; const el = document.getElementById('bank-note'); if (el) mount(el, h('h2', 'Where the questions come from'), h('p', bankLine(ix)), go('sources', 'See the sources', 'quiet')); }).catch(() => {});
}
const bankLine = ix => `${Core.figure(ix.totals.facts + ix.totals.calls + ix.totals.answers + ix.totals.groups + ix.totals.steps + ix.totals.lesions + ix.totals.cases)} facts, questions and answers on ${Core.figure(ix.totals.topics)} topics, filed under the official Step 1 content outline. Each one names the open source it was checked against.`;

/* ---------- a game page ---------- */

/* The room of a game beside its stage. set: whose daily puzzle it is. Returns {stage, side, react}. */
function frame(key, mode, set) {
  const g = GAME[key], room = pic('room-' + key, { who: me() }, 'big-room'), stage = h('div.stage', { id: 'stage', class: key });
  let back = 0;
  const now = {};   /* what the room shows besides the doctor: the picture on the screen, the groups solved on the board. as: how the doctor looks, if not as usual */
  const react = (pose, more) => { Object.assign(now, more); clearTimeout(back); const draw = pose => Art.draw(room, { ...now, who: { ...me(pose), ...now.as } }); draw(pose); if (pose !== 'idle') back = setTimeout(draw, 2600); };
  const how = h('details.howto', h('summary#howto', 'How to play'), h('ul.how', (mode === 'group' ? Group : Games[key]).how.map(t => h('li', t))));
  const tab = (name, to, label) => h('a', { href: '#' + to, id: 'mode-' + name, 'aria-current': mode === name ? 'page' : null }, label);
  const side = h('div.side-more');
  const which = set && h('p.which', set.unit ? h('span', h('b', set.name), set.of ? h('small', set.of) : null) : null, h('a#which', { href: '#units-' + key }, set.unit ? 'Change' : 'Choose a unit'));
  mount(main, h('div.play.wide', h('aside', h('div.sign', { class: set && set.unit ? 'unit' : '' }, room, h('div', h('h1', g.name), h('p', mode === 'group' ? Group.line : g.line), which)),
    h('nav.modes', { 'aria-label': 'Mode', class: key === 'rounds' && Store.auth ? 'three' : null }, tab('daily', set ? to(set, key) : key, 'Daily'), tab('practice', 'practice-' + key, 'Practice'), key === 'rounds' && Store.auth ? tab('group', 'group', 'Group') : null),
    how, side), stage));
  return { stage, side, react, how };
}
let lexicon = null, names = null, spell = null;
const code = n => Core.hash(Core.norm(n)).toString(36);
/* Everything a game needs besides its puzzle. */
async function equip(r) {
  if (r.game === 'rounds') {
    const w = await Bank.load('bank/words');
    lexicon = lexicon || Core.lexiconFrom(w);
    Object.assign(r, { lexicon, code, clock: !!r.day || !Store.pref('noclock'), counts: {}, report: Store.canSave ? Store.report : null });
    if (r.items.length) r.counts = await Promise.race([Store.counts(r.items.map(x => x.i)), new Promise(ok => setTimeout(ok, 2500, {}))]);
  }
  if (r.game === 'workup' || r.game === 'assay') {
    await allNames();
    r.options = (kind, rows) => names.filter(x => rows ? rows.has(x.id) : x.k === kind);
    r.nameOf = id => names.by.has(id) ? names.by.get(id).names[0] : id;
  }
  if (r.game === 'assay') r.traits = await Bank.load('bank/traits');
  if (r.game === 'localize') r.maps = await Bank.load('bank/maps');
  if (r.game === 'dictation') { spell = spell || Object.fromEntries(Object.entries(await Bank.load('bank/spell')).map(([n, words]) => [n, new Set(words.split(' '))])); r.words = spell; }
  if (r.game === 'referral') { r.net = await Bank.net(); r.line = Bank.line; }
  return r;
}
async function allNames() {
  if (names) return;
  const [rows, ix] = await Promise.all([Bank.load('bank/names'), Bank.index()]);
  names = rows.map(([id, n, al, k, u, see]) => ({ id, k, names: [n, ...al], see, u: u.map(i => ix.unit[i]) }));
  names.by = new Map(names.map(x => [x.id, x]));
}
const wait = stage => mount(stage, h('p.wait', 'Fetching the chart…'));
const broken = (stage, e) => { console.error(e); mount(stage, h('div.empty', h('p', 'The puzzle did not load. Check your connection, then try again.'), h('button.big#again', { onclick: show }, 'Try again'))); };

/* ---------- the daily puzzle ---------- */

/* A bank that changes can change what a unit deals that same day. stamp: what the puzzle was, so that nobody's answers are shown beside another one. */
const stamp = items => Core.hash(JSON.stringify(items)).toString(36);
async function playDaily(key, mine, set) {
  const name = day(set), had = results(set)[key], f = frame(key, 'daily', set), { stage } = f;
  remember(set);
  if (!set.games.includes(GAME[key])) return mount(stage, h('div.empty', h('p', `There is no ${GAME[key].name} for ${set.name}, because the bank has too little for it.`), go(to(set), 'The other puzzles of this unit', 'big', 'go-home')));
  f.how.open = !had && key !== 'rounds' && !Store.progress(name, key) && ![Store.state.days, Store.state.units].some(book => Object.values(book).some(d => d[key]));
  wait(stage);
  try {
    const items = [].concat(set.unit ? await Bank.ofUnit(today, set.unit, key) : (await Bank.daily(today))[key] || []);
    if (!items.length) throw new Error('no puzzle for ' + name);
    const r = await equip({ game: key, day: today, set, items, react: f.react }), k = stamp(items);
    if (mine !== turn) return;
    const done = Store.results(name)[key], was = Store.progress(name, key);
    if (done) return score(r, done, stage, f, !done.k || done.k === k);
    live = { key, name }; playing = r;
    r.saved = was && (!was.k || was.k === k) ? was : null;
    r.save = x => Store.setProgress(name, key, { ...x, k });
    r.done = (s, d, marks) => {
      live = null; playing = null;
      const x = Store.finish(name, key, s, d, marks, set.unit ? k : '');
      if (key === 'rounds') Store.vote(Object.fromEntries(d.filter(p => p[1]).map(p => [p[0], code(p[1])])), set.unit);
      score(r, x, stage, f, true, true);
    };
    Games[key].play(stage, r);
  } catch (e) { if (mine === turn) broken(stage, e); }
}
/* x: the result. same: the puzzle is still the one that was played. */
function score(r, { s, d }, stage, f, same, just) {
  const { set } = r, left = nextUp(set), games = Store.results(Core.setName(r.day, set.unit)), n = Object.keys(games).length, rank = Core.rankOf(s), sum = Core.figure(Core.dayTotal(games)), text = Core.shareOne(r.game, r.day, games[r.game], { site: link(set), unit: whole(set) });
  const train = () => { keep(r.game, { ...saved(''), u: [set.unit] }); location.hash = 'practice-' + r.game; };
  f.how.remove();
  mount(stage, h('div.score', pic('badge-' + rank, {}, 'badge large'), h('div', h('p.figure', h('b', String(s)), ' of 100'), h('p.earned', Core.RANKS[rank].name), h('p', left ? `${sum} of ${most(set)} today, ${plural(set.games.length - n, 'puzzle')} to go.` : `All ${count(set.games.length).toLowerCase()} done, ${sum} of ${most(set)} today.`)),
    just && s >= 59 && !calm() ? UI.confetti() : null),
  h('div.row', left ? go(to(set, left.key), `Next: ${left.name}`) : go(to(set), 'Back to the hospital', 'big', 'go-home'), share(n > 1 ? dayText(set) : text),
    set.unit ? h('button.quiet', { id: 'go-practice-' + r.game, onclick: train }, 'Practice this unit') : go('practice-' + r.game, 'Practice this game', 'quiet')),
  same ? Games[r.game].recap(r, d) : h('p.fine', 'The question bank has been updated since you played this, so your answers cannot be shown any more.'));
  f.react(s >= 59 ? 'cheer' : 'idle');
  if (just) { scrollTo({ top: 0 }); say(`Score ${s} of 100, ${Core.RANKS[rank].name}`); }
}

/* ---------- practice ---------- */

const saved = key => ({ deck: [], u: [], d: [], y: [], miss: false, ...Store.pref('f.' + key) });
const keep = (key, f) => Store.setPref('f.' + key, f || null);
function practice() {
  mount(main, top('Practice', 'Free and endless. Each game remembers its own choice of deck, system and unit.'),
    sheet(h('ol.lobby-list', G.map(g => { const f = saved(g.key); return h('li', h('a', { href: '#practice-' + g.key, id: 'practice-' + g.key }, pic('room-' + g.key), h('span', h('b', g.name), h('span', g.line), h('span.chosen', h('span', { 'data-chosen': g.key }, chosen(f)))))); }))));
  Bank.index().then(x => { ix = x; for (const el of main.querySelectorAll('[data-chosen]')) el.textContent = chosen(saved(el.dataset.chosen)); }).catch(() => {});
}
/* What a filter says, in words. */
function chosen(f) {
  const unit = u => (nameOf(u) || { name: '' }).name;
  const parts = [f.miss ? 'only what you missed' : '', ...f.deck.map(k => Core.DECKS[k].name), ...(f.u.length > 3 ? [`${f.u.length} systems and units`] : f.u.map(unit)), ...f.d.map(k => Core.SUBJECTS[k]), ...f.y.map(y => y === 'H' ? 'high yield' : 'low yield')].filter(Boolean);
  return parts.length ? parts.join(', ') : 'Everything';
}
async function practiceGame(key, mine) {
  const g = GAME[key], fr = frame(key, 'practice'), { stage } = fr;
  wait(stage);
  try { ix = await Bank.index(); } catch (e) { if (mine === turn) broken(stage, e); return; }
  if (mine === turn) setup();

  function setup() {
    const f = saved(key), line = h('p.fits', { role: 'status' }), start = h('button.big#start-practice', { onclick: () => play(f) }, 'Start');
    const set = () => { keep(key, f); count(); };
    const count = () => {
      const n = f.miss ? Bank.missed(key).length : Bank.fits(ix, key, f), full = { ...f, miss: false };
      line.textContent = f.miss ? (n ? `${plural(n, 'thing')} you missed, narrowed by the choices below.` : 'Nothing missed yet in this game.') : n ? `${plural(n, unitOf(key))} fit${n === 1 ? 's' : ''}.` : Bank.fits(ix, 'oncall', full) && key === 'tetrads' ? 'No written boards fit, so boards are built from the topics.' : 'Nothing fits these choices.';
      start.disabled = !n && !(key === 'tetrads' && !f.miss && Bank.fits(ix, 'oncall', full));
      clear.hidden = !(f.miss || ['deck', 'u', 'd', 'y'].some(k => f[k].length));
    };
    const clear = h('button.quiet#f-clear', { onclick: () => { keep(key, undefined); setup(); } }, 'Clear the choices');
    const toggles = key === 'rounds' ? h('fieldset', h('legend', 'Clock'), h('div.chips', h('button.chip#clock', { 'aria-pressed': String(!Store.pref('noclock')), onclick: e => { Store.setPref('noclock', !Store.pref('noclock')); e.currentTarget.setAttribute('aria-pressed', String(!Store.pref('noclock'))); } }, '25 seconds for each prompt'))) : null;
    mount(stage, h('div.go-line', line, h('div.row', start, clear)),
      choices(ix, f, set, h('button.chip#f-miss', { 'aria-pressed': String(f.miss), onclick: e => { f.miss = !f.miss; e.currentTarget.setAttribute('aria-pressed', String(f.miss)); set(); } }, 'Only what I missed'), toggles));
    count();
  }

  async function play(f) {
    wait(stage); fr.how.open = false; scrollTo({ top: 0 });
    const log = { n: 0, ok: 0, pts: 0, missed: [] }, tally = h('p.tally', { role: 'status' }), again = turn;
    mount(fr.side, h('div.hud', tally, h('button.quiet#end', { onclick: finish }, 'End this session')));
    hud();
    let deal;
    try { deal = await Bank.practice(key, f); } catch (e) { return broken(stage, e); }
    const stream = key === 'oncall' || key === 'rounds';
    if (again === turn) round();

    async function round() {
      let items;
      try { items = await deal.next(stream ? 10 : 1); } catch (e) { return broken(stage, e); }
      if (again !== turn) return;
      if (!items.length) return mount(stage, h('div.empty', h('p', f.miss ? 'You have cleared everything you missed here.' : 'Nothing fits these choices.'), h('button.big#change', { onclick: back }, 'Change the choices')));
      const r = await equip({ game: key, day: null, items, react: fr.react, saved: null, save: () => {}, endless: stream });
      if (again !== turn) return;
      playing = r;
      let more = null;
      r.more = () => more = more || deal.next(10).then(l => { r.items.push(...l.filter(x => !r.items.slice(-10).some(y => y.i === x.i && String(y.bits) === String(x.bits)))); more = null; }).catch(() => { more = null; });
      r.tally = (marks, points, it, ok) => { note(marks, points / 2, it, ok); };
      r.done = (s, d, marks) => {
        note(marks, s / 2, items[0], s / 100);
        mount(stage, h('div.score.small', pic('badge-' + Core.rankOf(s), {}, 'badge large'), h('div', h('p.figure', h('b', String(s)), ' of 100'), h('p.earned', Core.RANKS[Core.rankOf(s)].name))),
          h('div.row', h('button.big#another', { onclick: () => { wait(stage); scrollTo({ top: 0 }); round(); } }, `Next ${g.unit === 'clue' ? 'grid' : g.unit}`), h('button.quiet#change', { onclick: back }, 'Change the choices')), Games[key].recap(r, d));
        document.getElementById('another').focus({ preventScroll: true });
        scrollTo({ top: 0 }); say(`Score ${s} of 100`);
      };
      mount(stage);
      Games[key].play(stage, r);
      const start = stage.querySelector('#rounds-start');
      if (start && log.n) start.click();
    }
    function note(marks, points, it, ok) {
      const pts = Math.round(points);
      Store.practiced(marks, pts);
      log.n += stream ? 1 : marks.length; log.ok += stream ? ok : marks.reduce((a, m) => a + m.ok, 0); log.pts += pts;
      if (stream && ok < 1) log.missed.push(it);
      hud();
    }
    function hud() { tally.textContent = log.n ? `${log.n} answered, ${pct(log.ok / log.n)} right, ${plural(log.pts, 'point')} for your career.` : `Playing: ${chosen(f)}`; }
    function stop() { if (playing && playing.leave) playing.leave(); playing = null; turn++; mount(fr.side); }
    function back() { stop(); setup(); scrollTo({ top: 0 }); }
    function finish() {
      stop();
      if (!log.n) return setup();
      mount(stage, h('div.empty', h('h2', 'Session over'), h('p', `${log.n} answered, ${pct(log.ok / log.n)} right. ${plural(log.pts, 'point')} went toward your next rank.`), h('div.row', h('button.big#resume', { onclick: () => play(f) }, 'Go again'), h('button.quiet#change', { onclick: back }, 'Change the choices'))),
        log.missed.length ? h('div.recap', h('h2', 'To look at again'), log.missed.slice(-30).map(it => h('details.entry', h('summary', h('span.q', it.q), h('span.yours', it.o ? it.o[it.k] : it.a[it.a.length - 1][1])), h('div.why', h('p', it.w), UI.sources(it.s))))) : null);
      scrollTo({ top: 0 });
    }
  }
}
/* The buttons that narrow the questions: deck, system and unit, subject, yield. f is changed in place, and set() hears of it. */
function choices(ix, f, set, last, more) {
  const flip = (list, val) => list.includes(val) ? list.filter(v => v !== val) : [...list, val];
  const chip = (k, val, label, sub) => h('button.chip', { type: 'button', id: `f-${k}-${val}`, 'aria-pressed': String(f[k].includes(val)), onclick: e => { f[k] = flip(f[k], val); e.currentTarget.setAttribute('aria-pressed', String(f[k].includes(val))); set(); } }, label, sub ? h('small', sub) : null);
  return [h('fieldset', h('legend', 'Deck'), h('div.chips', Object.entries(Core.DECKS).map(([k, d]) => chip('deck', k, d.name, d.line)))),
    h('fieldset', h('legend', 'Organ system and unit'), h('div.systems', ix.systems.map(s => system(s, f, set, flip)))),
    h('fieldset', h('legend', 'Subject'), h('div.chips', ix.subjects.map(d => chip('d', d, Core.SUBJECTS[d])))),
    h('fieldset', h('legend', 'Yield'), h('div.chips', chip('y', 'H', 'High yield'), chip('y', 'L', 'Low yield'), last)),
    more, h('p.fine', 'Leave a row empty to include all of it. Deck choices go by subject: First Aid covers the whole exam, Boards & Beyond physiology and pathology, Pathoma pathology, Sketchy microbiology. No text from these products is used here.')];
}
const unitOf = key => ({ oncall: 'question', rounds: 'prompt', workup: 'written case', tetrads: 'written board', crossmatch: 'clue', assay: 'sample', localize: 'lesion', cascade: 'sequence', dictation: 'note', referral: 'goal' })[key];
/* One organ system: a button for all of it, and its units behind a second one. */
function system(s, f, set, flip) {
  const units = s.units.map(([k]) => `${s.key}.${k}`), some = () => f.u.filter(u => units.includes(u)).length;
  const all = h('button.chip', { id: 'f-u-' + s.key, onclick: () => { f.u = f.u.includes(s.key) ? f.u.filter(u => u !== s.key) : [...f.u.filter(u => !units.includes(u)), s.key]; draw(); set(); } }, s.name);
  const open = h('button.unfold', { id: 'units-' + s.key, 'aria-expanded': 'false', 'aria-label': `Units of ${s.name}`, onclick: () => { list.hidden = !list.hidden; open.setAttribute('aria-expanded', String(!list.hidden)); } }, icon('down'));
  const list = h('div.units', { hidden: !some() }), box = h('div.system', h('div.sys-line', all, open), list);
  open.setAttribute('aria-expanded', String(!list.hidden));
  function draw() {
    const whole = f.u.includes(s.key);
    all.setAttribute('aria-pressed', whole ? 'true' : some() ? 'mixed' : 'false');
    mount(list, s.units.map(([k, n]) => { const u = `${s.key}.${k}`; return h('button.chip', { id: 'f-u-' + u.replace('.', '-'), 'aria-pressed': String(whole || f.u.includes(u)), onclick: () => { f.u = whole ? [...f.u.filter(x => x !== s.key), ...units.filter(x => x !== u)] : flip(f.u, u); draw(); set(); document.getElementById('f-u-' + u.replace('.', '-')).focus(); } }, n); }));
  }
  draw();
  return box;
}

/* ---------- choosing a unit for the day ---------- */

/* What students call the organ systems, and what they call some things in the names of units. */
const ALSO = { dev: 'pediatrics peds geriatrics', imm: 'immunology', heme: 'hematology oncology', psych: 'psychiatry', neuro: 'neurology brain', skin: 'dermatology', msk: 'musculoskeletal rheumatology orthopedics', cardio: 'cardiology cardiovascular',
  pulm: 'pulmonology respiratory', gi: 'gastroenterology gastrointestinal', renal: 'nephrology urology', ob: 'obstetrics', female: 'gynecology', male: 'urology', endo: 'endocrinology', stats: 'biostats',
  normal: 'physiology anatomy', tumors: 'cancer oncology', drug: 'pharmacology', drugs: 'pharmacology', antimicrobials: 'pharmacology microbiology antibiotics', infection: 'microbiology', infections: 'microbiology', bacteria: 'microbiology', viruses: 'microbiology', fungi: 'microbiology', parasites: 'microbiology' };
/* first: the page the choice leads to, '' for the day itself. */
function unitsPage(first) {
  const list = h('div.systems.all-units', h('p.wait', 'Fetching the list…')), find = h('input#find-unit', { type: 'search', placeholder: 'Renal, anemia, asthma…', autocomplete: 'off', oninput: () => { draw(); topics(); }, onkeydown: e => { const best = e.key === 'Enter' && find.value.trim() && list.querySelector('.units a'); if (best) best.click(); } }), open = new Set();
  let searching = false;
  mount(main, top('Choose a unit', 'Each unit has puzzles of its own every day, the same for everyone who picks it, with its own scores.'), sheet(h('label.finder', 'Find a unit', find), list));
  Bank.index().then(x => { ix = x; draw(); }).catch(e => { console.error(e); mount(list, h('p.empty', 'The list did not load. Check your connection and try again.')); });
  const chip = (unit, name, small) => h('a.chip', { href: '#' + to({ unit }, first), id: 'pick-' + unit.replace('.', '-') }, name, small || Object.keys(results({ unit })).length ? h('small', small || `${plural(points({ unit }), 'point')} today`) : null);
  /* The names of all topics are fetched when somebody starts to type. */
  function topics() { if (names || searching) return; searching = true; allNames().catch(() => {}).then(() => { searching = false; if (list.isConnected) draw(); }); }
  function draw() {
    if (!ix) return;
    /* Two letters mean something short, like MI: they have to start a name of the outline or be the whole name of a topic. */
    const typed = Core.norm(find.value), words = typed.split(' ').filter(Boolean), short = typed.length < 3, there = new Set(), by = new Map();
    const fits = (...all) => { const text = ' ' + Core.norm(all.join(' ')).split(' ').map(w => !short && ALSO[w] ? `${w} ${ALSO[w]}` : w).join(' '); return words.every(w => text.includes(' ' + w)); };
    const rows = ix.systems.map(s => ({ s, all: fits(s.key, s.name), units: s.units.filter(([, n]) => fits(s.key, s.name, n)) })).filter(x => x.units.length);
    for (const { s, units } of rows) for (const [k] of units) there.add(`${s.key}.${k}`);
    if (names && typed.length > 1 && !rows.some(x => x.all)) {
      const said = (x, like) => [...x.names, ...x.see || []].some(n => like(Core.norm(n))), got = Core.suggest(names, typed, 12), close = got.filter(x => said(x, n => short ? n === typed : ` ${n}`.includes(' ' + typed)));
      for (const x of short || close.length ? close : got) for (const u of x.u.slice(0, 2)) if (!there.has(u) && !by.has(u) && by.size < 8) by.set(u, x.names[0]);
    }
    mount(list, rows.map(({ s, all, units }) => {
      const shown = words.length > 0 || open.has(s.key), more = h('div.units', { hidden: !shown }, all ? chip(s.key, 'All of it') : null, units.map(([k, n]) => chip(`${s.key}.${k}`, n)));
      const fold = h('button.chip.fold', { id: 'units-' + s.key, type: 'button', 'aria-expanded': String(shown), onclick: () => { more.hidden = !more.hidden; open[more.hidden ? 'delete' : 'add'](s.key); fold.setAttribute('aria-expanded', String(!more.hidden)); } }, h('span', s.name, h('small', plural(s.units.length, 'unit'))), icon('down'));
      return h('div.system', fold, more);
    }), by.size ? h('div.by-topic', h('h2', rows.length ? 'Also by topic' : 'By topic'), h('div.units', [...by].map(([u, topic]) => chip(u, nameOf(u).name, `${nameOf(u).of}: ${topic}`)))) : null,
      rows.length || by.size ? null : h('p.empty', searching ? 'Looking through the topics…' : 'No unit and no topic has that name.'));
  }
}

/* ---------- Grand Rounds in a group ---------- */

async function groupPage(code, mine) {
  const { stage, react } = frame('rounds', 'group');
  if (!Store.auth) return mount(stage, h('div.empty', h('p', 'Group rounds need the server of the site, and there is none here.'), go('rounds', 'Play today’s Grand Rounds')));
  wait(stage);
  try { ix = await Bank.index(); } catch (e) { if (mine === turn) broken(stage, e); return; }
  if (mine !== turn) return;
  playing = Group.enter({ stage, react, code, site: SITE, leave: show, card: () => ({ ...me(), name: Store.user ? Store.user.name : '' }),
    fits: f => Bank.fits(ix, 'rounds', f), chosen: f => chosen({ miss: false, ...f }), choices: (f, set) => choices(ix, f, set), saved: () => ({ ...saved('group'), miss: false }), keep: f => keep('group', f) });
}

/* ---------- leaderboard ---------- */

let span = 'day';
const SPANS = { day: 'Today', week: 'This week', all: 'All time' };
async function board(mine, set) {
  const list = h('ol.table'), all = count(set.games.length).toLowerCase();
  remember(set);
  mount(main, top('Leaderboard', !Store.user ? `Daily scores are out of ${most(set)}.` : set.unit ? `Everyone who picks ${whole(set)} plays the same ${all} puzzles, so scores compare fairly.` : 'Everyone plays the same ten puzzles, so scores compare fairly. All time counts units and practice too.'),
    sheet(filter(set, 'board'), h('div.chips.spans', Object.entries(SPANS).map(([k, label]) => h('button.chip', { id: 'span-' + k, 'aria-pressed': String(span === k), onclick: () => { span = k; show(); } }, label))), list, Store.user && !Store.canSave && Store.status === 'viewonly' ? h('p.fine', 'You can play here, but this copy does not let you post a score.') : null));
  mount(list, h('li.wait', 'Adding up the scores…'));
  let rows;
  try { rows = await Store.board(span, set.unit); } catch (e) { console.warn(e); if (mine === turn) mount(list, h('li.empty', 'The scores did not load. Try again in a moment.')); return; }
  if (mine !== turn) return;
  if (!rows.length) mount(list, h('li.empty', h('p', span === 'day' ? `Nobody has finished a puzzle ${set.unit ? 'of this unit ' : ''}today. Yours could be first.` : 'No scores here yet.'), go(to(set, (nextUp(set) || G[0]).key), 'Play now')));
  else mount(list, rows.map(r => h('li', { class: r.me ? 'me' : '' }, h('span.rank', String(r.place)), pic('face', { rank: r.rank, look: r.look }, 'face'),
    h('span.who', h('b', r.me && Store.user ? `${r.name} (you)` : r.name), h('span', Core.RANKS[r.rank] ? Core.RANKS[r.rank].name : ''), h('span.barline', h('i', { style: { '--w': r.total / (rows[0].total || 1) } }))), h('span.mark', h('b', Core.figure(r.total)), h('span', plural(r.games, 'puzzle'))))));
  if (!Store.user) list.append(h('li.empty', h('p', Store.auth ? 'Sign in and your score goes up here too.' : 'Only your own scores show here until accounts are switched on.'), Store.auth ? go('account', 'Sign in or join') : null));
}

/* ---------- progress ---------- */

function progress() {
  const { days, units } = Store.state, t = Core.totals(Store.state), c = Store.career(), played = Core.dailies(Store.state);
  const best = book => Math.max(0, ...Object.values(book).map(Core.dayTotal)), two = h('div.two', h('p.wait', 'Reading your record…'));
  const last = Core.addDays(Core.weekOf(today), 6), cal = Array.from({ length: 35 }, (_, i) => Core.addDays(last, i - 34));
  mount(main, top('Career', c.to ? `${Core.figure(c.points)} points. ${Core.figure(c.to - c.points)} more and you are ${/^[AEIOU]|^M\d/.test(Core.RANKS[c.rank + 1].name) ? 'an' : c.rank === 9 ? '' : 'a'} ${Core.RANKS[c.rank + 1].name}.`.replace('are  ', 'are ') : `${Core.figure(c.points)} points. The department is yours.`),
    sheet(h('ol.career', Core.RANKS.map((x, i) => h('li', { class: i < c.rank ? 'past' : i === c.rank ? 'now' : 'later', 'aria-current': i === c.rank ? 'step' : null }, pic('doctor', { ...me(i === c.rank ? 'cheer' : 'idle'), rank: i, flat: i > c.rank }), h('b', x.name), h('span', Core.figure(x.at))))),
      h('p.fine', 'A daily puzzle earns its score. Practice earns half.'),
      h('dl.figures', [[String(Core.streak(Store.state, today)), 'days in a row'], [String(Core.bestStreak(Store.state)), 'longest run'], [String(played.size), 'days played'], [Core.figure(best(days)), `best day, of ${most(EXAM)}`], ...best(units) ? [[Core.figure(best(units)), 'best day in one unit']] : []].map(([v, k]) => h('div', h('dd', v), h('dt', k)))), two,
      h('h2', 'Last five weeks'), h('ol.cal', cal.map(d => { const n = played.get(d) || 0; return h('li', { class: d > today ? 'later' : d === today ? 'today' : '', style: { '--n': Math.min(1, n / G.length) }, 'aria-label': `${longDate(d)}: ${plural(n, 'puzzle')}` }, String(+d.slice(8))); }))));
  const now = main.querySelector('.career .now');
  if (now) now.parentNode.scrollLeft = now.offsetLeft - now.parentNode.clientWidth / 2 + now.offsetWidth / 2;
  Bank.index().then(x => {
    ix = x;
    if (!two.isConnected) return;
    const bars = (all, got) => all.filter(([k]) => got[k]).map(([k, n]) => [k, n, got[k][0] / got[k][1], got[k][1]]).sort((a, b) => a[2] - b[2]);
    const sys = bars(ix.systems.map(s => [s.key, s.name]), t.sys), sub = bars(Object.entries(Core.SUBJECTS), t.d), weak = sys.find(x => x[3] >= 5);
    const rows = list => h('ul.bars', list.map(([, n, x, k]) => h('li', h('span', n), h('span.barline', { role: 'img', 'aria-label': `${pct(x)} right` }, h('i', { style: { '--w': x } })), h('b', pct(x)), h('small', plural(Math.round(k), 'answer')))));
    mount(two, h('div', h('h2', 'Organ systems, weakest first'), sys.length ? rows(sys) : h('p.empty', 'Play a puzzle and it is sorted here by organ system.'), weak ? h('button.big#weak', { onclick: () => { keep('oncall', { ...saved('oncall'), u: [weak[0]], miss: false }); location.hash = 'practice-oncall'; } }, `Practice ${weak[1].charAt(0).toLowerCase() + weak[1].slice(1)}`) : null),
      h('div', h('h2', 'Subjects'), sub.length ? rows(sub) : h('p.empty', 'And here by subject.')));
  }).catch(() => mount(two));
}

/* ---------- account ---------- */

let mode = 'in';
const STATUS = { connecting: 'Connecting to your account…', synced: 'Saved to your account.', saving: 'Saving…', offline: 'You are offline. Everything is kept in this browser and will be saved when you reconnect.', viewonly: 'This copy is view only for you, so your record stays in this browser.', local: 'Your record is kept in this browser.', lost: 'You were signed out. Sign in again, and whatever you played here since goes with you.' };
const reach = () => !Store.user ? 'Clearing this browser’s data erases it.' : Store.status === 'viewonly' ? 'Your scores do not go to the leaderboard. Clearing this browser’s data erases your record.' : 'The leaderboard shows your name, rank, doctor and scores. Everything else in your record is only visible to you.';
function account() {
  const a = Store.auth, u = Store.user, title = u || !a ? 'Your doctor' : mode === 'up' ? 'Join' : 'Sign in';
  if (a && !u && Store.status === 'connecting') return mount(main, top('Your doctor'), sheet(h('p.wait', STATUS.connecting)));
  mount(main, top(title, a && !u ? Store.status === 'lost' ? STATUS.lost : 'An account keeps your rank and streak on every device and puts you on the leaderboard.' : null),
    sheet(u && fresh ? codeCard() : null, h('div.two', a && !u ? signIn() : wardrobe(), a && !u ? wardrobe() : a ? mineAccount() : h('div.narrow', h('p.lead', u ? `Signed in through Claude as ${u.name}.` : 'No account is needed to play.'), h('p#status', STATUS[Store.status]), h('p#reach', reach())))));
}
/* Dress the doctor. */
function wardrobe() {
  const L = Art.LOOKS || {}, look = { ...L.start, ...Store.pref('look') }, big = pic('doctor', me('idle'), 'model');
  const set = (k, v) => { look[k] = v; Store.setPref('look', { ...look }); Art.draw(big, me('cheer')); setTimeout(() => Art.draw(big, me()), 1200); };
  const row = (k, label, list) => list && list.length ? h('fieldset', h('legend', label), h('div.swatches', { role: 'group', 'aria-label': label }, list.map((x, i) => h('button.swatch', { id: `look-${k}-${i}`, 'aria-label': x.name || `${label} ${i + 1}`, 'aria-pressed': String((look[k] || 0) === i), onclick: e => { for (const b of e.currentTarget.parentNode.children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); set(k, i); } }, x.colour ? h('i', { style: { background: x.colour } }) : pic('face', { ...me(), look: { ...look, [k]: i } }))))) : null;
  const flag = (k, label) => h('button.chip', { id: 'look-' + k, 'aria-pressed': String(!!look[k]), onclick: e => { e.currentTarget.setAttribute('aria-pressed', String(!look[k])); set(k, !look[k]); } }, label);
  return h('div.wardrobe', h('div.stand', big, h('p', Core.RANKS[Store.career().rank].name)), h('div', row('skin', 'Skin', L.skin), row('hair', 'Hair color', L.hair), row('style', 'Hair style', L.style), h('div.chips', flag('glasses', 'Glasses'), flag('beard', 'Beard'))));
}
function form(id, fields, button, act) {
  const note = h('p.note', { role: 'status' }), send = h('button.big', { id: id + '-go', type: 'submit' }, button);
  return h('form.stacked', { id, onsubmit: async e => {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(e.currentTarget)), el = e.currentTarget;
    send.disabled = true; note.textContent = 'One moment…';
    try { note.textContent = await act(v, el) || ''; } catch (err) { note.textContent = plain(err); }
    send.disabled = false;
  } }, fields.map(([name, label, attrs]) => h('label', label, h('input', { id: `${id}-${name}`, name, required: true, ...attrs }))), send, note);
}
const NAME = label => ['name', label, { type: 'text', autocomplete: 'username', autocapitalize: 'off', spellcheck: 'false', minlength: 2, maxlength: 24 }];
const PASS = (label, chosen, name = 'password') => [name, label, { type: 'password', autocomplete: chosen ? 'new-password' : 'current-password', minlength: chosen ? 8 : 1, maxlength: 200 }];
const WRONG = {
  'no-match': 'That name and password do not match.', 'wrong-password': 'That is not your password.', 'no-code': 'That name and recovery code do not match.',
  'name-taken': 'Someone already has that name, or one that looks just like it. Choose another.', 'bad-name': 'A name needs 2 to 24 letters or digits, all from one alphabet. Spaces and . _ \' - may go between them.',
  'weak-password': 'That password is too easy to guess. Choose a longer or less common one.', 'too-many': 'Too many tries. Wait a quarter of an hour, then try again.',
  'signed-out': 'You were signed out. Sign in again.', unsaved: 'Your last results are not saved yet, and signing out would delete them. Check your connection and try again.', unavailable: 'The server cannot be reached. Check your connection and try again.',
};
const plain = e => WRONG[e && e.code] || 'That did not work. Check what you typed and try again.';
let fresh = '';   /* a new recovery code, until the player has put it away */
function signIn() {
  const a = Store.auth, swap = to => () => { mode = to; account(); }, back = h('button.quiet#to-in', { onclick: swap('in') }, mode === 'up' ? 'I already have an account' : 'Back to sign in');
  if (mode === 'up') return h('div.narrow', form('join', [NAME('Name on the leaderboard'), PASS('Password, at least 8 characters', true)], 'Create my account', async v => { fresh = await a.join(v.name, v.password); account(); scrollTo({ top: 0 }); }),
    h('p.fine', 'No email address needed. Anything you have played in this browser comes with you.'), back);
  if (mode === 'forgot') return h('div.narrow', h('p', 'Use the recovery code you were given when you joined.'),
    form('forgot', [NAME('Name'), ['code', 'Recovery code', { type: 'text', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', maxlength: 40 }], PASS('New password, at least 8 characters', true)], 'Set the new password', async v => { fresh = await a.recover(v.name, v.code, v.password); account(); scrollTo({ top: 0 }); }), back);
  return h('div.narrow', form('signin', [NAME('Name'), PASS('Password')], 'Sign in', v => a.enter(v.name, v.password)), h('div.row', h('button.quiet#to-up', { onclick: swap('up') }, 'Create an account'), h('button.quiet#to-forgot', { onclick: swap('forgot') }, 'I forgot my password')),
    h('p.fine', 'Anything you have played in this browser comes with you.'));
}
function codeCard() {
  const note = h('p.note', { role: 'status' });
  return h('div.codecard', h('h2', 'Keep your recovery code'), h('p.code#recovery-code', fresh), h('p', 'It is the only way back in if you forget your password, because this site never sends email. It is shown only once.'),
    h('div.row', h('button.big#copy-code', { onclick: async () => { try { await navigator.clipboard.writeText(fresh); note.textContent = 'Copied. Paste it somewhere safe.'; } catch { note.textContent = 'Copying did not work. Write it down instead.'; } } }, 'Copy it'), h('button.quiet#code-done', { onclick: () => { fresh = ''; account(); } }, 'I have saved it')), note);
}
function mineAccount() {
  const a = Store.auth, u = Store.user, status = h('p#status', STATUS[Store.status]), says = () => `Signed in as ${u.name}.`;
  const erase = h('button.quiet.danger#erase', { onclick: () => { erase.replaceWith(form('erase-form', [PASS('Your password, to delete your account and every score')], 'Delete my account', v => a.remove(v.password))); document.getElementById('erase-form-password').focus(); } }, 'Delete my account');
  return h('div.narrow', h('p.lead#whoami', says()), status, h('p#reach', reach()),
    form('rename', [[...NAME('Name on the leaderboard').slice(0, 2), { ...NAME()[2], value: u.name }]], 'Save this name', async v => { await a.rename(v.name); document.getElementById('whoami').textContent = says(); return 'Saved.'; }),
    h('details.keys', h('summary', 'Password and recovery code'),
      form('newpass', [PASS('Current password'), PASS('New password, at least 8 characters', true, 'next')], 'Change my password', async (v, el) => { await a.password(v.password, v.next); el.reset(); return 'Changed. Other devices have to sign in again.'; }),
      form('newcode', [PASS('Current password')], 'Get a new recovery code', async v => { fresh = await a.code(v.password); account(); scrollTo({ top: 0 }); })),
    h('div.row', h('button.quiet#signout', { onclick: async e => { const b = e.currentTarget; b.disabled = true; try { await a.signOut(); } catch (err) { status.textContent = plain(err); b.disabled = false; } } }, 'Sign out'), erase));
}

/* ---------- where it all comes from ---------- */

const LICENCE = [
  ['USMLE Step 1 content outline and specifications', 'https://www.usmle.org/exam-resources/step-1-materials/step-1-content-outline-and-specifications', 'The official list of what the exam covers. It decides the systems, the units and how often each system comes up in the daily puzzles. Its text is not reproduced here.'],
  ['OpenStax textbooks', 'https://openstax.org/subjects/science', 'Anatomy and Physiology, Biology, Microbiology, Chemistry, Psychology, Statistics, Pharmacology, Nutrition and the nursing series. Creative Commons BY-NC-SA 4.0. Read for facts; no wording is reused.'],
  ['Medical Subject Headings', 'https://www.nlm.nih.gov/mesh/', 'Definitions from the US National Library of Medicine.'],
  ['NCI Thesaurus', 'https://ncit.nci.nih.gov/', 'Definitions from the US National Cancer Institute. Creative Commons BY 4.0.'],
  ['Disease Ontology', 'https://disease-ontology.org/', 'Names, causes and kinds of disease. Public domain (CC0).'],
  ['Human Phenotype Ontology', 'https://hpo.jax.org/', 'Which findings go with which inherited disease, and how often.'],
  ['Wikipedia', 'https://en.wikipedia.org/wiki/Wikipedia:WikiProject_Medicine', 'Medical articles. Creative Commons BY-SA 4.0. Read for facts; no wording is reused.'],
  ['SCOWL word lists', 'english-copyright.txt', 'The English words that Dictation accepts. Copyright 2000 to 2016 by Kevin Atkinson.'],
];
function sourcesPage() {
  const count = h('p.lead'), read = h('span');
  mount(main, top('Sources', 'What the questions were written from, and what they are not.'),
    sheet(h('div.narrow.wider', count, h('p', 'Every question was written for this site by AI, from the open sources below. A program checks that each fact names a source and that the source mentions it. ', read, ' No doctor has reviewed the bank and errors are still possible, so treat this as practice, not as medical advice.'),
      h('ul.licences', LICENCE.map(([n, u, t]) => h('li', h('a', { href: u, target: '_blank', rel: 'noopener' }, n), h('span', t)))),
      h('p.fine', 'Medicale is independent. It is not affiliated with or endorsed by the USMLE program, the NBME, the FSMB, First Aid, Boards & Beyond, Pathoma, Sketchy or AnKing, and uses no text, questions or pictures of theirs.'))));
  Bank.index().then(x => {
    ix = x;
    const done = ix.totals.read;
    count.textContent = bankLine(ix);
    read.textContent = `A second AI reader then compares every line with its source and corrects mistakes${done >= 100 ? '.' : `. So far it has gone through ${done}% of the bank.`}`;
  }).catch(() => {});
}

/* ---------- routes ---------- */

function show() {
  if (playing && playing.leave) playing.leave();
  live = playing = null;
  today = Core.dayKey();
  page = location.hash.slice(1);
  const mine = ++turn, [first, rest = ''] = page.split('-'), game = GAME[first] ? first : first === 'group' ? 'rounds' : first === 'practice' && GAME[rest] ? rest : '';
  const unit = GAME[first] || first === 'unit' || first === 'board' ? rest : '', outside = !game && !PAGES[first];
  document.body.dataset.page = game ? 'game' : outside ? 'home' : first;
  document.body.dataset.game = game;
  for (const a of document.querySelectorAll('header nav a')) { const to = a.hash.slice(1); if (to === first || (!to && GAME[first])) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
  here = known.get(unit) || EXAM;
  /* What a unit is called and which games it has comes with the bank. */
  if (!known.has(unit)) {
    mount(main, outside ? h('section.outside', h('div.hello', h('h1', longDate(today)), h('p', 'Fetching the unit…'))) : sheet(h('p.wait', 'Fetching the unit…')));
    return about(unit).then(set => { if (mine === turn) { if (set) show(); else location.replace('#units'); } }, e => { if (mine === turn) broken(main, e); });
  }
  if (GAME[first]) playDaily(first, mine, here);
  else if (game && first === 'practice') practiceGame(rest, mine);
  else if (first === 'group') groupPage(rest, mine);
  else if (outside) { if (first !== 'unit') page = ''; home(here); }
  else PAGES[first](mine, rest);
}
const PAGES = { __proto__: null, practice, board: mine => board(mine, here), units: (mine, rest) => unitsPage(GAME[rest] || rest === 'board' ? rest : ''), progress, account() { mode = 'in'; account(); }, sources: sourcesPage };
/* "Dr. Rao" is Rao, "Ann Lee" is Ann. */
const short = name => { const [a, b] = name.split(' '); return b && /^(dr|prof)\.?$/i.test(a) ? b : a; };
function who() {
  mount(document.getElementById('who'), pic('face', me(), 'face'), h('span', Store.user ? short(Store.user.name) : Store.auth && Store.status !== 'connecting' ? 'Sign in' : 'Doctor'));
}
const at = name => document.body.dataset.page === name;
Store.on(what => {
  if (what !== 'status' && what !== 'players') who();
  if (live) { if (what === 'state' && Store.results(live.name)[live.key]) show(); return; }
  if (playing) { if (what === 'user' && playing.known) playing.known(); return; }
  if (what === 'status') { const s = document.getElementById('status'); if (s) s.textContent = STATUS[Store.status]; const r = document.getElementById('reach'); if (r) r.textContent = reach(); if (at('board') && Store.status === 'synced') board(++turn, here); return; }
  if (what === 'user' && page === 'account') { mode = 'in'; return account(); }
  if (what === 'user' && (at('board') || at('home'))) return show();
  if (what === 'state' && at('home') && known.has(page.slice(5))) home(here);
  if (what === 'state' && page === 'progress') progress();
  if (what === 'players' && at('board')) board(++turn, here);
});
function newDay() { if (Core.dayKey() !== today && !live && at('home')) show(); }
addEventListener('hashchange', () => { show(); scrollTo({ top: 0 }); const t = main.querySelector('h1'); if (t) { t.setAttribute('tabindex', '-1'); t.focus({ preventScroll: true }); } });
/* A link to the page that is already open starts it afresh: the Practice tab leads out of a session, the name of the site back to today. */
document.addEventListener('click', e => { const a = e.target.closest('a[href^="#"]'); if (a && a.hash === location.hash && !e.defaultPrevented) { e.preventDefault(); show(); scrollTo({ top: 0 }); } });
document.addEventListener('visibilitychange', () => { if (!document.hidden) newDay(); });
setInterval(newDay, 30000);

function start(hot) {
  Art.run();
  Store.init(hot);
  who();
  show();
  (window.requestIdleCallback || setTimeout)(() => { Bank.daily(today).catch(() => {}); });
}
const hot = window.claude && window.claude.hot;
if (hot && hot.ready) hot.ready(start); else start((hot && hot.data) || {});
})();
