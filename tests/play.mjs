/* Plays every game in a real browser, winning and losing, daily and practice, and checks what gets saved.
     node tests/play.mjs [phone|desktop] [part of a test's name, or 1/2 and 2/2 to share the work]      needs Playwright; starts the server itself */
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url), { chromium, devices } = require('playwright');
const C = require('../site/js/core.js'), Deal = require('../site/js/deal.js');
const root = fileURLToPath(new URL('../site/', import.meta.url)), shots = process.env.SHOTS, [, , kind = 'desktop', only] = process.argv;
if (shots) mkdirSync(shots, { recursive: true });
const cache = new Map(), load = n => { if (!cache.has(n)) cache.set(n, existsSync(join(root, n + '.json')) ? JSON.parse(readFileSync(join(root, n + '.json'))) : null); return cache.get(n); };
const day = C.dayKey(), ix = load('bank/index'), traits = load('bank/traits'), maps = load('bank/maps'), names = load('bank/names'), spell = load('bank/spell'), net = Deal.network(load('bank/links'));
const plan = (load('daily/' + C.weekOf(day)) || {})[day] || await Deal.day(day, ix, (k, s) => load(`bank/${k}-${s}`) || [], traits, net);
/* What a unit deals today. */
const unitPlan = async u => { const s = u.split('.')[0], w = load('units/' + s)[u], out = {}; for (const g of Deal.opens(w)) out[g] = await Deal.unitDay(g, day, u, w, k => load(`bank/${k}-${s}`) || [], { traits, net }); return out; };

const port = 5200 + Math.floor(Math.random() * 700), base = `http://127.0.0.1:${port}/`;
const server = spawn(process.execPath, [fileURLToPath(new URL('../server.mjs', import.meta.url))], { env: { ...process.env, PORT: port }, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise(ok => server.stdout.once('data', ok));
const browser = await chromium.launch(), problems = [];

async function open(name, opts = {}) {
  const ctx = await browser.newContext({ ...(kind === 'phone' ? devices['iPhone 13'] : { viewport: { width: 1280, height: 900 } }), defaultBrowserType: undefined, colorScheme: opts.dark ? 'dark' : 'light', reducedMotion: 'reduce', permissions: ['clipboard-read', 'clipboard-write'] });
  await ctx.route(u => !u.href.startsWith(base), r => r.abort());
  const p = await ctx.newPage();
  p.on('pageerror', e => problems.push(`${name}: ${e.message}`));
  /* A week without a calendar file is normal: the day is dealt on the spot. */
  p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED/.test(m.text()) && !/daily\//.test(m.location().url + m.text())) problems.push(`${name}: ${m.text()} ${m.location().url}`); });
  p.setDefaultTimeout(9000);
  p.shot = async n => { if (shots) await p.screenshot({ path: join(shots, `${kind}-${n}.png`), fullPage: true }); };
  p.saved = () => p.evaluate(() => JSON.parse(localStorage.getItem('medicale.v2')));
  p.wide = async where => { const o = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (o > 0) problems.push(`${name}: ${where} is ${o}px too wide`); };
  /* What a wrong guess has just brought is on the screen, and the answer box does not lie over it. */
  p.seen = async (...list) => { for (const sel of list) assert.equal(await p.locator(sel).last().evaluate(e => { const b = e.getBoundingClientRect(), d = document.querySelector('.dock').getBoundingClientRect(); return b.top >= 0 && b.bottom <= Math.min(innerHeight, d.top) ? '' : `from ${b.top} to ${b.bottom}, with the answer box at ${d.top} of ${innerHeight}`; }), '', `${name}: ${sel} in view`); };
  /* set: the day, or the day and a unit. */
  p.result = async (game, want, set = day) => {
    await p.waitForSelector('.score');
    const r = C.bookOf((await p.saved()).state, set)[set][game];
    assert.equal(r.s, want, `${name}: score`);
    assert.ok(JSON.stringify(r.d).length < 2000, `${name}: the server refuses details of 4000 letters`);
    assert.equal(await p.textContent('.figure b'), String(want));
    assert.equal(await p.textContent('.earned'), C.RANKS[C.rankOf(want)].name);
    await p.wide('result');
    /* The finished day opens again after a reload, with the same answers on show. */
    const whole = () => p.waitForFunction(() => { const l = [...document.querySelectorAll('.recap .joint')]; return document.querySelector('.recap') && l.every(x => x.textContent !== '…'); });
    await whole(); const before = await p.textContent('.recap');
    await p.reload(); await whole();
    assert.equal(await p.textContent('.recap'), before, `${name}: the same score sheet after a reload`);
    return r;
  };
  return p;
}
/* How the letters of a word ought to be marked, worked out in another way than the page does it: from each letter's own places. */
const marks = (guess, word) => [...guess].map((l, i) => { if (word[i] === l) return 'stamp'; const spare = [...word].filter((x, k) => x === l && guess[k] !== l).length, before = [...guess].filter((x, k) => k < i && x === l && word[k] !== l).length; return before < spare ? 'ring' : 'gone'; });
const wrong = (word, k = 0) => spell[word.length].split(' ').filter(w => w !== word.toLowerCase())[k * 37 + 11];
/* The doors in one place of a route, as the page has to show them. */
const ways = (it, path) => { const [here, back] = [path[path.length - 1], path[path.length - 2]].map(i => net.at.get(i)), far = Deal.stepsTo(net, net.at.get(it.i)); return { far, here, list: Deal.doors(net, here, far, it.seed, back) }; };
const tests = {
  async 'on call, first and second tries'() {
    const p = await open('oncall'); await p.goto(base + '#oncall');
    for (const [i, it] of plan.oncall.entries()) {
      await p.waitForSelector('.pager h2'); assert.equal(await p.textContent('.pager h2'), it.q); assert.equal(await p.locator('.pips li').count(), 10);
      const off = [0, 1, 2, 3].filter(k => k !== it.k);
      if (i === 0) { await p.wide('question'); await p.shot('oncall-question'); }
      if (i === 1 || i === 2) { await p.click('#choice-' + off[0]); assert.match(await p.textContent('.note'), /One more try/); await p.reload(); await p.waitForSelector('#choice-' + off[0]); assert.ok(await p.isDisabled('#choice-' + off[0]), 'the wrong choice stays out after a reload'); }
      if (i === 2) await p.click('#choice-' + off[1]);
      else if (i > 3 && kind === 'desktop') await p.keyboard.press(String(it.k + 1));
      else await p.click('#choice-' + it.k);
      await p.waitForSelector('.verdict'); assert.match(await p.textContent('.verdict'), i === 1 ? /second try/ : i === 2 ? /The answer is/ : /^Right\.$/);
      assert.ok(await p.isVisible('.sources summary'), 'names its source'); if (i < 3) await p.shot('oncall-answer-' + i);
      if (i === 0) { await p.click('.sources summary'); await p.waitForSelector('.sources a[href^=http]'); }
      if (i === 3) { await p.reload(); await p.waitForSelector('.verdict'); }
      await p.click('#oncall-next');
    }
    const r = await p.result('oncall', 84); assert.equal(r.d.length, 10); await p.shot('oncall-result');
    const s = (await p.saved()).state; assert.equal(Object.keys(s.seen.calls || {}).length, plan.oncall.filter(x => !x.bits).length); for (const x of plan.oncall.filter(x => x.bits)) assert.ok(s.topic[x.i], 'a fact counts for its topic');
  },
  async 'rounds, rare answers'() {
    const p = await open('rounds win'), prompts = plan.rounds; await p.goto(base + '#rounds'); await p.waitForSelector('#rounds-start'); await p.shot('rounds-ready'); await p.click('#rounds-start');
    for (const [i, it] of prompts.entries()) {
      assert.ok((await p.textContent('.prompt h2')).includes(it.q));
      if (i === 0) { await p.fill('#rounds-answer', 'qqq nonsense'); await p.click('#rounds-go'); assert.match(await p.textContent('.note'), /not on the list/); await p.wide('prompt'); await p.shot('rounds-prompt'); }
      if (i === 2) { await p.reload(); await p.waitForSelector('#rounds-answer'); }
      const a = it.a[it.a.length - 1], typed = a[2][0] || a[1];
      await p.fill('#rounds-answer', typed); await p.press('#rounds-answer', 'Enter'); await p.waitForSelector('#rounds-next');
      assert.ok((await p.textContent('.catch h2')).includes(a[1]), `${typed} counts as ${a[1]}`); assert.equal(await p.textContent('.catch .pts'), String(C.TIERS[a[0] - 1].pts));
      if (i === 1) { await p.wide('between'); await p.shot('rounds-between'); await p.reload(); await p.waitForSelector('#rounds-next'); }
      assert.deepEqual(await p.locator('.typed').allTextContents(), C.full(typed) === C.full(a[1]) ? [] : [`You typed “${typed}”.`]);
      await p.click('#rounds-next');
    }
    const r = await p.result('rounds', C.average(prompts.map(it => C.TIERS[it.a[it.a.length - 1][0] - 1].pts))); assert.equal(r.d.length, 5); await p.shot('rounds-result'); assert.equal(Object.keys((await p.saved()).prog).length, 0);
  },
  async 'rounds, clock runs out and passing'() {
    const p = await open('rounds lose'), prompts = plan.rounds; await p.clock.install(); await p.goto(base + '#rounds'); await p.waitForSelector('#rounds-start'); await p.click('#rounds-start');
    await p.clock.runFor(20500); assert.ok(await p.$('.late')); await p.shot('rounds-late');
    /* What is in the box when time runs out still counts. */
    await p.fill('#rounds-answer', prompts[0].a[0][1]); await p.clock.runFor(5000); await p.waitForSelector('.catch:not(.none)');
    await p.click('#rounds-next'); await p.clock.runFor(26000); await p.waitForSelector('.catch.none');
    for (let i = 2; i < 5; i++) { await p.click('#rounds-next'); await p.click('#rounds-pass'); await p.waitForSelector('.catch.none'); }
    await p.shot('rounds-missed'); await p.click('#rounds-next'); await p.clock.resume(); await p.result('rounds', Math.round(C.TIERS[prompts[0].a[0][0] - 1].pts / 5));
  },
  async 'workup, first clue'() {
    const p = await open('workup win'), it = plan.workup; await p.goto(base + '#workup'); await p.waitForSelector('#dx'); await p.fill('#dx', it.a.slice(0, 5)); await p.waitForSelector('.suggest li'); await p.wide('typing'); await p.shot('workup-typing');
    await p.fill('#dx', it.a); await p.press('#dx', 'Enter'); await p.result('workup', 100); await p.shot('workup-result');
  },
  async 'workup, a finger scrolls the suggestions and a tap picks one'() {
    if (kind !== 'phone') return;
    const p = await open('workup touch'); await p.goto(base + '#workup'); await p.waitForSelector('#dx'); await p.fill('#dx', 'a'); await p.waitForSelector('.suggest li');
    const cdp = await p.context().newCDPSession(p), b = await p.locator('.suggest').boundingBox(), x = Math.round(b.x + 60), y = Math.round(b.y + b.height - 24), at = n => ({ touchPoints: n === null ? [] : [{ x, y: y - n }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', ...at(0) }); for (const n of [20, 50, 80, 110]) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', ...at(n) }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', ...at(null) });
    await p.waitForFunction(() => document.querySelector('.suggest').scrollTop > 20); assert.equal(await p.inputValue('#dx'), 'a'); assert.ok(await p.isVisible('.suggest'));
    const last = p.locator('.suggest li').last(), name = await last.evaluate(li => li.firstChild.textContent); await last.tap(); assert.equal(await p.inputValue('#dx'), name); assert.ok(!await p.isVisible('.suggest'));
    /* A hit in another name says which one. */
    const n = names.find(n => n[3] === plan.workup.k && n[2].some(a => a.length > 8 && names.filter(m => m[3] === n[3] && C.norm([m[1], ...m[2]].join(' ')).includes(C.norm(a))).length === 1 && !C.norm(n[1]).includes(C.norm(a)))), other = n[2].find(a => a.length > 8 && names.filter(m => m[3] === n[3] && C.norm([m[1], ...m[2]].join(' ')).includes(C.norm(a))).length === 1 && !C.norm(n[1]).includes(C.norm(a)));
    await p.fill('#dx', other); await p.waitForSelector('.suggest li'); assert.equal(await p.locator('.suggest li').first().evaluate(li => li.firstChild.textContent), n[1]); assert.equal(await p.textContent('.suggest li small'), other); await p.shot('workup-other-name');
  },
  async 'workup, a related word only points to the name'() {
    const p = await open('workup see'), all = new Set(names.flatMap(n => [n[1], ...n[2]]).map(C.norm)), n = names.find(n => n[3] === plan.workup.k && n[0] !== plan.workup.i && (n[5] || []).some(w => w.length > 8 && ![...all].some(x => x.includes(C.norm(w))))), word = n[5].find(w => w.length > 8 && ![...all].some(x => x.includes(C.norm(w))));
    await p.goto(base + '#workup'); await p.waitForSelector('#dx'); await p.fill('#dx', word); await p.waitForSelector('.suggest li'); assert.equal(await p.locator('.suggest li').first().evaluate(li => li.firstChild.textContent), n[1]); assert.equal(await p.locator('.suggest li small').first().textContent(), 'closest to ' + word); await p.shot('workup-related');
    /* It is not taken for the player's answer until they choose it. */
    await p.press('#dx', 'Enter'); assert.match(await p.textContent('#dx-note'), /Pick one from the list/); assert.equal(await p.locator('.tried li').count(), 0); await p.locator('.suggest li').first().click(); assert.equal(await p.inputValue('#dx'), n[1]); await p.press('#dx', 'Enter'); await p.waitForSelector('.tried li');
  },
  async 'workup, wrong guesses then right'() {
    const p = await open('workup late'), it = plan.workup, sys = it.u.map(u => u.split('.')[0]), of = n => n[4].map(i => ix.unit[i]), same = names.filter(n => n[3] === it.k && n[0] !== it.i);
    const kin = same.find(n => of(n).some(u => sys.includes(u.split('.')[0]))), far = same.find(n => !of(n).some(u => sys.includes(u.split('.')[0])));
    await p.goto(base + '#workup'); await p.waitForSelector('#dx'); await p.fill('#dx', kin[1]); await p.press('#dx', 'Enter'); await p.waitForSelector('.tried .near'); await p.seen('.clues li.fresh', '.tried li'); await p.reload(); await p.waitForSelector('.tried .near');
    await p.fill('#dx', kin[1]); await p.press('#dx', 'Enter'); assert.match(await p.textContent('#dx-note'), /already tried/); await p.fill('#dx', 'zzzz'); await p.press('#dx', 'Enter'); assert.match(await p.textContent('#dx-note'), /not one of the choices/);
    await p.fill('#dx', far[1]); await p.press('#dx', 'Enter'); await p.click('#dx-skip'); await p.seen('.clues li.fresh'); assert.equal(await p.locator('.clues li:not(.dark)').count(), 4); await p.shot('workup-clues');
    await p.fill('#dx', it.a); await p.press('#dx', 'Enter'); await p.result('workup', 50);
  },
  async 'workup, given up'() { const p = await open('workup lose'); await p.goto(base + '#workup'); await p.waitForSelector('#dx-skip'); for (let i = 0; i < 5; i++) await p.click('#dx-skip'); await p.result('workup', 0); },
  async 'tetrads, solved with one mistake'() {
    const p = await open('tetrads win'), it = plan.tetrads; await p.goto(base + '#tetrads'); await p.waitForSelector('.tile'); for (const k of [0, 1, 2, 4]) await p.click('#tile-' + k);
    await p.wide('board'); await p.shot('tetrads-picked'); await p.click('#tet-go'); assert.match(await p.textContent('.note'), /three of those/); await p.click('#tet-go'); assert.match(await p.textContent('.note'), /already tried/); await p.click('#tet-clear');
    for (const g of [0, 1, 2]) { for (const j of [0, 1, 2, 3]) await p.click('#tile-' + (g * 4 + j)); await p.click('#tet-go'); if (g === 1) { await p.reload(); await p.waitForSelector('.tile'); assert.equal(await p.locator('.band').count(), 2); await p.shot('tetrads-half'); } }
    await p.result('tetrads', 85); await p.shot('tetrads-result'); assert.ok((await p.textContent('.recap')).includes(it.g[3][0]));
  },
  async 'tetrads, four mistakes'() {
    const p = await open('tetrads lose'); await p.goto(base + '#tetrads'); await p.waitForSelector('.tile'); for (const j of [0, 1, 2, 3]) await p.click('#tile-' + j); await p.click('#tet-go');
    for (const last of [4, 5, 6, 7]) { if (!await p.isDisabled('#tet-clear')) await p.click('#tet-clear'); for (const k of [8, 9, 12, last]) await p.click('#tile-' + k); await p.click('#tet-go'); }
    await p.result('tetrads', 10); assert.equal(await p.locator('.missed').count(), 3);
  },
  async 'crossmatch, filled in'() {
    const p = await open('cross win'), e = C.unpackGrid(plan.crossmatch.grid, plan.crossmatch.words); await p.goto(base + '#crossmatch'); await p.waitForSelector('.cell'); assert.equal(await p.locator('.lists button').count(), e.length); assert.ok((await p.textContent('.lists')).includes(e[0].c));
    for (const [i, w] of e.entries()) {
      if (await p.$('.score')) break;
      await p.click('#clue-' + i); await p.waitForFunction(() => document.activeElement.id === 'grid-type');
      if (await p.evaluate(() => [...document.querySelectorAll('.cell.in, .cell.at')].every(c => c.lastChild.textContent))) continue;
      for (let k = 0; k < w.w.length && !await p.$('.score'); k++) if (await p.evaluate(() => !document.querySelector('.cell.at').lastChild.textContent)) await p.keyboard.type(await p.evaluate(({ e, i }) => { const all = [...document.querySelectorAll('.cells > *')], W = +getComputedStyle(document.querySelector('.cells')).getPropertyValue('--cols'), k = all.indexOf(document.querySelector('.cell.at')), w = e[i]; return w.w[w.d ? Math.floor(k / W) - w.y : k % W - w.x]; }, { e: e.map(x => ({ w: x.w, d: x.d, x: x.x, y: x.y })), i }));
      if (i === 1) { await p.wide('grid'); await p.shot('cross-half'); await p.click('#grid-check'); assert.match(await p.textContent('.xword .note'), /is right/); await p.reload(); await p.waitForSelector('.cell'); }
    }
    const r = await p.result('crossmatch', 95); assert.ok(r.d[0].every(Boolean)); await p.shot('cross-result');
  },
  async 'crossmatch, the word stays in view on a low screen'() {
    const p = await open('cross view'); await p.setViewportSize({ width: kind === 'phone' ? 390 : 1100, height: 440 }); await p.goto(base + '#crossmatch'); await p.waitForSelector('#grid-on');
    const seen = where => p.evaluate(where => { const c = document.querySelector('.cell.at').getBoundingClientRect(), b = document.querySelector('.cluebar').getBoundingClientRect(); return c.top >= 0 && c.bottom <= innerHeight && (c.top >= b.bottom || c.bottom <= b.top) ? '' : `${where}: square ${c.top} to ${c.bottom}, clue ${b.top} to ${b.bottom}`; }, where);
    for (let i = 0, n = await p.locator('.lists button').count(); i <= n; i++) { await p.evaluate(() => document.getElementById('grid-on').click()); assert.equal(await seen('clue ' + i), ''); }
    for (const k of 'QWERTY') { await p.keyboard.press(k); assert.equal(await seen('letter ' + k), ''); }
    await p.evaluate(() => { scrollTo(0, 1e5); document.getElementById('clue-0').click(); }); assert.equal(await seen('from the list'), '');
  },
  async 'crossmatch, reveal, wrong letters and finish'() {
    const p = await open('cross lose'), e = C.unpackGrid(plan.crossmatch.grid, plan.crossmatch.words); await p.goto(base + '#crossmatch'); await p.waitForSelector('.cell'); await p.click('#clue-0'); await p.keyboard.type('QQ'); await p.keyboard.press('Backspace'); await p.click('#grid-check'); assert.equal(await p.locator('.cell.wrong').count(), 1); await p.shot('cross-wrong');
    await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter'); await p.click('#clue-0'); await p.click('#grid-show'); assert.equal(await p.locator('.cell.shown').count(), e[0].w.length); await p.click('#grid-on'); await p.click('#grid-back');
    await p.click('#grid-end'); assert.equal(await p.locator('.score').count(), 0, 'finishing early asks first'); await p.click('#grid-end'); const r = await p.result('crossmatch', 0); assert.equal(r.d[0].filter(Boolean).length, 0);
  },
  async 'assay, fourth guess'() {
    const p = await open('assay win'), it = plan.assay, t = traits[it.deck], name = new Map(names.map(n => [n[0], n[1]])), goal = t.rows.find(r => r[0] === it.i), others = t.rows.filter(r => r[0] !== it.i).slice(0, 3); await p.goto(base + '#assay'); await p.waitForSelector('#sample');
    for (const [i, o] of others.entries()) { await p.fill('#sample', name.get(o[0])); await p.press('#sample', 'Enter'); await p.waitForFunction(n => document.querySelectorAll('.wset:not(.blank)').length === n, i + 1); await p.seen(...i ? ['.hints li'] : ['.wset.fresh', '.hints li']); }
    assert.equal(await p.locator('.hints li').count(), 3); assert.equal(await p.locator('.wset:not(.blank)').nth(0).locator('.well.on').count(), others[0].slice(1).filter((v, c) => v === goal[c + 1]).length); await p.wide('wells'); await p.shot('assay-clues'); await p.reload(); await p.waitForSelector('.hints li');
    await p.fill('#sample', it.n); await p.press('#sample', 'Enter'); await p.result('assay', 60); await p.shot('assay-result');
  },
  async 'assay, given up'() { const p = await open('assay lose'); await p.goto(base + '#assay'); await p.waitForSelector('#sample-quit'); await p.click('#sample-quit'); await p.result('assay', 0); },
  async 'localize, second guess and miss'() {
    const p = await open('localize win'), it = plan.localize, sites = maps[it.m].sites, goal = sites.find(s => s.k === it.p), off = sites.find(s => s.l > goal.l) || sites.find(s => s.l < goal.l);
    await p.goto(base + '#localize'); await p.waitForSelector('#site'); await p.fill('#site', off.n); await p.press('#site', 'Enter'); await p.waitForSelector('.guesses li'); assert.match(await p.textContent('.guesses'), off.l > goal.l ? /Go higher/ : /Go lower/); assert.ok(await p.locator('.ladder .out').count() > 0); await p.seen('.signs li', '.guesses>li'); await p.wide('ladder'); await p.shot('localize-miss'); await p.reload(); await p.waitForSelector('.guesses li');
    await p.fill('#site', goal.n); await p.press('#site', 'Enter'); await p.result('localize', 80); await p.shot('localize-result');
    const q = await open('localize lose'); await q.goto(base + '#localize'); await q.waitForSelector('#site'); for (const s of sites.filter(s => s !== goal).slice(0, 5)) { await q.fill('#site', s.n); await q.press('#site', 'Enter'); await q.waitForTimeout(60); } await q.result('localize', 0);
  },
  async 'cascade, arrows then drag'() {
    const p = await open('cascade win'), it = plan.cascade; await p.goto(base + '#cascade'); await p.waitForSelector('.steps li'); const order = () => p.$$eval('.step-text', l => l.map(x => x.textContent));
    await p.click('#steps-go'); assert.match(await p.textContent('.stage .note'), /place/); await p.shot('cascade-checked'); const first = await p.locator('.steps li:not(.locked)').first().boundingBox(), lastOpen = await p.locator('.steps li:not(.locked)').last().boundingBox(), before = await order();
    if (kind === 'desktop') { await p.mouse.move(first.x + 80, first.y + 20); await p.mouse.down(); await p.mouse.move(first.x + 80, lastOpen.y + 24, { steps: 6 }); await p.shot('cascade-drag'); await p.mouse.up(); assert.notDeepEqual(await order(), before, 'dragging moves a step'); }
    await p.reload(); await p.waitForSelector('.steps li');
    for (let i = 0; i < it.o.length; i++) for (let guard = 0; guard < 20; guard++) { const at = (await order()).indexOf(it.o[i]); if (at <= i) break; await p.locator('.steps li').nth(at).locator('button').first().click(); }
    assert.deepEqual(await order(), it.o); await p.wide('steps'); await p.click('#steps-go'); await p.result('cascade', 75); await p.shot('cascade-result');
  },
  async 'cascade, out of checks'() { const p = await open('cascade lose'), it = plan.cascade; await p.goto(base + '#cascade'); await p.waitForSelector('.steps li'); for (let i = 0; i < 4; i++) await p.click('#steps-go'); await p.waitForSelector('.score'); const r = (await p.saved()).state.days[day].cascade; assert.ok(r.s <= 20 * (it.o.length - 1) / it.o.length); await p.result('cascade', r.s); },

  async 'dictation: a slip, a second try, a word at once, one given up'() {
    const p = await open('dictation win'), notes = plan.dictation, words = notes.map(n => n.a.toLowerCase()); await p.goto(base + '#dictation'); await p.waitForSelector('#memo-topic');
    /* Real keys on a computer, the keys on the page on a phone. */
    const type = async w => { if (kind === 'desktop') await p.keyboard.type(w); else for (const l of w) await p.click('#key-' + l); }, send = () => kind === 'desktop' ? p.keyboard.press('Enter') : p.click('#key-send'), note = () => p.textContent('.stage .note'), tries = () => p.locator('.proofs li').count();
    assert.equal(await p.textContent('#memo-topic'), notes[0].t); assert.equal(await p.locator('.gap span').count(), words[0].length); assert.ok(!(await p.textContent('.memo p')).toLowerCase().includes(words[0])); await p.wide('note'); await p.shot('dictation-note');
    await type(words[0].slice(0, 3)); await send(); assert.match(await note(), new RegExp(`has ${words[0].length} letters`)); for (let i = 0; i < 3; i++) if (kind === 'desktop') await p.keyboard.press('Backspace'); else await p.click('#key-erase');
    await type('z'.repeat(words[0].length)); assert.equal(await p.textContent('.gap'), 'z'.repeat(words[0].length)); await send(); assert.match(await note(), /not in the word list/); assert.equal(await tries(), 0); for (let i = 0; i < words[0].length; i++) if (kind === 'desktop') await p.keyboard.press('Backspace'); else await p.click('#key-erase');
    const w = wrong(words[0]); await type(w); await send(); await p.waitForSelector('.proofs li'); assert.deepEqual(await p.$$eval('.proofs span', l => l.map(x => x.className)), marks(w, words[0])); assert.equal(await p.getAttribute('#key-' + w[0], 'class'), 'key ' + (marks(w, words[0]).filter((_, i) => w[i] === w[0]).sort((a, b) => ['stamp', 'ring', 'gone'].indexOf(a) - ['stamp', 'ring', 'gone'].indexOf(b))[0]));
    await p.reload(); await p.waitForSelector('.proofs li'); assert.equal(await tries(), 1); await type(w); await send(); assert.match(await note(), /tried that word already/); for (let i = 0; i < w.length; i++) if (kind === 'desktop') await p.keyboard.press('Backspace'); else await p.click('#key-erase');
    await type(words[0]); await p.shot('dictation-typed'); await send(); await p.waitForSelector('#memo-next'); assert.match(await p.textContent('.verdict'), /second try/); assert.equal(await p.textContent('.memo mark'), notes[0].a); assert.ok(await p.isVisible('.sources summary')); await p.shot('dictation-read');
    await p.reload(); await p.waitForSelector('#memo-next'); await p.click('#memo-next'); assert.equal(await p.textContent('#memo-topic'), notes[1].t); await type(words[1]); await send(); await p.waitForSelector('#memo-next'); assert.match(await p.textContent('.verdict'), /first try/); await p.click('#memo-next'); await p.click('#memo-quit');
    const r = await p.result('dictation', C.average([90, 100, 0])); assert.deepEqual(r.d.map(x => x[0]), [2, 1, 0]); await p.shot('dictation-result'); const s = (await p.saved()).state.seen.dictation; assert.deepEqual(notes.map(n => Math.sign(s[n.i])), [1, 1, -1]);
  },
  async 'dictation: six wrong words each time'() {
    const p = await open('dictation lose'); await p.goto(base + '#dictation'); await p.waitForSelector('#memo-topic');
    for (const [i, n] of plan.dictation.entries()) { for (let k = 0; k < 6; k++) { await p.keyboard.type(wrong(n.a, k)); await p.keyboard.press('Enter'); if (k < 5) await p.waitForFunction(k => document.querySelectorAll('.proofs li').length === k, k + 1); } if (i < 2) { await p.waitForSelector('#memo-next'); assert.match(await p.textContent('.verdict'), /stayed unread/); await p.wide('six tries'); if (!i) await p.shot('dictation-unread'); await p.keyboard.press('Enter'); await p.waitForFunction(t => document.getElementById('memo-topic').textContent === t && !document.querySelector('.proofs'), plan.dictation[i + 1].t); } }
    await p.result('dictation', 0);
  },
  async 'referral: the shortest way'() {
    const p = await open('referral win'), it = plan.referral, path = [it.from]; await p.goto(base + '#referral'); await p.waitForSelector('.ways'); await p.wide('doors'); await p.shot('referral-start');
    assert.equal(await p.textContent('.aim b'), it.t);
    while (path[path.length - 1] !== it.i) {
      const { far, here, list } = ways(it, path); assert.equal(await p.textContent('#here'), net.names[here]); assert.deepEqual(await p.locator('.way b').allTextContents(), list.map(b => net.names[b])); assert.match(await p.textContent('.left-to-go'), new RegExp(`is ${far[here]} step`));
      const k = list.findIndex(b => far[b] < far[here]); if (kind === 'desktop') await p.keyboard.press(String(k + 1)); else await p.click('#way-' + (k + 1)); path.push(net.id(list[k]));
      if (path[path.length - 1] !== it.i) { await p.waitForFunction(n => document.getElementById('here').textContent === n, net.names[list[k]]); await p.waitForSelector('.spot .joint mark'); await p.shot('referral-step-' + path.length); }
      if (path.length === 2) { await p.reload(); await p.waitForSelector('.ways'); }
    }
    const r = await p.result('referral', 100); assert.deepEqual(r.d[1], path); assert.equal(path.length, it.n + 1); assert.match(await p.textContent('.recap'), /There is no shorter way/); assert.equal(await p.locator('.trail').count(), 1); assert.equal(await p.locator('.trail .joint').count(), it.n); await p.waitForSelector('.trail .joint mark'); await p.shot('referral-result'); assert.ok((await p.saved()).state.seen.referral[it.i] > 0);
  },
  async 'referral: astray, back, and home'() {
    const p = await open('referral detour'), it = plan.referral, path = [it.from]; await p.goto(base + '#referral'); await p.waitForSelector('.ways');
    const { far, here, list } = ways(it, path), off = list.findIndex(b => far[b] >= far[here]); assert.ok(off >= 0); await p.click('#way-' + (off + 1)); await p.waitForSelector('#way-back'); assert.match(await p.textContent('.left-to-go'), far[list[off]] > far[here] ? /Farther away/ : /No nearer/); await p.wide('astray'); await p.shot('referral-astray'); await p.reload(); await p.waitForSelector('#way-back'); await p.click('#way-back'); path.push(net.id(list[off]), it.from); await p.waitForFunction(n => document.getElementById('here').textContent === n, net.names[here]);
    while (path[path.length - 1] !== it.i) { const { far, here, list, back = net.at.get(path[path.length - 2]) } = ways(it, path), k = list.findIndex(b => far[b] < far[here]), to = k < 0 ? back : list[k]; await p.click(k < 0 ? '#way-back' : '#way-' + (k + 1)); path.push(net.id(to)); if (net.id(to) !== it.i) await p.waitForFunction(n => document.getElementById('here').textContent === n, net.names[to]); }
    const r = await p.result('referral', 100 - 15 * (path.length - 1 - it.n)); assert.equal(r.d[2].length, path.length - 1); assert.match(await p.textContent('.recap'), new RegExp(`Reached in ${path.length - 1} steps. The shortest way takes ${it.n}`)); assert.equal(await p.locator('.trail').count(), 2); assert.equal(await p.locator('.trail').last().locator('li').count(), it.n + 1); await p.shot('referral-detour');
  },
  async 'referral: lost'() {
    const p = await open('referral lose'), it = plan.referral, path = [it.from]; await p.goto(base + '#referral'); await p.waitForSelector('.ways');
    for (let k = 0; k < it.n + 4 && !await p.$('.score'); k++) { const { far, list } = ways(it, path), to = list.reduce((a, b) => far[b] > far[a] ? b : a); assert.ok(far[to] > 0); await p.click('#way-' + (list.indexOf(to) + 1)); path.push(net.id(to)); await p.waitForFunction(n => document.querySelector('.score') || document.getElementById('here').textContent === n, net.names[to]); }
    const r = await p.result('referral', 0); assert.equal(r.d[0], 0); assert.match(await p.textContent('.recap'), /Not reached this time/); assert.equal(await p.locator('.trail').count(), 2); await p.shot('referral-lost'); assert.ok((await p.saved()).state.seen.referral[it.i] < 0);
  },

  async 'a unit: found, played, compared and practiced'() {
    const p = await open('unit'), unit = 'cardio.valve', set = `${day}-${unit}`, { oncall } = await unitPlan(unit), here = () => p.evaluate(() => location.hash), copied = async id => { await p.click(id); return p.evaluate(() => navigator.clipboard.readText()); };
    await p.goto(base); await p.waitForSelector('#set-other'); assert.equal(await p.getAttribute('#set-exam', 'aria-current'), 'true'); await p.click('#set-other'); await p.waitForSelector('#units-cardio'); assert.equal(await p.locator('.fold').count(), ix.systems.length); assert.equal(await p.locator('.units:visible').count(), 0); await p.wide('the list of units'); await p.shot('units');
    await p.click('#units-cardio'); await p.waitForSelector('#pick-cardio'); assert.equal(await p.locator('.units:visible a').count(), ix.systems.find(s => s.key === 'cardio').units.length + 1); await p.fill('#find-unit', 'zzz'); await p.waitForFunction(() => /No unit and no topic/.test(document.querySelector('.all-units').textContent));
    /* What students call it, a topic instead of a unit, another name of a topic, and only two letters. */
    await p.fill('#find-unit', 'nephro'); assert.ok(await p.isVisible('#pick-renal')); await p.fill('#find-unit', 'Asthma'); await p.waitForSelector('.by-topic'); assert.equal(await p.locator('.fold').count(), 0); assert.match(await p.locator('.by-topic a').first().textContent(), /^Obstructive diseaseLungs and airways: Asthma$/); await p.wide('units by topic'); await p.shot('units-topic');
    await p.fill('#find-unit', 'heart attack'); assert.match(await p.locator('.by-topic a').first().textContent(), /Ischemic heart disease.*Myocardial infarction/); await p.fill('#find-unit', 'MI'); assert.match(await p.textContent('.by-topic'), /Ischemic heart disease/); await p.press('#find-unit', 'Enter'); await p.waitForSelector('.hello.unit'); assert.equal(await here(), '#unit-cardio.ischemia', 'Enter takes the first'); await p.goBack(); await p.waitForSelector('#units-cardio');
    await p.fill('#find-unit', 'VALV'); await p.waitForSelector('#pick-cardio-valve'); assert.equal(await p.locator('.fold').count(), 1); await p.shot('units-found'); await p.click('#pick-cardio-valve');
    await p.waitForSelector('.hello.unit'); assert.equal(await here(), '#unit-' + unit); assert.equal(await p.textContent('h1'), 'Valve disease'); assert.match(await p.textContent('.hello'), /Ten short puzzles on this unit alone/); assert.equal(await p.locator('.rooms a').count(), 10); assert.equal(await p.getAttribute('#set-cardio-valve', 'aria-current'), 'true'); await p.wide('a unit'); await p.shot('unit');
    await p.click('#start'); assert.equal(await here(), '#oncall-' + unit);
    for (const [i, it] of oncall.entries()) { await p.waitForSelector('.pager h2'); assert.equal(await p.textContent('.pager h2'), it.q); if (i === 4) { await p.reload(); await p.waitForSelector('.pager h2'); assert.equal(await p.textContent('.pager h2'), it.q); } await p.click('#choice-' + it.k); await p.waitForSelector('.verdict'); await p.click('#oncall-next'); }
    const r = await p.result('oncall', 100, set), { state } = await p.saved(); assert.ok(r.k); assert.deepEqual(state.days, {}, 'the whole exam is another matter'); assert.match(await p.textContent('.sign'), /Valve disease.*Heart and vessels/); await p.shot('unit-result');
    const text = await copied('#share'); assert.match(text, new RegExp(`^Medicale On Call #${C.dayNumber(day)}, Valve disease \\(Heart and vessels\\): 100 of 100`)); assert.ok(text.endsWith(`\n${base}#unit-${unit}`), text);
    /* The next game, the way back, the scores and practice all stay with the unit. */
    assert.equal(await p.getAttribute('.score ~ .row a', 'href'), '#rounds-' + unit); await p.click('#go-practice-oncall'); await p.waitForSelector('#f-u-cardio-valve'); assert.equal(await p.getAttribute('#f-u-cardio-valve', 'aria-pressed'), 'true'); await p.click('#mode-daily'); await p.waitForSelector('.pager h2'); assert.equal(await p.textContent('.pager h2'), plan.oncall[0].q);
    await p.click('#which'); await p.waitForSelector('#find-unit'); assert.equal(await here(), '#units-oncall'); await p.fill('#find-unit', 'valve'); assert.match(await p.textContent('#pick-cardio-valve'), /100 points today/); await p.click('#pick-cardio-valve'); await p.waitForSelector('.score');
    await p.goto(base + '#board-' + unit); await p.waitForSelector('.table .me'); assert.match(await p.textContent('.table .me'), /100.*1 puzzle/); await p.click('#span-all'); await p.waitForSelector('.table .me'); await p.click('#set-exam'); await p.waitForFunction(() => location.hash === '#board'); await p.click('#span-day'); await p.waitForSelector('.table .empty'); assert.match(await p.textContent('.table'), /Nobody has finished a puzzle today/);
    await p.goto(base); await p.waitForSelector('.room'); assert.equal(await p.locator('.room.done').count(), 0); await p.click('#set-cardio-valve'); await p.waitForSelector('.room.done'); assert.match(await p.textContent('.hello'), /100 points so far, with 9 puzzles to go/); await p.goto(base + '#progress'); await p.waitForSelector('.figures'); assert.match(await p.textContent('.figures'), /1days in a row.*100best day in one unit/);
  },
  async 'a unit: the other nine games, and the whole day'() {
    const p = await open('unit games'), unit = 'heme.anemia', set = `${day}-${unit}`, x = await unitPlan(unit), at = async (g, ready) => { await p.goto(`${base}#${g}-${unit}`); await p.waitForSelector(ready); }, sites = maps[x.localize[0].m].sites, order = () => p.$$eval('.step-text', l => l.map(x => x.textContent));
    await p.goto(`${base}#rounds-${unit}`); await p.waitForSelector('#rounds-start'); await p.click('#rounds-start'); for (const it of x.rounds) { await p.fill('#rounds-answer', it.a[0][1]); await p.press('#rounds-answer', 'Enter'); await p.waitForSelector('#rounds-next'); await p.click('#rounds-next'); } await p.result('rounds', C.average(x.rounds.map(it => C.TIERS[it.a[0][0] - 1].pts)), set); await p.shot('unit-rounds');
    await at('workup', '#dx'); await p.fill('#dx', x.workup[0].a); await p.press('#dx', 'Enter'); await p.result('workup', 100, set);
    await at('dictation', '#memo-topic'); for (const [i, n] of x.dictation.entries()) { await p.waitForFunction(t => document.getElementById('memo-topic').textContent === t, n.t); if (kind === 'desktop') { await p.keyboard.type(n.a.toLowerCase()); await p.keyboard.press('Enter'); } else { for (const l of n.a.toLowerCase()) await p.click('#key-' + l); await p.click('#key-send'); } if (i < x.dictation.length - 1) await p.click('#memo-next'); } await p.waitForSelector('#memo-next,.score'); if (!await p.$('.score')) await p.click('#memo-next'); await p.result('dictation', 100, set);
    await at('tetrads', '.tile'); for (const g of [0, 1, 2]) { for (const j of [0, 1, 2, 3]) await p.click('#tile-' + (g * 4 + j)); await p.click('#tet-go'); } await p.result('tetrads', 100, set);
    await at('crossmatch', '.cell'); assert.equal(await p.locator('.lists button').count(), x.crossmatch[0].words.length); await p.click('#grid-end'); await p.click('#grid-end'); await p.result('crossmatch', 0, set);
    await at('referral', '.ways'); const it = x.referral[0], path = [it.from]; while (path[path.length - 1] !== it.i) { const { far, here, list } = ways(it, path), k = list.findIndex(b => far[b] < far[here]); await p.click('#way-' + (k + 1)); path.push(net.id(list[k])); if (path[path.length - 1] !== it.i) await p.waitForFunction(n => document.getElementById('here').textContent === n, net.names[list[k]]); } await p.result('referral', 100, set);
    await at('assay', '#sample'); await p.fill('#sample', x.assay[0].n); await p.press('#sample', 'Enter'); await p.result('assay', 100, set);
    await at('localize', '#site'); await p.fill('#site', sites.find(s => s.k === x.localize[0].p).n); await p.press('#site', 'Enter'); await p.result('localize', 100, set);
    await at('cascade', '.steps li'); const { o } = x.cascade[0]; for (let i = 0; i < o.length; i++) for (let guard = 0; guard < 20; guard++) { const k = (await order()).indexOf(o[i]); if (k <= i) break; await p.locator('.steps li').nth(k).locator('button').first().click(); } await p.click('#steps-go'); await p.result('cascade', 100, set);
    await at('oncall', '.pager h2'); for (const q of x.oncall) { await p.click('#choice-' + q.k); await p.waitForSelector('.verdict'); await p.click('#oncall-next'); } await p.result('oncall', 100, set); assert.match(await p.textContent('.score'), /All ten done/);
    const { state } = await p.saved(), sum = C.dayTotal(state.units[set]); assert.equal(Object.keys(state.units[set]).length, 10); assert.deepEqual(state.days, {}); await p.click('#go-home'); await p.waitForSelector('#share-day'); assert.match(await p.textContent('.hello'), new RegExp(`All ten done: ${C.figure(sum)} of 1,000`)); assert.equal(await p.locator('.room.done').count(), 10); await p.wide('a unit that is done'); await p.shot('unit-done'); await p.click('#share-day'); const text = await p.evaluate(() => navigator.clipboard.readText()); assert.equal(text.split('\n').length, 12); assert.ok(text.startsWith(`Medicale #${C.dayNumber(day)}, ${ix.systems.find(s => s.key === 'heme').units.find(x => x[0] === 'anemia')[1]} (Blood and lymph): ${C.figure(sum)} of 1,000, `), text);
  },
  async 'a unit: one that lacks a game, and one that does not exist'() {
    const p = await open('unit shut'), name = 'Study design'; await p.goto(base + '#unit-stats.design'); await p.waitForSelector('.room.shut'); assert.equal(await p.locator('.rooms a').count(), 9); assert.match(await p.textContent('.hello'), /Nine short puzzles/); assert.match(await p.textContent('#room-assay'), /Assay.*Not in this unit/);
    await p.goto(base + '#assay-stats.design'); await p.waitForSelector('.stage .empty'); assert.match(await p.textContent('.stage'), new RegExp(`no Assay for ${name}`)); await p.shot('unit-shut'); await p.click('#go-home'); await p.waitForSelector('.room.shut');
    for (const hash of ['unit-cardio.nonsuch', 'oncall-nonsuch', 'board-heme.', 'unit-heme.anemia.x', 'unit-constructor']) { await p.goto(base + '#' + hash); await p.waitForSelector('#find-unit'); assert.equal(await p.evaluate(() => location.hash), '#units', hash); }
    for (const hash of ['constructor', 'toString', 'nonsuch-cardio.valve']) { await p.goto(base + '#' + hash); await p.waitForFunction(() => /Everyone gets the same ten today/.test((document.querySelector('.hello') || {}).textContent)); assert.equal(await p.locator('.rooms a').count(), 10, hash); await p.goto(base + '#practice'); await p.waitForSelector('.lobby-list'); }
    /* Going back does not end up in the address that does not exist. */
    await p.goto(base + '#board-heme.'); await p.waitForSelector('#find-unit');
    await p.goto(base + '#practice'); await p.waitForSelector('.lobby-list'); await p.goBack(); await p.waitForSelector('#find-unit');
  },
  async 'a unit: a puzzle that is another one since an update'() {
    const p = await open('unit update'), unit = 'renal.infect', set = `${day}-${unit}`, { oncall } = await unitPlan(unit), meddle = f => p.evaluate(`{ const s = JSON.parse(localStorage.getItem('medicale.v2')); (${f})(s); localStorage.setItem('medicale.v2', JSON.stringify(s)); }`), next = async it => { await p.waitForSelector('.pager h2'); assert.equal(await p.textContent('.pager h2'), it.q); await p.click('#choice-' + it.k); await p.waitForSelector('.verdict'); await p.click('#oncall-next'); };
    await p.goto(`${base}#oncall-${unit}`); await next(oncall[0]); await next(oncall[1]); await p.waitForSelector('.pager h2'); await meddle(`s => { s.prog['${set}:oncall'].k = 'another'; }`); await p.reload(); for (const it of oncall) await next(it); await p.result('oncall', 100, set);
    await meddle(`s => { s.state.units['${set}'].oncall.k = 'another'; }`); await p.reload(); await p.waitForSelector('.score'); assert.match(await p.textContent('.stage'), /updated since you played this/); assert.equal(await p.locator('.recap').count(), 0); assert.equal(await p.textContent('.figure b'), '100');
  },
  async 'a unit: last played before this week'() {
    const p = await open('unit before'), unit = 'renal.infect', old = `${C.addDays(day, -14)}-${unit}`, other = `${day}-heme.anemia`; await p.goto(base); await p.waitForSelector('.rooms a');
    await p.evaluate(sets => { const s = JSON.parse(localStorage.getItem('medicale.v2')); for (const [set, games] of sets) s.state.units[set] = games; localStorage.setItem('medicale.v2', JSON.stringify(s)); }, [[old, { oncall: { s: 70, at: 1 }, workup: { s: 55, at: 2 } }], [other, { oncall: { s: 90, at: 3 } }]]);
    await p.reload(); await p.goto(base + '#board-' + unit); for (const span of ['day', 'week']) { await p.click('#span-' + span); await p.waitForSelector('.table .empty'); assert.equal(await p.locator('.table .me').count(), 0, span); }
    await p.click('#span-all'); await p.waitForSelector('.table .me'); assert.match(await p.textContent('.table .me'), /125.*2 puzzles/); await p.goto(base + '#board-heme.anemia'); await p.waitForFunction(() => /90/.test((document.querySelector('.table .me') || {}).textContent)); await p.click('#span-day'); await p.waitForSelector('.table .me');
  },
  async 'practice: choices, counts, endless questions'() {
    const p = await open('practice'); await p.goto(base + '#practice'); await p.waitForSelector('#practice-oncall'); assert.equal(await p.locator('.lobby-list li').count(), 10); await p.wide('practice'); await p.shot('practice'); await p.click('#practice-oncall'); await p.waitForSelector('#f-deck-pa');
    const fits = await p.textContent('.fits'); await p.click('#f-deck-pa'); await p.click('#units-heme'); await p.click('#f-u-heme-anemia'); await p.click('#f-y-H'); assert.notEqual(await p.textContent('.fits'), fits); assert.equal(await p.getAttribute('#f-u-heme', 'aria-pressed'), 'mixed'); await p.wide('choices'); await p.shot('practice-choices');
    const n = +(await p.textContent('.fits')).replace(/\D/g, ''), want = f => ix.count[f].filter(r => r[0].some(u => ix.unit[u] === 'heme.anemia') && r[2] === 'H' && r[1] >> ix.subjects.indexOf('path') & 1); assert.equal(n, want('calls').reduce((a, r) => a + r[3], 0) + want('cards').reduce((a, r) => a + r[4], 0), 'the count is the real one');
    await p.reload(); await p.waitForSelector('#f-deck-pa'); assert.equal(await p.getAttribute('#f-u-heme-anemia', 'aria-pressed'), 'true', 'choices are kept'); await p.click('#start-practice');
    const met = new Set(); for (let i = 0; i < 23; i++) { await p.waitForSelector('.choice:not([disabled])'); const q = await p.textContent('.pager h2') + await p.locator('.choices').textContent(); assert.ok(!met.has(q), 'no question twice'); met.add(q); await p.click('#choice-0'); if (!await p.$('.verdict')) await p.click('#choice-1'); await p.waitForSelector('.verdict'); if (i === 1) await p.shot('practice-oncall'); await p.click('#oncall-next'); }
    assert.match(await p.textContent('.tally'), /^23 answered/); await p.click('#end'); await p.waitForSelector('#resume'); await p.shot('practice-over'); const s = await p.saved(); assert.deepEqual(s.state.days, {}, 'practice does not touch the daily'); assert.ok(Object.keys(s.state.topic).length + Object.keys(s.state.seen.calls || {}).length >= 15);
    await p.click('#mode-practice'); await p.waitForSelector('#f-miss'); await p.click('#f-miss'); assert.match(await p.textContent('.fits'), /you missed/); await p.click('#start-practice'); await p.waitForSelector('.choice');
    /* The choices of one game leave the others alone. */
    await p.goto(base + '#practice-workup'); await p.waitForSelector('#f-deck-pa'); assert.equal(await p.getAttribute('#f-deck-pa', 'aria-pressed'), 'false');
  },
  async 'practice: every other game'() {
    const p = await open('practice all'), start = async g => { await p.goto(base + '#practice-' + g); await p.waitForSelector('#start-practice'); await p.click('#start-practice'); };
    for (const [g, sel, quit] of [['workup', '#dx', async () => { for (let i = 0; i < 5; i++) await p.click('#dx-skip'); }], ['assay', '#sample', () => p.click('#sample-quit')], ['localize', '#site', () => p.click('#site-quit')], ['cascade', '.steps li', async () => { for (let i = 0; i < 4 && !await p.$('.score'); i++) await p.click('#steps-go'); }], ['crossmatch', '.cell', async () => { await p.click('#grid-end'); await p.click('#grid-end'); }],
      ['dictation', '#memo-topic', () => p.click('#memo-quit')], ['referral', '.ways', async () => { for (let i = 0; i < 9 && !await p.$('.score'); i++) { const n = await p.textContent('#here'); await p.click('#way-1'); await p.waitForFunction(n => document.querySelector('.score') || document.getElementById('here').textContent !== n, n); } }]]) {
      await start(g); for (let i = 0; i < 3; i++) { await p.waitForSelector(sel); await quit(); await p.waitForSelector('#another'); await p.wide(g); if (i < 2) await p.click('#another'); } await p.shot('practice-' + g);
    }
    await start('tetrads'); await p.waitForSelector('.tile'); await start('rounds'); await p.click('#rounds-start'); for (let i = 0; i < 6; i++) { await p.click('#rounds-pass'); await p.click('#rounds-next'); } assert.match(await p.textContent('.tally'), /^6 answered, 0% right/); await p.shot('practice-rounds');
    await p.click('#mode-practice'); await p.waitForSelector('#clock'); await p.click('#clock'); await p.click('#start-practice'); await p.click('#rounds-start'); assert.equal(await p.locator('.meter').count(), 0, 'the clock can be switched off');
  },
  async 'the sky reaches both edges of the window'() {
    if (kind !== 'desktop') return;
    const p = await open('sky'); await p.goto(base); await p.waitForSelector('.room');
    for (const w of [320, 390, 559, 560, 640, 641, 700, 719, 720, 960, 961, 1040, 1280, 1500, 1920, 2560]) {
      await p.setViewportSize({ width: w, height: 800 }); const gap = await p.evaluate(() => { const b = [...document.querySelectorAll('.outside>.sky')].map(e => e.getBoundingClientRect()).find(b => b.width); return Math.max(b.left, document.documentElement.clientWidth - b.right); });
      assert.ok(gap <= 0, `${gap}px of the sky are missing at a width of ${w}`);
    }
  },
  async 'the hospital, a full day, scores, career and doctor'() {
    const p = await open('home', { dark: true }); await p.goto(base); await p.waitForSelector('.room'); assert.equal(await p.locator('.rooms li').count(), 10); await p.shot('home-dark');
    await p.evaluate(({ day, prev, keys }) => { const s = JSON.parse(localStorage.getItem('medicale.v2')) || { state: { v: 2, days: {}, seen: {}, topic: {}, stat: {}, prefs: {} }, prog: {}, device: 'x' }; keys.forEach((k, i) => { (s.state.days[day] ||= {})[k] = { s: 30 + i * 10, at: 1, d: null }; (s.state.days[prev] ||= {})[k] = { s: 50, at: 1 }; }); s.state.stat = { x: { pts: 5200, n: 20, sys: { cardio: [6, 9], neuro: [2, 8] }, d: { path: [5, 8] } } }; localStorage.setItem('medicale.v2', JSON.stringify(s)); }, { day, prev: C.addDays(day, -1), keys: C.GAMES.map(g => g.key).slice(1) });
    await p.reload(); await p.waitForSelector('.streak'); assert.match(await p.textContent('.hello'), /1 puzzle to go/); assert.match(await p.textContent('.streak'), /2 days/); assert.match(await p.textContent('#start'), /On Call/); await p.wide('home'); await p.shot('home-played');
    await p.goto(base + '#board'); await p.waitForSelector('.table .me'); await p.wide('scores'); await p.shot('board'); await p.click('#span-week'); assert.match(await p.textContent('.table .me'), new RegExp(`${C.weekOf(day) === C.weekOf(C.addDays(day, -1)) ? 18 : 9} puzzles`));
    await p.goto(base + '#progress'); await p.waitForSelector('.bars li'); assert.equal(await p.locator('.career li').count(), 11); assert.match(await p.textContent('.career .now'), new RegExp(C.RANKS[C.career(5200).rank].name)); await p.wide('career'); await p.shot('career'); await p.click('#weak'); await p.waitForSelector('#f-u-neuro'); assert.equal(await p.getAttribute('#f-u-neuro', 'aria-pressed'), 'true');
    await p.goto(base + '#account'); await p.waitForSelector('#look-skin-3'); await p.click('#look-skin-3'); await p.click('#look-glasses'); assert.match(await p.textContent('#status'), /this browser/); await p.wide('doctor'); await p.shot('doctor'); const [, look] = (await p.saved()).state.prefs.look; assert.equal(look.skin, 3); assert.equal(look.glasses, false);
    await p.goto(base + '#sources'); await p.waitForSelector('.licences li'); await p.wide('sources'); await p.shot('sources');
  },
};
let failed = 0;
const share = /^(\d)\/(\d)$/.exec(only || ''), todo = Object.entries(tests).filter(([n], i) => share ? i % share[2] === share[1] - 1 : !only || n.includes(only)), run = async () => { for (let t; (t = todo.shift());) { const [name, f] = t; try { await f(); console.log('ok  ', name); } catch (e) { failed++; console.log('FAIL', name, '\n     ', (e.stack || e.message).split('\n').filter(l => !/node_modules|node:internal/.test(l)).slice(0, 9).join('\n      ')); } } };
const total = todo.length;
await Promise.all([run(), run()]);
if (problems.length) { failed++; console.log('Problems on the page:\n  ' + [...new Set(problems)].join('\n  ')); }
await browser.close(); server.kill();
console.log(failed ? `${failed} failed` : `all ${total} passed on ${kind}`);
process.exit(failed ? 1 : 0);
