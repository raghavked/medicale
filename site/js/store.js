/* Medicale: where a player's record lives.

   The page always works from a copy in this browser. If there is an account, that copy is merged with the account's
   copy and kept in step with it. Three homes, one interface:
     local     this browser only
     server    the site's own server and database, signed in with a name and a password (home-server.js)
     claude    a Claude artifact's own database, signed in as the Claude viewer */
const Store = (() => {
'use strict';

const KEY = 'medicale.v2';
const S = {
  state: Core.emptyState(), prog: {}, device: '', owner: null, kind: 'local', user: null, canSave: false,
  status: 'local',          // local | connecting | synced | saving | offline | viewonly | lost
};
const heard = new Set();
const tell = what => heard.forEach(f => f(what));
let remote = null, auth = null;

/* ---------- this browser ---------- */

function read() { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; } }
function write() { try { localStorage.setItem(KEY, JSON.stringify(snapshot())); } catch { /* private window or full: the open page still works */ } }
const snapshot = () => ({ state: S.state, prog: S.prog, device: S.device, owner: S.owner });
const usable = copy => copy && copy.v === 2 ? copy : null;
function adopt(copy) {
  if (!copy || !usable(copy.state)) return;
  S.state = Core.merge(copy.state, S.state);
  S.prog = { ...copy.prog, ...S.prog };
  S.device = S.device || copy.device;
  S.owner = S.owner || copy.owner || null;
}

/* ---------- saving to the account, one write at a time ---------- */

let going = null, dirty = false, retry = 0, soon = 0;
function push() {
  clearTimeout(soon); soon = 0;
  if (!remote || !S.canSave) return null;
  dirty = true;
  return going = going || carry().finally(() => { going = null; });
}
async function carry() {
  const home = remote;
  setStatus('saving');
  try {
    while (dirty && remote === home) {
      dirty = false;
      const theirs = usable(await home.save(S.state, card()));
      if (theirs && remote === home) receive(theirs);
    }
    if (remote === home) setStatus('synced');
  } catch (e) {
    console.warn('Medicale: could not save to the account', e && (e.code || e.message));
    if (remote === home) { setStatus(e && e.viewonly ? 'viewonly' : 'offline'); if (!(e && e.viewonly)) later(); }
  }
}
function later() { clearTimeout(retry); retry = setTimeout(push, 20000 + Math.random() * 10000); }
function setStatus(s) { if (S.status !== s) { S.status = s; if (s === 'viewonly') S.canSave = false; tell('status'); } }

/* The account's copy arrived, or changed on another device. */
function receive(copy) {
  const theirs = Core.merge(usable(copy), null), merged = Core.merge(theirs, S.state), text = JSON.stringify(merged);
  const news = text !== JSON.stringify(S.state), behind = text !== JSON.stringify(theirs);
  S.state = merged;
  write();
  if (news) tell('state');
  if (S.canSave) { if (behind) push(); else setStatus('synced'); }
}

/* ---------- what the rest of the page calls ---------- */

/* A daily puzzle is finished, of the whole exam or of a unit (set: Core.setName). The first result counts. k: which puzzle it was, if that could change. */
function finish(set, game, score, detail, marks, k) {
  const book = Core.bookOf(S.state, set), slot = book[set] || (book[set] = {});
  if (slot[game]) return slot[game];
  slot[game] = { s: score, at: Date.now(), d: detail, ...(k && { k }) };
  Core.addMarks(S.state, S.device, marks, Date.now(), score);
  delete S.prog[`${set}:${game}`];
  trim(set.slice(0, 10));
  write(); tell('state'); push();
  return slot[game];
}
/* Something was answered in practice. Saved here at once, sent to the account a little later, so endless play stays cheap. */
function practiced(marks, points) {
  Core.addMarks(S.state, S.device, marks, Date.now(), points);
  write(); tell('practice');
  clearTimeout(soon); soon = setTimeout(push, 15000);
}
function trim(today) {
  Core.trim(S.state, today);
  for (const k of Object.keys(S.prog)) if (k.slice(0, 10) < Core.addDays(today, -1)) delete S.prog[k];
}
const results = set => Core.bookOf(S.state, set)[set] || {};
const progress = (set, game) => S.prog[`${set}:${game}`] || null;
function setProgress(set, game, data) { S.prog[`${set}:${game}`] = data; write(); }
const pref = key => Core.pref(S.state, key);
function setPref(key, value) { S.state.prefs = { ...S.state.prefs, [key]: [Date.now(), value] }; write(); tell('prefs'); clearTimeout(soon); soon = setTimeout(push, 3000); }

const career = () => Core.career(Core.totals(S.state).pts);
/* What strangers may see of a player: a name, a rank, a face and the totals of the day, the week and all time, for the whole exam and for each unit played this week. */
function card(today = Core.dayKey()) {
  const monday = Core.weekOf(today), week = [S.state.days, S.state.units].flatMap(Object.keys).filter(set => set >= monday && set.slice(0, 10) <= Core.addDays(monday, 6));
  const boards = Object.fromEntries(Core.scores(S.state, week, Core.addDays(monday, 6)).map(([period, s, g]) => [period, { s, g }]));
  return { name: (S.user && S.user.name) || 'Player', rank: career().rank, look: pref('look') || {}, boards };
}
/* span: day | week | all. unit: whose puzzles, if not those of the whole exam. Rows come best first: {id, me, name, rank, look, total, games, place}. */
async function board(span, unit) {
  const today = Core.dayKey(), period = Core.setName(span === 'day' ? 'd-' + today : span === 'week' ? 'w-' + Core.weekOf(today) : 'all', unit);
  const ask = (remote && remote.board) || (auth && auth.board);
  if (ask) return ask(period);
  const c = card(today), mine = c.boards[period];
  return mine ? [{ id: '', me: true, name: 'You', rank: c.rank, look: c.look, total: mine.s, games: mine.g, place: 1 }] : [];
}
/* How often players gave each answer: {prompt: {n, by: {answer code: count}}} */
async function counts(prompts) {
  const ask = (remote && remote.counts) || (auth && auth.counts);
  if (!ask) return {};
  try { return await ask(prompts); } catch (e) { console.warn('Medicale: no answer counts', e && (e.code || e.message)); return {}; }
}
/* unit: whose Grand Rounds it was, if not that of the whole exam. */
function vote(picks, unit) { if (remote && remote.vote && S.canSave && Object.keys(picks).length) remote.vote(picks, unit).catch(e => console.warn('Medicale: answers not counted', e && (e.code || e.message))); }
async function report(item, text) {
  if (!remote || !remote.report || !S.canSave) return false;
  try { await remote.report(item, text.slice(0, 200)); return true; } catch { return false; }
}

/* ---------- a Claude artifact ---------- */

async function claudeHome() {
  if (!window.claude || !window.claude.use) return null;
  setStatus('connecting');
  const [db, user] = await Promise.all([window.claude.use('db'), window.claude.use('user')]);
  const uid = user && await user.id();
  if (!db || !uid) return null;
  const me = await user.me(), may = await user.can('data.write');
  const mine = db.doc(`data/users/${uid}/state`), row = db.doc(`players/${uid}`), players = new Map();
  const refused = e => { if (e && e.code === 'invalid_argument') e = Object.assign(new Error('view only'), { viewonly: true }); throw e; };
  let last = '', votes = {};
  const home = {
    kind: 'claude', user: { id: uid, name: (me && me.name) || 'You' }, may: may !== false,
    start() {
      mine.onSnapshot(snap => {
        if (snap.metadata.fromCache || snap.metadata.hasPendingWrites) return;
        S.canSave = home.may;
        if (!home.may) setStatus('viewonly');
        receive(snap.exists ? JSON.parse(snap.data().json) : null);
      }, () => setStatus('offline'));
      db.collection('players').limit(1000).onSnapshot(snap => {
        players.clear();
        for (const d of snap.docs) players.set(d.id, d.data());
        votes = { ...((players.get(uid) || {}).z || {}), ...votes };
        tell('players');
      }, () => {});
    },
    /* The whole record is private to this person. The row holds what a leaderboard needs. */
    async save(state, c) {
      await mine.set({ json: JSON.stringify(state) }).catch(refused);
      const next = JSON.stringify([c, votes]);
      if (next !== last) { await row.set({ k: c.rank, l: c.look, b: c.boards, z: votes }).catch(refused); last = next; }
      return null;
    },
    async board(period) {
      const rows = [];
      for (const [id, p] of players) if (id !== uid && p.b && p.b[period]) rows.push({ id, me: false, name: '', rank: p.k || 0, look: p.l || {}, total: p.b[period].s, games: p.b[period].g });
      const c = card(), own = c.boards[period];
      if (own) rows.push({ id: uid, me: true, name: home.user.name, rank: c.rank, look: c.look, total: own.s, games: own.g });
      rows.sort((a, b) => b.total - a.total);
      rows.forEach(r => { r.place = rows.findIndex(x => x.total === r.total) + 1; });
      const top = rows.filter(r => r.place <= 50 || r.me), names = await user.profiles(top.filter(r => !r.me).map(r => r.id));
      for (const r of top) if (!r.me) r.name = (names[r.id] && names[r.id].name) || 'Someone';
      return top;
    },
    async counts(prompts) {
      const out = {};
      for (const p of players.values()) for (const id of prompts) if (p.z && p.z[id]) { const c = out[id] || (out[id] = { n: 0, by: {} }); c.n++; c.by[p.z[id]] = (c.by[p.z[id]] || 0) + 1; }
      return out;
    },
    async vote(picks) { votes = { ...picks, ...votes }; },
    async report(item, text) {
      const ref = db.doc(`flags/${uid}`), had = await ref.get(), items = had.exists ? had.data().items.slice(-199) : [];
      await ref.set({ items: [...items, { item, text }] });
    },
  };
  return home;
}

/* ---------- signing in and out ---------- */

const newDevice = () => Math.random().toString(36).slice(2, 10);
/* With a new device name, because a tally that starts from nothing must not pass for the old one. */
function startOver() { S.state = Core.emptyState(); S.prog = {}; S.device = newDevice(); }
/* One browser, several people: a record that belongs to someone else is never mixed into this account. */
function signedIn(home) {
  if (S.owner && S.owner !== home.user.id) startOver();
  S.owner = home.user.id;
  remote = home; S.kind = home.kind; S.user = home.user; S.canSave = false;
  setStatus('connecting');
  write(); tell('user');
  home.start();
  /* If the server is slow to answer, say so; when it does answer, saving carries on. */
  setTimeout(() => { if (remote === home && S.status === 'connecting') setStatus('offline'); }, 10000);
}
function signedOut() {
  if (!S.user) return;
  remote = null; S.user = null; S.owner = null; S.canSave = false;
  startOver();
  clearTimeout(retry); clearTimeout(soon);
  write(); setStatus('local'); tell('user');
}

/* The server does not know this browser any more. The record stays here: signing in again as the same player brings the two together. */
function lost() {
  remote = null; S.user = null; S.canSave = false;
  clearTimeout(retry); clearTimeout(soon);
  write(); setStatus('lost'); tell('user');
}

async function init(hot) {
  adopt(read());
  if (hot && hot.device) adopt(hot);
  S.device = S.device || newDevice();
  write();
  if (window.claude && window.claude.hot) window.claude.hot.snapshot(snapshot);
  try {
    if (window.MEDICALE && window.MEDICALE.accounts) {
      if (S.owner) setStatus('connecting');
      const own = ServerHome.open({ signedIn, signedOut, lost, flush: push, saved: () => S.status === 'synced', tell: what => { if (what !== 'offline') tell(what); else if (S.owner) setStatus('offline'); }, receive: copy => { S.canSave = true; receive(copy); } });
      auth = own.auth; tell('user');
      own.ready.then(() => { if (!S.user && S.owner) { setStatus('lost'); tell('user'); } });
    } else {
      const own = await claudeHome();
      if (own) signedIn(own); else if (S.status === 'connecting') setStatus('local');
    }
  } catch (e) { console.warn('Medicale: running without an account', e && (e.code || e.message)); setStatus('local'); }
}
/* Another tab of this browser may have written its copy meanwhile. The same player's is taken in. Somebody else's means that this page is out of date. */
function catchUp() {
  const copy = read(), was = JSON.stringify(S.state);
  if (!copy) return;
  if ((copy.owner || null) !== S.owner) return location.reload();
  adopt(copy);
  if (JSON.stringify(S.state) !== was) tell('state');
}
addEventListener('storage', e => { if (e.key === KEY) catchUp(); });
addEventListener('pageshow', e => { if (e.persisted) catchUp(); });
addEventListener('online', () => { if (S.status === 'offline') push(); });
/* Leaving with practice not yet sent: send it now. */
document.addEventListener('visibilitychange', () => { if (!document.hidden) catchUp(); else if (soon) { clearTimeout(soon); soon = 0; push(); } });

Object.defineProperty(S, 'auth', { get: () => auth });   // null where the site has no accounts
return Object.assign(S, {
  init, finish, practiced, results, progress, setProgress, pref, setPref, career, card, board, counts, vote, report,
  on: f => { heard.add(f); return () => heard.delete(f); },
});
})();
