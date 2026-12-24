/* Medicale: the outside of the hospital. Sky, roof, ground floor, street, and the wall and floor slab that hold the rooms. */
(function (Art) {
'use strict';
const { Pix, PAL, add } = Art;

/* Things that do not move are painted once per size and theme and then copied. */
const kept = new Map();
function still(p, key, f) {
  const k = [key, p.w, p.h].join();
  if (!kept.has(k)) { const q = new Pix(p.w, p.h); f(q); kept.set(k, q); }
  p.d.set(kept.get(k).d);
}
/* Paint three times, so that whatever leaves at one side comes back at the other. */
const round = (p, f) => [-p.w, 0, p.w].forEach(dx => p.at(dx, 0, () => f(p)));
/* Chance that falls the same way every time: whole numbers from a up to b. */
const dice = s => (a, b) => { s = s + 0x6d2b79f5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return a + Math.floor(((t ^ t >>> 14) >>> 0) / 4294967296 * (b - a)); };

/* Letter pictures that stand side by side in one text, the tallest first. */
const maps = text => { const rows = text.trim().split('\n').map(r => r.split('  ')); return rows[0].map((_, i) => rows.flatMap(r => r[i] || [])); };
/* A small picture of its own with an ink line around it, for things that stand in front. */
const cut = (w, h, draw) => { const q = new Pix(w, h); draw(q); return q.outline(); };
/* Night: every colour and what is left of it, out of doors in the moonlight and in a room with the lamps on. */
const fade = text => new Map(text.split(',').map(x => { const [a, b] = x.split(' '); return [parseInt(PAL[a].slice(1), 16), b]; }));
const MOON = fade('white steel3,paper steel2,cream steel2,steel4 steel2,steel3 steel1,steel2 ink2,steel1 ink,teal5 teal3,teal4 teal2,teal3 teal2,teal2 teal1,teal1 ink,blue4 blue2,blue3 blue2,blue2 blue1,blue1 ink,' +
  'red4 red3,red3 red2,red2 red1,red1 ink,gold4 gold2,gold3 gold2,gold2 gold1,gold1 wood1,leaf3 leaf2,leaf2 leaf1,leaf1 teal1,wood4 wood2,wood3 wood2,wood2 wood1,wood1 ink,pink2 pink1,pink3 pink2,pink1 plum1,plum4 plum3,plum3 plum2,plum2 plum1');
const EVENING = fade('white steel4,paper steel4,cream wood4,steel4 steel3,steel3 steel2,steel2 steel1,wood4 wood3,wood3 wood2,teal4 teal3,teal3 teal2,teal2 teal1');
/* Darken a picture. Whatever lamps() paints is lit and stays as it is. */
function dusk(p, lamps, map = MOON) {
  const mask = new Pix(p.w, p.h), d = p.d;
  if (lamps) lamps(mask);
  for (let i = 0; i < d.length; i += 4) { const c = d[i + 3] && !mask.d[i + 3] && map.get(d[i] << 16 | d[i + 1] << 8 | d[i + 2]); if (c) p.px(i / 4 % p.w, Math.floor(i / 4 / p.w), c); }
  return p;
}

/* ---------- sky ---------- */

/* From top to bottom: colour, and how far its lower edge is above the horizon. */
const AIR = {
  day: [['blue3', 112], ['blue4', 70], ['paper', 48], ['cream', 22], ['pink3', 0]],
  night: [['ink', 92], ['ink2', 34], ['ink3', 0]],
};
/* The seam between two bands: thin streaks of either colour float in the other one, long ones near the seam and short ones further off. */
function seam(p, y, above, below, seed) {
  const d = dice(seed);
  const streak = (x, y, w, two, up, c) => round(p, () => { p.rect(x, y, w, 1, c); if (two) p.rect(x + d2, y + (up ? -1 : 1), w - d2 - 5, 1, c); }), d2 = 9;
  [[1, 0, 60, 90, 1], [4, 46, 34, 60, 1], [8, 130, 14, 30, 0]].forEach(([off, gap, a, b, two]) => {
    for (const up of [true, false]) for (let x = d(0, 60); x < p.w - a;) { const w = d(a, b); streak(x, up ? y - off : y + off - 1, w, two, up, up ? below : above); x += w + d(20, 60) + gap; }
  });
}

/* Clouds: a heap of discs on a flat base, [x, y above the base, radius], then the small lit puffs that hang into the shade. */
const CLOUDS = {
  big: [78, 7, [[11, 5, 6], [24, 11, 9], [43, 15, 13], [60, 8, 9], [70, 4, 5]], [[12, 7, 3], [21, 8, 4], [30, 7, 5], [40, 8, 4], [48, 7, 5], [58, 8, 3]]],
  mid: [52, 5, [[9, 4, 5], [22, 9, 9], [36, 5, 7], [45, 3, 4]], [[10, 5, 3], [18, 5, 4], [26, 6, 3], [34, 5, 3]]],
  low: [36, 3, [[7, 3, 4], [17, 6, 6], [27, 3, 4]], [[8, 3, 2], [15, 4, 2], [21, 3, 2]]],
};
/* Where they float: x, height of the base above the horizon, kind. A sky shows those that fit into it, so the taller ones have more. */
const DRIFT = [[14, 84, 'low'], [78, 96, 'mid'], [270, 106, 'low'], [4, 128, 'big'], [214, 140, 'big'], [84, 164, 'big'], [196, 190, 'mid'], [262, 200, 'low'], [312, 196, 'mid'], [90, 262, 'mid'], [200, 290, 'big'], [60, 326, 'big'], [200, 360, 'big']];
function cloud(p, x, base, kind, lit, shade) {
  const [w, floor, body, puffs] = CLOUDS[kind];
  const disc = (cx, cy, r, c, low) => { for (let j = -r; j <= r; j++) { const half = Math.round(r * Math.sqrt(1 - (j * j) / ((r + 0.35) * (r + 0.35)))); if (cy - j >= low) p.rect(x + cx - half, base - cy + j, 2 * half + 1, 1, c); } };
  body.forEach(b => disc(...b, shade, 0));
  p.rect(x + 7, base - 4, w - 14, 5, shade);
  body.forEach(([cx, cy, r]) => disc(cx - 1, cy + 1, r - 1, lit, floor));
  puffs.forEach(b => disc(...b, lit, 0));
}

/* The far city, left to right: [width, height, roof]. Roofs: t mast, s step, d dome, g gable, n nothing. */
const CITY = {
  far: '14 22 n,10 30 s,16 18 n,12 36 t,18 24 n,10 16 g,14 28 s,20 20 n,12 34 n,16 22 d,10 15 n,14 26 s,18 19 n,12 31 t,14 23 n,16 17 g,10 27 n,18 21 s,14 33 n,12 18 n,16 25 d,12 20 n,12 29 s',
  near: '20 12 n,12 19 s,22 9 n,14 15 g,16 22 n,24 10 n,12 17 s,18 13 n,14 24 t,22 11 n,16 16 d,20 9 n,12 20 n,18 14 s,24 10 g,14 18 n,18 12 n,24 15 n',
};
function city(p, row, ground, c, dark, win, seed) {
  const d = dice(seed);
  let x = 0;
  for (const [w, h, roof] of CITY[row].split(',').map(b => b.split(' ').map((v, i) => i < 2 ? +v : v))) {
    const y = ground - h;
    p.rect(x, y, w, h, c).rect(x + w - 2, y, 2, h, dark);
    if (roof === 't') p.rect(x + 3, y - 3, w - 6, 3, c).rect(x + (w >> 1), y - 12, 1, 9, dark);
    if (roof === 's') p.rect(x + 2, y - 4, w - 6, 4, c);
    if (roof === 'd') p.ellipse(x + (w >> 1) - 1, y, (w >> 1) - 3, 4, c).rect(x + (w >> 1) - 1, y - 7, 1, 3, c);
    if (roof === 'g') for (let i = 0; i < w >> 1; i++) p.rect(x + i, y - (i >> 1), w - 2 * i, 1, c);
    for (let j = y + 3; j < ground - 2; j += 4) for (let i = x + 2; i < x + w - 4; i += 3) if (d(0, 100) < 55) p.rect(i, j, 1, 2, win);
    x += w;
  }
}

/* A row of round tree tops along the horizon: the park between the city and the street. */
function park(p, ground, c, light, seed) {
  const d = dice(seed), tops = [];
  for (let x = 4; x < p.w; x += d(7, 13)) tops.push([x, ground + d(0, 4), d(5, 9)]);
  round(p, () => tops.forEach(([x, y, r]) => p.disc(x, y, r, c)));
  round(p, () => tops.forEach(([x, y, r]) => p.disc(x - 2, y - 2, r - 3, light)));
}
/* A big wheel far away, with cabins in two colours. It turns by two cabins in a loop. */
function wheel(p, x, y, r, t, rim, spoke, cabins) {
  const hub = i => { const a = (i + t / 8) * Math.PI / 4; return [Math.round(x + Math.cos(a) * r), Math.round(y + Math.sin(a) * r)]; };
  for (let i = 0; i < 8; i++) p.line(x, y, ...hub(i), spoke);
  for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (Math.abs(Math.hypot(i, j) - r + 0.4) < 0.95) p.px(x + i, y + j, rim);
  p.line(x, y, x - 8, y + r + 8, rim).line(x, y, x + 8, y + r + 8, rim).rect(x - 1, y - 1, 3, 3, rim);
  for (let i = 0; i < 8; i++) { const [a, b] = hub(i); p.rect(a - 1, b, 3, 3, cabins[i % 2]); }
}
/* A bright star opens and closes: how long its rays are, frame by frame. */
const RAYS = [0, 0, 0, 0, 0, 0, 0, 1, 1, 2, 2, 1, 1, 0, 0, 0];
function stars(p, t) {
  const d = dice(3);
  for (let i = 0; i < p.h / 5; i++) p.px(d(0, p.w), d(2, p.h - 60), ['ink3', 'steel2', 'plum4'][i % 3]);
  for (let i = 0; i < p.h / 18; i++) {
    const x = d(4, p.w - 4), y = d(6, p.h - 76), n = RAYS[(t + d(0, 16)) % 16];
    for (let k = n; k > 0; k--) p.rect(x - k, y, 2 * k + 1, 1, k === 2 ? 'ink3' : 'blue4').rect(x, y - k, 1, 2 * k + 1, k === 2 ? 'ink3' : 'blue4');
    p.px(x, y, 'white');
  }
}
function moon(p, x, y) {
  p.disc(x, y, 17, 'ink2').disc(x, y, 12, 'wood4').disc(x - 1, y - 1, 11, 'cream').disc(x - 3, y - 3, 7, 'paper');
  p.disc(x + 4, y - 4, 2, 'gold4').disc(x - 4, y + 3, 3, 'gold4').rect(x + 4, y + 4, 3, 2, 'gold4').rect(x - 6, y - 5, 2, 2, 'cream');
}

function sky(p, o) {
  const n = o.night, air = AIR[n ? 'night' : 'day'], h = p.h;
  still(p, 'air' + n, q => {
    air.reduce((y, [c, up]) => { q.rect(0, y, q.w, h - up - y, c); return h - up; }, 0);
    air.slice(1).forEach(([c], i) => seam(q, h - air[i][1], air[i][0], c, 77 + i * 31));
  });
  const sway = k => Math.round(1 + Math.sin((o.t + k) / 16 * Math.PI * 2));
  if (n) { stars(p, o.t); moon(p, ...this.moon); }
  round(p, () => DRIFT.forEach(([x, up, kind], i) => { if (up + 30 <= h) cloud(p, x + sway(i * 5), h - up, kind, ...(n ? ['ink3', 'ink2'] : ['white', 'plum4'])); }));
  if (n) {
    city(p, 'far', h, 'plum1', 'plum1', 'gold2', 5);
    wheel(p, 298, h - 34, 17, o.t, 'plum2', 'plum1', ['gold3', 'pink2']);
    city(p, 'near', h, 'ink', 'ink', 'gold3', 9);
    park(p, h, 'ink', 'teal1', 4);
  } else {
    city(p, 'far', h, 'plum4', 'plum4', 'paper', 5);
    wheel(p, 298, h - 34, 17, o.t, 'blue4', 'plum4', ['pink2', 'white']);
    city(p, 'near', h, 'blue4', 'steel4', 'white', 9);
    park(p, h, 'teal4', 'teal5', 4);
  }
}
/* One sky in three heights, all with the same horizon. The moon stands beside the wide building, and above the roof of the tall narrow one. */
for (const [name, h, moon] of [['sky', 180, [302, 62]], ['sky-wide', 260, [302, 142]], ['sky-tall', 400, [200, 24]]]) add(name, { w: 320, h, frames: 16, moon, paint: sky });

/* ---------- the shell of the building ---------- */

/* White glazed blocks, twice as wide as high. */
function brick(p, x, y, w, h, course = 4) {
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const row = (y + j) % course, joint = (x + i + ((y + j) % (2 * course) < course ? 0 : course)) % (2 * course) === 2 * course - 1;
    p.px(x + i, y + j, row === course - 1 || joint ? 'steel4' : row === 0 ? 'white' : 'paper');
  }
}
/* The edge of a floor: lit top, face, shade below. */
function slab(p, y, w) { ['white', 'paper', 'teal3', 'teal2', 'steel4', 'steel2'].forEach((c, j) => p.rect(0, y + j, w, 1, c)); }
/* The outer wall, and the floor between two storeys. */
add('wall', { w: 16, h: 16, paint(p, o) { brick(p, 0, 0, 16, 16, 8); if (o.night) dusk(p); } });
add('beam', { w: 16, h: 6, paint(p, o) { slab(p, 0, 16); if (o.night) dusk(p); } });

/* ---------- roof ---------- */

/* The small heart of the house: on the flag and on the desk. */
const LOVE = ['.ww.ww.', 'wwwwwww', 'wwwwwww', '.wwwww.', '..www..', '...w...'];
const [HELI, HEART] = maps(`
......................kk........................  ..www...www..
...................kkkkkkkkk....................  .wwwww.wwwww.
................wwwwwwwwwwwwww..............ttt.  wwwwwwwwwwwww
..............wwwwwwwwwwwwwwwwww...........tttt.  wwwwwtttwwwww
...........aaawwwwwwwwwwwwwwwwwwww........ttttT.  wwwwwtttwwwww
.........aaaaawwaaaaawwwtwwwwwwwwwwwwwwwwwttttT.  wwwtttttttwws
.......aaaaaabwwaaabbwwtttwwwwwwwwwwwwwwwwwwtT..  wwwtttttttwws
......aaaaabbbwwaabbbwwwtwwwwwwwwsssssssssssss..  .wwwwtttwwws.
.....tttttttttttttttttttttttttttsss.............  ..wwwtttwws..
.....TTTTTTTTTTTTTTTTTTTTTTTTTTsss..............  ...wwwwwws...
......sssssssssssssssssssssssssss...............  ....wwwws....
.......SSSSSSSSSSSSSSSSSSSSSSSS.................  .....wws.....
...........S...............S....................  ......s......
...........S...............S....................
.......SSSSSSSSSSSSSSSSSSSSSSSSSSS..............`);
const TIN = { k: 'ink2', w: 'white', s: 'steel4', S: 'steel2', a: 'blue4', b: 'blue3', t: 'teal3', T: 'teal2' };

/* A landing place painted on the roof, and the helicopter on it. Its rotor turns lazily. */
function helipad(p, x, t, n) {
  for (let j = 0; j < 5; j++) { const r = 26 + j; p.rect(x - r, 28 + j, 2 * r + 1, 1, j % 4 ? 'teal3' : 'white').rect(x - r, 28 + j, 3, 1, 'white').rect(x + r - 2, 28 + j, 3, 1, 'white'); }
  p.rect(x - 10, 31, 36, 1, 'teal2').blit(cut(50, 18, q => q.map(HELI, 1, 2, TIN)), x - 24, 13);
  const r = [22, 15, 6, 15][t % 4];
  p.rect(x - r, 13, 2 * r + 1, 1, n ? 'steel3' : 'ink2').rect(x - r, 13, r, 1, n ? 'steel4' : 'steel2').rect(x - 2, 14, 5, 1, 'ink2');
}

/* A cooling unit with a turning fan. The narrow one has no grille. */
function airUnit(p, x, t, w = 22) {
  p.rect(x + 4, 31, w + 3, 2, 'steel2').blit(cut(w + 2, 14, q => {
    q.box(1, 2, w, 10, 'steel4', 'white', 'steel3').disc(7, 7, 4, 'steel1').disc(7, 7, 1, 'steel4');
    if (w > 14) for (let i = 0; i < 6; i++) q.rect(13, 4 + i, 8, 1, i % 2 ? 'steel3' : 'steel2');
    if (t % 2) q.rect(4, 7, 7, 1, 'steel4').rect(7, 4, 1, 7, 'steel4'); else q.line(5, 5, 9, 9, 'steel4').line(9, 5, 5, 9, 'steel4');
    q.rect(3, 12, 3, 1, 'steel2').rect(w - 4, 12, 3, 1, 'steel2');
  }), x, 19);
}

/* The little house with the door to the roof, and a lamp over the door. */
function stairs(p, x) {
  p.rect(x + 6, 30, 27, 3, 'steel2').blit(cut(28, 21, q => {
    q.at(1, 4, () => brick(q, 0, 0, 26, 16));
    q.rect(1, 2, 26, 2, 'white').rect(1, 4, 26, 1, 'steel3').rect(25, 5, 2, 15, 'steel4');
    q.box(8, 7, 10, 13, 'teal3', 'teal4', 'teal2').rect(10, 9, 6, 4, 'blue4').rect(15, 14, 1, 2, 'gold3').rect(11, 5, 4, 2, 'gold3');
  }), x, 11);
}

/* The sign over the entrance: a white heart with a plus in it. */
function sign(p, x, n) {
  if (n) p.rect(x - 2, 3, 27, 19, 'teal1').rect(x, 0, 23, 25, 'teal1');
  p.rect(x + 7, 31, 20, 2, 'steel2').blit(cut(23, 31, q => {
    q.rect(5, 22, 2, 8, 'steel2').rect(16, 22, 2, 8, 'steel2').rect(5, 22, 1, 8, 'steel3').rect(16, 22, 1, 8, 'steel3');
    q.rect(2, 1, 19, 21, 'white').rect(1, 2, 21, 19, 'white').rect(2, 2, 19, 19, 'teal3').rect(20, 3, 1, 18, 'teal2').rect(3, 20, 18, 1, 'teal2');
    q.map(HEART, 5, 5, { w: 'white', t: 'teal3', s: 'steel4' });
  }), x, 1);
}

/* The flag of the house. One wave runs through it in a loop. */
function flag(p, x, y, t) {
  p.rect(x, y - 1, 1, 27, 'steel4').rect(x + 1, y - 1, 1, 27, 'steel2').rect(x, y - 2, 2, 1, 'gold3');
  p.blit(cut(20, 17, q => {
    for (let i = 0; i < 18; i++) { const s = Math.round(Math.sin((i / 18 - t / 8) * Math.PI * 2) * Math.min(1.4, i / 5)); q.rect(1 + i, 3 + s, 1, 11, 'teal3').px(1 + i, 3 + s, 'teal4').px(1 + i, 13 + s, 'teal2'); }
    q.map(LOVE, 6, 6, { w: 'white' });
  }), x + 1, y - 3);
}

/* A striped mast with the beacon on top. */
function mast(p, x, on) {
  p.rect(x + 2, 31, 6, 2, 'steel2').blit(cut(7, 28, q => { for (let j = 0; j < 26; j++) q.rect(2, 1 + j, 3, 1, (j / 5 | 0) % 2 ? 'white' : 'red3').px(4, 1 + j, (j / 5 | 0) % 2 ? 'steel4' : 'red2'); q.rect(1, 25, 5, 2, 'steel2'); }), x - 3, 6);
  p.rect(x - 1, 3, 3, 3, on ? 'red3' : 'red1');
  if (on) p.px(x, 4, 'red4').rect(x - 4, 4, 2, 1, 'red3').rect(x + 3, 4, 2, 1, 'red3').rect(x, 0, 1, 2, 'red3');
}

const PARASOL = `
...........g...........
.........wgggw.........
.......gwwgggwwg.......
.....gggwwgggwwggg.....
...wggggwwgggwwggggw...
.wwwgggwwwgggwwwgggwww.
wwwwgggwwwgggwwwgggwwww
.WW..GG.WW.G.WW.GG..WW.`;
/* A corner to rest: parasol, table, two chairs, and a small tree in a tub. */
const terrace = () => cut(46, 27, q => {
  q.map(PARASOL, 1, 1, { g: 'gold3', w: 'white', G: 'gold2', W: 'steel4' });
  q.rect(12, 9, 1, 16, 'steel3').rect(6, 17, 13, 2, 'white').rect(6, 18, 13, 1, 'steel4').rect(9, 24, 7, 1, 'steel2');
  q.rect(1, 13, 1, 12, 'teal2').rect(1, 19, 5, 2, 'teal3').rect(5, 21, 1, 4, 'teal2').rect(23, 13, 1, 12, 'teal2').rect(19, 19, 5, 2, 'teal3').rect(19, 21, 1, 4, 'teal2');
  q.disc(36, 9, 7, 'leaf2').disc(34, 7, 4, 'leaf3').rect(36, 16, 2, 5, 'wood2').rect(31, 20, 12, 1, 'wood4').rect(32, 21, 10, 4, 'wood3').rect(40, 21, 2, 4, 'wood2');
});

/* Two solar panels, tilted towards the light. */
const panels = () => cut(38, 16, q => {
  for (const x of [1, 19]) {
    for (let j = 0; j < 11; j++) { const a = x + 5 - (j >> 1); q.rect(a, 1 + j, 13, 1, j % 4 ? 'blue2' : 'blue3').px(a, 1 + j, 'steel4').px(a + 6, 1 + j, 'blue3').px(a + 12, 1 + j, 'steel3'); }
    q.rect(x, 12, 13, 1, 'steel4').rect(x + 2, 13, 2, 2, 'steel2').rect(x + 12, 13, 2, 2, 'steel2');
  }
});

/* Washing on a line between a post and the stairs. It hangs in the same wind as the flag. */
const TOP = ['...laaDDDaad...', '..laaaaDaaaad..', '.laaaaaaaaaaad.', 'laaaaaaaaaaaaad', 'laadaaaaaaadaad', '.dddaaaaaaaddd.', '...laaaaaaad...', '...laaaallld...', '...laaaaladd...', '...laaaallld...', '...laaaaaaad...', '...laaaaaaad...', '...ddddddddd...'];
const TROUSERS = ['LttttttttTT', 'TTTTTTTTTTT', 'LtttwtwtttT', 'LtttwtwtttT', 'LttttttttTT', 'LttttTttttT', 'LtttT.LtttT', 'LtttT.LtttT', 'LtttT.LtttT', 'LtttT.LtttT', 'LtttT.LtttT', 'LtttT.LtttT', 'TTTTT.TTTTT'];
const SOCK = ['..www', '..rrr', '..www', '..rrr', '..www', '.rrrr', 'rrrrr', 'www..'];
const BASKET = ['...wwww.....', '.wwwwwwwbb..', 'hhhhhhhhhhhh', '.HHHHHHHHHH.', '.hhhhhhhhhh.', '.HHHHHHHHHH.', '..hhhhhhhh..'];
const DYES = { l: 'plum4', a: 'plum3', d: 'plum2', D: 'plum1', t: 'teal3', T: 'teal2', L: 'teal4', w: 'white', r: 'red3', b: 'blue4', h: 'wood4', H: 'wood3' };
function washing(p, x, t, n) {
  p.rect(x, 7, 1, 24, 'steel4').rect(x + 1, 7, 1, 24, 'steel2').rect(x - 1, 7, 4, 1, 'steel4');
  p.path([[x + 2, 8], [x + 14, 10], [x + 30, 11], [x + 47, 11]], n ? 'steel3' : 'ink2');
  p.blit(cut(48, 22, q => [[TOP, 2, 2], [TROUSERS, 19, 3], [SOCK, 32, 3], [SOCK, 38, 3]].forEach(([rows, a, b], i) =>
    rows.forEach((r, j) => q.map([r], a + Math.round(j / rows.length * (1 + Math.sin((t - i * 2) * Math.PI / 4))), b + j, DYES)))), x + 1, 8);
  for (const [a, b] of [[7, 9], [14, 9], [22, 10], [29, 10], [36, 10], [42, 10]]) p.rect(x + a, b, 1, 3, 'gold3');
  p.blit(cut(14, 9, q => q.map(BASKET, 1, 1, DYES)), x + 33, 23);
}

/* A glasshouse with a teal door: tomatoes on the left, sunflowers on the right, a hanging basket under the ridge. Its lamps are on at night. */
const SUN = ['.yyy.', 'yyoyy', 'yoOoy', 'yyoyy', '.yyy.'], HANGING = ['....h....', '....h....', '...GpG...', '.GpGGGpG.', 'GgGpGpGgG', 'gwwwwwwwg', 'g.wwwww.g', '...www...'];
const GREEN = { g: 'leaf2', G: 'leaf3', p: 'pink2', h: 'steel2', w: 'wood3', y: 'gold3', o: 'wood2', O: 'wood1' };
const glasshouse = n => cut(46, 30, q => {
  const [pane, gleam, bar, edge] = n ? ['gold4', 'cream', 'steel2', 'steel3'] : ['teal5', 'white', 'steel4', 'white'];
  for (let j = 0; j < 11; j++) q.rect(21 - 2 * j, 1 + j, 4 + 4 * j, 1, pane);
  q.rect(1, 12, 44, 11, pane);
  for (const [x, y, r] of [[5, 15, 3], [10, 12, 4], [7, 19, 5], [12, 18, 3], [35, 21, 4], [40, 21, 4]]) q.disc(x, y, r, 'leaf2').disc(x - 1, y - 1, r - 2, 'leaf3');
  for (const [x, y] of [[4, 14], [9, 10], [11, 14], [6, 18], [11, 19]]) q.rect(x, y, 2, 2, 'red3');
  q.rect(34, 17, 1, 5, 'leaf2').rect(41, 15, 1, 7, 'leaf2').map(SUN, 32, 15, GREEN).map(SUN, 38, 13, GREEN);
  q.map(HANGING, 18, 2, GREEN);
  for (let j = 0; j < 11; j++) q.rect(21 - 2 * j, 1 + j, 2, 1, edge).rect(23 + 2 * j, 1 + j, 2, 1, edge);
  q.rect(1, 12, 44, 1, edge).rect(1, 12, 1, 11, edge).rect(44, 12, 1, 11, edge).rect(15, 5, 1, 18, bar).rect(30, 5, 1, 18, bar);
  q.box(1, 23, 44, 6, 'wood3', 'wood4', 'wood2').rect(2, 26, 42, 1, 'wood2');
  for (let x = 6; x < 44; x += 6) q.rect(x, 24, 1, 2, 'wood2').rect(x - 3, 27, 1, 1, 'wood2');
  q.box(16, 13, 14, 16, 'teal3', 'teal4', 'teal2').rect(18, 15, 10, 7, pane).rect(22, 13, 1, 16, 'teal2').rect(20, 23, 1, 2, 'gold3').rect(25, 23, 1, 2, 'gold3');
  for (const x of [18, 24]) q.line(x, 18, x + 3, 15, gleam).line(x, 19, x + 3, 16, gleam);
});

/* A cat has found the warm spot on the cooling unit. Its tail swings. */
const CAT = ['.o...o.........', '.oo.oo.........', '.ooooo..oooo...', '.okoko.oooooOo.', '.owpwooOoOooooo', '..wwwooOoOooooo', '..wwwooooooooOo', '..wwooooooooooo'];
const cat = t => cut(19, 15, q => {
  q.map(CAT, 1, 1, { o: 'gold3', O: 'gold2', w: 'white', p: 'pink2', k: 'ink' }).path(t % 8 < 4 ? [[15, 8], [15, 11], [16, 12]] : [[15, 8], [15, 11], [14, 12]], 'gold2');
});

/* Back parapet, the roof itself, the cut edge in front, and the ends of the outer walls. */
function deck(p, w) {
  p.rect(0, 20, w, 1, 'white').rect(0, 21, w, 1, 'steel4').rect(0, 22, w, 1, 'steel3');
  brick(p, 0, 23, w, 4);
  p.rect(0, 27, w, 7, 'steel3').rect(0, 27, w, 1, 'steel4');
  brick(p, 0, 20, 2, 14, 8); brick(p, w - 2, 20, 2, 14, 8);
  slab(p, 34, w);
}

/* What shines on the roof at night: the sign, the lamp over the door, the beacon. */
const glow = (m, sign, door, mast, glass) => m.rect(sign - 2, 3, 27, 19, 'ink').rect(sign, 0, 23, 25, 'ink').rect(door + 6, 15, 16, 18, 'ink').rect(door + 4, 30, 20, 3, 'ink').rect(mast - 5, 0, 11, 6, 'ink').rect(glass, 12, 44, 21, 'ink').poly([[glass + 1, 12], [glass + 22, 2], [glass + 43, 12]], 'ink');

/* The roof of the narrow building, and the same with a terrace and solar panels for the wide one. */
add('roof', { w: 166, h: 40, frames: 8, paint(p, o) {
  deck(p, 166); flag(p, 5, 4, o.t); stairs(p, 27);
  airUnit(p, 55, o.t, 14);
  sign(p, 72, o.night);
  helipad(p, 126, o.t, o.night);
  mast(p, 160, o.t < 3);
  if (o.night) dusk(p, m => glow(m, 72, 27, 160));
} });
add('roof-wide', { w: 412, h: 40, frames: 8, paint(p, o) {
  deck(p, 412); flag(p, 5, 4, o.t);
  p.rect(39, 31, 40, 2, 'steel2').blit(terrace(), 31, 6);
  p.rect(86, 31, 32, 2, 'steel2').blit(panels(), 78, 17);
  washing(p, 117, o.t, o.night);
  stairs(p, 164);
  sign(p, 195, o.night);
  p.rect(230, 31, 42, 2, 'steel2').blit(glasshouse(o.night), 222, 3);
  airUnit(p, 271, o.t); airUnit(p, 298, o.t + 1); p.blit(cat(o.t), 301, 11);
  helipad(p, 362, o.t, o.night);
  mast(p, 403, o.t < 3);
  if (o.night) dusk(p, m => glow(m, 195, 164, 403, 223));
} });

/* ---------- ground floor ---------- */

/* What lies behind the glass: the park in the morning, or the lit town. */
function view(q, n) {
  const { w, h } = q, [air, haze, house, pane, dim, tree, leaf, path] = n ? ['ink2', 'ink3', 'plum1', 'gold3', 'gold2', 'teal1', 'teal2', 'steel1'] : ['blue4', 'cream', 'plum4', 'white', 'white', 'teal4', 'teal5', 'steel4'];
  q.rect(0, 0, w, h, air).rect(0, h - 17, w, 17, haze);
  for (const [x, b, t] of [[1, 9, 13], [11, 6, 18], [26, 7, 19], [34, 8, 12]]) {
    const y = h - 5 - t;
    q.rect(x, y, b, t, house);
    for (let j = 2; j < t - 3; j += 4) q.rect(x + 2, y + j, 1, 2, pane).rect(x + b - 3, y + j, 1, 2, dim);
  }
  for (const [d, c] of [[0, tree], [2, leaf]]) for (const [x, r] of [[1, 5], [9, 4], [17, 6], [28, 5], [36, 4], [43, 6]]) q.disc(x - d / 2, h - 3 - d, r - d, c);
  q.rect(0, h - 2, w, 2, path);
}
/* The glass double door, under its name. */
function doors(p, x, n) {
  const out = new Pix(42, 31), gleam = n ? 'steel2' : 'white';
  view(out, n);
  for (const g of [8, 30]) for (let i = 0; i < 9; i++) out.rect(g + 8 - i, 3 + i, 2, 1, gleam).px(g + 9 - i, 7 + i, gleam);
  p.box(x, 3, 46, 42, 'steel3', 'white', 'steel2').rect(x + 2, 5, 42, 7, 'teal2').write('WELCOME', x + 10, 6, 'white').blit(out, x + 2, 14);
  p.rect(x + 20, 14, 6, 31, 'steel3').rect(x + 22, 14, 2, 31, 'steel2').rect(x + 20, 14, 1, 31, 'steel4').rect(x + 24, 14, 1, 31, 'steel4');
  p.rect(x + 20, 27, 1, 8, 'steel1').rect(x + 25, 27, 1, 8, 'steel1');
}

const SHADE = { l: 'gold4', y: 'gold3', Y: 'gold2' };
/* The counter with its lamp, a cup of tea, a screen and a bell. */
const desk = () => cut(52, 36, q => {
  q.box(3, 17, 45, 18, 'wood3', 'wood4', 'wood2');
  for (let i = 7; i < 46; i += 4) q.rect(i, 18, 1, 16, 'wood2');
  q.box(18, 20, 14, 11, 'teal3', 'teal4', 'teal2').map(LOVE, 21, 22, { w: 'white' });
  q.rect(1, 14, 49, 1, 'white').rect(1, 15, 49, 1, 'steel4').rect(1, 16, 49, 1, 'steel3');
  q.map(LAMP, 4, 4, SHADE);
  q.box(22, 3, 15, 9, 'steel4', 'white', 'steel3').rect(28, 12, 3, 2, 'steel2').rect(28, 6, 3, 3, 'teal3').box(15, 10, 4, 4, 'red3', 'red4', 'red2');
  q.rect(41, 12, 6, 2, 'gold3').rect(42, 11, 4, 1, 'gold4').rect(43, 10, 2, 1, 'gold2').rect(40, 13, 8, 1, 'steel2');
});

const steam = (p, x, t) => p.map(['.w', '.w', 'w.', 'w.'], x, 21, { w: 'white' }, t % 4 > 1);

/* Three chairs in a row on one rail. */
const seats = () => cut(43, 24, q => {
  q.rect(1, 15, 40, 2, 'steel2');
  for (const x of [2, 15, 28]) {
    q.rect(x + 1, 1, 9, 1, 'gold4').rect(x, 2, 11, 9, 'gold3').rect(x, 2, 1, 8, 'gold4').rect(x + 10, 2, 1, 9, 'gold2').rect(x, 11, 11, 1, 'gold1');
    q.rect(x, 12, 12, 3, 'gold3').rect(x, 12, 12, 1, 'gold4').rect(x, 14, 12, 1, 'gold2');
  }
  for (const x of [4, 36]) q.rect(x, 17, 2, 6, 'steel3').rect(x - 2, 22, 6, 1, 'steel2');
});

const [PLANT, LAMP] = maps(`
........g...........  ...lll...
.......ggG....g.....  ..lyyyy..
..g....ggG...ggG....  .llyyyyY.
.ggG...ggG..gggG....  .lyyyyyY.
.gggG..ggG..ggG.....  llyyyyyyY
..gggG.gG..gggG..g..  YYYYYYYYY
...ggG.gG..ggG..ggG.  ....Y....
....ggGgG.ggG.gggG..  ....Y....
.g...ggggGggGggggG..  ....Y....
gggG..ggggggggggG...  ..YYYYY..
.ggggGggggggggGG....
..ggggggggggggG.....
....gggggggggG......
......ggdggd........
.......ddd..........
....wwwwwwwwwww.....
....wssssssssSS.....
.....wssssssSS......
.....wssssssSS......
.....wsssssSS.......
......ssssSS........`);
const plant = () => cut(22, 23, q => q.map(PLANT, 1, 1, { g: 'leaf2', G: 'leaf3', d: 'wood2', w: 'wood4', s: 'wood3', S: 'wood2' }));

/* Who works where: one line for each room, in its colour. */
const ROOMS = ['red3', 'wood3', 'teal4', 'blue3', 'red2', 'plum3', 'blue2', 'teal2', 'gold3', 'leaf2'];
function board(p, x, y) {
  p.box(x, y, 34, 21, 'white', 'wood3', 'wood2').rect(x + 1, y + 1, 32, 1, 'wood3').rect(x + 2, y + 2, 30, 2, 'teal2');
  ROOMS.forEach((c, i) => { const a = x + 3 + 15 * (i / 5 | 0), b = y + 5 + 3 * (i % 5); p.rect(a, b, 2, 2, c).rect(a + 3, b + 1, 6 + (i * 5) % 4, 1, 'steel3'); });
}
/* A shelf with folders. */
function binders(p, x, y) {
  p.rect(x, y + 9, 32, 1, 'wood4').rect(x, y + 10, 32, 1, 'wood3').rect(x + 2, y + 11, 2, 1, 'wood2').rect(x + 28, y + 11, 2, 1, 'wood2');
  [['teal', 2, 9], ['teal', 5, 8], ['red', 8, 7], ['gold', 11, 9], ['blue', 14, 8], ['blue', 20, 7], ['plum', 23, 9], ['red', 26, 8]].forEach(([c, a, h]) =>
    p.rect(x + a, y + 9 - h, 2, h, c + 3).rect(x + a + 2, y + 9 - h, 1, h, c + 2).rect(x + a + 1, y + 11 - h, 1, 2, 'white'));
}
function clock(p, x, y, t) {
  p.disc(x, y, 5, 'steel2').disc(x, y, 4, 'white').line(x, y, x, y - 3, 'ink').line(x, y, x + 2, y, 'ink');
  const a = t * Math.PI / 4; p.px(x + Math.round(3 * Math.sin(a)), y - Math.round(3 * Math.cos(a)), 'red2');
}
/* The lift. It goes up to the third storey and down again. */
const cabin = t => cut(36, 43, q => {
  q.box(1, 1, 34, 41, 'steel2', 'steel3', 'steel1').rect(4, 10, 28, 31, 'steel3').rect(4, 10, 1, 31, 'white').rect(18, 10, 1, 31, 'steel1').rect(19, 10, 1, 31, 'white').rect(17, 10, 1, 31, 'steel2');
  for (const x of [7, 22]) for (let i = 0; i < 6; i++) q.rect(x + 5 - i, 13 + i, 2, 1, 'steel4').px(x + 6 - i, 17 + i, 'steel4');
  q.rect(11, 2, 14, 7, 'ink').write('12321232'[t >> 1], 20, 3, 'gold3').map(t < 4 ? ['..y..', '.yyy.', 'yyyyy'] : ['yyyyy', '.yyy.', '..y..'], 13, 4, { y: 'gold3' });
});
/* Drinks and snacks for the night shift. */
const machine = () => cut(24, 40, q => {
  q.box(1, 1, 22, 37, 'red3', 'red4', 'red2').rect(3, 4, 13, 25, 'ink2');
  for (let j = 0; j < 4; j++) { q.rect(3, 9 + 6 * j, 13, 1, 'steel2'); for (let i = 0; i < 4; i++) q.rect(4 + 3 * i, 5 + 6 * j, 2, 4, ['teal4', 'gold3', 'blue3', 'pink2', 'leaf3'][(i + j * 3) % 5]).rect(4 + 3 * i, 5 + 6 * j, 1, 1, 'white'); }
  q.rect(3, 31, 13, 4, 'ink').rect(18, 6, 3, 6, 'steel4').rect(18, 14, 3, 1, 'ink').rect(18, 17, 3, 3, 'gold3').rect(2, 38, 3, 1, 'steel1').rect(19, 38, 3, 1, 'steel1');
});
/* Two fish swim to and fro. */
const FISH = ['f..fff.', 'fffffkf', 'fffffff', 'f..fff.'], SWIM = [0, 1, 2, 3, 4, 3, 2, 1];
const tank = t => cut(36, 36, q => {
  q.rect(2, 1, 32, 2, 'steel1').rect(2, 3, 32, 15, 'blue3').rect(2, 3, 32, 1, 'white').rect(2, 4, 1, 14, 'blue4').rect(33, 4, 1, 14, 'blue2').rect(3, 16, 30, 2, 'gold4');
  for (const [x, y, c] of [[6, 9, 'leaf2'], [8, 11, 'leaf3'], [27, 8, 'leaf2'], [29, 11, 'leaf3'], [25, 12, 'leaf3']]) q.rect(x, y, 1, 16 - y, c);
  for (const [x, y, step, late, c] of [[5, 5, 3, 0, 'gold3'], [15, 11, 2, 3, 'red3']]) { const k = (t + late) % 8; q.map(FISH, x + step * SWIM[k], y, { f: c, k: 'ink' }, k > 3); }
  q.px(20, 14 - t, 'white').px(21, 6 + (11 - t) % 8, 'blue4');
  q.box(1, 18, 34, 17, 'wood3', 'wood4', 'wood2').rect(17, 20, 1, 13, 'wood2').rect(14, 25, 2, 2, 'gold3').rect(19, 25, 2, 2, 'gold3');
});

/* Flowers from a cart, for whoever goes up to a visit. */
const TULIP = ['r.r.r', 'LrrrR', 'LrrrR', '.rrR.'], BALL = ['.lpp.', 'lplpp', 'plppP', 'pppPP', '.PPP.'];
const BLOOM = { L: 'red4', r: 'red3', R: 'red2', y: 'gold3', o: 'wood2', O: 'wood1', p: 'plum3', l: 'plum4', P: 'plum2' };
const flowers = () => cut(42, 45, q => {
  q.rect(5, 8, 32, 22, 'leaf1');
  for (const x of [3, 37]) q.rect(x, 7, 1, 23, 'wood4').rect(x + 1, 7, 1, 23, 'wood2');
  for (const x of [5, 16, 27]) {
    q.ellipse(x + 5, 21, 4, 3, 'leaf2').rect(x + 1, 13, 1, 9, 'leaf2').rect(x + 8, 13, 1, 9, 'leaf2').rect(x + 4, 13, 1, 9, 'leaf2');
    q.rect(x, 23, 10, 4, 'steel4').rect(x + 1, 27, 8, 3, 'steel4').rect(x, 23, 10, 1, 'white').rect(x + 8, 24, 2, 3, 'steel3').rect(x + 7, 27, 2, 3, 'steel3');
  }
  [TULIP, SUN, BALL].forEach((b, i) => { for (const [x, y] of [[8, 11], [5, 16], [10, 17]]) q.map(b, x + 11 * i, y, BLOOM); });
  for (const [y, a] of [[1, 4], [2, 3], [3, 3], [4, 2], [5, 2], [6, 1]]) for (let x = a; x < 42 - a; x++) { const c = Math.max(0, Math.min(8, (x - 3) >> 2)) % 2; q.px(x, y, y === 6 ? c ? 'steel4' : 'pink1' : c ? 'white' : y === 1 ? 'pink3' : 'pink2'); }
  for (let i = 0; i < 9; i++) q.rect(3 + 4 * i, 7, 4, 2, i % 2 ? 'white' : 'pink2').rect(4 + 4 * i, 9, 2, 1, i % 2 ? 'white' : 'pink2');
  q.box(2, 30, 38, 7, 'wood3', 'wood4', 'wood2').rect(3, 33, 36, 1, 'wood2');
  q.rect(16, 31, 9, 8, 'white').rect(24, 31, 1, 8, 'steel4').rect(16, 38, 9, 1, 'steel4').map(LOVE, 17, 32, { w: 'red3' });
  for (const x of [9, 32]) q.disc(x, 38, 5, 'wood2').disc(x, 38, 4, 'wood4').line(x - 4, 38, x + 4, 38, 'wood2').line(x, 34, x, 42, 'wood2').rect(x - 1, 37, 3, 3, 'gold3');
});

/* The coffee bar: cake under glass, a cup to take away, and the machine. */
const CUP = ['..s..s......', '.s..s.......', '.s..s.......', '..s..s......', '............', 'ccccccccc...', 'cccccccccccc', 'ccccccccc..c', 'ccccccccc..c', '.cccccccccc.', '..ccccc.....', '............', '.ccccccc....'];
const TOGO = ['.www.', 'wwwws', 'ttttT', 'ttttT', 'ttttT', '.wws.', '.wws.'];
const BREWER = [
  '.www..www...........', '.wws..wws...........', 'wwwwwwwwwwwwwwwwwwww', 'wsssssssssssssssssmm', 'wsrrsskkkkksswwwssmm', 'wsrrsssssssssskwssmm', 'mmmmmmmmmmmmmmmmmmmm',
  '.skkkhhkkkkkhhkkkkm.', '.skkkhhkkkkkhhkkkkm.', '.skkkkckkkkkkckkkkm.', '.skkkwwwwkkkwwwwkkm.', '.skkkwwskkkkwwskkkm.', 'wwwwwwwwwwwwwwwwwwwm'];
const cafe = () => cut(48, 42, q => {
  q.box(3, 23, 42, 18, 'wood2', 'wood3', 'wood1');
  for (let i = 7; i < 44; i += 4) q.rect(i, 24, 1, 16, 'wood1');
  q.box(16, 24, 18, 16, 'wood1', 'wood2', 'ink').map(CUP, 20, 25, { s: 'wood4', c: 'cream' });
  q.rect(1, 20, 46, 1, 'wood4').rect(1, 21, 46, 1, 'wood3').rect(1, 22, 46, 1, 'wood1');
  q.rect(2, 18, 15, 1, 'white').rect(6, 19, 7, 1, 'steel3').rect(9, 7, 1, 2, 'steel2');
  [2, 4, 5, 6, 6, 6, 6, 6, 6].forEach((r, j) => q.rect(9 - r, 9 + j, 2 * r + 1, 1, 'blue4'));
  q.rect(6, 13, 7, 2, 'pink3').rect(5, 14, 9, 1, 'pink3').rect(5, 15, 9, 1, 'wood4').rect(5, 16, 9, 1, 'pink2').rect(5, 17, 9, 1, 'wood4').rect(9, 11, 2, 2, 'red3').rect(4, 11, 1, 5, 'white').rect(5, 10, 1, 1, 'white');
  q.map(TOGO, 18, 13, { w: 'white', s: 'steel4', t: 'teal3', T: 'teal2' });
  q.map(BREWER, 25, 7, { w: 'white', s: 'steel4', m: 'steel2', k: 'steel1', h: 'steel3', r: 'red3', c: 'wood3' });
});
/* What there is on the wall behind it: a lamp and a blackboard. Steam rises before the board. */
function menu(p, x, t) {
  p.rect(x + 9, 2, 1, 3, 'steel2').blit(cut(11, 9, q => q.map(LAMP.slice(0, 6), 1, 1, SHADE).rect(4, 7, 3, 1, 'gold4')), x + 4, 4);
  p.box(x + 18, 5, 29, 13, 'ink2', 'wood4', 'wood2').write('CAFE', x + 21, 8, 'gold4');
  for (const a of [38, 42]) for (let i = 0; i < 9; i++) p.px(x + a + Math.round(Math.sin((i + t) * Math.PI / 4)), 17 - i, i < 7 ? 'white' : 'steel3');
}

/* The patient of the rooms above goes home. */
const BEAR = ['.bb...bb........', 'bcbwwwbcs.......', 'bbwwwwwds.......', '.wwbbbdd...bb...', '.bkbbbks...bb...', 'bbbckcbbs.bbs...', '.bbcccbs.bbs....', '..bbbbsbbbs.....', 'bbbcccbbs.......', 'bbbcccbs........', 'bbbcccbbbbbcc...', '.bbbbbbbbbbcc...', '......sssss.....'];
const ride = () => cut(26, 26, q => {
  q.rect(1, 8, 3, 1, 'steel1').rect(3, 8, 1, 9, 'steel3').rect(4, 7, 3, 10, 'blue2').rect(4, 7, 1, 10, 'blue3').rect(4, 7, 3, 1, 'blue3').rect(5, 16, 13, 2, 'blue2').rect(18, 16, 1, 5, 'steel3').rect(18, 20, 5, 1, 'steel3');
  q.map(BEAR, 7, 1, { b: 'wood3', c: 'cream', s: 'wood2', k: 'ink', w: 'white', d: 'steel3' });
  q.disc(9, 18, 6, 'steel1').disc(9, 18, 5, 'steel4').line(4, 18, 14, 18, 'steel3').line(9, 13, 9, 23, 'steel3').rect(8, 17, 3, 3, 'steel2');
  q.disc(19, 23, 1, 'steel1');
});
/* Its balloon sways at the end of the string. */
function balloon(p, x, y, t) {
  const a = [0, 0, 1, 1, 1, 1, 0, 0][t];
  p.path([[x + 7 + a, y + 13], [x + 7 + a, y + 18], [x + 6, y + 25]], 'ink2').blit(cut(15, 15, q => q.map(HEART, 1, 1, { w: 'red3', t: 'red3', s: 'red2' }).rect(3, 3, 2, 1, 'white').rect(3, 4, 1, 2, 'white')), x + a, y);
}

/* The same bands as in the rooms above: wall, rail, lower wall, skirting board, tiled floor. lamps: where the ceiling lights hang; desk: where the small lamp stands. */
function hall(p, w, lamps, desk, n) {
  p.rect(0, 0, w, 31, 'cream').rect(0, 0, w, 2, 'wood4').rect(0, 31, w, 1, 'white').rect(0, 32, w, 1, 'teal2').rect(0, 33, w, 10, 'teal3').rect(0, 43, w, 2, 'teal2');
  p.rect(0, 45, w, 8, 'paper').rect(0, 45, w, 1, 'white').rect(0, 53, w, 1, 'white').rect(0, 54, w, 1, 'steel4').rect(0, 55, w, 1, 'steel2');
  for (let y = 46; y < 53; y++) for (let x = 0; x < w; x++) if ((Math.floor((x + y - 44 - w / 2) / 11) + (y < 49)) & 1) p.px(x, y, 'steel4');
  if (n) dusk(p, q => { q.disc(desk, 24, 11, 'ink'); for (const x of lamps) q.poly([[x - 9, 3], [x + 9, 3], [x + 24, 44], [x - 24, 44]], 'ink').ellipse(x, 48, 28, 4, 'ink'); }, EVENING);
  else for (let y = 46; y < 53; y++) for (let x = w / 2 + y - 68; x < w / 2 + y - 24; x++) p.px(x, y, p.get(x, y)[0] > 230 ? 'white' : 'cream');
  for (const x of lamps) p.rect(x - 9, 2, 19, 1, 'steel3').rect(x - 8, 3, 17, 1, 'white').rect(x - 8, 4, 17, 1, 'gold4');
}
/* The outer walls, two pixels thick. */
function ends(p, w, n) { const q = new Pix(2, 53); brick(q, 0, 0, 2, 53, 8); if (n) dusk(q); p.blit(q, 0, 0).blit(q, w - 2, 0); }
const shadow = (p, x, w, n) => p.rect(x, 50, w, 2, n ? 'steel2' : 'steel3');
function player(p, o, [x, y]) { if (o.who && Art.pictures.doctor) p.rect(x + 9, y + 36, 16, 2, o.night ? 'steel2' : 'steel3').blit(Art.paint('doctor', { ...o.who, t: o.t % 4 }), x, y); }

/* The ground floor, and the same with a lift, a vending machine and a fish tank for the wide building. spot: where the doctor stands. */
add('lobby', { w: 166, h: 56, frames: 8, spot: [69, 14], paint(p, o) {
  const n = o.night;
  hall(p, 166, [30, 129], 11, n);
  binders(p, 13, 6);
  clock(p, 51, 14, o.t);
  doors(p, 60, n);
  board(p, 111, 6);
  shadow(p, 20, 38, n); shadow(p, 114, 40, n);
  steam(p, 19, o.t).blit(desk(), 3, 16).blit(seats(), 107, 28).blit(plant(), 146, 30);
  ends(p, 166, n);
  player(p, o, this.spot);
} });
add('lobby-wide', { w: 412, h: 56, frames: 8, spot: [192, 14], paint(p, o) {
  const n = o.night;
  hall(p, 412, [26, 68, 257, 374], 101, n);
  p.blit(cabin(o.t), 8, 3);
  binders(p, 103, 6);
  clock(p, 151, 14, o.t);
  doors(p, 183, n);
  board(p, 240, 6);
  menu(p, 282, o.t);
  shadow(p, 54, 38, n); shadow(p, 111, 38, n); shadow(p, 160, 20, n); shadow(p, 243, 40, n); shadow(p, 292, 42, n); shadow(p, 344, 18, n); shadow(p, 370, 26, n);
  p.blit(flowers(), 47, 7);
  steam(p, 109, o.t).blit(desk(), 93, 16);
  balloon(p, 164, 5, o.t); p.blit(ride(), 152, 26);
  p.blit(seats(), 236, 28).blit(cafe(), 282, 10).blit(machine(), 330, 12).blit(plant(), 389, 30).blit(tank(o.t), 356, 16);
  ends(p, 412, n);
  player(p, o, this.spot);
} });

/* ---------- street ---------- */

/* Parked at the kerb. The two lights on its roof take turns, slowly. */
const ambulance = t => cut(54, 28, q => {
  q.rect(1, 4, 34, 19, 'white').rect(1, 5, 1, 17, 'steel4').rect(1, 20, 34, 3, 'steel4').rect(34, 6, 1, 14, 'steel4');
  q.poly([[35, 7], [42, 7], [48, 14], [51, 15], [51, 22], [35, 22]], 'white').rect(35, 20, 17, 3, 'steel4');
  q.rect(1, 14, 51, 4, 'teal3').rect(1, 14, 34, 1, 'teal4').rect(1, 17, 51, 1, 'teal2').rect(34, 14, 1, 4, 'teal2');
  q.poly([[38, 9], [41, 9], [45, 13], [38, 13]], 'blue3').rect(38, 9, 1, 5, 'blue4').rect(39, 9, 3, 1, 'blue4').rect(37, 16, 3, 1, 'steel4');
  q.box(19, 6, 11, 6, 'blue3', 'blue4', 'blue2').rect(7, 5, 3, 8, 'teal3').rect(5, 7, 7, 3, 'teal3').rect(7, 12, 3, 1, 'white');
  q.rect(50, 18, 2, 2, 'gold3').rect(1, 18, 1, 2, 'red3').rect(1, 22, 51, 1, 'steel2');
  q.rect(26, 2, 8, 2, 'steel2').rect(27, 1, 3, 2, t < 2 ? 'blue4' : 'blue2').rect(30, 1, 3, 2, t > 3 && t < 6 ? 'red4' : 'red2');
  for (const x of [10, 42]) q.disc(x, 22, 4, 'ink2').disc(x, 22, 2, 'steel3').px(x, 22, 'steel1');
});

const BUSH = [[8, 8, 7], [17, 6, 6], [25, 9, 6]];
const bush = c => cut(33, 15, q => {
  BUSH.forEach(([x, y, r]) => q.disc(x, y, r, 'leaf1')); q.rect(3, 9, 26, 6, 'leaf1');
  BUSH.forEach(([x, y, r]) => q.disc(x, y - 1, r - 1, 'leaf2').disc(x - 1, y - 3, r - 4, 'leaf3'));
  if (c) [[4, 9], [11, 4], [14, 10], [20, 6], [27, 10]].forEach(([x, y]) => q.rect(x, y, 2, 2, c));
});

const GLOBE = `
..ggg..
.wwggg.
gwwgggs
gggggss
gggggss
.gggss.
..sss..`;
const lamp = n => cut(23, 36, q => {
  const glass = n ? { w: 'white', g: 'gold4', s: 'gold3' } : { w: 'white', g: 'steel4', s: 'steel3' };
  q.rect(10, 6, 3, 27, 'steel2').rect(10, 6, 1, 27, 'steel3').rect(4, 10, 15, 2, 'steel2').rect(4, 10, 15, 1, 'steel3').rect(9, 15, 5, 1, 'steel1').rect(8, 32, 7, 3, 'steel2').rect(8, 32, 7, 1, 'steel3');
  q.map(GLOBE, 1, 2, glass).map(GLOBE, 15, 2, glass).rect(10, 4, 3, 2, 'steel3');
});

/* Pavement, kerb, road with a crossing in the middle, and a strip of grass in front. */
add('street', { w: 320, h: 36, frames: 8, paint(p, o) {
  const n = o.night;
  p.rect(0, 0, 320, 10, 'steel4').rect(0, 0, 320, 1, 'white').rect(0, 4, 320, 1, 'steel3');
  for (let x = 0; x < 320; x += 20) p.rect(x, 1, 1, 3, 'steel3').rect(x + 10, 5, 1, 5, 'steel3');
  p.rect(0, 10, 320, 1, 'white').rect(0, 11, 320, 2, 'steel3').rect(0, 13, 320, 17, 'steel2').rect(0, 13, 320, 1, 'steel1');
  for (let x = 8; x < 320; x += 32) if (x < 130 || x > 180) p.rect(x, 21, 16, 1, 'steel4');
  for (let x = 142; x < 180; x += 8) p.rect(x, 15, 5, 13, 'white');
  p.rect(0, 30, 320, 1, 'white').rect(0, 31, 320, 1, 'steel3').rect(0, 32, 320, 4, 'leaf2').rect(0, 32, 320, 1, 'leaf3');
  p.rect(196, 25, 54, 3, 'steel1').blit(ambulance(o.t), 192, 0);
  p.blit(bush(), 22, 24).blit(bush('pink3'), 62, 25).blit(bush('gold4'), 270, 24);
  if (n) dusk(p, q => q.ellipse(105, 28, 36, 6, 'ink').rect(218, 0, 8, 4, 'ink'));
  p.blit(lamp(n), 94, 0);
} });

})(typeof module === 'object' ? globalThis.Art : Art);
