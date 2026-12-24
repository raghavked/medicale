/* Medicale: accounts kept by the site's own server (accounts.mjs) in its database.
   store.js decides what is kept and when. This file carries it there and back, and brings the leaderboard and the answer counts. */
const ServerHome = (() => {
'use strict';

const fail = code => Object.assign(new Error(code), { code });
async function call(what, body) {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 20000);
  try {
    const r = await fetch('api/' + what, { signal: stop.signal, cache: 'no-store', ...(body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) });
    const x = await r.json().catch(() => ({}));
    if (!r.ok) throw fail(x.error || 'unavailable');
    return x;
  } catch (e) { throw typeof e.code === 'string' ? e : fail('unavailable'); } finally { clearTimeout(timer); }
}

/* page: {signedIn(home), signedOut(), lost(), receive(copy or null), tell(what), flush()} */
function open(page) {
  let mine = null, base = null, rev = 0, left = 0;   /* base: what the account is known to hold, as of rev */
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
      vote: picks => call('vote', { picks }),
      report: (item, text) => call('report', { item, text }),
    };
    rev = x.rev; base = usable(x.record);
    page.signedIn(home);
  }
  /* The server does not know this browser any more: the password was changed on another device, or half a year has gone by. */
  function check(e) { if (e.code === 'signed-out' && mine) { mine = null; page.lost(); } }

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
    if (document.hidden) { left = Date.now(); return; }
    if (!mine || Date.now() - left < 60000) return;
    const home = mine, before = rev;
    try {
      const x = await call('me?rev=' + before);
      if (mine !== home) return;
      if (!x.id) check(fail('signed-out'));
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
    async signOut() { await page.flush(); await call('leave', {}); mine = base = null; page.signedOut(); },
    async remove(password) { await safe(call('remove', { password })); mine = base = null; page.signedOut(); },
  } };
}
return { open };
})();
