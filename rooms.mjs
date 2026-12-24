/* Group rounds: a private room in which 2 to 12 players share one Grand Rounds question and one pager. accounts.mjs puts what is
   exported here among its own requests, so everything below is reached under /api/ too.

     GET  room?code=&v=     the room as this player may see it, or only its number if nothing has changed since v
     POST open, sit         make a room, take a seat in one. Both answer with the seat and its key
     POST start, say, stand the host starts a match, whoever holds the pager answers, anybody leaves

   Whoever holds the pager names something that fits and that nobody has said yet, and with that hands it on. Nobody knows when it
   will ring. It costs its holder a cup of coffee, and the last one awake wins. Three answers that almost nobody thinks of brew a new cup.

   A room lives in the database, because the site may run on several machines at once, or on none for a while. Nothing here waits for
   the pager: every player's page asks about once a second, and the first request after the time is up makes it ring. */
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
const Core = createRequire(import.meta.url)('./site/js/core.js');

/* Three cups each in a small group, two in a large one: a match takes about ten minutes, and a full table twenty. */
const SEATS = 12, BEANS = 3, cupsFor = n => n < 6 ? 3 : 2;
/* All in milliseconds. The pager rings 20 to 45 seconds after a question has come up, and whoever is handed it late still gets 10 to 16.
   Every question of a match takes 4% off that, down to 60%. READY and LOOK: the pause before the first question and before every other.
   Whoever has not been heard of for the time of AWAY is passed over, and after GONE is out. */
const RING = [20000, 45000], LEAST = [10000, 16000], READY = 6000, LOOK = 12000, AWAY = 12000, GONE = 60000;
const MANY = 20, SIGNS = 'BCDFGHJKMNPQRSTVWXZ';   /* questions with that many answers come first. Codes have no vowels, so none of them is a word */
const sha = s => createHash('sha256').update(s).digest('base64url');
const pick = list => list[randomInt(list.length)];

/* ---------- the questions ---------- */

/* They are read when somebody first asks about a room, one file after the other, so that nobody else has to wait for it. */
let bank = null;
async function questions() {
  const at = new URL('./site/bank/', import.meta.url), read = async name => JSON.parse(await readFile(new URL(name, at), 'utf8')), all = new Map();
  for (const name of (await readdir(at)).filter(n => /^rounds-\w+\.json$/.test(n))) for (const x of await read(name)) all.set(x.i, x);
  return { all, lexicon: Core.lexiconFrom(await read('words.json')), judges: new Map() };
}
/* The daily Grand Rounds of this week and the next stay out of the rooms. */
let soon = { day: '', ids: new Set() };
async function daily() {
  const day = new Date().toISOString().slice(0, 10), ids = new Set();
  if (soon.day === day) return soon.ids;
  for (const week of new Set([-1, 0, 7].map(n => Core.weekOf(Core.addDays(day, n))))) {
    try { for (const x of Object.values(JSON.parse(await readFile(new URL(`./site/daily/${week}.json`, import.meta.url), 'utf8')))) for (const it of x.rounds) ids.add(it.i); } catch { /* past the end of the calendar */ }
  }
  soon = { day, ids };
  return ids;
}
async function load() { bank = bank || questions().catch(e => { bank = null; throw e; }); return { ...await bank, soon: await daily() }; }
/* What the text means among the answers of a question. The last sixty questions stay at hand. */
function judge({ judges, lexicon }, it, text) {
  if (!judges.has(it.i)) { if (judges.size > 60) judges.delete(judges.keys().next().value); judges.set(it.i, Core.matcher(it.a.map(a => [a[1], ...a[2]]), lexicon)); }
  return judges.get(it.i)(text);
}
/* The choice of deck, system and so on that the host made, or as much of it as makes sense. */
const filterOf = raw => Object.fromEntries(['deck', 'u', 'd', 'y'].map(k => [k, (Array.isArray((raw || {})[k]) ? raw[k] : []).filter(x => typeof x === 'string' && /^[a-zA-Z.]{1,24}$/.test(x)).filter(x => k !== 'deck' || Object.hasOwn(Core.DECKS, x)).slice(0, 120)]));

/* ---------- a match. All of this only changes the room `s` that it is given ---------- */

const awake = s => s.seats.filter(p => p.cups > 0);
/* The next one awake after `from`, going round the table. Whoever is away is passed over as long as anybody is there. */
function after(s, from, here) {
  const at = s.seats.findIndex(p => p.id === from), round = [...s.seats.slice(at + 1), ...s.seats.slice(0, at + 1)].filter(p => p.cups > 0);
  return (round.find(p => here(p.id)) || round[0] || { id: '' }).id;
}
const fuse = (s, span) => Math.round(randomInt(...span) * Math.max(0.6, 1 - 0.04 * (s.round - 1)));
/* Handed on: whoever holds the pager now has at least this long. */
const relight = (s, now) => { s.ring = Math.max(s.ring, now + fuse(s, LEAST)); };
/* Three beans make a cup, at once or as soon as there is room for one. */
function brew(p, s) { if (p.beans >= BEANS && p.cups < s.cups) { p.cups++; p.beans = 0; } }
function drowse(p, s) { p.cups = 0; p.out = s.round; }
const rest = (it, used) => it.a.map((a, i) => i).filter(i => !used.some(u => u[0] === i));
function begin(s, now) {
  s.cups = cupsFor(s.seats.length);
  for (const p of s.seats) Object.assign(p, { plays: true, cups: s.cups, beans: 0, pts: 0, said: 0, out: 0 });
  Object.assign(s, { phase: 'pause', next: now + READY, q: '', used: [], last: { what: 'start' }, winner: '', round: 0, match: (s.match || 0) + 1, turn: pick(awake(s)).id });
}
/* A question nobody in this room has had. When all that fit have been had, they start over. */
function ask(s, { all, soon }, now) {
  const fit = [...all.values()].filter(x => Core.passes(x, s.filter)), some = fit.length ? fit : [...all.values()];
  let had = new Set(s.asked);
  if (some.every(x => had.has(x.i))) had = new Set(s.asked = s.asked.slice(-1));
  const fresh = some.filter(x => !had.has(x.i)), later = fresh.filter(x => !soon.has(x.i)), it = pick([later.filter(x => x.a.length >= MANY), later, fresh, some].find(l => l.length));
  s.asked = [...s.asked, it.i].slice(-600);
  Object.assign(s, { phase: 'play', q: it.i, used: [], round: s.round + 1 });
  s.ring = now + fuse(s, RING);
}
/* The question is over. Everybody reads what else would have been right: the best known answers that nobody gave, and the rarest. */
function close(s, it, what, who, now, here, saved) {
  const more = rest(it, s.used);
  s.last = { what, who, saved, q: it.i, used: s.used, more: more.length > 9 ? [...more.slice(0, 6), ...more.slice(-3)] : more, n: more.length };
  s.turn = after(s, who, here);
  const up = awake(s);
  if (up.length > 1) Object.assign(s, { phase: 'pause', next: now + LOOK });
  else Object.assign(s, { phase: 'over', winner: up.length ? up[0].id : '' });
}
/* What time alone brings about. Returns whether it changed anything. here(id), gone(id): is this player's page open, has it been shut for long? */
function pass(s, known, now, here, gone) {
  if (s.phase !== 'play' && s.phase !== 'pause') return false;
  const left = awake(s).filter(p => gone(p.id));
  if (left.length) {
    for (const p of left) drowse(p, s);
    if (awake(s).length < 2) Object.assign(s, { phase: 'over', winner: (awake(s)[0] || { id: '' }).id, last: { what: 'left' } });
    else if (left.some(p => p.id === s.turn)) { s.turn = after(s, s.turn, here); relight(s, now); }
    return true;
  }
  const it = known.all.get(s.q);   /* gone if the bank has been written anew since */
  if (s.phase === 'pause' ? now >= s.next : !it) { ask(s, known, now); return true; }
  if (s.phase === 'pause') return false;
  if (now >= s.ring) {
    const p = s.seats.find(x => x.id === s.turn), had = p ? p.cups : 0;
    if (p) { p.cups--; brew(p, s); if (!p.cups) drowse(p, s); }
    close(s, it, 'ring', s.turn, now, here, !!p && p.cups === had);
    return true;
  }
  if (!here(s.turn)) { const to = after(s, s.turn, here); if (to !== s.turn && here(to)) { s.turn = to; relight(s, now); return true; } }
  return false;
}
/* An answer that counts. The rarest are worth a bean. */
function accept(s, it, i, now, here) {
  const p = s.seats.find(x => x.id === s.turn), pts = Core.TIERS[it.a[i][0] - 1].pts;
  s.used.push([i, p.id]); p.pts += pts; p.said++;
  if (pts === 100) { p.beans = Math.min(BEANS, p.beans + 1); brew(p, s); }
  if (!rest(it, s.used).length) return close(s, it, 'empty', p.id, now, here);
  s.turn = after(s, p.id, here); relight(s, now);
}
/* Somebody gets up. The host's place goes to the next one. */
function leave(s, id, it, now, here) {
  const mine = s.seats.find(p => p.id === id), playing = s.phase === 'play' || s.phase === 'pause', held = s.turn === id;
  if (!mine) return;
  mine.cups = 0;
  const to = held && playing ? after(s, id, here) : s.turn;
  s.seats = s.seats.filter(p => p.id !== id); s.turn = to;
  if (s.host === id) s.host = ((s.seats.find(p => here(p.id)) || s.seats[0]) || { id: '' }).id;
  if (playing && awake(s).length < 2) Object.assign(s, { phase: 'over', winner: (awake(s)[0] || { id: '' }).id, last: { what: 'left' } });
  else if (playing && held) relight(s, now);
}
/* What a player gets to see. When the pager will ring is not part of it, nor are the answers nobody has given yet. */
function shown(s, v, you, all, now, here) {
  const names = (it, used) => used.map(([i, who]) => ({ name: it.a[i][1], pts: Core.TIERS[it.a[i][0] - 1].pts, who })), it = all.get(s.q), was = s.last && all.get(s.last.q);
  return {
    v, code: s.code, you, host: s.host, phase: s.phase, filter: s.filter, match: s.match || 0, round: s.round, turn: s.phase === 'play' ? s.turn : '', winner: s.winner, cups: s.cups || cupsFor(s.seats.length),
    wait: s.phase === 'pause' ? Math.max(0, s.next - now) : 0,
    seats: s.seats.map(p => ({ id: p.id, name: p.name, rank: p.rank, look: p.look, plays: p.plays, cups: p.cups, beans: p.beans, pts: p.pts, said: p.said, out: p.out, here: here(p.id) })),
    ask: s.phase === 'play' && it ? it.q : '', used: s.phase === 'play' && it ? names(it, s.used) : [],
    last: s.last && { what: s.last.what, who: s.last.who || '', saved: !!s.last.saved, ...(was && { q: was.q, w: was.w, s: was.s, used: names(was, s.last.used), more: s.last.more.map(i => was.a[i][1]), left: s.last.n - s.last.more.length }) },
  };
}

/* ---------- the server's side ---------- */

/* What accounts.mjs lends: ask and together speak to the database, limited slows down guessing, from tells strangers apart, nameOf and face check what comes in. */
export function rooms({ ask: query, together, limited, from, fail, nameOf, face }) {
  const near = new Map(), beats = new Map(), busy = new Map();
  const codeOf = raw => { const c = String(raw || '').toUpperCase().replace(/[^A-Z]/g, ''); if (!/^[A-Z]{4}$/.test(c)) throw fail(404, 'no-room'); return c; };
  /* Which seat is asking: its number and its key come in a header. Whoever has no seat hears the same as if there were no such room, so
     that this is no way to find out which codes are taken. */
  const seatOf = req => { const [, id, key] = /^([a-z0-9]{6})\.([\w-]{24})$/.exec(String(req.headers['x-seat'] || '')) || []; if (!id) throw fail(404, 'no-room'); return { id, key: sha(key) }; };
  const known = (s, seat) => { const p = s.seats.find(x => x.id === seat.id); if (!p || p.key !== seat.key) throw fail(404, 'no-room'); return p; };
  const SEEN = '(select coalesce(json_object_agg(x.seat, extract(epoch from now() - x.seen) * 1000), \'{}\') from seats x where x.room = r.code) as seen';
  const open = row => ({ v: row.v, s: JSON.parse(row.state), here: id => row.seen[id] !== undefined && row.seen[id] < AWAY, gone: id => !(row.seen[id] < GONE) });
  const missing = e => { throw e.code === '42P01' ? fail(503, 'no-rooms') : e; };   /* the live database has not got these tables yet */

  /* A room as it is now. Everybody at the table asks once a second, so for a third of a second the answer to one does for all. */
  function peek(code) {
    const had = near.get(code);
    if (had && Date.now() - had.at < 300) return had.room;
    if (near.size > 2000) near.clear();
    const room = query(`select r.v, r.state, ${SEEN} from rooms r where r.code = $1`, [code]).then(([row]) => { if (!row) throw fail(404, 'no-room'); return open(row); }, missing);
    near.set(code, { at: Date.now(), room });
    room.catch(() => near.delete(code));
    return room;
  }
  /* Change a room. One change after the other: the row is locked until f is done. f says false if there was nothing to do. */
  async function change(code, f) {
    const out = await together(async q => {
      const [row] = await q(`select r.v, r.state, ${SEEN} from rooms r where r.code = $1 for update of r`, [code]);
      if (!row) throw fail(404, 'no-room');
      const room = open(row), said = await f(room.s, room, q);
      if (said !== false) { room.v++; await q('update rooms set state = $2, v = $3, at = now() where code = $1', [code, JSON.stringify(room.s), room.v]); }
      return { ...room, said };
    }).catch(missing);
    near.set(code, { at: Date.now(), room: Promise.resolve(out) });
    return out;
  }
  /* This player's page is open. Written down every four seconds at most. */
  async function beat(code, id, q = query) {
    const key = code + id;
    if (Date.now() - (beats.get(key) || 0) < 4000) return;
    if (beats.size > 20000) beats.clear();
    beats.set(key, Date.now());
    await q('insert into seats (room, seat, seen) values ($1, $2, now()) on conflict (room, seat) do update set seen = now()', [code, id]);
  }
  const newSeat = (b, host) => {
    const id = Array.from({ length: 6 }, () => pick([...'abcdefghijkmnpqrstuvwxyz23456789'])).join(''), key = randomBytes(18).toString('base64url');
    return { key, seat: { id, key: sha(key), name: nameOf(b.name), rank: Number.isInteger(b.rank) && b.rank >= 0 && b.rank < Core.RANKS.length ? b.rank : 0, look: face(b.look), plays: false, cups: 0, beans: 0, pts: 0, said: 0, out: 0 } };
  };
  /* Nobody types more than four answers a second. */
  function calm(key) {
    const now = Date.now(), had = (busy.get(key) || []).filter(t => now - t < 5000);
    if (busy.size > 5000) busy.clear();
    if (had.length >= 20) throw fail(429, 'too-many');
    busy.set(key, [...had, now]);
  }

  const GET = {
    async room(req, res, q) {
      const code = codeOf(q.get('code')), seat = seatOf(req), bank = await load();
      let room = await peek(code);
      known(room.s, seat);
      await beat(code, seat.id);
      const due = (s, r) => pass(s, bank, Date.now(), r.here, r.gone);
      if (due(structuredClone(room.s), room)) room = await change(code, due);
      /* Who is there is not part of the room's number, so it goes along every time. */
      if (q.get('v') === String(room.v)) return { v: room.v, here: room.s.seats.filter(p => room.here(p.id)).map(p => p.id) };
      return shown(room.s, room.v, seat.id, bank.all, Date.now(), room.here);
    },
  };
  const POST = {
    async open(req, res, b) {
      const { key, seat } = newSeat(b), s = { code: '', host: seat.id, filter: filterOf(b.filter), seats: [seat], phase: 'lobby', q: '', used: [], asked: [], turn: '', winner: '', round: 0, last: null };
      await limited([['open ' + from(req), 200]], async () => {
        await query('delete from rooms where at < now() - interval \'6 hours\'').catch(missing);
        for (let i = 0; ; i++) {
          s.code = Array.from({ length: 4 }, () => pick([...SIGNS])).join('');
          if ((await query('insert into rooms (code, state) values ($1, $2) on conflict do nothing returning code', [s.code, JSON.stringify(s)])).length) break;
          if (i > 20) throw fail(503, 'unavailable');
        }
      });
      await beat(s.code, seat.id);
      return { code: s.code, seat: `${seat.id}.${key}` };
    },
    /* Whoever comes while a match is on watches it and plays in the next. Whoever was away and comes back under the same name gets the
       same seat. Codes that lead nowhere are counted, so that nobody can try them all. */
    async sit(req, res, b) {
      const { key, seat } = newSeat(b);
      return limited([['sit ' + from(req), 300]], async right => {
        const code = codeOf(b.code);
        const { said: id } = await change(code, async (s, room, q) => {
          const old = s.seats.find(p => p.name.toLowerCase() === seat.name.toLowerCase());
          if (old && room.here(old.id)) throw fail(409, 'name-here');
          if (old) Object.assign(old, { key: seat.key, rank: seat.rank, look: seat.look });
          else {
            s.seats = s.seats.filter(p => !room.gone(p.id) || p.cups > 0 || p.id === s.host && s.phase === 'lobby');
            if (s.seats.length >= SEATS) throw fail(409, 'room-full');
            s.seats.push(seat);
          }
          if (!s.seats.some(p => p.id === s.host)) s.host = seat.id;
          const id = old ? old.id : seat.id;
          beats.delete(code + id); await beat(code, id, q);
          return id;
        });
        near.delete(code);   /* it was read before anybody had seen this player here */
        await right();
        return { code, seat: `${id}.${key}` };
      });
    },
    async start(req, res, b) {
      const seat = seatOf(req), { all } = await load();
      const { s, v, here } = await change(codeOf(b.code), (s, { here }) => {
        known(s, seat);
        if (s.phase === 'play' || s.phase === 'pause') return false;
        if (s.host !== seat.id && here(s.host)) throw fail(403, 'not-host');
        s.host = seat.id;
        if (b.filter) s.filter = filterOf(b.filter);
        if (s.seats.filter(p => here(p.id)).length < 2) throw fail(409, 'too-few');
        s.seats = s.seats.filter(p => here(p.id));
        begin(s, Date.now());
      });
      return shown(s, v, seat.id, all, Date.now(), here);
    },
    /* got: hit, taken (somebody said it), vague, miss, late (the pager has gone on or rung) */
    async say(req, res, b) {
      const seat = seatOf(req), text = String(b.text || '').slice(0, 100), bank = await load(), { all } = bank;
      calm(seat.key);
      let got = 'late';
      const { s, v, here } = await change(codeOf(b.code), (s, { here, gone }) => {
        known(s, seat);
        const now = Date.now(), moved = pass(s, bank, now, here, gone), it = all.get(s.q);
        if (s.phase !== 'play' || s.turn !== seat.id || !it) return moved;
        const hit = judge(bank, it, text);
        got = hit.kind;
        if (got !== 'hit') return moved;
        if (s.used.some(u => u[0] === hit.i)) { got = 'taken'; return moved; }
        accept(s, it, hit.i, now, here);
      });
      return { got, room: shown(s, v, seat.id, all, Date.now(), here) };
    },
    async stand(req, res, b) {
      const seat = seatOf(req), code = codeOf(b.code), { all } = await load();
      const { s } = await change(code, (s, { here }) => { known(s, seat); leave(s, seat.id, all.get(s.q), Date.now(), here); });
      if (!s.seats.length) await query('delete from rooms where code = $1', [code]);
      return {};
    },
  };
  return { GET, POST };
}
