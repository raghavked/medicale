/* Medicale: four more rooms of the hospital. Blood bank, laboratory, scanner room, operating room. */
(function (Art) {
'use strict';
const { Pix, PAL } = Art, W = 80, H = 56;

/* ---------- light and shadow ---------- */

/* The ramps from dark to light. Light and shadow move a colour along its own ramp, so nothing leaves the palette. */
const UP = {}, DOWN = {}, NAME = {};
for (const ramp of ['ink steel1 steel2 steel3 steel4 white', 'ink ink2 ink3 steel3', 'ink teal1 teal2 teal3 teal4 teal5 white', 'ink2 blue1 blue2 blue3 blue4 white', 'ink red1 red2 red3 red4',
  'plum1 pink1 pink2 pink3', 'wood1 gold1 gold2 gold3 gold4 white', 'ink plum1 plum2 plum3 plum4 white', 'teal1 leaf1 leaf2 leaf3 gold4', 'ink wood1 wood2 wood3 wood4 cream white', 'steel4 paper white'])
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

/* ---------- what all rooms share ---------- */

/* A room is one layer behind the doctor and one in front. Each is painted once for every frame and then kept, so that a page full of rooms stays quick.
   spot is the top left corner of the doctor's picture. What hangs or stands in that place is painted only while nobody is there (o.who is empty). */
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
/* A lamp in the ceiling. At night it lights a cone of the room; the rest is a step darker, the far corners two. */
function lamp(p, x, w, night) {
  const cone = (m, k) => m.poly([[x, 0], [x + w - 1, 0], [x + w - 1 + H * k, H], [x - H * k, H]], 'white');
  if (night) for (const k of [0.5, 2]) shade(p, m => cone(m.rect(0, 0, W, H, 'ink'), k));
  p.rect(x, 0, w, 2, night ? 'white' : 'steel4').rect(x, 2, w, 1, night ? 'gold4' : 'steel3');
}
/* The patient is a teddy bear with a bandaged head. Asleep, its eyes are two short lines. */
const TEDDY = ['.bb...bb.', 'bcbwwwbcs', 'bbwwwwwds', '.wwbbbdd.', '.bbbbbbs.', '.bbckcbs.', '..bcccs..'], FUR = { b: 'wood3', c: 'cream', s: 'wood2', k: 'ink', w: 'white', d: 'steel3' };
const teddy = (p, x, y, asleep) => p.map(TEDDY, x, y, FUR).rect(x + 2, y + 4, asleep ? 2 : 1, 1, 'ink').rect(x + (asleep ? 5 : 6), y + 4, asleep ? 2 : 1, 1, 'ink');

/* ---------- blood bank ---------- */

const DROP = ['..w..', '..w..', '.www.', '.www.', 'wwwww', 'wwwww', '.www.'];
const BAG = ['Rrrrr', 'Rwwwd', 'Rwwwd', 'Rrrrd', 'Rrrrd', '.rrd.', '..t..'];
const BLOOD = { r: 'red2', R: 'red3', d: 'red1', w: 'white', t: 'steel2' }, PLASMA = { ...BLOOD, r: 'gold3', R: 'gold4', d: 'gold2' };
function fridge(p, x, y) {
  shade(p, m => m.rect(x + 23, 31, 2, 14, 'ink'));
  thing(p, x, y, 22, 45, q => {
    q.box(0, 0, 22, 45, 'steel4', 'white', 'steel3').rect(20, 1, 1, 43, 'steel3');
    q.rect(1, 1, 20, 9, 'red2').rect(1, 1, 20, 1, 'red3').rect(1, 9, 20, 1, 'red1');
    q.rect(2, 2, 10, 7, 'ink').write('4', 4, 3, 'teal4').rect(8, 3, 2, 2, 'teal4').map(DROP, 14, 2, { w: 'white' });
    q.rect(1, 11, 19, 30, 'steel2').rect(2, 12, 17, 28, 'blue4');
    for (let j = 0; j < 3; j++) { q.rect(2, 12 + j * 9, 17, 1, 'white').rect(2, 13 + j * 9, 17, 1, 'steel3'); for (let i = 0; i < 3; i++) q.map(BAG, 2 + i * 6, 14 + j * 9, j === 2 && i === 1 ? PLASMA : BLOOD); }
    q.rect(20, 21, 1, 9, 'steel1');
  });
}
/* Down: ABO, DOC, LDL. The last letter is being written. */
const WORDS = ['A.D.L', 'BLOOD', 'O.C.L'];
const LETTER = { A: ['.#.', '#.#', '###', '#.#', '#.#'], B: ['##.', '#.#', '##.', '#.#', '##.'], C: ['.##', '#..', '#..', '#..', '.##'], D: ['##.', '#.#', '#.#', '#.#', '##.'], L: ['#..', '#..', '#..', '#..', '###'], O: ['###', '#.#', '#.#', '#.#', '###'] };
function crossword(p, x, y, t) {
  p.box(x, y, 33, 27, 'ink2', 'steel4', 'steel2');
  WORDS.forEach((row, j) => [...row].forEach((ch, i) => {
    if (ch === '.') return;
    const now = i === 4 && j === 2, X = x + 2 + i * 6, Y = y + 2 + j * 8;
    p.rect(X, Y, 5, 7, now ? 'gold4' : 'white').rect(X, Y + 6, 5, 1, now ? 'gold3' : 'steel4');
    if (!now || t > 3) p.map(LETTER[ch], X + 1, Y + 1, { '#': j === 1 ? 'red2' : 'ink' });
  }));
}
function centrifuge(p, x, y, t) {
  shade(p, m => m.rect(x + 2, y + 18, 24, 3, 'ink'));
  thing(p, x, y, 23, 20, q => {
    q.rect(0, 1, 23, 9, 'white').rect(1, 0, 21, 1, 'white').rect(0, 10, 23, 1, 'steel3').rect(0, 11, 23, 8, 'steel4').rect(21, 11, 2, 8, 'steel3').rect(0, 11, 1, 8, 'white').rect(1, 18, 21, 1, 'steel3').rect(2, 19, 4, 1, 'steel1').rect(17, 19, 4, 1, 'steel1');
    q.ellipse(11, 5, 10, 4, 'steel3').ellipse(11, 5, 9, 4, 'ink');
    /* four tubes swing round the hub, red cells outside, plasma inside */
    for (let i = 0; i < 4; i++) { const a = (i / 4 + t / 16) * Math.PI * 2; for (let r = 2; r < 9; r++) q.at(Math.round(11 + r * Math.cos(a)), Math.round(5 + r * 0.42 * Math.sin(a)), () => q.px(0, 0, r < 4 ? 'steel3' : r < 6 ? 'gold3' : 'red3').px(0, 1, r < 4 ? 'steel2' : r < 6 ? 'gold2' : 'red2')); }
    q.rect(10, 5, 3, 1, 'white');
    q.rect(3, 12, 10, 5, 'ink').rect(4, 13, 6, 1, 'red3').rect(4, 15, 4, 1, 'red3').rect(11, 13, 1, 1, t % 4 < 2 ? 'leaf3' : 'leaf1').rect(15, 13, 2, 2, 'red2').rect(18, 13, 2, 2, 'gold3');
  });
}
/* Capped samples in a rack. After the centrifuge the yellow plasma floats on the red cells. */
const CAPS = [['plum3', 'plum2', 'plum1', 1], ['leaf3', 'leaf2', 'leaf1', 0], ['gold4', 'gold3', 'gold2', 1], ['blue3', 'blue2', 'blue1', 1], ['pink3', 'pink2', 'pink1', 0], ['plum3', 'plum2', 'plum1', 1]];
function samples(p, x, y) {
  thing(p, x, y, 29, 14, q => {
    q.rect(0, 0, 29, 14, 'ink');
    CAPS.forEach(([hi, mid, lo, spun], i) => q.at(i * 5, 0, () => {
      q.rect(0, 0, 4, 4, mid).rect(0, 0, 1, 3, hi).rect(1, 0, 1, 1, hi).rect(3, 1, 1, 3, lo).rect(0, 3, 4, 1, lo);
      q.rect(0, 4, 4, 10, 'red2').rect(0, 4, 1, 10, 'red3').rect(3, 4, 1, 10, 'red1');
      if (spun) q.rect(0, 4, 4, 5, 'gold3').rect(0, 4, 1, 5, 'gold4').rect(3, 4, 1, 5, 'gold2');
    }));
    q.rect(0, 7, 29, 1, 'white').rect(0, 8, 29, 1, 'steel3');
  });
}
function clock(p, x, y) {
  p.disc(x, y, 4, 'steel2').disc(x, y, 3, 'white').line(x, y, x, y - 2, 'ink').line(x, y, x + 1, y + 1, 'ink');
}
/* A smiling drop thanks the donors. */
const THANKS = ['wwwwwwwwwww', 'wwwwwrwwwws', 'wwwwrrrwwws', 'wwwrRrrrwws', 'wwrRkrkrdws', 'wwrrrrrrdws', 'wwrkrrrkdws', 'wwwrkkkdwws', 'wwwwdddwwws', 'wsssssssssm'];
function bin(p, x, y) {
  shade(p, m => m.rect(x + 3, y + 12, 12, 2, 'ink'));
  thing(p, x, y, 10, 13, q => q.rect(0, 1, 10, 3, 'red2').rect(1, 0, 8, 1, 'red3').rect(0, 1, 1, 2, 'red3').rect(0, 3, 10, 1, 'red1').rect(1, 4, 8, 8, 'steel4').rect(1, 4, 2, 8, 'white').rect(7, 4, 2, 8, 'steel3').rect(3, 12, 4, 1, 'steel1'));
}
/* The game is a crossword: tiles on the board spell BLOOD. */
room('room-crossmatch', [54, 14], (p, o) => {
  shell(p, { top: 'red2', wall: 'red1', rail: 'steel4', low: 'steel3', skirt: 'steel2', lit: 'white', floor: 'steel4', joint: 'steel3' });
  p.rect(0, 28, W, 1, 'red2').rect(78, 31, 1, 12, 'steel2').rect(79, 31, 1, 12, 'steel4').rect(57, 31, 1, 12, 'steel2').rect(58, 31, 1, 12, 'steel4');
  lamp(p, 60, 17, o.night);
  p.map(THANKS, 63, 4, { w: 'paper', s: 'steel4', m: 'steel3', r: 'red2', R: 'red4', d: 'red1', k: 'ink' });
  if (!o.who) { clock(p, 68, 22); bin(p, 63, 35); }
  fridge(p, 1, 3);
  crossword(p, 25, 1, o.t);
  centrifuge(p, 31, 30, o.t);
}, p => samples(p, 1, 43));

/* ---------- laboratory ---------- */

const SCOPE = `
..kkk............
..KkkK...........
...wsm...........
...wssm..........
....wssm.........
....wssmmmm......
.....wssmsssm....
.....wssmmsssm...
......wssm.mssm..
......dddd..mssm.
.......GGd..mssm.
.......gGd..mkkm.
........k...mkkm.
............mssm.
...DDLPPLDDDDsm..
...dddddddddmsm..
.......bb..mssm..
......bbbb.msm...
..wwwwwwwwwwwwww.
.wsssssssssssssmm
.mmmmmmmmmmmmmmmm`;
const SCOPEKEY = { k: 'ink2', K: 'ink3', w: 'white', s: 'steel4', m: 'steel3', d: 'steel2', D: 'steel3', G: 'gold3', g: 'gold2', b: 'gold4', L: 'blue4', P: 'plum2' };
const FLASK = ['..wwwww..', '...wbs...', '...wbs...', '...wbs...', '..wbbbs..', '..wbbbs..', '.wbbbbbs.', '.wLLLLLs.', 'wLLLLLLls', 'wLLLLLLls', 'wLLLLLlls', '.lllllll.'];
const BOTTLE = ['.ccc.', '.ggg.', 'lbbbd', 'lbbbd', 'lwwwd', 'lwwwd', 'lbbbd', 'lbbdd'];
const JAR = ['cccccc', 'gggggg', 'lbbbbd', 'lwwwwd', 'lwwwwd', 'lbbbdd'];
const CACTUS = ['..ff..', '.Lll..', '.LLl.L', 'LLLlLl', '.LLll.', '.LLl..', 'wwwwk.', '.wwk..'];
const COAT = ['.....kk.....', '....sws.....', '..wwwswwww..', '.wwwwswwwww.', 'wwwwwswwwwwm', 'wwmwwswwwmwm', 'wwmwwswwwmwm', 'wwmwwswpbmwm', 'wwmwwswwwmwm', 'wwmwwswwwmwm', 'wwmwwswwwmwm', 'wwmwwswwwmwm', 'wwmwwswwwmwm', '.mmwwswwwmm.', '..wwwswwwm..', '..wwwswwwm..', '..wwwswwwm..', '..mmm.mmmm..'];
const STAIN = ['...KKk...', '...KKk...', '...Kkk...', '..Kkkkk..', '..kkkkk..', '.lbbbbbd.', 'lbbbbbbbd', 'lwwwwwwwd', 'lwwwbwwwd', 'lwwbbbwwd', 'lwwbbbwwd', 'lwwwwwwwd', 'lbbbbbbbd', 'lbbbbbbbd', '.dddddddd'];
function coat(p, x, y) {
  shade(p, m => m.rect(x + 2, y + 5, 12, 10, 'ink').rect(x + 4, y + 14, 8, 5, 'ink'));
  p.map(COAT, x, y, { w: 'white', s: 'steel4', m: 'steel3', k: 'steel1', b: 'blue2', p: 'red2' });
}
/* Rods, cocci and a spiral, each with a row of five wells. A filled well is a trait that fits, as in the game. */
const GERMS = [['ppp...', '......', '...ppp'], ['rr....', 'rr.rr.', '...rr.'], ['.t...t', 't.t.t.', '...t..']], WELLS = ['.#..#', '##.#.', '#####'];
function results(p, x, y) {
  shade(p, m => m.rect(x + 2, y + 2, 31, 14, 'ink'));
  p.box(x, y, 31, 14, 'white', 'steel4', 'steel2');
  WELLS.forEach((row, j) => p.at(x + 2, y + 2 + j * 4, () => {
    p.map(GERMS[j], 0, 0, { p: 'plum2', r: 'red2', t: 'teal2' });
    [...row].forEach((v, i) => v === '#' ? p.rect(8 + i * 4, 0, 3, 3, 'plum2').rect(8 + i * 4, 0, 3, 1, 'plum3') : p.frame(8 + i * 4, 0, 3, 3, 'steel4'));
  }));
}
function shelf(p, x, y) {
  shade(p, m => m.rect(x, y + 2, 28, 2, 'ink'));
  p.rect(x, y, 27, 1, 'white').rect(x, y + 1, 27, 1, 'plum1').rect(x + 3, y + 2, 1, 2, 'plum1').rect(x + 23, y + 2, 1, 2, 'plum1');
  p.map(BOTTLE, x + 1, y - 8, { c: 'white', g: 'gold1', b: 'gold2', l: 'gold3', d: 'gold1', w: 'paper' }).map(JAR, x + 7, y - 6, { c: 'white', g: 'steel3', b: 'blue3', l: 'blue4', d: 'blue2', w: 'paper' });
  p.map(CACTUS, x + 14, y - 8, { L: 'leaf3', l: 'leaf2', f: 'pink1', w: 'white', k: 'steel3' }).map(BOTTLE, x + 21, y - 8, { c: 'white', g: 'red1', b: 'red2', l: 'red3', d: 'red1', w: 'paper' });
}
function bench(p) {
  shade(p, m => m.rect(27, 48, 53, 2, 'ink'));
  p.rect(27, 34, 53, 12, 'plum2').rect(27, 34, 53, 1, 'plum1').rect(27, 46, 53, 2, 'ink2').rect(26, 30, 54, 1, 'ink').rect(26, 31, 54, 2, 'white').rect(26, 33, 54, 1, 'steel3');
  for (let x = 28; x < W; x += 13) p.box(x, 36, 12, 9, 'plum2', 'plum3', 'plum1').rect(x + 4, 38, 4, 1, 'white');
}
/* A culture with a sense of humour. It winks. */
function petri(p, x, y, t) {
  thing(p, x, y, 11, 11, q => { q.disc(5, 5, 5, 'white').disc(5, 5, 4, 'red3'); [[3, 3, 1, 2], t === 6 ? [6, 4, 2, 1] : [7, 3, 1, 2], [2, 6, 1, 1], [8, 6, 1, 1], [3, 7, 5, 1]].forEach(s => q.rect(...s, 'cream')); });
}
function tubes(p, x, y) {
  thing(p, x, y, 11, 11, q => {
    [['red3', 'red2', 3], ['gold3', 'gold2', 4], ['plum3', 'plum2', 2]].forEach(([mid, low, top], i) => q.rect(i * 4, 0, 1, 10, 'white').rect(i * 4 + 1, 0, 2, 10, 'blue4').rect(i * 4 + 1, top, 1, 10 - top, mid).rect(i * 4 + 2, top, 1, 10 - top, low));
    q.rect(0, 5, 11, 1, 'wood4').rect(0, 6, 11, 1, 'wood3').rect(0, 10, 11, 1, 'wood3');
  });
}
/* Three bubbles rise, each in its own time. */
function flask(p, x, y, t) {
  thing(p, x, y, 9, 12, q => {
    q.map(FLASK, 0, 0, { w: 'white', b: 'blue4', s: 'steel3', L: 'leaf3', l: 'leaf2' });
    [[3, 0], [5, 3], [4, 5]].forEach(([i, d]) => { const j = 10 - (t + d) % 8 / 2; if (j > 7) q.px(i, j, 'white'); });
  });
}
function slide(p, x, y, stain) {
  thing(p, x, y, 18, 4, q => { for (let j = 0; j < 4; j++) q.rect(3 - j, j, 15, 1, 'blue4').rect(3 - j, j, 4, 1, 'steel4'); q.rect(10, 1, 4, 1, stain).rect(8, 2, 5, 1, stain); });
}
/* The game compares traits: germs and their wells hang over the bench. The coat waits on its hook until the doctor comes. */
room('room-assay', [0, 14], (p, o) => {
  shell(p, { top: 'plum2', wall: 'plum3', rail: 'white', low: 'plum2', skirt: 'plum1', lit: 'white', floor: 'plum4', joint: 'plum3' });
  lamp(p, 28, 17, o.night);
  shelf(p, 0, 12);
  if (!o.who) coat(p, 8, 15);
  results(p, 48, 3);
  bench(p);
  thing(p, 27, 10, 17, 21, q => q.map(SCOPE, 0, 0, SCOPEKEY));
  petri(p, 45, 20, o.t);
  tubes(p, 57, 20);
  flask(p, 69, 19, o.t);
}, p => {
  /* the corner of another bench: stained slides and the bottle of stain */
  thing(p, 38, 47, 44, 12, q => q.poly([[9, 0], [44, 0], [44, 9], [0, 9]], 'steel4').rect(9, 0, 35, 1, 'white').line(9, 0, 0, 9, 'white'));
  slide(p, 48, 49, 'plum2'); slide(p, 43, 54, 'pink1');
  thing(p, 68, 38, 9, 15, q => q.map(STAIN, 0, 0, { K: 'ink3', k: 'ink2', l: 'plum4', b: 'plum2', d: 'plum1', w: 'white' }));
});

/* ---------- scanner room ---------- */

/* A slice through the head: skull, grey and white matter, ventricles. */
const BRAIN = `
.....wwwww.....
...wwbbbbbww...
..wbbbbdbbbbw..
.wbdbbbdbbbdbw.
.wbbdBbdbBdbbw.
wbbbBBbdbBBbbbw
wdbBBkbdbkBBbdw
wbdBBkkdkkBBdbw
wbbBBbkdkbBBbbw
wbdBBbkdkbBBdbw
wdbBBkkdkkBBbdw
wbbbBkbdbkBbbbw
.wbdBBbdbBBdbw.
.wbbdbbdbbdbbw.
..wbbbbdbbbbw..
...wwbbbbbww...
.....wwwww.....`;
const APRON = ['.....hh.....', '......h.....', '...hhhhhh...', '..tt....tt..', '.tpptt.tppt.', '.tPppttpppt.', '..tPppppdt..', '..tPppppdt..', '.tPppppppdt.', '.tPppppppdt.', '.tbbbbbbbbt.', '.tPppppppdt.', 'tPppppppppdt', 'tPppppppppdt', 'tPppppppppdt', 'tPppppppppdt', 'tPppppppppdt', 'tddddddddddt', 'tttttttttttt'];
/* Where the cross-hair looks in each frame. It comes to rest on the lesion. */
const LOOK = [[5, 4], [7, 6], [10, 8], [13, 11], [14, 12], [14, 12], [11, 11], [7, 7]];
function gantry(p, x, y, t) {
  shade(p, m => m.rect(x + 12, y + 41, 20, 3, 'ink'));
  thing(p, x, y, 31, 41, q => {
    const cut = [9, 6, 4, 3, 2, 2, 1, 1];
    for (let j = 0; j < 38; j++) { const c = cut[j] || (j > 35 ? j - 35 : 0); q.rect(c, j, 31 - 2 * c, 1, 'steel4').rect(c, j, 2, 1, 'white').rect(29 - c, j, 2, 1, 'steel3'); }
    q.rect(9, 0, 13, 1, 'white').rect(6, 1, 15, 1, 'white').rect(3, 37, 25, 1, 'steel3').rect(4, 38, 23, 3, 'steel1').rect(4, 38, 23, 1, 'steel2');
    q.rect(10, 2, 11, 3, 'ink'); for (let i = 0; i < 3; i++) q.rect(11 + i * 3, 3, 3, 1, i === (t >> 1) % 3 ? 'leaf3' : 'leaf1');
    q.disc(15, 19, 12, 'steel3').disc(15, 19, 11, 'white').disc(15, 19, 10, 'steel2');
    /* the tube runs round the ring */
    for (let j = -10; j <= 10; j++) for (let i = -10; i <= 10; i++) { const d = Math.hypot(i, j), a = (Math.atan2(j, i) / Math.PI / 2 + 2 - t / 8) % 1; if (d < 9.5) q.px(15 + i, 19 + j, d > 7.6 ? ['blue2', 'blue2', 'blue2', 'blue3', 'blue3', 'blue3', 'blue4', 'white'][Math.floor(a * 8)] : d > 5.4 ? 'ink' : 'ink2'); }
  });
}
function table(p, x, y) {
  thing(p, x, y, 19, 16, q => {
    q.rect(0, 0, 19, 2, 'blue2').rect(0, 2, 19, 1, 'white').rect(0, 3, 19, 2, 'steel4').rect(0, 5, 19, 1, 'steel3');
    q.rect(4, 6, 11, 8, 'steel3').rect(4, 6, 2, 8, 'steel4').rect(13, 6, 2, 8, 'steel2').rect(2, 14, 15, 2, 'steel2').rect(2, 14, 15, 1, 'steel3');
  });
}
/* The bear on the table, feet first. */
const BODY = ['..bbbbbbbbs..', '.bbbbcccbbss.', '.bbb.ccc.bbb.', 'bcccscccbcccs', 'bcccs.s.bcccs', '.ssskkkkksss.'];
function scan(p, x, y, t) {
  const [a, b] = LOOK[t];
  thing(p, x, y, 27, 24, q => {
    q.box(0, 0, 27, 23, 'steel2', 'steel3', 'steel1').rect(2, 2, 23, 19, 'ink').rect(22, 22, 2, 1, 'leaf3');
    q.map(BRAIN, 6, 3, { w: 'white', b: 'blue3', B: 'blue4', d: 'blue2', k: 'ink' }).rect(15, 12, 3, 2, 'red3').rect(16, 11, 2, 1, 'red3').rect(16, 12, 1, 1, 'red4');
    q.rect(2, b + 1, 23, 1, 'gold3').rect(a + 2, 2, 1, 19, 'gold3').frame(a, b - 1, 5, 5, 'gold4');
  });
}
/* The game asks where the lesion is: a cross-hair searches the scan. The room is dim, but for the glow of the scanner. */
room('room-localize', [24, 14], (p, o) => {
  shell(p, { top: 'ink2', wall: 'blue2', rail: 'blue3', low: 'blue1', skirt: 'ink2', lit: 'blue3', floor: 'blue1', joint: 'blue1' });
  if (o.night) shade(p, m => m.rect(0, 0, W, H, 'ink'));
  shade(p, m => m.rect(0, 2, W, 43, 'ink').ellipse(62, 30, 62, 29, 'white'));
  p.rect(1, 3, 16, 1, 'steel3').map(APRON, 3, 3, { h: 'steel4', t: 'teal5', P: 'teal4', p: 'teal3', d: 'teal2', b: 'teal1' });
  p.box(20, 3, 23, 9, 'red2', 'red3', 'red1').write('X-RAY', 22, 5, 'white');
  gantry(p, 48, 7, o.t);
  table(p, 54, 36);
  thing(p, 57, 24, 13, 13, q => teddy(q.map(BODY, 0, 7, FUR), 2, 0, o.t === 6));
}, (p, o) => {
  scan(p, 1, 27, o.t);
  thing(p, 0, 51, 34, 6, q => { q.rect(0, 0, 34, 6, 'ink2').rect(0, 0, 34, 1, 'ink3').rect(5, 2, 20, 4, 'steel1'); for (let i = 0; i < 12; i++) q.rect(6 + (i % 6) * 3, 3 + 2 * (i / 6 | 0), 2, 1, 'steel3'); q.rect(28, 2, 3, 4, 'steel3').rect(28, 2, 1, 4, 'steel4'); });
});

/* ---------- operating room ---------- */

const ECG = [0, 0, -1, 0, 0, 1, -5, 2, 0, 0, -1, -1, 0, 0, 0, 0, 0];
function trace(p, x, y, t) {
  shade(p, m => m.rect(x + 2, y + 2, 21, 12, 'ink'));
  p.box(x, y, 21, 12, 'steel3', 'steel4', 'steel1').rect(x + 2, y + 2, 17, 8, 'ink');
  p.at(x + 2, y + 7, () => ECG.forEach((v, i) => { const age = (t * 2 - i + 16) % 16; if (age < 13) p.rect(i, Math.min(v, Math.sign(v)), 1, Math.abs(v) || 1, age ? age < 8 ? 'leaf3' : 'leaf2' : 'white'); }));
}
/* A chart of a cascade: one step sets off the next. */
function flow(p, x, y) {
  p.rect(x, y, 19, 13, 'paper').rect(x + 1, y + 12, 18, 1, 'steel4').rect(x + 18, y + 1, 1, 12, 'steel4');
  ['red3', 'gold3', 'blue3'].forEach((c, i) => {
    if (i) p.rect(x + i * 6, y + i * 4 - 2, 3, 1, 'ink3').rect(x + i * 6 + 2, y + i * 4 - 1, 1, 2, 'ink3');
    p.rect(x + 1 + i * 6, y + 1 + i * 4, 5, 3, c);
  });
}
/* A small z, then a big one: the patient is asleep. */
function snore(p, t) {
  if (t !== 4 && t !== 5) p.map(['zzzz', '..z.', '.z..', 'zzzz'], 5, 13, { z: 'white' });
  if (t < 4 || t === 7) p.map(['zzzzz', '...z.', '..z..', '.z...', 'zzzzz'], 2, 5, { z: 'white' });
}
/* Scalpel, forceps, scissors, clamp, syringe: laid out in the order in which they are needed. */
const KIT = `
.w...w.w...w...w.....w.......w..
.ww..w.w...w...w.....w.......w..
.ww..w.w....w.w......w......www.
.w...s.s.....w.......s......bbb.
.s...s.s....s.s.....s.s.....bbb.
.s...sss..ggg.ggg.sss.sss...bbb.
.s....s...g.g.g.g.s.s.s.s....s..
.s....s...ggg.ggg.sss.sss...sss.`;
function theatreLamp(p, x, y) {
  p.rect(x - 1, 0, 3, y, 'steel2').rect(x - 1, 0, 1, y, 'steel4');
  thing(p, x - 16, y, 33, 12, q => {
    q.ellipse(16, 4, 16, 4, 'steel4').ellipse(14, 3, 11, 3, 'white').ellipse(16, 7, 16, 4, 'steel3').ellipse(16, 7, 15, 4, 'steel1');
    [[16, 7], [26, 7], [6, 7], [21, 9], [11, 9], [21, 5], [11, 5]].forEach(([a, b]) => q.rect(a - 2, b, 5, 1, 'gold4').rect(a - 1, b - 1, 3, 1, 'gold4').rect(a - 1, b, 3, 1, 'white').rect(a - 1, b + 1, 3, 1, 'gold3'));
  });
}
/* The bear sleeps under a drape that rises over its belly and its feet. */
const RISE = [0, 1, 2, 2, 3, 3, 3, 3, 3, 3, 3, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2, 3, 3, 3, 2, 1, 0];
function operatingTable(p, x, y) {
  shade(p, m => m.rect(x + 12, y + 27, 30, 1, 'ink'));
  thing(p, x, y, 45, 26, q => {
    q.rect(19, 15, 7, 8, 'steel3').rect(19, 15, 2, 8, 'steel4').rect(24, 15, 2, 8, 'steel2').rect(10, 23, 25, 3, 'steel2').rect(11, 23, 23, 1, 'steel4');
    q.rect(0, 8, 45, 3, 'ink3').rect(0, 8, 45, 1, 'steel2').rect(0, 11, 45, 1, 'steel3').rect(1, 5, 9, 3, 'white').rect(1, 7, 9, 1, 'steel4');
    RISE.forEach((r, i) => { const k = i % 8; q.rect(11 + i, 6 - r, 1, r + (k > 1 && k < 6 ? 12 : 11), k < 2 ? 'teal4' : k < 6 ? 'teal3' : 'teal2').rect(11 + i, 6 - r, 1, 2, 'teal5').rect(11 + i, 6 - r, 1, 1, 'white'); });
  });
}
/* The game puts steps in order: the instruments lie in theirs, and a chart hangs on the tiles. The lamp throws a cone of light, at night the only one. */
room('room-cascade', [52, 14], (p, o) => {
  shell(p, { top: 'teal2', wall: 'teal3', rail: 'teal5', low: 'teal2', skirt: 'teal1', lit: 'teal5', floor: 'teal4', joint: 'teal3' });
  for (let y = 5; y < 30; y += 6) p.rect(0, y, W, 1, 'teal2');
  for (let x = 0; x < W; x += 8) p.rect(x, 0, 1, 30, 'teal2');
  const cone = low => [[17, 13], [39, 13], [39 + (low - 13) / 2, low], [17 - (low - 13) / 2, low]];
  if (o.night) shade(p, m => m.rect(0, 0, W, H, 'ink').poly(cone(H), 'white'));
  light(p, m => m.poly(cone(28), 'ink'));
  trace(p, 56, 3, o.t);
  if (!o.who) flow(p, 57, 17);
  theatreLamp(p, 28, 3);
  operatingTable(p, 6, 20);
  thing(p, 8, 19, 9, 7, q => teddy(q, 0, 0, true));
  snore(p, o.t);
}, p => thing(p, -1, 47, 36, 10, q => q.box(0, 0, 36, 10, 'teal1', 'white', 'steel3').rect(0, 1, 2, 9, 'steel4').map(KIT, 3, 1, { w: 'white', s: 'steel3', g: 'gold3', b: 'blue3' })));

})(typeof module === 'object' ? globalThis.Art : Art);
