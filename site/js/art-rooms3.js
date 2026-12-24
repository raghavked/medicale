/* Medicale: two more rooms of the hospital. Typing office, corridor. */
(function (Art) {
'use strict';
const { Pix, PAL } = Art, W = 80, H = 56;

/* ---------- light and shadow ---------- */

/* The ramps from dark to light. Light and shadow move a colour along its own ramp, so nothing leaves the palette. */
const UP = {}, DOWN = {}, NAME = {};
for (const ramp of ['ink steel1 steel2 steel3 steel4 white', 'ink ink2 ink3 steel3', 'ink teal1 teal2 teal3 teal4 teal5 white', 'ink2 blue1 blue2 blue3 blue4 white', 'ink red1 red2 red3 red4',
  'wood1 gold1 gold2 gold3 gold4 white', 'ink plum1 plum2 plum3 plum4 white', 'teal1 leaf1 leaf2 leaf3 gold4', 'ink wood1 wood2 wood3 wood4 cream white', 'steel4 paper white'])
  ramp.split(' ').reduce((a, b) => { UP[a] = UP[a] || b; DOWN[b] = DOWN[b] || a; return b; });
for (const c in PAL) NAME[parseInt(PAL[c].slice(1), 16)] = c;
/* Move what is already painted one step along its ramp. draw() paints the shape on a mask in ink; white takes a part out again. */
function move(p, ramp, draw) {
  const m = new Pix(W, H), d = p.d;
  draw(m);
  for (let i = 0; i < d.length; i += 4) if (m.d[i + 3] && m.d[i] !== 255) { const c = NAME[d[i] << 16 | d[i + 1] << 8 | d[i + 2]]; p.px(i / 4 % W, Math.floor(i / 4 / W), ramp[c] || c); }
}
const light = (p, draw) => move(p, UP, draw), shade = (p, draw) => move(p, DOWN, draw);
/* A thing that stands in front of the wall: painted on its own sheet, with an ink line around it, then put in its place. */
function thing(p, x, y, w, h, draw) {
  const s = new Pix(w + 2, h + 2);
  s.at(1, 1, draw);
  p.blit(s.outline(), x - 1, y - 1);
}

/* ---------- what both rooms share ---------- */

/* A room is one layer behind the doctor and one in front. Each is painted once for every frame and then kept.
   spot is the top left corner of the doctor's picture. What stands in that place is painted only while nobody is there (o.who is empty). */
const kept = new Map();
function room(name, spot, back, front) {
  const [x, y] = spot;
  const layer = (draw, o) => {
    const key = [name, draw === front, o.t, o.night, !!o.who].join();
    if (!kept.has(key)) { const q = new Pix(W, H); draw(q, o); kept.set(key, q); }
    return kept.get(key);
  };
  Art.add(name, { w: W, h: H, frames: 8, spot, paint(p, opt) {
    const o = { t: opt.t % 8, night: !!opt.night, who: Art.pictures.doctor && opt.who };
    p.d.set(layer(back, o).d);
    if (o.who) {
      shade(p, m => m.rect(x + 11, y + 36, 16, 1, 'ink').rect(x + 9, y + 37, 16, 1, 'ink'));
      p.blit(Art.paint('doctor', { ...o.who, t: o.t % 4 }), x, y);
    }
    p.blit(layer(front, o));
  } });
}
/* Ceiling, wall, rail in row 30, low wall, skirting board, floor from row 45 with its lit line and its joints. */
function shell(p, c) {
  p.rect(0, 0, W, 30, c.wall).rect(0, 0, W, 2, c.top).rect(0, 30, W, 1, c.rail).rect(0, 31, W, 12, c.low).rect(0, 43, W, 2, c.skirt).rect(0, 45, W, 1, c.lit).rect(0, 46, W, 10, c.floor);
  p.rect(0, 48, W, 1, c.joint).rect(0, 52, W, 1, c.joint);
  [[46, 2, 12, 32, 52, 72], [49, 3, 6, 34, 58], [53, 3, 20, 48, 76]].forEach(([y, h, ...at]) => at.forEach(x => p.rect(x, y, 1, h, c.joint)));
}

/* ---------- typing office ---------- */

const KEY = ['.ww.', 'wwww', 'wwws', '.ss.'], FAN = ['.....kkkkkkkkk.....', '..kkkkmkkmkkmkkkk..', '.kkmkkkmkmkmkkkmkk.', 'kkkkmmkkmmmkkmmkkkk'];
function typewriter(p, x, y) {
  thing(p, x, y, 40, 24, q => {
    /* the carriage: a rubber roller between two knobs */
    q.rect(3, 0, 34, 4, 'ink2').rect(3, 1, 34, 1, 'ink3').rect(3, 3, 34, 1, 'ink');
    for (const k of [0, 37]) q.rect(k, 0, 3, 4, 'steel3').rect(k, 0, 1, 3, 'steel4').rect(k, 0, 3, 1, 'white').rect(k, 3, 3, 1, 'steel2');
    q.rect(2, 4, 36, 1, 'steel4');
    /* the housing opens on a fan of type bars */
    for (let j = 0; j < 5; j++) q.rect(5 - j, 5 + j, 30 + 2 * j, 1, j ? 'teal3' : 'teal4').rect(33 + j, 5 + j, 2, 1, 'teal2').rect(5 - j, 5 + j, 1, 1, 'teal4');
    q.map(FAN, 11, 6, { k: 'ink', m: 'steel3' });
    /* the keyboard */
    q.rect(0, 10, 40, 14, 'teal2').rect(0, 10, 1, 13, 'teal4').rect(1, 10, 1, 13, 'teal3').rect(39, 10, 1, 14, 'teal1').rect(0, 23, 40, 1, 'teal1');
    q.rect(2, 10, 36, 12, 'ink');
    for (let i = 0; i < 7; i++) q.map(KEY, 3 + i * 5, 10, { w: 'white', s: 'steel3' });
    for (let i = 0; i < 6; i++) q.map(KEY, 6 + i * 5, 14, { w: 'white', s: 'steel3' });
    for (const i of [3, 33]) q.map(KEY, i, 18, { w: 'red3', s: 'red1' });
    q.rect(9, 18, 22, 3, 'white').rect(9, 20, 22, 1, 'steel3');
  });
}
/* The dictated note. One word is a blot. */
const BLOT = ['...kk.kk...', '.kkkkkkkkk.', 'kkkkkkkkkkk', '.kkkkkkkkkk', 'kkkkkkkkkk.', '..kk.kkk..k', '......k....'];
const LINES = [[5, 0, 3, 4, 7, 12, 6], [9, 15, 3], [12, 0, 2, 13, 5], [15, 0, 6, 7, 3, 11, 7]];
function note(p, x, y) {
  thing(p, x, y, 22, 17, q => {
    q.rect(0, 0, 22, 17, 'white').rect(21, 0, 1, 17, 'steel4').rect(2, 2, 7, 1, 'red3');
    for (const [j, ...w] of LINES) for (let i = 0; i < w.length; i += 2) q.rect(2 + w[i], j, w[i + 1], 1, 'steel2');
    q.map(BLOT, 3, 7, { k: 'ink' });
  });
}
/* A reel makes a third of a turn in eight frames, and then looks as before. */
function reel(q, x, y, t) {
  q.disc(x, y, 5, 'white').disc(x, y, 4, 'steel4');
  for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) { const d = Math.hypot(i, j), a = (Math.atan2(j, i) / Math.PI / 2 + 2 - t / 24) * 3 % 1; if (d > 1.5 && d < 4.4 && a < 0.6) q.px(x + i, y + j, 'wood1'); }
  q.px(x, y, 'ink');
}
function recorder(p, x, y, t) {
  thing(p, x, y, 27, 13, q => {
    q.box(0, 0, 27, 13, 'steel3', 'steel4', 'steel2');
    reel(q, 6, 6, t); reel(q, 20, 6, t);
    q.rect(12, 2, 3, 4, 'ink').rect(12, 9, 1, 2, 'red2').rect(14, 9, 1, 2, 'ink2');
  });
}
const PHONES = ['.....h.....', '...rrrrr...', '..rRRRRRr..', '.rR.....Rr.', '.R.......R.', 'rR.......Rr', 'kKk.....kKk', 'kKkk...kkKk', 'kKkk...kkKk', 'kKk.....kKk', '.k.......k.'];
function desk(p) {
  shade(p, m => m.rect(30, 53, 50, 2, 'ink'));
  thing(p, 28, 39, 54, 14, q => {
    q.rect(0, 0, 54, 3, 'wood4').rect(0, 0, 54, 1, 'cream').rect(0, 3, 54, 1, 'wood2').rect(1, 4, 53, 9, 'wood3').rect(1, 13, 53, 1, 'wood2');
    [...'ABC'].forEach((c, i) => q.box(2 + i * 10, 4, 9, 9, 'wood4', 'cream', 'wood2').rect(4 + i * 10, 5, 5, 7, 'white').write(c, 5 + i * 10, 6, 'ink'));
  });
}
/* An angle-poise lamp on the desk; its light falls on the note. */
const SHADE = ['..rr.........', '.rRRr........', 'rRRRRrrr.....', 'rRRRRRRRrr...', '.RRRRRRRRRrr.', '..RRRRRRRRRyy', '..RRRRRRRRyYy', '..dRRRRRRyYy.', '...dRRRRyYy..', '...ddRRyYy...', '....ddyYy....', '.....dyy.....'];
function lamp(p, x, y) {
  const s = new Pix(W, H);
  s.at(x, y, () => {
    for (let i = 0; i < 4; i++) s.rect(4 - i, 31 - 3 * i, 1, 3, 'steel4');
    for (let i = 0; i < 6; i++) s.rect(1 + i, 20 - 2 * i, 1, 2, 'steel4');
    s.rect(0, 21, 3, 3, 'gold3').rect(0, 34, 10, 2, 'red2').rect(1, 34, 8, 1, 'red3');
  });
  p.blit(s.outline());
  thing(p, x + 1, y, 13, 12, q => q.map(SHADE, 0, 0, { r: 'red4', R: 'red3', d: 'red2', y: 'gold4', Y: 'white' }));
}
function basket(p, x, y) {
  thing(p, x, y, 15, 14, q => {
    q.rect(2, 1, 5, 4, 'white').rect(3, 0, 3, 1, 'white').rect(5, 3, 2, 2, 'steel4').rect(7, 0, 6, 5, 'white').rect(11, 2, 2, 3, 'steel4').rect(8, 2, 2, 1, 'steel3');
    q.rect(0, 5, 15, 2, 'steel2').rect(0, 5, 15, 1, 'steel4').rect(1, 7, 13, 7, 'steel1');
    for (let i = 0; i < 6; i++) q.rect(2 + i * 2, 7, 1, 7, 'steel3');
  });
}
const SEAT = `
...rrrrrrr...
..rRRRRRRRd..
..RRRRRRRRd..
..RRRRRRRRd..
..RRRRRRRRd..
..RRRRRRRdd..
...ddddddd...
......sm.....
......sm.....
.rrrrrrrrrrr.
rRRRRRRRRRRRd
.ddddddddddd.
.....ssm.....
......sm.....
......sm.....
......sm.....
...sssssmm...
.ssssmmmmmmm.
.kk...kk..kk.
.kk...kk..kk.`;
const chair = (p, x, y) => { shade(p, m => m.rect(x + 3, y + 19, 14, 2, 'ink')); thing(p, x, y, 13, 20, q => q.map(SEAT, 0, 0, { r: 'teal4', R: 'teal3', d: 'teal2', s: 'steel4', m: 'steel2', k: 'ink2' })); };
/* Letters in their pigeonholes. */
function pigeonholes(p, x, y) {
  shade(p, m => m.rect(x + 2, y + 2, 25, 11, 'ink'));
  p.rect(x, y, 25, 11, 'wood3').rect(x, y, 25, 1, 'wood4').rect(x, y + 10, 25, 1, 'wood2');
  for (let i = 0; i < 8; i++) { const X = x + 1 + i % 4 * 6, Y = y + 1 + (i >> 2) * 5; p.rect(X, Y, 5, 4, 'wood1').rect(X, Y + 2, 5 - i % 2, 1, 'white').rect(X, Y + 3, 4 + i % 2, 1, i % 3 ? 'cream' : 'red4'); }
}
room('room-dictation', [0, 14], (p, o) => {
  shell(p, { top: 'gold2', wall: 'gold3', rail: 'white', low: 'gold2', skirt: 'gold1', lit: 'white', floor: 'cream', joint: 'wood4' });
  light(p, m => m.disc(44, 14, 30, 'ink'));
  if (o.night) for (const r of [24, 36]) shade(p, m => m.rect(0, 0, W, H, 'ink').disc(44, 14, r, 'white'));
  shade(p, m => m.rect(1, 16, 28, 2, 'ink'));
  p.rect(0, 14, 29, 1, 'white').rect(0, 15, 29, 1, 'wood2');
  recorder(p, 1, 1, o.t);
  if (!o.who) { pigeonholes(p, 2, 18); chair(p, 8, 30); }
  p.map(PHONES, 68, 4, { h: 'steel1', r: 'red3', R: 'red2', k: 'ink2', K: 'ink3' });
  desk(p);
  note(p, 44, 2);
  typewriter(p, 35, 17);
  lamp(p, 29, 3);
}, p => basket(p, 63, 46));

/* ---------- corridor ---------- */

/* Where one can go: heart, bones, lungs, brain. Door, arrow and guide line of a place have the same colour. */
const RED = ['red4', 'red3', 'red2'], GOLD = ['gold4', 'gold3', 'gold2'], BLUE = ['blue4', 'blue3', 'blue2'], PLUM = ['plum4', 'plum3', 'plum2'];
const HEART = ['.##.##.', '#######', '#######', '.#####.', '..###..', '...#...'], BONE = ['##....##', '########', '.######.', '########', '##....##'];
const LUNGS = ['....#....', '.##.#.##.', '###.#.###', '####.####', '####.####', '###...###', '##.....##'], BRAIN = ['..####..', '.##.###.', '###.#.##', '#.###.##', '.######.', '....##..'];
function door(p, x, [lit, mid, low], sign, on) {
  shade(p, m => m.rect(x + 15, 13, 2, 32, 'ink'));
  p.rect(x, 12, 15, 33, 'white').rect(x + 14, 12, 1, 33, 'steel3').rect(x + 1, 13, 13, 32, 'steel2');
  p.box(x + 2, 14, 11, 31, mid, lit, low).rect(x + 2, 41, 11, 3, 'steel3').rect(x + 2, 41, 11, 1, 'steel4');
  p.rect(x + 4, 17, 7, 10, low).rect(x + 5, 18, 5, 8, 'blue4').line(x + 5, 23, x + 9, 19, 'white').line(x + 5, 24, x + 9, 20, 'white').rect(x + 10, 31, 2, 1, 'white').rect(x + 10, 32, 2, 1, 'steel2');
  p.rect(x + 1, 3, 13, 8, on ? 'gold4' : 'white').rect(x + 1, 10, 13, 1, 'steel3');
  p.map(sign, x + 1 + Math.floor((13 - sign[0].length) / 2), 4, { '#': mid });
}
/* The signpost. Each board is painted pointing right. */
function board(q, x, y, [lit, mid, low], sign, left) {
  const b = new Pix(23, 9);
  for (let j = 0; j < 9; j++) b.rect(0, j, 19 + (j < 5 ? j : 8 - j), 1, mid);
  b.rect(0, 0, 19, 1, lit).rect(0, 8, 19, 1, low);
  q.blit(b, x, y, left);
  q.map(sign, x + (left ? 8 : 6), y + 2, { '#': 'white' });
}
function signpost(p, x, y) {
  shade(p, m => m.rect(x + 10, y + 46, 14, 2, 'ink'));
  thing(p, x, y, 25, 48, q => {
    q.rect(11, 1, 3, 46, 'wood3').rect(11, 1, 1, 46, 'wood4').rect(13, 1, 1, 46, 'wood2').rect(10, 0, 5, 2, 'gold3').rect(10, 0, 5, 1, 'gold4');
    q.rect(7, 45, 11, 3, 'steel2').rect(8, 44, 9, 1, 'steel4').rect(7, 45, 11, 1, 'steel3');
    board(q, 0, 4, RED, HEART, true); board(q, 2, 15, GOLD, BONE, false); board(q, 2, 26, BLUE, LUNGS, false);
  });
}
/* A guide line on the floor, from the signpost to a door. */
const guide = (p, c, y, to) => p.rect(Math.min(29, to), y, Math.abs(to - 29) + 1, 2, c).rect(to, 46, 2, y - 46, c);
/* The bear waits with its letter. */
const TEDDY = ['.bb...bb.', 'bcbwwwbcs', 'bbwwwwwds', '.wwbbbdd.', '.bkbbbks.', 'bbbckcbbs', '.bbcccbs.', '..bbbbs..', 'bbbcccbss', 'bbbcccbss'];
const FUR = { b: 'wood3', c: 'cream', s: 'wood2', k: 'ink', w: 'white', d: 'steel3' };
function wheelchair(p, x, y) {
  thing(p, x, y, 25, 28, q => {
    q.rect(17, 3, 4, 13, 'plum2').rect(17, 3, 1, 13, 'plum3').rect(20, 2, 5, 2, 'ink3').rect(21, 4, 1, 12, 'steel3');
    q.rect(2, 21, 2, 3, 'steel3').rect(0, 23, 5, 1, 'steel4');
  });
  thing(p, x + 5, y, 9, 10, q => q.map(TEDDY, 0, 0, FUR));
  thing(p, x + 3, y + 10, 14, 11, q => q.rect(1, 0, 13, 9, 'teal3').rect(0, 1, 6, 10, 'teal3').rect(1, 0, 13, 1, 'teal4').rect(0, 1, 1, 9, 'teal4').rect(4, 3, 1, 8, 'teal2').rect(2, 5, 1, 6, 'teal2'));
  thing(p, x + 5, y + 8, 8, 5, q => q.rect(0, 0, 8, 5, 'white').line(0, 0, 3, 3, 'steel3').line(7, 0, 4, 3, 'steel3').rect(3, 2, 2, 2, 'red2'));
  p.disc(x + 4, y + 25, 2, 'ink').px(x + 4, y + 25, 'steel4');
  p.disc(x + 16, y + 19, 8, 'ink').disc(x + 16, y + 19, 6, 'steel4').disc(x + 16, y + 19, 5, 'white');
  p.rect(x + 16, y + 14, 1, 11, 'steel3').rect(x + 11, y + 19, 11, 1, 'steel3').line(x + 13, y + 16, x + 19, y + 22, 'steel3').line(x + 13, y + 22, x + 19, y + 16, 'steel3').disc(x + 16, y + 19, 1, 'ink2');
}
room('room-referral', [40, 14], (p, o) => {
  shell(p, { top: 'leaf2', wall: 'leaf3', rail: 'white', low: 'leaf2', skirt: 'leaf1', lit: 'white', floor: 'paper', joint: 'steel4' });
  if (o.night) shade(p, m => m.rect(0, 0, W, H, 'ink'));
  door(p, 1, RED, HEART, o.t < 3); door(p, 45, GOLD, BONE, false); door(p, 63, BLUE, LUNGS, o.t > 4);
  guide(p, 'red3', 49, 7); guide(p, 'gold3', 49, 52); guide(p, 'blue3', 53, 70);
  signpost(p, 18, 3);
}, p => wheelchair(p, 55, 30));

})(typeof module === 'object' ? globalThis.Art : Art);
