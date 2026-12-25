/* Medicale: accounts kept by the site's own server (accounts.mjs) in its database.
   store.js decides what is kept and when. This file carries it there and back, and brings the leaderboard and the answer counts. */
const ServerHome = (() => {
'use strict';

let shown = '';   /* the player this page shows. It goes along with every change, so that an old tab never writes into the account of whoever signed in after them */
const fail = code => Object.assign(new Error(code), { code });
async function call(what, body, seat, wait = 20000) {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), wait);
  try {
    const r = await fetch('api/' + what, { signal: stop.signal, cache: 'no-store', headers: { ...(seat && { 'X-Seat': seat }), ...(body && { 'Content-Type': 'application/json', ...(shown && { 'X-Player': shown }) }) }, ...(body && { method: 'POST', body: JSON.stringify(body) }) });
    const x = await r.json().catch(() => ({}));
    if (!r.ok) throw fail(x.error || 'unavailable');
    return x;
  } catch (e) { throw typeof e.code === 'string' ? e : fail('unavailable'); } finally { clearTimeout(timer); }
}

/* page: {signedIn(home), signedOut(), lost(), receive(copy or null), tell(what), flush(), saved()} */
function open(page) {
  let mine = null, base = null, rev = 0, away = 0;   /* base: what the account is known to hold, as of rev */
  const usable = r => r && r.v ? r : null;
  function enter(x) {
    const home = mine = {
      kind: 'server', may: true, user: { id: x.id, name: x.name },
      start() { page.receive(base); },
      /* Only what is new goes out. Whatever other devices added meanwhile comes back. */
      async save(state) {
        const now = JSON.parse(JSON.stringify(state)), news = Core.newsIn(now, base);
        if (!news) return null;
        try {
          const r = await call('save', { rev, record: news });
          if (mine === home) { rev = r.rev; base = usable(r.record) || now; }
          return usable(r.record);
        } catch (e) { check(e); throw e; }
      },
      vote: (picks, unit) => call('vote', { picks, unit }),
      report: (item, text) => call('report', { item, text }),
    };
    rev = x.rev; base = usable(x.record); shown = x.id;
    page.signedIn(home);
  }
  function left() { mine = base = null; shown = ''; }
  /* The server does not know this browser any more: the password was changed on another device, or half a year has gone by. */
  function check(e) {
    if (e.code === 'other-player') location.reload();
    if (e.code === 'signed-out' && mine) { left(); page.lost(); }
  }

  /* Who is signed in here? Asks until there is an answer. */
  const ready = (async () => {
    for (let pause = 2000; ; pause = Math.min(pause * 2, 60000)) {
      try { const x = await call('me'); if (x.id && !mine) enter(x); return; }
      catch { page.tell('offline'); await new Promise(ok => { setTimeout(ok, pause); addEventListener('online', ok, { once: true }); }); }
      if (mine) return;
    }
  })();
  /* Back after a while: another device may have played meanwhile. */
  document.addEventListener('visibilitychange', async () => {
    if (document.hidden) { away = Date.now(); return; }
    if (!mine || Date.now() - away < 60000) return;
    const home = mine, before = rev;
    try {
      const x = await call('me?rev=' + before);
      if (mine !== home) return;
      if (x.id !== home.user.id) check(fail(x.id ? 'other-player' : 'signed-out'));
      else if (rev === before) { if (x.name !== home.user.name) { home.user.name = x.name; page.tell('user'); } if (x.record) { rev = x.rev; base = usable(x.record); page.receive(base); } }
    } catch { /* the next save tells */ }
  });

  const safe = async p => { try { return await p; } catch (e) { check(e); throw e; } };
  return { ready, auth: {
    counts: async prompts => (await call('counts?of=' + prompts.join())).counts,
    board: async period => (await call('board?period=' + period)).rows,
    async join(name, password) { const x = await call('join', { name, password }); enter(x); return x.code; },
    async enter(name, password) { enter(await call('enter', { name, password })); },
    async recover(name, code, password) { const x = await call('recover', { name, code, password }); enter(x); return x.code; },
    async rename(name) { const x = await safe(call('rename', { name })); if (mine) { mine.user.name = x.name; page.tell('name'); } },
    password: (password, next) => safe(call('password', { password, next })),
    code: async password => (await safe(call('code', { password }))).code,
    /* Signing out clears this browser, so it has to wait until everything is saved. */
    async signOut() { await page.flush(); if (!mine) return; if (!page.saved()) throw fail('unsaved'); await safe(call('leave', {})); left(); page.signedOut(); },
    async remove(password) { await safe(call('remove', { password })); left(); page.signedOut(); },
  } };
}
/* Group rounds (group.js) need no account, only the key of a seat. */
return { open, room: (what, body, seat) => call(what, body, seat, body ? 20000 : 8000) };
})();
