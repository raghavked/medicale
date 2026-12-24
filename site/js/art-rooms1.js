/* Medicale: four rooms of the hospital. Emergency bay, lecture theatre, examination room, conference room. */
(function (Art) {
'use strict';
const { Pix, PAL } = Art, W = 80, H = 56;

/* ---------- tools ---------- */

/* Many rectangles at once: 'colour x y w h, colour x y w h, ...' */
function fill(p, list) {
  for (const one of list.split(',')) { const [c, x, y, w, h] = one.trim().split(' '); p.rect(+x, +y, +w, +h, c); }
  return p;
}
/* A small picture of its own, w by h, with an ink line around it: for things that stand in front of the wall. */
const cut = (w, h, draw) => new Pix(w + 2, h + 2).at(1, 1, draw).outline();
/* The same from rows of letters. */
function cutMap(rows, key) { const r = rows.trim().split('\n'); return cut(r[0].length, r.length, s => s.map(r, 0, 0, key)); }
/* A solid thing like Pix.box, but with its corners cut. */
function slab(p, w, h, mid, lit, low) {
  p.rect(1, 0, w - 2, h, mid).rect(0, 1, w, h - 2, mid).rect(1, 0, w - 2, 1, lit).rect(0, 1, 1, h - 2, lit);
  return p.rect(1, h - 1, w - 2, 1, low).rect(w - 1, 1, 1, h - 2, low);
}

/* Every colour of the palette and the one a step below it. */
const DOWN = {}, num = c => parseInt(PAL[c].slice(1), 16);
for (const ramp of ['ink steel1 steel2 steel3 steel4 white', 'steel4 paper', 'ink ink2 ink3', 'ink teal1 teal2 teal3 teal4 teal5', 'ink blue1 blue2 blue3 blue4', 'ink red1 red2 red3 red4',
  'red1 pink1 pink2 pink3', 'wood1 gold1 gold2 gold3 gold4', 'ink plum1 plum2 plum3 plum4', 'ink leaf1 leaf2 leaf3', 'ink wood1 wood2 wood3 wood4 cream'])
  ramp.split(' ').reduce((low, c) => { DOWN[num(c)] = low; return c; });
/* One step darker wherever draw() paints ink; white spares a place again. For shadows, and for a room at night. */
function shade(p, draw) {
  const m = new Pix(W, H), d = p.d;
  draw(m);
  for (let i = 0; i < d.length; i += 4) {
    const c = m.d[i + 3] && m.d[i] < 99 && DOWN[d[i] << 16 | d[i + 1] << 8 | d[i + 2]];
    if (c) p.px(i / 4 % W, Math.floor(i / 4 / W), c);
  }
}
/* The shadow of a thing that hangs on the wall. */
const hang = (p, x, y, w, h) => shade(p, m => m.rect(x + 2, y + 2, w, h, 'ink'));

/* Upper wall, rail, lower wall, skirting board, floor with its lit line. */
function shell(p, c) {
  p.rect(0, 0, W, 32, c.up).rect(0, 0, W, 2, c.top).rect(0, 31, W, 1, c.rail).rect(0, 32, W, 1, c.under).rect(0, 33, W, 10, c.low).rect(0, 43, W, 2, c.foot);
  p.rect(0, 45, W, 11, c.floor).rect(0, 45, W, 1, c.lit);
}
/* A lamp in the ceiling. At night it lights a cone of the room; the rest is a step darker, the far corners two. */
function lamp(p, night, x, w) {
  const cone = (m, slope) => { for (let y = 0; y < H; y++) { const d = Math.floor(y * slope); m.rect(x - d, y, w + 2 * d, 1, 'white'); } };
  if (night) for (const slope of [0.5, 2]) shade(p, m => { m.rect(0, 0, W, H, 'ink'); cone(m, slope); });
  p.rect(x, 0, w, 2, night ? 'white' : 'steel4').rect(x, 2, w, 1, night ? 'gold4' : 'steel3');
}

/* A room is one layer behind the doctor and one before. Each is painted once for every frame and then kept, so that a page full of rooms stays quick.
   spot: where the top left corner of the doctor's picture goes. */
const kept = new Map();
function room(name, spot, back, front) {
  const [x, y] = spot;
  const layer = (draw, o) => {
    const key = [name, draw === back, o.t, o.night, o.slide, o.solved].join();
    if (!kept.has(key)) { const q = new Pix(W, H); draw(q, o); kept.set(key, q); }
    return kept.get(key);
  };
  Art.add(name, { w: W, h: H, frames: 8, spot, paint(p, opt) {
    const o = { ...opt, t: opt.t % 8, night: !!opt.night };
    p.d.set(layer(back, o).d);
    if (o.who && Art.pictures.doctor) {
      shade(p, m => m.rect(x + 11, y + 36, 16, 1, 'ink').rect(x + 9, y + 37, 16, 1, 'ink'));
      p.blit(Art.paint('doctor', { ...o.who, t: o.t % 4 }), x, y);
    }
    if (front) p.blit(layer(front, o));
  } });
}

/* ---------- emergency bay: a teddy bear is the patient, and the telephone rings ---------- */

/* Cloth in folds, each lit on its left side and deep on its right, on hooks. */
function curtain(p, x, y, h, folds, [lit, mid, low, deep]) {
  for (const w of folds) {
    p.rect(x, y, w, h, mid).rect(x, y + 1, 1, h - 2, lit).rect(x + w - 2, y, 1, h, low).rect(x + w - 1, y, 1, h - 1, deep).px(x + 1, y - 1, 'steel1');
    x += w;
  }
}

/* One heartbeat, column by column: from which row to which row the trace runs. */
const BEAT = [[0, 0], [0, 0], [0, 0], [0, 0], [-5, 0], [-1, 2], [0, 0], [0, 0], [-1, -1], [-1, -1]];
function monitor(p, t) {
  slab(fill(p, 'steel2 9 -4 5 4, steel3 9 -4 1 4'), 24, 19, 'steel3', 'steel4', 'steel2');
  fill(p, 'ink 2 2 20 15, leaf3 2 17 2 1, gold3 5 17 1 1, steel2 17 17 5 1');
  const head = Math.round(t * 2.5);
  for (let i = 0; i < 20; i++) {
    const age = (head - i + 20) % 20, [a, b] = BEAT[i % 10];
    if (age < 16) p.rect(2 + i, 8 + a, 1, b - a + 1, age < 1 ? 'white' : age < 9 ? 'leaf3' : 'leaf2');
  }
  p.write('72', 14, 12, 'leaf3').map('rr.rr\nrrrrr\n.rrr.\n..r..', 4, 12, { r: t % 4 < 2 ? 'red3' : 'red1' });
}

function stretcher() {
  const s = cut(46, 26, s => {
    /* wheels and legs */
    fill(s, 'steel2 9 17 3 5, steel3 9 17 1 5, steel2 33 17 3 5, steel3 33 17 1 5, steel2 4 20 38 2, steel4 4 20 38 1');
    for (const x of [7, 38]) s.disc(x, 23, 2, 'ink2').px(x, 23, 'steel4').px(x - 1, 22, 'ink3');
    /* mattress, its raised head end, pillow */
    fill(s, 'steel3 0 15 44 2, steel4 0 15 44 1, steel2 38 6 2 9, white 0 10 28 5, steel4 0 13 28 1, steel3 0 14 28 1');
    for (let i = 0; i < 18; i++) s.at(27 + i, 10 - (i >> 1), () => fill(s, 'white 0 0 1 3, steel4 0 3 1 1, steel3 0 4 1 1'));
    for (let i = 0; i < 12; i++) s.at(32 + i, 5 - (i >> 1), () => fill(s, 'white 0 0 1 1, blue4 0 1 1 2, blue3 0 3 1 1'));
    /* blanket, with the sheet turned over it */
    fill(s, 'teal3 0 9 15 8, teal3 1 17 3 1, teal3 5 17 4 1, teal3 10 17 4 1, teal4 0 9 15 1, teal2 3 11 1 7, teal2 8 12 1 6, teal2 13 11 1 7');
    fill(s, 'teal4 4 10 1 5, teal4 9 11 1 5, white 15 9 3 7, steel4 17 10 1 6');
  });
  /* the side rail comes after the outline, so that it stays open between its bars */
  return s.at(1, 1, () => fill(s, 'ink 20 4 12 1, ink 19 5 1 2, ink 32 5 1 2, steel4 20 5 12 1, steel2 20 6 12 1, steel2 21 7 1 8, steel2 25 7 1 8, steel2 30 7 1 8'));
}

/* The bag on its stand. In the chamber below it a drop gathers, falls and is gone. */
const drip = t => cut(11, 48, s => {
  fill(s, 'steel4 9 1 1 45, steel2 10 1 1 45, steel4 2 0 9 1, steel2 2 1 9 1, steel3 5 46 7 1, steel1 5 47 2 1, steel3 4 2 1 2');
  fill(s, 'white 2 3 5 1, blue4 1 4 7 8, white 1 4 1 8, blue3 2 6 6 6, blue2 7 6 1 6, white 3 7 3 3, blue2 2 12 5 1, white 3 13 3 5, blue3 3 17 3 1, blue3 4 18 1 6');
  if (t < 7) s.px(4, Math.max(13, 10 + t), 'blue2');
});

const PHONE = `
.hhhhhhhhh.
hHHHHHHHHhh
hhh.....hhh
hh.rrrrr.hh
..rRwwwRd..
.rRwkwkwRd.
.rRwwRwwRd.
.rRwkwkwRd.
.rRRwwwRRd.
.ddddddddd.`;
function phone(p, on) {
  fill(p, on ? 'gold4 3 0 5 1, gold3 2 1 7 3, white 3 1 2 2, steel2 2 4 7 1' : 'gold2 3 0 5 1, gold2 2 1 7 3, gold3 3 1 2 2, steel2 2 4 7 1');
  if (on) fill(p, 'gold2 -2 2 2 1, gold2 11 2 2 1').line(0, 0, -1, -1, 'gold2').line(10, 0, 11, -1, 'gold2');
  p.map(PHONE, 0, 6, { h: 'ink2', H: 'ink3', r: 'red3', R: 'red2', d: 'red1', w: 'white', k: 'steel3' });
}

const TEDDY = `
.bb...bb.
bcbwwwbcs
bbwwwwwds
.wwbbbdd.
.bkbbbks.
bbbckcbbs
.bbcccbs.
..bbbbs..
bbbcccbss
bbbcccbss
.bbbbbss.
.bb...bs.
.cc...cc.`;
const teddy = () => cutMap(TEDDY, { b: 'wood3', c: 'cream', s: 'wood2', k: 'ink', w: 'white', d: 'steel3' });

/* The emergency bag, with the heart of the house as on the roof. */
const BADGE = `
.ww...ww.
wwww.wwww
wwwwtwwww
wwwtttwww
.wwwtwww.
..wwwww..
...www...
....w....`;
const bag = () => cut(19, 14, s => {
  fill(s, 'ink3 6 0 7 1, ink3 6 1 1 2, ink3 12 1 1 2, red2 1 3 17 12, red2 0 5 19 10, red4 1 3 17 1, red3 0 5 1 10, red3 1 4 17 1, red1 17 5 2 10');
  s.map(BADGE, 5, 5, { w: 'white', t: 'teal2' });
});

room('room-oncall', [1, 14], (p, { t, night }) => {
  shell(p, { up: 'pink3', top: 'red4', rail: 'white', under: 'red2', low: 'red3', foot: 'red2', floor: 'steel4', lit: 'white' });
  p.rect(0, 53, W, 2, 'red3');
  hang(p, 0, 6, 28, 34); hang(p, 31, 14, 11, 10); hang(p, 44, 4, 24, 19);
  fill(p, 'steel4 0 5 31 1, steel2 0 6 31 1');
  curtain(p, 0, 8, 33, [5, 6, 5, 7, 5], ['red4', 'red3', 'red2', 'red1']);
  lamp(p, night, 32, 14);
  p.at(31, 8, () => phone(p, t % 4 < 2)).at(44, 4, () => monitor(p, t)).blit(drip(t), 68, 2);
  shade(p, m => m.rect(37, 47, 43, 4, 'ink'));
  p.blit(stretcher(), 31, 23).blit(teddy(), 39, 24);
}, p => p.blit(bag(), 45, 41));

/* ---------- lecture theatre: o.slide is the picture on the screen, 'heart' or 'brain' ---------- */

/* marks: the points the three labels belong to. */
const SLIDES = {
  heart: { beats: true, marks: [[17, 4], [20, 8], [18, 15]], art: `
.........oo.oo.oo.....
.........rR.rR.rR.....
...bb...rrrrrrrrrRR...
...Bb..rrllllrrrrrRR..
...Bb..rllrrRRRrrrrR..
...Bb..rlrR.bbbRrrrR..
...Bb..rlrBBBBBbRrrR..
...Bb..rrBcccBBBbbRbb.
...Bbb.rrBcBBBBBBBbbb.
..oBBoorrBBbrrrBBBBbb.
.ollrrorrBBrrrrrrbbb..
.olrrrroRBBllrrrrrrR..
ollrrrroRrllllrrrrrrR.
olrrrrroRrllrrgrrrrrR.
olrrrroRrrlrrrgrrrrrRR
orrrrroRrrrrrgrrrrrrRR
.orrrooRrrrrrgrrrrrrRR
..ooo.oRrrrrgrrrrrrRRo
......oRrrrrgrrrrrRRRo
.......oRrrgrrrrrRRRo.
........oRRgrrrrRRRoo.
.........oRRrrrRRRoo..
...........ooRRRooo...
.............oooo.....` },
  brain: { marks: [[18, 3], [20, 8], [20, 14]], art: `
.........qqqqqqqq.........
.....qqqqPPPqPPPPqqq......
...qqPPPPPPqPPPqPPPPqq....
..qPPPqqPPqPPPqPPPqPPPq...
.qPPPqPPPPqPPqPPPqPPPPPq..
.qPPqPPPqPPqPPqPPqPPqqPPq.
qPPPqPPqPPPqPPPqPPqPPPqPq.
qPPPPqPPqPPPqPPPPPPqPPPPq.
qpPPPPPPPqPPPPqqqPPPqqPPq.
qpPPqqPPPPqqqqPPPqqPPPPpq.
.qppPPqqqqPPPPPPPPPqqPppq.
..qqqqpPPPPPPPqqPPPPPpqq..
....qpPPPqqPPPPPqqqqqqq...
....qppPPPPqqqPPpqvvvvvq..
.....qpppPPPPPppqwwwwwwwq.
......qqqppppqqqkqvvvvvvq.
.........qqqqqkkkqwwwwwq..
..............qkkqqvvqq...
...............qkkq.......
................qq........` },
};
const FLESH = { o: 'red1', R: 'red2', r: 'red3', l: 'red4', b: 'blue2', B: 'blue3', c: 'blue4', g: 'gold3', q: 'pink1', p: 'pink2', P: 'pink3', v: 'plum3', w: 'plum2', k: 'cream' };
function screen(p, { t, slide }) {
  const { beats, marks, art } = SLIDES[slide] || SLIDES.heart, rows = art.trim().split('\n'), said = Math.min(2, t >> 1);
  fill(p, 'gold2 -1 -3 43 3, gold4 -1 -3 43 1, gold1 -1 -1 43 1, white 0 0 41 29, steel4 40 0 1 29, ink2 0 29 41 1, steel3 20 30 1 2');
  /* on the beat, once a second, the heart is one row and one column smaller */
  p.map(beats && t % 4 === 2 ? rows.filter((r, j) => j !== 17).map(r => r.slice(0, 15) + r.slice(16)) : rows, 2, 3, FLESH);
  marks.forEach(([x, y], i) => {
    const [first, second] = i === said ? ['red2', 'red3'] : ['steel1', 'steel3'];
    p.rect(x + 3, y + 3, 25 - x, 1, 'steel2').px(x + 2, y + 3, 'ink').rect(30, y + 2, [9, 7, 8][i], 1, first).rect(30, y + 4, [6, 8, 5][i], 1, second);
  });
}

const lectern = () => cut(15, 19, s => {
  fill(s, 'wood3 1 3 12 14, wood4 1 3 1 14, wood2 11 3 2 14, wood2 1 3 12 1, wood2 0 17 14 2, wood3 0 17 14 1, wood4 0 0 14 3, cream 0 0 14 1, wood3 0 2 14 1');
  fill(s.disc(6, 9, 3, 'gold2').disc(6, 9, 2, 'gold3'), 'gold4 5 8 1 2, red2 4 13 1 2, red2 8 13 1 2');
});
const deskLamp = on => cut(10, 9, s => fill(s, `leaf3 1 0 8 1, leaf2 0 1 10 2, leaf3 0 1 2 1, ${on ? 'white' : 'leaf1'} 0 3 10 1, gold2 5 4 1 4, gold3 3 8 5 1`));

const FOUNDER = `
..wwww..
.wssssw.
.wkssks.
.wsssss.
.wwssww.
..wwww..
.kkwwkk.
kkkggkkk`;
function portrait(p) { p.box(0, 0, 12, 14, 'gold2', 'gold4', 'gold1').rect(2, 2, 8, 10, 'leaf1').map(FOUNDER, 2, 4, { w: 'steel4', s: 'wood4', k: 'ink2', g: 'gold3' }); }

/* The front row from behind: one in a white coat, one with the bow of a scrub cap. */
const COAT = `
.......jjjhhh........
.....jjjjhhhhhh......
....jjjhhhhhhhhh.....
...jjjhhhhhhhhhhh....
...jjhhhhhhhhhhhh....
...jhhhhhhhhhhhhi....
...hhhhhhhhhhhhhi....
..shhhhhhhhhhhhhis...
..sShhhhhhhhhhhiSs...
...sihhihhihhiiis....
....iihhihhihiii.....
.....iiiSiiSii.......
.......SSSSSS........
....wwwwSSSSwwwww....
..wwwwwwwwwwwwwwwww..
.wwwwwwwwwwwwwwwwwww.`;
const CAP = `
.......CCCccc........
.....CCCccccccc......
....CCCccccccccc.....
...CCccccccccccccc...
...Cccccccccccccdd...
...cccccccccccccdd...
...dccccccccccccdD...
..sDddCCccccCCddDDs..
..sSDDCcCddCcCDDDSs..
...shhDCCddCCDhhhs...
....hhhCCDDCChhhh....
.....hhCDhhDChhh.....
.......SSSSSS........
....bbbbSSSSbbbbb....
..bbbbbbbbbbbbbbbbb..
.bbbbbbbbbbbbbbbbbbb.`;
const SEATED = { s: 'wood4', S: 'wood3', j: 'ink3', h: 'ink2', i: 'ink', w: 'steel4', C: 'teal4', c: 'teal3', d: 'teal2', D: 'teal1', b: 'teal3' };

/* Wooden panels, sunk into the wall. */
function panels(p, y, h, [lit, mid, low]) {
  for (let x = -5; x < W; x += 15) p.rect(x, y, 12, h, mid).rect(x, y, 12, 1, low).rect(x, y, 1, h, low).rect(x, y + h - 1, 12, 1, lit).rect(x + 11, y, 1, h, lit);
}

room('room-rounds', [11, 14], (p, o) => {
  shell(p, { up: 'wood3', top: 'wood2', rail: 'gold3', under: 'wood1', low: 'wood2', foot: 'wood1', floor: 'wood4', lit: 'cream' });
  panels(p, 4, 24, ['wood4', 'wood3', 'wood2']); panels(p, 34, 7, ['wood3', 'wood2', 'wood1']);
  /* the boards and the edge of the stage */
  fill(p, 'wood3 0 48 80 1, gold3 0 52 80 1, wood2 0 53 80 3, wood3 31 46 1 2, wood3 70 46 1 2, wood3 40 49 1 3, wood3 6 49 1 3');
  hang(p, 2, 4, 12, 14); hang(p, 37, 5, 41, 30);
  p.at(2, 4, portrait);
  if (o.night) shade(p, m => m.rect(0, 0, W, H, 'ink').disc(6, 27, 10, 'white').poly([[40, 45], [76, 45], [82, 51], [34, 51]], 'white'));
  p.at(37, 5, () => screen(p, o)).blit(lectern(), -1, 31).blit(deskLamp(o.night), 1, 22);
}, (p, { t }) => p.blit(cutMap(COAT, SEATED), 35, t === 4 || t === 5 ? 40 : 39).blit(cutMap(CAP, { ...SEATED, h: 'wood1' }), 57, 40));

/* ---------- examination room: a chest and a hand on the viewer ---------- */

/* k black, b body, B rib or soft bone, w bone. */
const CHEST = `
bbbbbbbwwwwbbbbbbb
bbbbbbbbwwbbbbbbbb
bbwwwwbbwwbbwwwwbb
bwkkkwwwwwwwwkkkwb
bkkkkkkbwwbkkkkkkb
bkBBBkkbwwbkkBBBkb
bkkkkBkbwwbkBkkkkb
bkkkkkkbwwbkkkkkkb
bkBBBkkbwwwkkBBBkb
bkkkkBkbwwwwkBkkkb
bkkkkkkbwwwwwkkkkb
bkBBBkkbwwwwwwBBkb
bkkkkBkbwwwwwwwkkb
bkkkkkkwwwwwwwwwkb
bkkwwwwwwwwwwwwwwb
bwwwwwwwwwwwwwwwwb
bbbbbbbbwwbbbbbbbb`;
const HAND = `
kkkkkkkkkk
kkkkBkkkkk
kkBkwkBkkk
kkwkwkwkkk
kkBkBkBkBk
kkwkwkwkwk
kkwkwkwkwk
kkBkBkBkBk
Bkwkwkwkwk
wkkwwwkwkk
kwkwwwwkkk
kkwBwwwkkk
kkkBBBBkkk
kkkkwwkkkk
kkkkwwkkkk
kkkkwwkkkk
kkkkwwkkkk`;
const FILM = { b: 'blue2', B: 'blue3', w: 'blue4', k: 'ink' };
/* Now and then the light behind the right film flickers. */
function viewer(p, dim) {
  fill(slab(p, 34, 23, 'steel3', 'steel4', 'steel2'), `white 2 2 30 18, blue4 2 20 30 1, ${dim ? 'blue4' : 'white'} 21 2 11 18, leaf3 25 22 2 1, gold3 28 22 1 1`);
  p.map(CHEST, 3, 3, FILM).map(HAND, 22, 3, FILM);
}

function eyechart(p) {
  fill(p, 'white 0 0 11 23, steel4 10 0 1 23, steel3 0 22 11 1, steel2 -1 -1 13 1, ink 3 2 1 6, ink 3 2 5 1, ink 3 4 4 1, ink 3 7 5 1').write('FP', 2, 10, 'ink');
  fill(p, 'ink2 2 17 2 2, ink2 5 17 2 2, ink2 8 17 2 2, ink3 2 20 1 1, ink3 4 20 1 1, ink3 6 20 1 1, ink3 8 20 1 1');
}

/* Blood pressure: dial, rolled cuff in its wire basket, tube and bulb. */
const CUFF = `
....kk.....
....k......
.BBBBBBBB..
.bbbbbbdbd.
.bwwwbbdbd.
mbwwwbbdbdM
mbbbbbbdbdM
mmmmmmmmmmM
.bbbbbbdbd.
.mmmmmmmmM.`;
const NEEDLE = [[2, 3], [3, 2], [4, 2], [5, 2], [6, 3], [5, 2], [4, 2], [3, 2]];
function gauge(p, t) {
  fill(p.disc(4, 4, 4, 'steel1').disc(4, 4, 3, 'white'), 'steel2 4 1 1 1, steel2 1 4 1 1, steel2 7 4 1 1').line(4, 4, ...NEEDLE[t], 'red2').px(4, 4, 'ink');
  fill(p.path([[8, 6], [10, 8], [10, 10]], 'steel1'), 'steel1 9 11 2 4, steel3 9 11 1 2').map(CUFF, -1, 10, { k: 'steel1', m: 'steel4', M: 'steel2', b: 'blue2', B: 'blue3', d: 'blue1', w: 'white' });
}

const couch = () => cut(45, 25, s => {
  /* cupboard with three doors */
  fill(s, 'steel4 4 11 37 14, steel3 4 11 37 2, white 4 13 1 10, steel3 39 13 2 10, steel1 4 23 37 2, steel2 8 16 5 1, steel2 20 16 5 1, steel2 32 16 5 1');
  fill(s, 'steel3 16 13 1 10, white 17 13 1 10, steel3 28 13 1 10, white 29 13 1 10');
  /* cushion with a raised head end */
  fill(s, 'teal2 0 6 43 5, teal1 43 7 1 3, teal3 12 6 31 1, teal1 0 10 43 1');
  for (let i = 0; i < 14; i++) s.rect(i, i >> 1, 1, 10 - (i >> 1), 'teal2').px(i, i >> 1, 'teal3');
  /* paper, from the head end to the foot and over the edge */
  for (let i = 1; i < 14; i++) s.rect(i, (i >> 1) - 1, 1, 2, i % 5 ? 'white' : 'steel4');
  fill(s, 'white 13 5 26 2, steel4 17 6 4 1, steel4 25 6 3 1, white 33 5 7 11, steel4 39 6 1 10, steel4 35 9 1 6, white 33 16 2 1, white 37 16 2 1');
});

const stool = () => cut(17, 15, s => {
  fill(s, 'steel2 6 5 4 6, steel4 6 5 1 6, steel1 9 5 1 6, steel4 3 11 11 1, steel2 1 12 15 1, ink2 0 13 3 2, ink2 14 13 3 2, ink2 7 13 3 3, ink3 0 13 1 1, ink3 14 13 1 1, ink3 7 13 1 1');
  fill(s, 'gold2 1 0 14 5, gold2 0 1 16 3, gold4 1 0 14 1, gold3 0 1 16 1, gold1 1 4 14 1');
});

const PLANT = `
.......l........
.......lg.......
...l...lgd...l..
...lg..lgd...lg.
...lg.llgd..lgd.
...lgdlggd..lgd.
....lglggd.lggd.
....lglggdlggd..
.l..lglggdlggd..
.lg.llgggdlgd...
.lgd.lgggdlgd.l.
..lgdlgggllgdlg.
..lggdlgglggdgd.
...lggdgglggdd..
....lggdglgdd...
..cccccccccccc..
..wwwwwwwwwwoo..
..owwwwwwwwooo..
...owwwwwwooo...
...owwwwwwooo...
...owwwwwwooo...
...oowwwwoooo...
....owwwwooo....`;
const plant = () => cutMap(PLANT, { l: 'leaf3', g: 'leaf2', d: 'leaf1', c: 'cream', w: 'wood3', o: 'wood2' });

room('room-workup', [45, 14], (p, { t, night }) => {
  shell(p, { up: 'teal5', top: 'teal4', rail: 'white', under: 'teal3', low: 'teal4', foot: 'teal3', floor: 'teal5', lit: 'white' });
  p.rect(0, 49, W, 1, 'teal4');
  for (const x of [8, 26, 44, 62]) p.rect(x, 46, 1, 3, 'teal4').rect(x + 12, 50, 1, 6, 'teal4');
  hang(p, 1, 4, 34, 23); hang(p, 37, 6, 9, 8); hang(p, 36, 17, 11, 8); hang(p, 69, 4, 11, 23);
  lamp(p, night, 44, 14);
  p.at(1, 4, () => viewer(p, t === 5)).at(37, 5, () => gauge(p, t)).at(69, 4, eyechart);
  shade(p, m => m.rect(4, 49, 46, 2, 'ink'));
  p.blit(couch(), 0, 24);
}, p => p.blit(stool(), 22, 41).blit(plant(), 69, 32));

/* ---------- conference room: o.solved, 0 to 4, shows that many groups found; without it the board now and then solves itself ---------- */

const TILES = [['red4', 'red3', 'red2'], ['gold4', 'gold3', 'gold2'], ['teal4', 'teal3', 'teal2'], ['plum3', 'plum2', 'plum1']];
const MIXED = [0, 2, 1, 3, 1, 3, 0, 2, 3, 0, 2, 1, 2, 1, 3, 0];
/* The first rows are complete groups, the other tiles close up behind them. */
function board(p, solved) {
  slab(p, 37, 28, 'steel3', 'steel4', 'steel2').rect(1, 1, 35, 26, 'white');
  const order = [...Array(solved * 4).keys()].map(i => i >> 2).concat(MIXED.filter(c => c >= solved));
  order.forEach((c, i) => {
    const [lit, mid, low] = TILES[c], x = 3 + (i % 4) * 8, y = 2 + (i >> 2) * 6, w = i >> 2 < solved && i % 4 < 3 ? 8 : 7;
    p.rect(x, y, w, 5, mid).rect(x, y, w, 1, lit).rect(x, y + 4, w, 1, low).rect(x + 2, y + 2, 3, 1, 'white');
  });
  fill(p, 'steel4 5 28 27 1, steel2 5 29 27 1, red2 7 27 5 1, blue2 14 27 5 1, ink2 25 26 5 2');
}

/* Out of the window: a cloud drifts over the town by day, moon and lit windows at night. */
function view(t, night) {
  const q = new Pix(15, 21), drift = [0, 0, 1, 1, 2, 2, 1, 1][t], [far, near] = night ? ['ink2', 'ink'] : ['plum4', 'plum3'];
  if (night) {
    fill(q, 'ink 0 0 15 9, ink2 0 9 15 6, ink3 0 15 15 6').map('mm...\n.mmm.\n..mm.\n.mmm.\nmm...', 9, 2, { m: 'gold4' });
    [[2, 2], [5, 6], [1, 11], [12, 11]].forEach(([x, y], i) => q.px(x, y, t >> 1 === i ? 'ink3' : 'white'));
  } else {
    fill(q, 'blue3 0 0 15 10, blue4 0 10 15 6, cream 0 16 15 5').rect(11 - drift, 11, 6, 1, 'white');
    q.at(drift, 0, () => fill(q, 'white 1 5 9 2, white 3 3 4 2, blue4 1 7 9 1'));
  }
  fill(q, `${far} 2 14 3 7, ${far} 8 12 4 9, ${near} 0 17 3 4, ${near} 5 15 4 6, ${near} 11 16 4 5`);
  if (night) for (const [x, y] of [[1, 19], [5, 16], [6, 18], [12, 18], [13, 17], [9, 14], [3, 16]]) q.px(x, y, 'gold3');
  return fill(q, 'white 7 0 1 21, white 0 9 15 1');
}

const clock = p => fill(p.disc(4, 4, 4, 'steel2').disc(4, 4, 3, 'white'), 'ink 4 2 1 3, ink 4 4 3 1');
const table = () => cut(52, 16, s => {
  fill(s, 'wood2 5 7 3 9, wood3 5 7 1 9, wood2 43 7 3 9, wood3 43 7 1 9');
  for (let j = 0; j < 5; j++) s.rect(0, j, 47 + j, 1, j ? 'wood4' : 'cream');
  fill(s, 'wood3 0 5 52 2, wood2 0 7 51 1');
});
const paper = p => fill(p, 'white 1 0 8 1, white 0 1 9 2, steel3 2 0 5 1, steel3 1 2 4 1, wood3 0 3 9 1');
const mug = ([lit, mid, low]) => cut(7, 6, s => fill(s, `${mid} 0 0 5 6, ${lit} 0 0 1 6, ${low} 4 0 1 6, wood1 0 0 5 1, ${low} 5 2 1 3`));
const chair = () => cut(15, 12, s => {
  fill(s, 'blue1 2 0 11 12, blue1 0 2 15 10, blue1 1 1 13 11, blue3 2 0 11 1, blue3 1 1 1 1, blue2 0 2 1 10');
  fill(s, 'blue2 3 3 9 1, blue2 2 4 1 8, ink 12 4 1 8, ink2 4 6 7 1, ink2 4 9 7 1');
});

room('room-tetrads', [52, 14], (p, { t, night, solved }) => {
  shell(p, { up: 'blue4', top: 'blue3', rail: 'white', under: 'blue2', low: 'blue3', foot: 'blue1', floor: 'blue2', lit: 'blue3' });
  hang(p, 0, 4, 18, 25); hang(p, 20, 3, 37, 28); hang(p, 69, 5, 8, 8);
  lamp(p, night, 58, 10);
  p.at(68, 4, clock);
  fill(p, 'white 1 4 17 23, white 0 27 19 1, steel3 0 28 19 1').blit(view(t, night), 2, 5).at(20, 3, () => board(p, solved ?? [0, 0, 0, 0, 2, 4, 4, 4][t]));
  shade(p, m => m.rect(4, 51, 48, 2, 'ink'));
  p.blit(table(), -2, 36).at(5, 38, paper).at(25, 38, paper).blit(mug(TILES[0]), 15, 33).blit(mug(TILES[1]), 36, 33).blit(chair(), 3, 44).blit(chair(), 25, 44);
});

})(typeof module === 'object' ? globalThis.Art : Art);
