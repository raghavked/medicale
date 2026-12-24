/* Medicale: Grand Rounds in a group. One prompt for everybody, one pager, and nobody knows when it will go off. rooms.mjs on the server
   keeps the rooms and knows the rules. This file shows them: the door, the table before a match, the match, and who stayed awake. */
const Group = (() => {
'use strict';
const { h, mount, pic, plural, say, copy, calm, confetti, sources, toStage } = UI;

const line = 'Name one that nobody has said, and pass the pager on.', how = [
  'Everyone in the room gets the same prompt. Whoever holds the pager names something that fits and that nobody has said yet, and with that passes it on.',
  'Nobody knows when the pager will go off. Whoever holds it then loses a cup of coffee. Without coffee you fall asleep, and the last one awake wins.',
  'Every answer that scores 100 is a coffee bean. Three beans make a new cup.',
  'You can type while you wait. A wrong answer costs nothing but time.',
];
const TROUBLE = {
  'no-room': 'There is no room with that code. Rooms close after six quiet hours.', 'room-full': 'That room is full. Twelve is the most.',
  'name-here': 'Somebody in that room has this name. If that was you, try again in a few seconds. If not, change yours a little.',
  'bad-name': 'A name needs 2 to 24 letters or digits, all from one alphabet. Spaces and . _ \' - may go between them.',
  'too-few': 'A match needs at least two doctors.', 'not-host': 'Somebody else starts the matches in this room.',
  'too-many': 'Too many tries. Wait a quarter of an hour, then try again.', 'no-rooms': 'Group rounds are not set up on this site yet.',
  unavailable: 'The server cannot be reached. Check your connection and try again.',
};
const plain = e => TROUBLE[e && e.code] || 'That did not work. Try again.';

/* The seat belongs to this tab, so that two tabs are two players. The name is remembered for the next time. */
const SEAT = 'medicale.seat', NAME = 'medicale.nickname';
const read = (where, key) => { try { return JSON.parse(where()[key]); } catch { return null; } };
const write = (where, key, x) => { try { where()[key] = JSON.stringify(x); } catch { /* a private window: this page still knows */ } };
let mine = read(() => sessionStorage, SEAT) || {};
const hold = x => { mine = x; write(() => sessionStorage, SEAT, x); };
/* A browser lets nothing buzz before the page has been touched. */
const buzz = x => { if (navigator.vibrate && !calm() && (navigator.userActivation || {}).hasBeenActive !== false) navigator.vibrate(x); };
/* Guests who have not dressed their doctor get one that goes with their name, so that everybody at the table looks different. */
function dressed(look, name) {
  if (Object.keys(look).length) return look;
  let n = Core.hash(name.trim().toLowerCase());
  const some = k => { const x = n % k; n = Math.floor(n / k); return x; };
  return { skin: some(Art.LOOKS.skin.length), hair: some(Art.LOOKS.hair.length), style: some(Art.LOOKS.style.length), glasses: !some(3), beard: !some(5) };
}

/* r: {stage, react, code (from the link), site, card() -> {name, rank, look}, choices(f, set), chosen(f), fits(f), saved(), keep(f)} */
function enter(r) {
  const { stage } = r, link = String(r.code || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4), f = r.saved();
  let room = null, view = null, timer = 0, off = false, asking = false, lost = 0, until = 0, called = null, end = null;
  const api = (what, body) => ServerHome.room(what, body, mine.seat);
  const you = () => room.seats.find(p => p.id === room.you) || {}, by = id => room.seats.find(p => p.id === id);
  const name = id => (by(id) || { name: 'Somebody' }).name, onNow = () => room.phase === 'play' || room.phase === 'pause';
  const awake = () => room.seats.filter(p => p.cups > 0);
  /* Whoever opened the room starts the matches. If they have gone, anybody may. */
  const leads = () => room.host === room.you || !(by(room.host) || {}).here;

  /* ---------- the door ---------- */

  function door(text, last) {
    room = view = null; clearTimeout(timer); r.react('idle');
    const card = r.card(), note = h('p.note', { id: 'group-note', role: 'status' }, text || '');
    called = h('input#group-name', { type: 'text', value: card.name || read(() => localStorage, NAME) || '', maxlength: 24, autocomplete: 'nickname', spellcheck: 'false' });
    const code = h('input#group-code', { type: 'text', value: link || last || '', maxlength: 4, autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false' });
    async function go(button, what, body) {
      if (!called.value.trim()) { note.textContent = 'Type a name first.'; return called.focus(); }
      button.disabled = true; note.textContent = 'One moment…';
      const old = mine;
      try {
        const x = await ServerHome.room(what, { ...body, name: called.value, rank: card.rank, look: dressed(card.look, called.value) });
        write(() => localStorage, NAME, called.value.trim());
        hold({ code: x.code, seat: x.seat });
        if (old.seat && old.code !== x.code) ServerHome.room('stand', { code: old.code }, old.seat).catch(() => {});
        if (off) return;
        history.replaceState(null, '', '#group-' + x.code);
        poll();
      } catch (e) { note.textContent = plain(e); button.disabled = false; }
    }
    const open = h(link ? 'button.quiet#group-open' : 'button.big#group-open', { type: 'button', onclick: e => go(e.currentTarget, 'open', {}) }, link ? 'Open a room of my own' : 'Open a room');
    const join = h('button.big#group-join', { type: 'submit' }, link ? 'Join the room' : 'Join'), form = h('form.door-form', { onsubmit: e => { e.preventDefault(); if (code.value.trim()) go(join, 'sit', { code: code.value }); else { note.textContent = 'Type the code of the room.'; code.focus(); } } });
    const label = (t, input) => h('label', t, input);
    mount(form, link
      ? [h('div', h('h2', `Room ${link}`), h('p', 'You are invited to a match.')), label('Your name in the room', called), h('div.row', join, open)]
      : [label('Your name in the room', called), h('div.doors', h('div', h('h2', 'Open a room'), h('p', 'You choose the questions. Friends come in with a code or a link.'), open),
        h('div', h('h2', 'Join a room'), label('Its code, four letters', code), join))]);
    mount(stage, pic('night-shift', {}, 'shift'), form, note, h('p.fine', 'Two to twelve can play, and nobody needs an account. Group rounds are just for fun: they do not count toward your rank or the leaderboard.'));
    if (link) called.focus({ preventScroll: true });
  }

  /* ---------- keeping up with the room ---------- */

  async function poll() {
    clearTimeout(timer);
    if (off || asking || !mine.seat) return;
    asking = true;
    try {
      const x = await api(`room?code=${mine.code}&v=${room ? room.v : ''}`);
      asking = false; lost = 0;
      if (off) return;
      if (x.phase) take(x);
      else if (room && x.v === room.v && room.seats.some(p => p.here !== x.here.includes(p.id))) { for (const p of room.seats) p.here = x.here.includes(p.id); draw(room); }
      if (room) trouble('');
    } catch (e) {
      asking = false;
      if (off) return;
      if (e.code === 'no-room') { const { code } = mine; hold({}); return door('That room is closed, or you were away too long. You can try to join again.', code); }
      if (!room && (e.code !== 'unavailable' || lost > 1)) return door(plain(e));
      lost++; trouble('The connection is lost. Trying again…');
    }
    timer = setTimeout(poll, lost ? Math.min(8000, 1200 * lost) : document.hidden ? 4000 : !room || onNow() ? 900 : 1800);
  }
  function trouble(text) { const el = document.getElementById('group-lost'); if (el) el.textContent = text; }
  /* A new state of the room. Answers may overtake each other, so an older one is dropped. */
  function take(x) {
    if (off || room && x.code === room.code && x.v <= room.v) return;
    const was = room && room.code === x.code ? room : null;
    room = x; until = Date.now() + x.wait;
    if (!was) r.react('idle', { as: { look: you().look } });
    draw(was);
  }
  /* Every phase of every question has its own view. While it lasts, only what has changed is drawn again, so nobody loses what they are typing. */
  function draw(was) {
    const at = [room.phase, room.match, room.round].join(), key = [at, leads(), you().cups > 0].join();
    if (!view || view.key !== key) {
      if (view && view.end) view.end();
      const moved = view && view.at !== at;
      view = { lobby, play, pause, over }[room.phase](); view.key = key; view.at = at;
      if (moved) toStage(stage);
    }
    view.draw(was);
  }
  async function act(button, note, f) {
    button.disabled = true;
    try { await f(); } catch (e) { note.textContent = plain(e); } finally { button.disabled = false; }
  }
  const leave = () => h('button.quiet#group-leave', { type: 'button', onclick: async e => {
    const seat = mine; e.currentTarget.disabled = true;
    clearTimeout(timer); hold({});
    await ServerHome.room('stand', { code: seat.code }, seat.seat).catch(() => {});
    if (off) return;
    history.replaceState(null, '', '#group'); r.leave();
  } }, 'Leave the room');
  const foot = (...more) => h('div.group-foot', more, leave(), h('p.note#group-lost', { role: 'status' }));

  /* Everybody at the table. */
  function table() {
    const list = h('ul.seats', { 'aria-label': 'Doctors in the room' });
    return { list, draw() {
      const ringing = room.phase === 'pause' && room.last.what === 'ring' ? room.last.who : '', match = room.phase !== 'lobby';
      mount(list, room.seats.map(p => {
        const out = match && p.plays && !p.cups, now = p.id === room.turn ? 'pager' : p.id === ringing ? 'ring' : out ? 'nap' : !p.here ? 'away' : 'awake';
        return h('li', { class: [now === 'pager' ? 'holds' : '', out ? 'out' : '', p.id === room.you ? 'you' : ''].join(' ') }, pic('seat', { rank: p.rank, look: p.look, now }, 'sitter'), h('b', p.name),
          !match ? h('span', [p.id === room.you ? 'You' : Core.RANKS[p.rank].name, p.id === room.host && 'host', !p.here && 'away'].filter(Boolean).join(', '))
            : !p.plays ? h('span', 'Watching') : [pic('coffee', { n: p.cups, of: room.cups, beans: p.beans }, 'coffee'), h('span', { class: 'told' }, `${plural(p.cups, 'cup')} left, ${plural(p.beans, 'bean')}.`), h('span', { class: 'state' + (out || !p.here ? ' tells' : '') }, out ? 'Asleep' : !p.here ? 'Away' : plural(p.pts, 'point'))]);
      }));
    } };
  }

  /* ---------- before a match ---------- */

  /* What the host decides: the questions, and when it starts. */
  function lead(button) {
    const line = h('p.fits', { role: 'status' }), note = h('p.note', { role: 'status' }), more = h('details.howto.chooser', { ontoggle: e => { if (e.currentTarget.open && !box.childNodes.length) fill(); } }, h('summary#group-choose', 'Choose the questions')), box = h('div.chooser-in');
    more.append(box);
    const fill = () => mount(box, r.choices(f, changed), h('button.quiet#f-clear', { type: 'button', onclick: () => { for (const k of ['deck', 'u', 'd', 'y']) f[k] = []; changed(); fill(); } }, 'Clear the choices'));
    const start = h('button.big#group-start', { type: 'button', onclick: e => act(e.currentTarget, note, async () => take(await api('start', { code: room.code, filter: f }))) }, button);
    function changed() { r.keep(f); draw(); }
    function draw() {
      const n = r.fits(f), here = room.seats.filter(p => p.here).length;
      line.textContent = `Questions: ${r.chosen(f)}. ${n ? `${plural(n, 'prompt')} fit${n === 1 ? 's' : ''}.` : 'Nothing fits.'}`;
      start.disabled = !n || here < 2;
      start.textContent = here < 2 ? 'Waiting for a second doctor' : button;
    }
    return { el: h('div.hosting', line, start, note, more), draw };
  }
  const waits = again => h('p.wait', `${name(room.host)} chooses the questions and starts ${again ? 'the next' : 'the'} match.`);
  function lobby() {
    const all = table(), host = leads() ? lead('Start the match') : null, url = `${r.site}/#group-${room.code}`, text = `Join my Grand Rounds room ${room.code} on Medicale: ${url}`;
    mount(stage, h('div.roomsign', h('div', h('p', 'Room'), h('p.roomcode#room-code', room.code)),
      h('div', h('p', 'Friends open the link, or type the code under Grand Rounds, Group.'), h('div.row', h('button.quiet#copy-link', { type: 'button', onclick: e => copy(url, e.currentTarget) }, 'Copy the link'),
        navigator.share && !window.claude ? h('button.quiet#send-link', { type: 'button', onclick: () => navigator.share({ text }).catch(() => {}) }, 'Send it') : null))),
    all.list, host ? host.el : waits(), h('div.rules', h('h2', 'How it works'), h('ul.how', how.map(t => h('li', t)))), foot());
    r.react('idle');
    return { draw(was) {
      all.draw(); if (host) host.draw();
      if (was) for (const p of room.seats) if (!was.seats.some(q => q.id === p.id)) say(`${p.name} has come in`);
    } };
  }

  /* ---------- a question ---------- */

  function play() {
    const plays = you().cups > 0, beeper = pic('beeper', {}, 'beeper'), title = h('h2#turn'), sub = h('p'), line = h('div.turnline', beeper, h('div', title, sub));
    const note = h('p.note', { 'aria-live': 'polite' }), input = h('input#group-answer', { type: 'text', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'go', maxlength: 100, 'aria-label': 'Your answer', onkeydown: e => { if (e.key === 'Enter' && room.turn !== room.you) { e.preventDefault(); note.textContent = 'Keep it ready until the pager reaches you.'; } } });
    const send = h('button.go#group-go', { type: 'submit' }, 'Answer'), heard = h('ul.heard'), count = h('h2', 'Said so far'), all = table();
    let busy = false, held = null;
    const form = h('form.answer', { onsubmit: async e => {
      e.preventDefault();
      const text = input.value.trim(), round = room.round;
      if (!text) return input.focus();
      if (busy || room.turn !== room.you) return;
      busy = true; send.disabled = true;
      let x;
      try { x = await api('say', { code: room.code, text }); } catch (err) { x = { got: '', say: err.code === 'too-many' ? 'One answer at a time. Wait a moment.' : 'That did not reach the room. Try again.' }; }
      busy = false;
      if (off) return;
      if (x.got === 'hit') { input.value = ''; r.react('cheer'); }
      if (x.room) take(x.room);
      if (!room || room.phase !== 'play' || room.round !== round) return;
      send.disabled = room.turn !== room.you;
      note.textContent = x.say || { hit: '', taken: `${text} was said already. Try another.`, vague: 'Be more specific.', miss: `${text} is not on the list. Try another.`, late: 'Too late. The pager had moved on.' }[x.got] || '';
      if (x.got === 'miss' || x.got === 'taken') { input.select(); if (!calm() && form.animate) form.animate([{ translate: '0' }, { translate: '-6px' }, { translate: '6px' }, { translate: '0' }], { duration: 240, easing: 'steps(6)' }); }
      input.focus({ preventScroll: true });
    } }, input, send, note);
    mount(stage, h('p.prompt-no', `Prompt ${room.round}`), h('h2.group-ask#group-ask', { tabindex: '-1' }, room.ask), line, plays ? form : null, all.list, h('div.spoken', count, heard), foot());
    if (plays) input.focus({ preventScroll: true });
    return { draw() {
      const me = room.turn === room.you, order = awake(), at = order.findIndex(p => p.id === room.turn), next = order[(at + 1) % order.length] || {};
      line.classList.toggle('mine', me);
      Art.draw(beeper, { mood: me ? 'mine' : 'far' });
      title.textContent = me ? 'Your turn' : `${name(room.turn)} has the pager`;
      sub.textContent = me ? 'Name something that nobody has said yet.' : !plays ? you().plays ? 'You are out of coffee. Watch who holds out.' : 'You are watching, and play in the next match.' : next.id === room.you ? 'You are next.' : 'Type ahead if you like.';
      if (plays && !busy) send.disabled = !me;
      if (held !== room.turn) {
        if (held === null) say(me ? `Your turn. ${room.ask}` : room.ask); else if (me) say('Your turn');
        if (me) { note.textContent = ''; r.react('think'); buzz(120); input.focus({ preventScroll: true }); }
        held = room.turn;
      }
      all.draw();
      count.textContent = room.used.length ? `Said so far: ${room.used.length}` : 'Nothing said yet';
      mount(heard, [...room.used].reverse().map(u => h('li', { class: u.pts === 100 ? 'rare' : '' }, h('b', u.name), h('span', `${name(u.who)}, ${u.pts}`))));
    } };
  }

  /* ---------- between two questions ---------- */

  /* What else would have been right, and why. */
  const looked = l => !l.q ? null : h('div.looked', h('p.asked', l.q), l.more.length ? h('p.others', h('b', 'Nobody said: '), l.more.join(', '), l.left ? ` and ${l.left} more.` : '.') : null, l.w || l.s ? h('div.why', l.w ? h('p', l.w) : null, sources(l.s)) : null);
  function pause() {
    const l = room.last, all = table(), clock = h('p.fits', { role: 'timer' }), who = by(l.who) || { name: 'Somebody', cups: 0 }, me = l.who === room.you;
    const head = l.what === 'start' ? ['Coffee is ready', `${plural(awake().length, 'doctor')} at the table, ${plural(room.cups, 'cup')} each. Questions: ${r.chosen(room.filter)}.`]
      : l.what === 'empty' ? ['Every answer found', 'Nobody loses a cup.']
        : [me ? 'The pager went off on you' : `The pager went off on ${who.name}`, l.saved ? 'Three beans were ready, and there is a new cup on the table.' : who.cups ? `${me ? 'You have' : `${who.name} has`} ${plural(who.cups, 'cup')} left.` : me ? 'That was your last cup. You fall asleep.' : `That was the last cup. ${who.name} falls asleep.`];
    mount(stage, h('div', { class: 'turnline rang' + (me && l.what === 'ring' ? ' mine' : '') }, pic('beeper', { mood: l.what === 'ring' ? 'ring' : 'far' }, 'beeper'), h('div', h('h2#rang', head[0]), h('p', head[1]))), clock, looked(l), all.list, foot());
    const tick = () => { clock.textContent = `${l.what === 'start' ? 'First' : 'Next'} prompt in ${Math.max(1, Math.ceil((until - Date.now()) / 1000))}`; };
    const each = setInterval(() => { if (off || !clock.isConnected) return clearInterval(each); tick(); }, 250);
    tick(); say(head.join('. '));
    r.react(l.what !== 'ring' ? 'idle' : me ? 'oops' : 'idle');
    if (me && l.what === 'ring') buzz([200, 80, 200]);
    return { draw: all.draw, end: () => clearInterval(each) };
  }

  /* ---------- the last one awake ---------- */

  function over() {
    if (!end || end.match !== room.match) end = room;   /* how the table looked then: whoever leaves now stays on the list */
    const w = end.seats.find(p => p.id === end.winner), me = w && w.id === room.you, host = leads() ? lead('Play again') : null, all = end.seats.filter(p => p.plays);
    const list = [...all].sort((a, b) => (b === w) - (a === w) || b.out - a.out || b.pts - a.pts), people = h('p.fine');
    const title = !w ? 'The match is over' : me ? 'You stayed awake' : `${w.name} stayed awake`;
    mount(stage, h('div.score.won', w ? pic('doctor', { rank: w.rank, look: w.look, pose: 'cheer' }, 'winner') : null, h('div', h('h2#won', title), h('p', !w ? 'Whoever was still awake has left.' : end.last.what === 'left' ? 'Everybody else has gone.' : `The last of ${plural(all.length, 'doctor')}, after ${plural(end.round, 'prompt')}.`)), me && !calm() ? confetti() : null),
      h('ol.table.results', list.map((p, i) => h('li', { class: p.id === room.you ? 'me' : '' }, h('span.rank', String(i + 1)), pic('face', { rank: p.rank, look: p.look }, 'face'), h('span.who', h('b', p.name), h('span', p === w ? 'Awake to the end' : `Asleep after prompt ${p.out}`)), h('span.mark', h('b', String(p.pts)), p.said === 1 ? '1 answer' : `${p.said} answers`)))),
      host ? host.el : waits(true), people, looked(end.last), foot());
    r.react(me ? 'cheer' : 'idle'); say(title);
    return { draw() { if (host) host.draw(); const more = room.seats.filter(p => !p.plays && p.here); people.textContent = more.length ? `Also here: ${more.map(p => p.name).join(', ')}.` : ''; } };
  }

  /* ---------- coming in ---------- */

  const back = () => { if (!document.hidden && room) poll(); };
  document.addEventListener('visibilitychange', back);
  if (mine.seat && (!link || link === mine.code)) { mount(stage, h('p.wait', 'Back to your seat…')); poll(); } else door();
  return {
    leave() { off = true; clearTimeout(timer); document.removeEventListener('visibilitychange', back); if (view && view.end) view.end(); },
    /* Who is signed in may only turn out while the door is open. */
    known() { if (!room && called && !called.value) called.value = r.card().name; },
  };
}
return { line, how, enter };
})();
