/* Medicale: the ten games.

   Each game is {how, play(el, round), recap(round, detail)}.
     round.items        what to play
     round.saved        where the player left off, or null
     round.save(x)      remember that
     round.done(score, detail, marks)
     round.react(pose, more)  the doctor in the room: idle, think, cheer, oops; more: what else the room shows
     round.more()       endless practice only (On Call, Grand Rounds): fetches further items
     round.tally(marks, points)   endless practice only: something was answered
   recap() rebuilds the answers from the saved detail, so a finished day can be opened again. */
const Games = (() => {
'use strict';
const { h, mount, pic, icon, say, sources, plural, picker, countdown, calm, glide, toStage, intoView, showNew } = UI;
const one = r => r.items[0];
const mark = (it, ok, game) => ({ game, i: it.i, bits: it.bits, u: it.u, d: it.d, ok });
const why = it => h('div.why', it.w ? h('p', it.w) : null, sources(it.s));
const focusOn = el => { el.setAttribute('tabindex', '-1'); el.focus({ preventScroll: true }); };
function shake(el) { if (!calm() && el.animate) el.animate([{ translate: '0' }, { translate: '-6px' }, { translate: '6px' }, { translate: '-3px' }, { translate: '0' }], { duration: 260, easing: 'steps(6)' }); }
const pips = (r, st, label, show) => r.endless ? null : h('ol.pips', { 'aria-label': label }, r.items.map((x, i) => { const p = st.picks[i]; return h('li', p ? show(p) : { class: i === st.i ? 'now' : '', 'aria-label': i === st.i ? 'This one' : 'To come' }); }));

/* ================= On Call ================= */

const SECOND = 0.4;
const oncall = {
  how: ['Each page is one question with four choices.', 'Right the first time scores 10, right the second time scores 4.', 'After every answer you see why, and where it says so.'],
  play(el, r) {
    const st = r.saved || { i: 0, picks: [], out: [] };
    const over = () => st.picks.length > st.i, cur = () => r.items[st.i];
    let buttons = [];
    const keys = e => { const k = '1234'.indexOf(e.key) + 1 || 'abcd'.indexOf(e.key.toLowerCase()) + 1; if (k && !e.ctrlKey && !e.metaKey && !e.altKey && !/INPUT|TEXTAREA/.test(e.target.tagName) && buttons[k - 1] && !buttons[k - 1].disabled) { e.preventDefault(); buttons[k - 1].click(); } };
    document.addEventListener('keydown', keys);
    r.leave = () => document.removeEventListener('keydown', keys);
    draw(false);
    function draw(fresh) {
      const it = cur(), done = over(), [, ok] = st.picks[st.i] || [], short = it.o.every(o => o.length < 30);
      buttons = it.o.map((o, k) => h('button.choice', { id: 'choice-' + k, disabled: done || st.out.includes(k), class: done && k === it.k ? 'right' : st.out.includes(k) ? 'wrong' : '', onclick: () => pick(k) },
        h('kbd', { 'aria-hidden': 'true' }, 'ABCD'[k]), h('span', o), done && k === it.k ? icon('check') : st.out.includes(k) ? icon('cross') : null));
      mount(el, pips(r, st, 'Questions so far', p => ({ class: p[1] === 1 ? 'good' : p[1] ? 'half' : 'bad', 'aria-label': p[1] === 1 ? 'Right' : p[1] ? 'Right at the second try' : 'Wrong' })),
        h('div.pager', { class: fresh ? 'fresh' : '' }, it.lead ? h('p.lead-in', it.lead) : null, h('h2#oncall-q', it.q)),
        h('div.choices', { class: short ? 'short' : '', role: 'group', 'aria-labelledby': 'oncall-q' }, buttons),
        h('p.note', { 'aria-live': 'polite' }, !done && st.out.length ? 'Not that one. One more try.' : ''),
        done ? h('div.after-answer', h('p.verdict', { class: ok === 1 ? 'good' : ok ? 'half' : 'bad' }, ok === 1 ? 'Right.' : ok ? 'Right at the second try.' : `The answer is ${it.o[it.k].length < 60 ? it.o[it.k] : 'choice ' + 'ABCD'[it.k]}.`), why(it),
          h('button.big#oncall-next', { onclick: next }, !r.endless && st.i === r.items.length - 1 ? 'See the score' : 'Next page')) : null);
      if (done) el.querySelector('#oncall-next').focus({ preventScroll: true });
    }
    function pick(k) {
      const it = cur(), right = k === it.k;
      if (!right) st.out.push(k);
      if (right || st.out.length === 2) {
        const ok = right ? (st.out.length ? SECOND : 1) : 0;
        st.picks.push([it.i, ok, st.out[0] ?? it.k]);
        r.react(ok === 1 ? 'cheer' : ok ? 'idle' : 'oops');
        if (r.endless) r.tally([mark(it, ok, 'calls')], ok * 10, it, ok);
        say(ok ? 'Right.' : `Wrong. The answer is ${it.o[it.k]}.`);
      } else { r.react('think'); say('Not that one. One more try.'); }
      r.save(st); draw(false);
      if (!right) shake(el.querySelector('.choices'));
      if (over()) intoView(el.querySelector('.after-answer'));
    }
    async function next() {
      if (!r.endless && st.i === r.items.length - 1) {
        r.leave();
        return r.done(Math.round(st.picks.reduce((a, p) => a + p[1] * 10, 0)), st.picks, r.items.map((it, i) => mark(it, st.picks[i][1], 'calls')));
      }
      st.i++; st.out = []; r.save(st);
      if (r.endless && st.i >= r.items.length - 3) { const wait = r.more(); if (st.i >= r.items.length) await wait; }
      if (!cur()) return;
      r.react('idle'); draw(true);
      focusOn(el.querySelector('#oncall-q')); toStage(el);
    }
  },
  recap(r, d) {
    return h('div.recap', r.items.map((it, i) => {
      const [, ok, first] = d[i] || ['', 0, 0];
      return h('details.entry', h('summary', h('span.q', it.q), h('span.yours', ok === 1 ? 'Right' : ok ? 'Second try' : 'Missed'), h('b.pts', String(Math.round(ok * 10)))),
        it.lead ? h('p.asked', it.lead) : null, h('p.answer', h('b', 'Answer: '), it.o[it.k]), ok < 1 ? h('p.answer', h('b', 'You said: '), it.o[first]) : null, why(it));
    }));
  },
};

/* ================= Grand Rounds ================= */

const SECONDS = 25;
const RANK = pts => Core.RANKS[Core.rankOf(pts)].name, badge = (pts, cls = '') => pic('badge-' + Core.rankOf(pts), {}, 'badge ' + cls);
const rounds = {
  how: ['Name one thing that fits the prompt. Many answers are right.', 'Answers everyone gives make you a Pre-med and score 10. One that almost nobody thinks of makes you Head of Department and scores 100.', 'You have 25 seconds for each prompt. A wrong try costs nothing but time.'],
  play(el, r) {
    const st = r.saved || { i: 0, at: 0, picks: [], tries: [] };
    let stop = null;
    const cur = () => r.items[st.i];
    const points = (it, k) => {
      const [tier, name] = it.a[k], c = r.counts[it.i] || { n: 0, by: {} }, said = c.by[r.code(name)] || 0;
      return { pts: Core.points(Core.shareOf(tier, said, c.n)), said, of: c.n, tier };
    };
    const track = () => pips(r, st, 'Prompts so far', p => ({ class: p[1] ? 'pts-' + (p[2] >= 86 ? 4 : p[2] >= 59 ? 3 : p[2] >= 32 ? 2 : 1) : 'bad', 'aria-label': `${p[2]} points` }));
    r.leave = () => stop && stop();
    if (st.picks.length > st.i) between(); else if (st.at) ask(); else ready();

    function ready() {
      mount(el, h('div.ready', h('ul.how', rounds.how.map(t => h('li', t))), h('button.big#rounds-start', { onclick: begin }, r.clock ? 'Start the clock' : 'Start')));
    }
    function begin() { st.at = Date.now(); st.tries = []; r.save(st); r.react('think', { slide: st.picks.length % 2 ? 'brain' : 'heart' }); ask(); toStage(el); }
    function ask() {
      const it = cur(), match = Core.matcher(it.a.map(a => [a[1], ...a[2]]), r.lexicon);
      const bar = h('i'), left = h('span.left', { role: 'timer' }), note = h('p.note', { 'aria-live': 'polite' });
      const input = h('input#rounds-answer', { type: 'text', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'go', 'aria-label': 'Your answer' });
      const form = h('form.answer', { onsubmit: e => { e.preventDefault(); send(false); } }, input, h('button.go#rounds-go', { type: 'submit' }, 'Answer'));
      mount(el, track(), r.clock ? h('div.meter', { 'aria-hidden': 'true' }, bar) : null, h('div.prompt', h('h2', it.q), r.clock ? left : null),
        form, note, h('button.quiet#rounds-pass', { type: 'button', onclick: () => finish(null) }, 'Pass'));
      input.focus({ preventScroll: true });
      let warned = false;
      if (r.clock) stop = countdown(st.at, SECONDS, l => {
        bar.style.setProperty('--left', Math.ceil(l) / SECONDS);
        left.textContent = Math.ceil(l);
        el.classList.toggle('late', l <= 5);
        if (l <= 5 && !warned) { warned = true; say('Five seconds left'); }
      }, () => send(true));
      function send(last) {
        const got = match(input.value);
        if (got.kind === 'hit') return finish(got.i);
        if (last) return finish(null);
        if (got.kind === 'empty') return input.focus();
        if (got.kind === 'vague') { note.textContent = 'Be more specific.'; return input.focus(); }
        st.tries.push(input.value.trim().slice(0, 60)); r.save(st);
        note.textContent = `${input.value.trim()} is not on the list. Try another.`;
        input.select(); shake(form);
      }
      function finish(k) {
        if (stop) stop();
        el.classList.remove('late');
        const p = k === null ? { pts: 0 } : points(it, k);
        st.picks.push([it.i, k === null ? '' : it.a[k][1], p.pts]);
        st.last = { said: p.said, of: p.of, tier: p.tier, typed: input.value.trim().slice(0, 60) };
        st.at = 0; r.save(st);
        r.react(p.pts >= 59 ? 'cheer' : p.pts ? 'idle' : 'oops');
        if (r.endless) r.tally([mark(it, k === null ? 0 : 1, 'rounds')], p.pts / Core.GAMES.find(g => g.key === 'rounds').per, it, k === null ? 0 : 1);
        between(); toStage(el);
      }
    }
    function between() {
      const it = cur(), [, name, pts] = st.picks[st.i], last = !r.endless && st.i === r.items.length - 1, l = st.last || {};
      const best = it.a[it.a.length - 1][1];
      const head = name
        ? h('div.catch', badge(pts, 'large'), h('div', h('p.kind', RANK(pts)), h('h2', name),
          l.typed && Core.full(l.typed) !== Core.full(name) ? h('p.typed', `You typed “${l.typed}”.`) : null,
          h('p.said', l.of >= 20 ? `${plural(l.said, 'player')} of ${l.of} said this before you.` : ['Nearly everyone thinks of this.', 'Plenty of people would say this.', 'Fewer people think of this.', 'Few people think of this.', 'Almost nobody thinks of this.'][(l.tier || 1) - 1])), h('p.pts', String(pts)))
        : h('div.catch.none', h('div', h('h2', st.tries.length ? 'No match in time' : 'No answer'), h('p.said', `${best} would have scored most.`)), h('p.pts', '0'));
      const next = h('button.big#rounds-next', { onclick: async () => {
        if (last) return over();
        st.i++; st.last = null; r.save(st);
        if (r.endless && st.i >= r.items.length - 2) { const wait = r.more(); if (st.i >= r.items.length) await wait; }
        if (cur()) begin();
      } }, last ? 'See the score' : 'Next prompt');
      const others = it.a.filter(a => a[1] !== name);
      mount(el, track(), h('p.asked', it.q), head, why(it),
        h('p.others', h('b', 'Also right: '), others.slice(-8).reverse().map(a => a[1]).join(', ') + (others.length > 8 ? ',' : '.'), ' ', others.length > 8 ? h('button.link#rounds-all', { onclick: e => { e.currentTarget.parentNode.replaceWith(tiers(it, name)); } }, `and ${others.length - 8} more`) : null), next);
      next.focus({ preventScroll: true });
      say(name ? `${RANK(pts)}. ${pts} points for ${name}.` : 'No points.');
    }
    function over() { r.done(Core.average(st.picks.map(p => p[2])), st.picks, r.items.map((it, i) => mark(it, st.picks[i][1] ? 1 : 0, 'rounds'))); }
  },
  recap(r, d) {
    return h('div.recap', r.items.map((it, i) => {
      const [, name, pts] = d[i] || ['', '', 0];
      return h('details.entry', h('summary', h('span.q', it.q), h('span.yours', name ? `${name}, ${RANK(pts)}` : 'No answer'), h('b.pts', String(pts))), tiers(it, name), why(it), missing(it, r));
    }));
  },
};
const tiers = (it, name) => h('dl.tiers', [5, 4, 3, 2, 1].map(t => [t, it.a.filter(a => a[0] === t)]).filter(t => t[1].length).map(([t, list]) => [h('dt', RANK(Core.TIERS[t - 1].pts)), h('dd', list.map((a, j) => [j ? ', ' : '', a[1] === name ? h('mark', a[1]) : a[1]]))]));
function missing(it, r) {
  if (!r.report) return null;
  const input = h('input', { id: 'miss-' + it.i, type: 'text', maxlength: 80, 'aria-label': 'The answer that should count' }), note = h('span.note', { 'aria-live': 'polite' });
  return h('details.missing', h('summary', 'Should something else count?'),
    h('form.answer', { onsubmit: async e => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text) return input.focus();
      note.textContent = 'Sending…';
      const ok = await r.report(it.i, text);
      if (ok) input.value = '';
      note.textContent = ok ? 'Sent. Thank you.' : 'That did not send. Try again when you are signed in and online.';
    } }, input, h('button.go', { type: 'submit', id: 'miss-go-' + it.i }, 'Send')), note);
}

/* ================= Workup ================= */

const WORTH = [100, 85, 70, 50, 30];
const ASK = { dx: ['Diagnosis', 'Type a diagnosis'], drug: ['Drug', 'Type a drug'], bug: ['Organism', 'Type an organism'], body: ['Structure or cell', 'Type a structure or cell'], mol: ['Molecule', 'Type a molecule'], sign: ['Finding or test', 'Type a finding or test'], idea: ['Term', 'Type a term'] };
const workup = {
  how: ['Read the first clue and name the diagnosis.', 'Every wrong guess, or a skip, turns over the next clue.', 'The fewer clues you need, the more it scores.'],
  play(el, r) {
    const it = one(r), st = r.saved || { n: 1, tries: [] }, [label, placeholder] = ASK[it.k] || ASK.dx;
    const used = new Set(st.tries.filter(Boolean).map(t => t[2]));
    const box = picker({ id: 'dx', label, placeholder, options: r.options(it.k), used, onguess: guess });
    const skip = h('button.quiet#dx-skip', { type: 'button', onclick: () => miss(null) });
    draw(false);
    if (!r.saved) box.focus();
    function draw(moved) {
      skip.textContent = st.n < 5 ? 'Show the next clue' : 'Give up';
      mount(el, it.k && it.k !== 'dx' ? h('p.asked', `Which ${label.toLowerCase()} is this?`) : null, chart(it, st.n), tried(st.tries), h('div.dock', box.el, h('div.under', h('span', `Right now: ${WORTH[st.n - 1]} points`), skip)));
      if (moved) { const c = el.querySelector('.clues li:nth-child(' + st.n + ')'); c.classList.add('fresh'); showNew(c, st.tries[st.tries.length - 1] ? el.querySelector('.tried li:last-child') : c); say(it.c[st.n - 1]); }
    }
    function guess(o) {
      if (o.id === it.i) { r.react('cheer'); return r.done(WORTH[st.n - 1], [st.n, st.tries], [mark(it, WORTH[st.n - 1] / 100)]); }
      used.add(o.id);
      miss([o.names[0], o.u.some(u => it.u.includes(u)) ? 2 : o.u.some(u => it.u.some(v => v.split('.')[0] === u.split('.')[0])) ? 1 : 0, o.id]);
    }
    function miss(t) {
      st.tries.push(t);
      if (st.n === 5) { r.react('oops'); return r.done(0, [0, st.tries], [mark(it, 0)]); }
      st.n++; r.save(st); r.react(t ? 'oops' : 'think'); draw(true);
      if (t) box.focus();
    }
  },
  recap(r, [n, tries]) {
    const it = one(r);
    return h('div.recap', h('h2.answer-line', it.a), h('p.found', n ? `You had it on clue ${n}.` : 'This one got past you.'), why(it), chart(it, 5, n), tried(tries));
  },
};
/* Which of the painted patients fits the first line of the chart. */
function patientFor(text, seed) {
  const age = /(\d+)-(day|week|month)-old|newborn|neonate|infant/i.test(text) ? 1 : +(/(\d+)-year-old/.exec(text) || [])[1] || 40, she = /\b(woman|girl|female|she|her)\b/i.test(text), he = /\b(man|boy|male|he|his)\b/i.test(text);
  return Art.PATIENTS ? Art.PATIENTS({ age, sex: she ? 'f' : he ? 'm' : seed % 2 ? 'f' : 'm' }) : seed % 6;
}
const chart = (it, n, at) => h('div.chart', h('div.bedside', { 'aria-hidden': 'true' }, it.bits && it.bits[0] >= Core.CASE ? pic('patient-' + patientFor(it.c.join(' '), Core.hash(it.i)), {}, 'patient') : null),
  h('ol.clues', it.c.map((c, i) => i < n ? h('li', { class: at === i + 1 ? 'here' : '' }, c) : h('li.dark', { 'aria-hidden': 'true' }))));
const NEAR = ['Different organ system', 'Right organ system', 'Very close: same unit'];
const tried = tries => { const t = tries.filter(Boolean); return t.length ? h('ul.tried', { 'aria-label': 'Your guesses' }, t.map(([name, near]) => h('li', { class: near ? 'near' : '' }, h('b', name), h('span', NEAR[near])))) : null; };

/* ================= Tetrads ================= */

const tetrads = {
  how: ['Sixteen tiles make four groups of four.', 'Pick four that belong together. Four mistakes end the game.', 'Some tiles look like they fit twice. Only one arrangement works.'],
  play(el, r) {
    const it = one(r), st = r.saved || { order: Core.shuffle(it.g.flatMap((g, i) => g[1].map((_, j) => i * 4 + j))), found: [], tries: [], log: [] };
    const text = k => it.g[k >> 2][1][k & 3], pick = new Set();
    const misses = () => st.tries.length, note = h('p.note', { 'aria-live': 'polite' });
    r.react('idle', { solved: st.found.length });
    draw();
    function draw() {
      const left = st.order.filter(k => !st.found.includes(k >> 2));
      const go = h('button.big#tet-go', { onclick: submit, disabled: pick.size !== 4 }, 'Check these four');
      mount(el, h('div.board', st.found.map(g => band(it, g)),
        h('div.tiles', left.map(k => h('button.tile', { id: 'tile-' + k, 'aria-pressed': String(pick.has(k)), class: text(k).length > 14 ? 'long' : '', onclick: () => toggle(k) }, text(k))))),
        note, h('div.row', lives(4 - misses(), 'mistakes left'), h('button.quiet#tet-mix', { onclick: () => { st.order = Core.shuffle(st.order); r.save(st); draw(); } }, 'Shuffle'),
          h('button.quiet#tet-clear', { onclick: () => { pick.clear(); draw(); }, disabled: !pick.size }, 'Clear')), h('div.dock', go));
    }
    function toggle(k) {
      if (pick.has(k)) pick.delete(k); else if (pick.size < 4) pick.add(k); else return;
      note.textContent = '';
      document.getElementById('tile-' + k).setAttribute('aria-pressed', String(pick.has(k)));
      document.getElementById('tet-go').disabled = pick.size !== 4;
      document.getElementById('tet-clear').disabled = !pick.size;
    }
    function submit() {
      const p = [...pick].sort((a, b) => a - b), groups = p.map(k => k >> 2);
      if (st.tries.some(t => t.join() === p.join())) { note.textContent = 'You already tried those four.'; return; }
      const same = Math.max(...[0, 1, 2, 3].map(g => groups.filter(x => x === g).length));
      st.log.push(same === 4 ? 1 : 0);
      if (same === 4) {
        st.found.push(groups[0]); pick.clear(); r.save(st); r.react('cheer', { solved: st.found.length === 3 ? 4 : st.found.length });
        if (st.found.length === 3) { st.found.push([0, 1, 2, 3].find(g => !st.found.includes(g))); st.log.push(1); }
        if (st.found.length === 4) return over(100 - 15 * misses());
        draw(); note.textContent = `Found: ${it.g[groups[0]][0]}`; focusOn(el.querySelector('.band:last-of-type') || el);
        return;
      }
      st.tries.push(p); r.save(st); r.react('oops');
      if (misses() === 4) return over(10 * st.found.length);
      draw(); shake(el.querySelector('.tiles'));
      note.textContent = same === 3 ? 'So close: three of those belong together.' : 'Not a group.';
    }
    function over(s) { r.done(s, [st.found, st.tries, st.log], it.cards ? it.cards.map(c => ({ u: c.u, d: c.d, ok: s / 100 })) : [mark(it, s / 100, 'tetrads')]); }
  },
  recap(r, [found, tries]) {
    const it = one(r), rest = [0, 1, 2, 3].filter(g => !found.includes(g));
    return h('div.recap', h('p.found', tries.length === 4 ? `You found ${plural(found.length, 'group')}.` : tries.length ? `Solved with ${plural(tries.length, 'mistake')}.` : 'Solved without a mistake.'),
      h('div.board', found.map(g => band(it, g)), rest.map(g => band(it, g, true))), why(it));
  },
};
const band = (it, g, missed) => h('div.band', { class: `g${g}${missed ? ' missed' : ''}` }, h('b', it.g[g][0]), h('span', it.g[g][1].join(', ')));
const lives = (n, label, of = 4) => h('span.lives', { role: 'img', 'aria-label': `${n} ${label}` }, Array.from({ length: of }, (_, i) => icon(i < n ? 'heart' : 'heart-off')), h('span', { 'aria-hidden': 'true' }, label));

/* ================= Crossmatch ================= */

const crossmatch = {
  how: ['Fill the grid from the clues. It is done when every letter is right.', 'Tap a square twice to switch between across and down.', 'Checking costs 5 points. A revealed word scores nothing.'],
  play(el, r) {
    const E = Core.unpackGrid(one(r).grid, one(r).words), W = Math.max(...E.map(e => e.d ? e.x + 1 : e.x + e.w.length)), H = Math.max(...E.map(e => e.d ? e.y + e.w.length : e.y + 1));
    const st = r.saved || { fill: {}, shown: [], checks: 0 };
    const cells = new Map();
    E.forEach((e, k) => { e.cells = [...e.w].map((l, i) => {
      const key = (e.y + (e.d ? i : 0)) * W + e.x + (e.d ? 0 : i), c = cells.get(key) || cells.set(key, { l, key, in: [null, null] }).get(key);
      c.in[e.d] = k; if (!i) c.n = e.n;
      return key;
    }); });
    let at = E[0].cells[0], dir = E[0].d, wrong = new Set();
    const word = () => { const c = cells.get(at); if (c.in[dir] === null) dir = 1 - dir; return E[c.in[dir]]; };
    const SENT = '\u200b';
    const input = h('input.catcher#grid-type', { type: 'text', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', 'aria-label': 'Letters', oninput: typed, onkeydown: key });
    input.value = SENT;
    const note = h('p.note', { 'aria-live': 'polite' });
    const box = h('div.cells', { style: { '--cols': W, '--rows': H }, onclick: tap });
    for (let k = 0; k < W * H; k++) {
      const c = cells.get(k);
      box.append(c ? h('div.cell', { 'data-k': k }, c.n ? h('small', String(c.n)) : null, h('span')) : h('div.gap'));
    }
    const bar = h('div.cluebar', h('button.step#grid-back', { 'aria-label': 'Previous clue', onclick: () => hop(-1) }, icon('left')), h('p', { 'aria-live': 'polite' }), h('button.step#grid-on', { 'aria-label': 'Next clue', onclick: () => hop(1) }, icon('right')));
    const lists = h('div.lists', [0, 1].map(d => h('div', h('h2', d ? 'Down' : 'Across'), h('ol', E.map((e, k) => e.d === d ? h('li', h('button', { id: 'clue-' + k, onclick: () => { at = e.cells.find(c => !st.fill[c]) ?? e.cells[0]; dir = d; draw(); follow(); input.focus({ preventScroll: true }); } }, h('b', String(e.n)), h('span', e.c, ' ', h('em', size(e))))) : null)))));
    mount(el, one(r).wide ? h('p.fine', 'This unit has too few short names to fill a grid, so some words come from the rest of its system.') : null,
      h('div.xword', h('div.xleft', h('div.xframe', box, input), bar, note,
        h('div.row', h('button.quiet#grid-check', { onclick: check }, 'Check, −5 points'), h('button.quiet#grid-show', { onclick: reveal }, 'Reveal this word'), h('button.quiet#grid-end', { onclick: giveUp }, 'Finish'))), lists));
    draw();
    if (!r.saved && matchMedia('(pointer: fine)').matches) input.focus({ preventScroll: true });

    function draw() {
      const w = word(), inWord = new Set(w.cells);
      for (const c of box.querySelectorAll('.cell')) {
        const k = +c.dataset.k;
        c.className = 'cell' + (k === at ? ' at' : inWord.has(k) ? ' in' : '') + (wrong.has(k) ? ' wrong' : '') + (st.shown.includes(k) ? ' shown' : '');
        c.lastChild.textContent = st.fill[k] || '';
      }
      const y = Math.floor(at / W), x = at % W;
      input.style.left = `${x / W * 100}%`; input.style.top = `${y / H * 100}%`; input.style.width = `${100 / W}%`; input.style.height = `${100 / H}%`;
      input.setAttribute('aria-label', `${w.n} ${w.d ? 'down' : 'across'}, letter ${w.cells.indexOf(at) + 1} of ${w.w.length}`);
      mount(bar.children[1], h('b', `${w.n} ${w.d ? 'down' : 'across'}`), ' ', w.c, ' ', h('em', size(w)));
      E.forEach((e, k) => { const b = lists.querySelector('#clue-' + k); b.classList.toggle('now', e === w); b.classList.toggle('full', e.cells.every(c => st.fill[c])); });
    }
    /* Keeps the word in view, between the clue and the keyboard of a phone. */
    function follow() {
      const v = window.visualViewport || { offsetTop: 0, height: innerHeight }, side = k => box.querySelector(`[data-k="${k}"]`).getBoundingClientRect(), w = word().cells;
      const top = v.offsetTop + (getComputedStyle(bar).position === 'sticky' ? bar.offsetHeight + 12 : 6), end = v.offsetTop + v.height - 8;
      let a = side(w[0]).top, z = side(w[w.length - 1]).bottom;
      if (z - a > end - top) { a = side(at).top; z = side(at).bottom; }
      if (z > end) scrollBy(0, Math.min(z - end, a - top)); else if (a < top) scrollBy(0, a - top);
    }
    const resized = () => { if (!box.isConnected) window.visualViewport.removeEventListener('resize', resized); else if (document.activeElement === input) follow(); };
    if (window.visualViewport) window.visualViewport.addEventListener('resize', resized);
    function tap(e) {
      const c = e.target.closest('.cell');
      const k = c ? +c.dataset.k : null;
      if (k === null) return;
      if (k === at && cells.get(k).in[1 - dir] !== null) dir = 1 - dir; else at = k;
      draw(); input.focus({ preventScroll: true });
    }
    /* The input always sits over the square being typed in, so a phone keyboard never scrolls the page away. */
    input.addEventListener('pointerdown', () => { if (document.activeElement === input && cells.get(at).in[1 - dir] !== null) { dir = 1 - dir; draw(); } });
    function typed() {
      const v = input.value;
      input.value = SENT; input.setSelectionRange(1, 1);
      if (!v.includes(SENT) && !/[a-z]/i.test(v)) return erase();
      for (const l of v.toUpperCase().replace(/[^A-Z]/g, '')) if (put(l)) return;
      draw(); follow();
    }
    function put(l) {
      if (!st.shown.includes(at)) { st.fill[at] = l; wrong.delete(at); r.save(st); }
      const w = word(), i = w.cells.indexOf(at);
      const next = w.cells.slice(i + 1).find(c => !st.fill[c]) ?? w.cells[i + 1];
      if (next !== undefined) at = next;
      return full();
    }
    function erase() {
      const w = word(), i = w.cells.indexOf(at);
      if (!st.fill[at] || st.shown.includes(at)) { if (i > 0) at = w.cells[i - 1]; }
      if (!st.shown.includes(at)) { delete st.fill[at]; wrong.delete(at); }
      r.save(st); draw(); follow();
    }
    function key(e) {
      const move = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (move) {
        e.preventDefault();
        const d = move[0] ? 0 : 1;
        if (cells.get(at).in[d] !== null && d !== dir) { dir = d; return draw(); }
        let x = at % W + move[0], y = Math.floor(at / W) + move[1];
        while (x >= 0 && x < W && y >= 0 && y < H && !cells.has(y * W + x)) { x += move[0]; y += move[1]; }
        if (x >= 0 && x < W && y >= 0 && y < H) { at = y * W + x; dir = cells.get(at).in[d] !== null ? d : 1 - d; draw(); follow(); }
      } else if (e.key === 'Backspace') { e.preventDefault(); erase(); }
      else if (e.key === ' ') { e.preventDefault(); if (cells.get(at).in[1 - dir] !== null) { dir = 1 - dir; draw(); } }
      else if (e.key === 'Enter') { e.preventDefault(); hop(1); }
    }
    function hop(n) {
      const i = E.indexOf(word());
      const w = E[(i + n + E.length) % E.length];
      dir = w.d; at = w.cells.find(c => !st.fill[c]) ?? w.cells[0];
      draw(); follow(); input.focus({ preventScroll: true });
    }
    const isRight = k => st.fill[k] === cells.get(k).l;
    /* True once the grid is solved and the score is on its way. */
    function full() {
      if ([...cells.keys()].some(k => !st.fill[k])) { note.textContent = ''; return false; }
      if ([...cells.keys()].every(isRight)) { over(); return true; }
      note.textContent = 'Every square is filled, but something is off.';
      return false;
    }
    function check() {
      wrong = new Set(Object.keys(st.fill).map(Number).filter(k => !isRight(k)));
      st.checks++; r.save(st); draw(); r.react(wrong.size ? 'oops' : 'cheer');
      note.textContent = wrong.size ? `${plural(wrong.size, 'letter')} marked wrong.` : 'Everything you have filled in is right.';
    }
    function reveal() {
      const w = word();
      w.cells.forEach(k => { if (!isRight(k)) { st.fill[k] = cells.get(k).l; if (!st.shown.includes(k)) st.shown.push(k); wrong.delete(k); } });
      r.save(st); draw(); full();
    }
    let sure = false;
    function giveUp(e) {
      const b = e.currentTarget;
      if (!sure) { sure = true; b.textContent = 'Finish with blanks?'; setTimeout(() => { sure = false; b.textContent = 'Finish'; }, 4000); return; }
      over();
    }
    function over() {
      const earned = [...cells.keys()].filter(k => isRight(k) && !st.shown.includes(k)).length;
      const got = E.map(e => e.cells.every(k => isRight(k) && !st.shown.includes(k)));
      const s = Math.max(0, Math.round(earned / cells.size * 100) - 5 * st.checks);
      r.react(s >= 59 ? 'cheer' : 'idle');
      r.done(s, [got.map(x => x ? 1 : 0), st.checks], E.map((e, i) => mark({ ...e, d: e.tags }, got[i] ? 1 : 0)));
    }
  },
  recap(r, [got, checks]) {
    const right = got.filter(Boolean).length, E = Core.unpackGrid(one(r).grid, one(r).words);
    return h('div.recap', h('p.found', `${plural(right, 'word')} of ${got.length} on your own${checks ? `, with ${plural(checks, 'check')}` : ''}.`),
      E.map((e, i) => h('details.entry', h('summary', h('span.q', e.w.toUpperCase() === e.name.toUpperCase().replace(/[^A-Z0-9]/g, '') ? e.name : `${e.w.toUpperCase()}: ${e.name}`), h('span.yours', e.c), h('b.pts', { 'aria-label': got[i] ? 'Yours' : 'Not yours' }, icon(got[i] ? 'check' : 'cross'))), why({ w: e.why, s: e.s }))));
  },
};
const size = e => /\d/.test(e.note) ? `(${e.note})` : e.note ? `(${e.w.length}, ${e.note})` : `(${e.w.length})`;

/* ================= Assay ================= */

const GROW = [100, 90, 75, 60, 45, 30];
const SAMPLE = { bacteria: 'bacterium', virus: 'virus', eukaryote: 'fungus or parasite', drug: 'drug', dx: 'disease' };
const assay = {
  how: ['Name what is in the sample in six guesses.', 'Each guess fills a row of wells. A filled well means your guess and the answer share that trait.', 'Every miss also gives you a clue.'],
  play(el, r) {
    const it = one(r), t = r.traits[it.deck], rows = new Map(t.rows.map(x => [x[0], x.slice(1)])), goal = rows.get(it.i), st = r.saved || { tries: [] };
    const used = new Set(st.tries), noun = SAMPLE[it.deck];
    const box = picker({ id: 'sample', label: t.label, placeholder: `Type a ${noun}`, options: r.options(null, rows), used, onguess: guess, action: 'Test it' });
    const quit = h('button.quiet#sample-quit', { type: 'button', onclick: () => finish(0) }, 'Give up');
    draw(false);
    if (!r.saved) box.focus();
    function draw(moved) {
      const known = t.cols.map((_, c) => st.tries.some(i => rows.get(i)[c] === goal[c]) ? t.vals[c][goal[c]] : '');
      const n = Math.min(st.tries.length, it.c.length);
      mount(el, h('p.asked', `${r.day ? 'Today’s' : 'This'} sample is a ${noun}.`), wells(r, t, rows, it.i, st.tries, 6, moved),
        known.some(Boolean) ? h('p.known', h('b', 'So far: '), t.cols.map((c, i) => known[i] ? `${c.toLowerCase()}, ${known[i].toLowerCase()}` : '').filter(Boolean).join('; ')) : null,
        n ? h('ol.clues.hints', { 'aria-label': 'Clues' }, it.c.slice(0, n).map((c, i) => h('li', { class: moved && i === n - 1 ? 'fresh' : '' }, c))) : null,
        h('div.dock', box.el, h('div.under', h('span', `Right now: ${GROW[st.tries.length]} points`), quit)));
    }
    const share = i => rows.get(i).filter((v, c) => v === goal[c]).length / goal.length;
    const finish = n => { r.react(n ? 'cheer' : 'oops'); const s = n ? GROW[n - 1] : 0; r.done(s, [n, st.tries, [...st.tries.map(share), ...n ? [1] : []]], [mark(it, s / 100)]); };
    function guess(o) {
      if (o.id === it.i) return finish(st.tries.length + 1);
      st.tries.push(o.id); used.add(o.id);
      if (st.tries.length === 6) return finish(0);
      r.save(st); r.react(share(o.id) >= 0.5 ? 'think' : 'oops'); draw(true); box.focus(); showNew(el.querySelector('.wset.fresh'), el.querySelector('.hints li:last-child') || undefined);
      const same = t.cols.filter((_, c) => rows.get(o.id)[c] === goal[c]);
      say(same.length ? `${o.names[0]}: matches on ${same.join(', ')}` : `${o.names[0]}: nothing matches`);
    }
  },
  recap(r, [n, tries]) {
    const it = one(r), t = r.traits[it.deck], rows = new Map(t.rows.map(x => [x[0], x.slice(1)]));
    return h('div.recap', h('h2.answer-line', it.n), h('p.found', n ? `Identified on guess ${n}.` : 'Not identified this time.'), why(it),
      wells(r, t, rows, it.i, [...tries.filter(i => rows.has(i)), it.i], tries.length + 1, false), h('ol.clues.hints', it.c.map(c => h('li', c))));
  },
};
function wells(r, t, rows, goal, tries, total, moved) {
  const want = rows.get(goal);
  return h('div.plate', { style: { '--c': t.cols.length } }, h('div.wrow.whead', { 'aria-hidden': 'true' }, t.cols.map(c => h('span', c))),
    Array.from({ length: total }, (_, i) => {
      if (!tries[i]) return h('div.wset.blank', { class: i === tries.length ? 'next' : '', 'aria-hidden': 'true' }, h('div.wrow', t.cols.map(c => h('span.well', h('small', c), '?'))));
      const v = rows.get(tries[i]);
      return h('div.wset', { class: moved && i === tries.length - 1 ? 'fresh' : '' }, h('p.wname', r.nameOf(tries[i])), h('div.wrow', t.cols.map((c, k) => {
        const ok = v[k] === want[k];
        return h('span.well', { class: ok ? 'on' : 'off', style: { '--i': k } }, h('small', c), h('span', t.vals[k][v[k]]), h('em', ok ? 'match' : 'no match'));
      })));
    }));
}

/* ================= Localize ================= */

const SITE = [100, 80, 60, 45, 30];
const localize = {
  how: ['Read the signs and name where the problem is.', 'After each guess you learn whether the answer is higher or lower, and what the two places share.', 'Every miss adds a sign. You have five guesses.'],
  play(el, r) {
    const it = one(r), map = r.maps[it.m], goal = map.sites.find(s => s.k === it.p), st = r.saved || { tries: [] };
    const first = Math.max(1, it.c.length - 4) + 1, used = new Set(st.tries);
    const box = picker({ id: 'site', label: map.label, placeholder: 'Type a location', options: map.sites.map(s => ({ id: s.k, names: [s.n, ...s.al] })), used, onguess: guess });
    const quit = h('button.quiet#site-quit', { type: 'button', onclick: () => finish(0) }, 'Give up');
    draw(false);
    if (!r.saved) box.focus();
    function draw(moved) {
      const n = Math.min(it.c.length, first + st.tries.length);
      mount(el, h('div.locate', ladder(map, goal, st.tries, false), h('div.lright', h('p.asked', `Map: ${map.label}`), h('ol.clues.signs', it.c.slice(0, n).map((c, i) => h('li', { class: moved && i === n - 1 && n > first ? 'fresh' : '' }, c))),
        guesses(map, goal, st.tries), h('div.dock', box.el, h('div.under', h('span', `Right now: ${SITE[st.tries.length]} points`), quit)))));
    }
    const finish = n => { r.react(n ? 'cheer' : 'oops'); const s = n ? SITE[n - 1] : 0; r.done(s, [n, st.tries, st.tries.map(t => Math.sign(goal.l - map.sites.find(x => x.k === t).l))], [mark(it, s / 100, 'localize')]); };
    function guess(o) {
      if (o.id === it.p) return finish(st.tries.length + 1);
      st.tries.push(o.id); used.add(o.id);
      if (st.tries.length === 5) return finish(0);
      r.save(st); r.react('oops'); draw(true); box.focus(); showNew(el.querySelector('.signs li:last-child'), el.querySelector('.guesses>li:last-child'));
      say(way(map.sites.find(s => s.k === o.id), goal));
    }
  },
  recap(r, [n, tries]) {
    const it = one(r), map = r.maps[it.m], goal = map.sites.find(s => s.k === it.p);
    return h('div.recap', h('h2.answer-line', goal.n), h('p.found', n ? `Found on guess ${n}.` : 'Not found this time.'), why(it),
      h('div.locate', ladder(map, goal, tries, true), h('div.lright', h('ol.clues.signs', it.c.map(c => h('li', c))), h('p.facts', map.attrs.map((a, i) => `${a}: ${goal.v[i].toLowerCase()}`).join('. ') + '.'), guesses(map, goal, tries))));
  },
};
const way = (s, goal) => s.l === goal.l ? 'Right level, wrong spot' : s.l > goal.l ? 'Go higher' : 'Go lower';
/* Which levels are still possible, read off the guesses. */
function range(map, goal, tries) {
  let lo = 1, hi = map.levels.length;
  for (const t of tries) { const s = map.sites.find(x => x.k === t); if (s.l === goal.l) return [s.l, s.l]; if (s.l < goal.l) lo = Math.max(lo, s.l + 1); else hi = Math.min(hi, s.l - 1); }
  return [lo, hi];
}
/* The map from top to bottom. Its places are listed level by level, for players who do not know the names it uses. */
function ladder(map, goal, tries, over) {
  const [lo, hi] = range(map, goal, tries);
  return h('ol.ladder', { 'aria-label': `${map.label}, top to bottom` }, map.levels.map((name, i) => {
    const l = i + 1, out = l < lo || l > hi, here = tries.filter(t => map.sites.find(s => s.k === t).l === l).length, sites = map.sites.filter(s => s.l === l);
    return h('li', { class: over && l === goal.l ? 'goal' : out ? 'out' : '' }, h('details', { open: over && l === goal.l }, h('summary', h('span', name), here ? h('b', { 'aria-label': plural(here, 'guess', 'guesses') }, '●'.repeat(here)) : null), h('ul', sites.map(s => h('li', s.n)))));
  }));
}
function guesses(map, goal, tries) {
  if (!tries.length) return null;
  return h('ul.guesses', { 'aria-label': 'Your guesses' }, tries.map(t => {
    const s = map.sites.find(x => x.k === t), dir = s.l === goal.l ? 'grip' : s.l > goal.l ? 'up' : 'down';
    return h('li', icon(dir, 'dir'), h('div', h('b', s.n), h('span', way(s, goal))), h('ul', map.attrs.map((a, i) => h('li', { class: s.v[i] === goal.v[i] ? 'on' : 'off' }, h('small', a), s.v[i], h('em', s.v[i] === goal.v[i] ? 'match' : 'no match')))));
  }));
}

/* ================= Cascade ================= */

const STEPS = [100, 75, 50, 30];
const cascade = {
  how: ['Put the steps in order, first at the top.', 'Drag a step, or use its arrows. Steps in the right place lock when you check.', 'You have four checks.'],
  play(el, r) {
    const it = one(r), n = it.o.length;
    let st = r.saved;
    if (!st) {
      let order = Core.shuffle(it.o.map((_, i) => i));
      while (order.filter((x, i) => x === i).length > 1) order = Core.shuffle(order);
      st = { order, locked: [], checks: 0, log: [] };
    }
    const note = h('p.note', { 'aria-live': 'polite' }), list = h('ol.steps');
    mount(el, h('h2.title', it.t), list, note, h('div.row', lives(4 - st.checks, 'checks left')), h('div.dock', h('button.big#steps-go', { onclick: check }, 'Check the order')));
    const locked = i => st.locked.includes(i);
    draw();
    function draw(focus) {
      mount(list, st.order.map((k, i) => {
        const fixed = st.locked.includes(i);
        const li = h('li', { class: fixed ? 'locked' : '', 'data-i': i }, h('span.num', String(i + 1)), fixed ? icon('lock') : h('span.grip', { 'aria-hidden': 'true' }, icon('grip')), h('span.step-text', it.o[k]),
          fixed ? null : h('span.arrows', h('button', { id: `up-${k}`, 'aria-label': `Move ${it.o[k]} up`, disabled: free(i, -1) === null, onclick: () => swap(i, -1, `up-${k}`) }, icon('up')), h('button', { id: `down-${k}`, 'aria-label': `Move ${it.o[k]} down`, disabled: free(i, 1) === null, onclick: () => swap(i, 1, `down-${k}`) }, icon('down'))));
        if (!fixed) li.addEventListener('pointerdown', e => drag(e, li, i));
        return li;
      }));
      if (focus) { const b = document.getElementById(focus); if (b) (b.disabled ? b.parentNode.querySelector('button:not(:disabled)') || b : b).focus({ preventScroll: true }); }
    }
    function free(i, d) { for (let j = i + d; j >= 0 && j < n; j += d) if (!locked(j)) return j; return null; }
    function swap(i, d, id) {
      const j = free(i, d);
      if (j === null) return;
      [st.order[i], st.order[j]] = [st.order[j], st.order[i]];
      note.textContent = ''; r.save(st); draw(id);
      say(`${it.o[st.order[j]]}, now step ${j + 1}`);
    }
    /* Take a step out of the open places and put it back at another one; locked steps never move. */
    function place(from, to) {
      const open = st.order.map((_, i) => i).filter(i => !locked(i)), ks = open.map(i => st.order[i]);
      const [k] = ks.splice(open.indexOf(from), 1);
      ks.splice(open.indexOf(to), 0, k);
      open.forEach((i, x) => { st.order[i] = ks[x]; });
    }
    function drag(e, li, from) {
      if (e.target.closest('button') || e.button > 0) return;
      const touch = e.pointerType !== 'mouse';
      if (touch && !e.target.closest('.grip')) return;
      e.preventDefault();
      li.setPointerCapture(e.pointerId);
      const rows = [...list.children], mid = rows.map(x => x.offsetTop + x.offsetHeight / 2), y0 = e.clientY;
      let to = from;
      li.classList.add('held');
      const move = ev => {
        const dy = ev.clientY - y0, here = mid[from] + dy;
        li.style.translate = `0 ${dy}px`;
        let best = from, near = Infinity;
        rows.forEach((_, i) => { if (locked(i)) return; const d = Math.abs(mid[i] - here); if (d < near) { near = d; best = i; } });
        to = best;
        rows.forEach((x, i) => { if (x !== li) x.style.translate = !locked(i) && i > from && i <= to ? `0 ${-li.offsetHeight - 8}px` : !locked(i) && i < from && i >= to ? `0 ${li.offsetHeight + 8}px` : ''; });
      };
      const up = () => {
        li.removeEventListener('pointermove', move); li.removeEventListener('pointerup', up); li.removeEventListener('pointercancel', cancel);
        if (to !== from) { place(from, to); note.textContent = ''; r.save(st); }
        draw();
      };
      const cancel = () => { to = from; up(); };
      li.addEventListener('pointermove', move); li.addEventListener('pointerup', up); li.addEventListener('pointercancel', cancel);
    }
    function check() {
      st.checks++;
      st.locked = st.order.map((k, i) => k === i ? i : -1).filter(i => i >= 0);
      st.log.push(st.locked.length / n);
      r.save(st);
      if (st.locked.length === n) { r.react('cheer'); return over(STEPS[st.checks - 1]); }
      r.react('oops');
      if (st.checks === 4) return over(Math.round(20 * st.locked.length / n));
      draw(); el.querySelector('.lives').replaceWith(lives(4 - st.checks, 'checks left'));
      shake(list);
      note.textContent = st.locked.length ? `${plural(st.locked.length, 'step')} in the right place.` : 'Nothing is in the right place yet.';
    }
    function over(s) { r.done(s, [st.locked.length === n ? st.checks : 0, st.order, st.log], [mark(it, s / 100, 'cascade')]); }
  },
  recap(r, [checks, order]) {
    const it = one(r);
    return h('div.recap', h('h2.answer-line', it.t), h('p.found', checks ? `In order after ${plural(checks, 'check')}.` : 'Out of checks. This is the order:'),
      h('ol.steps.final', it.o.map((s, i) => h('li', { class: order[i] === i ? 'locked' : '' }, h('span.num', String(i + 1)), h('span.step-text', s)))), why(it));
  },
};

/* ================= Dictation ================= */

const READ = [100, 90, 75, 60, 45, 30], KEYS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'], MARKS = ['gone', 'ring', 'stamp'], SPOKEN = ['not in it', 'elsewhere', 'in place'];
/* How each letter of a guess stands: 2 in its place, 1 elsewhere in the word, 0 not in it. A letter the word holds once is marked once. */
function proof(guess, word) {
  const out = [...guess].map((l, i) => l === word[i] ? 2 : 0), spare = [...word].filter((_, i) => !out[i]);
  return out.map((m, i) => { const k = m ? -1 : spare.indexOf(guess[i]); if (k < 0) return m; spare.splice(k, 1); return 1; });
}
const aloud = (guess, word) => proof(guess, word).map((m, i) => `${guess[i].toUpperCase()} ${SPOKEN[m]}`).join(', ');
const proofs = (tries, word) => h('ol.proofs', { 'aria-label': 'Your tries' }, tries.map(t => { const m = proof(t, word); return h('li', { 'aria-label': aloud(t, word) }, [...t].map((l, i) => h('span', { class: MARKS[m[i]], 'aria-hidden': 'true' }, l))); }));
const heard = n => n ? `Read on the ${['first', 'second', 'third', 'fourth', 'fifth', 'last'][n - 1]} try.` : 'This word stayed unread.';
const dictation = {
  how: ['Each note is a fact about its topic with one word missing. Type a word of that length.', 'A stamped letter is in its place, a ringed one belongs elsewhere in the word, a struck one is not in it.', 'You have six tries for a word. The fewer you need, the more it scores.'],
  play(el, r) {
    const st = r.saved || { i: 0, tries: [], done: [] };
    const cur = () => r.items[st.i], word = () => cur().a.toLowerCase(), over = () => st.done.length > st.i;
    let typed = '', gap, note;
    const keys = e => {
      if (over() || e.ctrlKey || e.metaKey || e.altKey || /INPUT|TEXTAREA/.test(e.target.tagName)) return;
      if (/^[a-z]$/i.test(e.key)) put(e.key.toLowerCase());
      else if (e.key === 'Backspace') put('');
      else if (e.key === 'Enter' && !e.target.closest('button,a,summary')) send();
      else return;
      e.preventDefault();
    };
    document.addEventListener('keydown', keys);
    r.leave = () => document.removeEventListener('keydown', keys);
    draw(false);
    function draw(fresh) {
      const it = cur(), w = word(), done = over(), best = {};
      for (const t of st.tries) proof(t, w).forEach((m, k) => { best[t[k]] = Math.max(best[t[k]] || 0, m); });
      gap = h('span.gap'); note = h('p.note', { 'aria-live': 'polite' });
      /* The keys never take the focus, so that Enter on a real keyboard always sends the word. */
      const press = (id, act, label, cls, text) => h('button.key', { id: 'key-' + id, class: cls, 'aria-label': label, onpointerdown: e => e.preventDefault(), onmousedown: e => e.preventDefault(), onclick: act }, text);
      const key = l => press(l, () => put(l), l.toUpperCase() + (l in best ? ', ' + SPOKEN[best[l]] : ''), l in best ? MARKS[best[l]] : '', l);
      mount(el, r.items.length > 1 ? pips(r, { picks: st.done, i: st.i }, 'Notes so far', ([n]) => ({ class: n ? n < 4 ? 'good' : 'half' : 'bad', 'aria-label': heard(n) })) : null,
        h('div.memo', { class: fresh ? 'fresh' : '' }, h('h2#memo-topic', it.t), h('p', it.q[0], done ? h('mark', it.a) : gap, it.q[1])),
        st.tries.length ? proofs(st.tries, w) : null,
        done ? h('div.after-answer', h('p.verdict', { class: st.done[st.i][0] ? 'good' : 'bad' }, heard(st.done[st.i][0])), why(it), h('button.big#memo-next', { onclick: next }, 'Next note'))
          : [note, h('div.row', lives(READ.length - st.tries.length, 'tries left', READ.length), h('button.quiet#memo-quit', { onclick: () => finish(0) }, 'Give up on this word')),
            h('div.dock', h('div.keypad', KEYS.map((row, n) => h('div', n === 2 ? press('send', send, 'Check the word', 'end', 'Check') : null, [...row].map(key), n === 2 ? press('erase', () => put(''), 'Erase the last letter', 'end', icon('left')) : null))))]);
      if (done) el.querySelector('#memo-next').focus({ preventScroll: true }); else fill();
    }
    /* The gap in the sentence shows what is being typed, and what is known already where nothing is typed yet. */
    function fill() {
      const w = word(), known = [...w].map((l, i) => st.tries.some(t => t[i] === l) ? l : '');
      gap.setAttribute('role', 'img'); gap.setAttribute('aria-label', `missing word of ${w.length} letters${known.some(Boolean) ? ', known so far: ' + known.map(l => l || 'blank').join(' ') : ''}${typed ? '. Typed: ' + [...typed].join(' ') : ''}`);
      mount(gap, known.map((l, i) => h('span', { class: typed[i] ? 'typed' : l ? 'known' : i === typed.length ? 'next' : '' }, typed[i] || l)));
    }
    function put(l) {
      typed = l ? (typed + l).slice(0, word().length) : typed.slice(0, -1); note.textContent = ''; fill();
      /* On a phone the keys can lie over the note. Whoever types wants to see it. */
      const g = gap.getBoundingClientRect(); if (g.top < 0 || g.bottom > Math.min(innerHeight, el.querySelector('.dock').getBoundingClientRect().top)) toStage(el);
    }
    function send() {
      const w = word(), t = typed, no = text => { note.textContent = text; shake(gap); };
      if (t.length < w.length) return no(`The word has ${w.length} letters.`);
      if (st.tries.includes(t)) return no('You tried that word already.');
      if (t !== w && !r.words[w.length].has(t)) return no('That is not in the word list. It does not count as a try.');
      st.tries.push(t); typed = '';
      if (t === w) return finish(st.tries.length);
      if (st.tries.length === READ.length) return finish(0);
      r.save(st); r.react('think'); draw(false);
      say(aloud(t, w));
    }
    function finish(n) {
      st.done.push([n, st.tries]); r.react(n ? 'cheer' : 'oops');
      if (st.i < r.items.length - 1) { r.save(st); say(`${heard(n)} The word is ${cur().a}.`); draw(false); return intoView(el.querySelector('.after-answer')); }
      r.leave();
      const got = st.done.map(([k]) => k ? READ[k - 1] : 0);
      r.done(Math.round(got.reduce((a, b) => a + b, 0) / got.length), st.done, r.items.map((it, i) => mark(it, got[i] / 100, 'dictation')));
    }
    function next() { st.i++; st.tries = []; typed = ''; r.save(st); r.react('idle'); draw(true); focusOn(el.querySelector('#memo-topic')); toStage(el); }
  },
  recap(r, d) {
    return h('div.recap.memos', r.items.map((it, i) => { const [n, tries] = d[i] || [0, []]; return h('section', h('div.memo', h('h2', it.t), h('p', it.q[0], h('mark', it.a), it.q[1])), h('p.found', heard(n)), tries.length ? proofs(tries, it.a.toLowerCase()) : null, why(it)); }));
  },
};

/* ================= Referral ================= */

const KIND = ['Disease', 'Drug', 'Organism', 'Structure', 'Molecule', 'Finding', 'Term'], DETOUR = 15;
/* The fact that joins two places, with the words that lead over marked in it. It is fetched when it is needed. */
function joint(r, a, b, open) {
  const [whose, bit] = r.net.near[a].get(b), box = h('div.joint', h('p', '…'));
  r.line(whose, bit).then(([text, from, spots]) => { const [x, y] = spots[whose === a ? b : a] || [0, 0]; mount(box, h('p', h('b', r.net.names[whose] + ': '), text.slice(0, x), y ? h('mark', text.slice(x, y)) : null, text.slice(y)), open ? sources(from) : null); })
    .catch(() => mount(box, h('p', 'This fact did not load. The way counts all the same.')));
  return box;
}
const trail = (r, places) => h('ol.trail', places.map((a, k) => h('li', h('b', r.net.names[a]), k < places.length - 1 ? joint(r, a, places[k + 1], true) : null)));
const referral = {
  how: ['Every door leads to a topic that shares a fact with the one you are in. Go through and you read that fact.', 'Reach the goal in as few steps as you can. At every place at least one way leads nearer.', `The shortest way scores 100, each step more costs ${DETOUR}. Going back is a step too. After ${Deal.SPARE} steps too many it is over.`],
  play(el, r) {
    const it = one(r), { net } = r, goal = net.at.get(it.i), far = Deal.stepsTo(net, goal), best = far[net.at.get(it.from)], most = best + Deal.SPARE;
    const st = r.saved && r.saved.path.every(i => net.at.has(i)) ? r.saved : { path: [it.from], log: [] }, place = k => net.at.get(st.path[st.path.length - k]);
    let ways = [];
    const keys = e => { const b = ways['12345678'.indexOf(e.key)]; if (b && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); b.click(); } };
    document.addEventListener('keydown', keys);
    r.leave = () => document.removeEventListener('keydown', keys);
    draw(false);
    function draw(moved) {
      const here = place(1), back = st.path.length > 1 ? place(2) : null, left = far[here], last = st.log[st.log.length - 1];
      ways = Deal.doors(net, here, far, it.seed, back).map((b, k) => h('button.way', { id: 'way-' + (k + 1), class: `k${net.kinds[b]}${b === goal ? ' goal' : ''}`, onclick: () => go(b) }, h('kbd', { 'aria-hidden': 'true' }, String(k + 1)), h('span', h('b', net.names[b]), h('small', b === goal ? 'The goal' : KIND[net.kinds[b]]))));
      mount(el, h('div.aim', h('span', 'Goal'), h('b', it.t), h('p', it.q)),
        h('ol.pips', { 'aria-label': `${st.log.length} of ${most} steps used` }, Array.from({ length: most }, (_, i) => h('li', { class: i < st.log.length ? st.log[i] > 0 ? 'good' : st.log[i] ? 'bad' : 'half' : i === st.log.length ? 'now' : '' }))),
        h('div.spot', { class: moved ? 'fresh' : '' }, back === null ? h('p.lead-in', 'You start at') : [joint(r, back, here), h('p.lead-in', 'Now you are at')], h('h2#here', net.names[here]),
          h('p.left-to-go', back === null ? '' : last > 0 ? 'Nearer. ' : last ? 'Farther away. ' : 'No nearer. ', `The goal is ${plural(left, 'step')} from here.`)),
        h('div.ways', { role: 'group', 'aria-labelledby': 'here' }, ways),
        back === null ? null : h('button.quiet#way-back', { onclick: () => go(back) }, icon('left'), `Back to ${net.names[back]}`));
    }
    function go(b) {
      const step = Math.sign(far[place(1)] - far[b]);
      st.path.push(net.id(b)); st.log.push(step);
      if (b === goal) return over(100 - DETOUR * (st.log.length - best));
      if (most - st.log.length < far[b]) return over(0);
      r.save(st); r.react(step > 0 ? 'idle' : 'think'); draw(true);
      say(`${net.names[b]}. ${step > 0 ? 'Nearer.' : step ? 'Farther away.' : 'No nearer.'}`); focusOn(el.querySelector('#here')); toStage(el);
    }
    function over(s) { r.leave(); r.react(s ? 'cheer' : 'oops'); r.done(s, [s ? 1 : 0, st.path, st.log], [mark(it, s / 100, 'referral')]); }
  },
  recap(r, [won, path, log]) {
    const it = one(r), { net } = r, goal = net.at.get(it.i), far = Deal.stepsTo(net, goal), way = [net.at.get(it.from)], mine = path.map(i => net.at.get(i)).filter(a => a !== undefined), best = far[way[0]];
    while (way[way.length - 1] !== goal) { const a = way[way.length - 1]; way.push(Deal.doors(net, a, far, it.seed).find(b => far[b] < far[a])); }
    return h('div.recap', h('h2.answer-line', it.t), h('p.found', !won ? 'Not reached this time.' : log.length > best ? `Reached in ${log.length} steps. The shortest way takes ${best}.` : `Reached in ${plural(best, 'step')}. There is no shorter way.`), why(it),
      h('h2', 'Your way'), trail(r, mine), won && log.length === best ? null : [h('h2', 'A shortest way'), trail(r, way)]);
  },
};

return { oncall, rounds, workup, dictation, tetrads, crossmatch, referral, assay, localize, cascade };
})();
