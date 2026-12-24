/* Medicale: the night shift, for Grand Rounds in a group. The table where everybody sits, the pager they pass on, their coffee, and whoever has dozed off. */
(function (Art) {
'use strict';
const { Pix, add } = Art;
const KEY = { w: 'white', s: 'steel4', S: 'steel3', D: 'steel2', E: 'steel1', c: 'wood2', C: 'wood1', t: 'teal3', r: 'red3', R: 'red2', o: 'red4', b: 'wood3', B: 'wood4', y: 'gold3', k: 'ink' };
const cut = (w, h, draw) => { const q = new Pix(w, h); draw(q); return q.outline(); };
const lines = s => s.trim().split('\n');

/* ---------- coffee ---------- */

const MUG = lines(`
wwwwwww..
wcccccwss
wwwtwww.s
wwtttwwss
wwwtwws..
.wwwwss..`), DRY = lines(`
DDDDDDD..
DEEEEEDDD
DSSSSSD.D
DSSSSSDDD
DSSSSSD..
.DDDDDD..`), BEAN = lines(`
.bbbc.
bBbCbc
bbCbbc
bCbbcc
.bbcc.`), HUSK = lines(`
.SSSS.
S....S
S....S
S....S
.SSSS.`);
/* n cups left of so many, and the beans that have come together for a fresh one. */
add('coffee', { w: 35, h: 16, paint(p, o) {
  const of = o.of || 3, x = Math.floor((35 - of * 12 + 1) / 2);
  for (let i = 0; i < of; i++) p.blit(cut(11, 8, q => q.map(i < o.n ? MUG : DRY, 1, 1, KEY)), x + i * 12, 0);
  for (let i = 0; i < 3; i++) p.map(i < (o.beans || 0) ? BEAN : HUSK, 6 + i * 8, 11, KEY);
} });

/* ---------- the pager ---------- */

/* mood: 'far' (somebody else has it), 'mine', 'ring' */
const WAVE = lines(`
yyy..
...y.
yy..y
..y.y
...yy`);
function pager(q, x, y, screen, lit) {
  q.rect(x + 1, y, 22, 15, 'red3').rect(x, y + 1, 24, 13, 'red3').rect(x + 2, y, 20, 1, 'red4').rect(x, y + 2, 1, 9, 'red4').rect(x + 23, y + 2, 1, 11, 'red2').rect(x + 1, y + 13, 22, 1, 'red2').rect(x + 2, y + 14, 20, 1, 'red2');
  q.rect(x + 3, y + 2, 18, 8, 'ink').rect(x + 3, y + 10, 18, 1, 'red4');
  if (lit) q.rect(x + 4, y + 3, 16, 6, 'leaf1');
  screen(q);
  q.rect(x + 3, y + 12, 3, 2, 'white').rect(x + 7, y + 12, 3, 2, 'white').rect(x + 17, y + 12, 4, 2, 'gold3').rect(x + 17, y + 13, 4, 1, 'gold2');
}
add('beeper', { w: 38, h: 26, frames: 4, paint(p, o) {
  const ring = o.mood === 'ring', mine = o.mood === 'mine', t = o.t % 4, dx = ring ? [0, 1, 0, -1][t] : 0, x = 7 + dx, y = 8 - (ring && t % 2 ? 1 : 0);
  p.blit(cut(38, 26, q => pager(q, x, y, s => {
    if (ring) { if (t !== 3) s.write('BEEP', x + 5, y + 4, 'gold4'); } else if (mine) s.write('YOU', x + 7, y + 4, 'leaf3');
    else for (let i = 0; i < 3; i++) s.rect(x + 7 + i * 4, y + 6, 2, 2, i === t ? 'leaf3' : 'leaf2');
  }, ring || mine)));
  if (!ring && !(mine && t < 2)) return;
  const c = { y: ring ? 'gold3' : 'gold2' };
  p.map(WAVE, 32, 1, c).map(WAVE, 1, 1, c, true);
} });

/* ---------- one seat ---------- */

const Z = lines(`
wwww
..w.
.w..
wwww`), Zz = ['www', '.w.', 'www'];
/* The head from 'face' with what is going on there. now: 'awake', 'pager' (holds it), 'ring' (it went off here), 'nap' (out of coffee), 'away' */
add('seat', { w: 32, h: 21, frames: 4, paint(p, o) {
  const t = o.t % 4, nap = o.now === 'nap', q = Art.paint('face', { rank: o.rank, look: nap ? { ...o.look, glasses: false } : o.look });
  if (nap) { const skin = q.get(9, 5) || 'wood4'; for (const x of [6, 10]) q.rect(x, 6, 2, 1, skin).rect(x, 7, 2, 1, 'ink'); }
  p.blit(q, o.now === 'ring' ? 8 + t % 2 : 8, 5);
  if (nap || o.now === 'away') p.tint('steel3');
  const c = { w: o.night ? 'white' : 'blue2' };
  if (nap) p.map(Zz, 24, t > 1 ? 6 : 7, c).map(Z, 28, t > 1 ? 1 : 2, c);
  if (o.now === 'away') for (let i = 0; i < 3; i++) p.rect(25 + i * 2, 7, 1, 1, i <= t ? c.w : 'steel3');
  if (o.now !== 'pager' && o.now !== 'ring') return;
  p.blit(cut(12, 9, k => k.rect(1, 1, 10, 7, 'red3').rect(1, 1, 10, 1, 'red4').rect(1, 7, 10, 1, 'red2').rect(2, 2, 8, 3, 'ink').rect(2, 6, 2, 1, 'white').rect(8, 6, 2, 1, 'gold3')
    .rect(3, 3, 6, 1, o.now === 'ring' ? t % 2 ? 'gold4' : 'red2' : t < 2 ? 'leaf3' : 'leaf2')), 20, 12);
} });

/* ---------- the night shift ---------- */

const W = 176, H = 64, TEAM = [
  { x: 6, rank: 2, look: { skin: 1, hair: 4, style: 4, glasses: false } }, { x: 36, rank: 5, look: { skin: 4, hair: 0, style: 1, glasses: false } }, { x: 67, rank: 7, look: { skin: 2, hair: 5, style: 8, glasses: false } },
  { x: 98, rank: 0, look: { skin: 0, hair: 3, style: 6, glasses: true } }, { x: 128, rank: 9, look: { skin: 5, hair: 1, style: 3, beard: true, glasses: false } },
], TOP = 48;
let still = null;
function lounge(p) {
  p.rect(0, 0, W, 40, 'blue3').rect(0, 0, W, 2, 'blue2').rect(0, 40, W, 1, 'white').rect(0, 41, W, H - 41, 'blue2');
  for (let x = 8; x < W; x += 12) p.rect(x, 2, 1, 38, 'blue4');
  /* a wide window, the city behind it. It is always night here */
  p.blit(cut(62, 34, q => {
    q.rect(1, 1, 60, 32, 'white').rect(3, 3, 56, 28, 'ink2');
    q.at(3, 3, () => {
      [[0, 13], [7, 18], [15, 10], [21, 15], [30, 19], [38, 11], [47, 16]].forEach(([x, h], i) => {
        const w = x + 9 > 56 ? 56 - x : 9;
        q.rect(x, 28 - h, w, h, 'plum1');
        for (let j = 0; j < h - 3; j += 3) for (const k of [2, 5]) if ((i * 5 + j + k) % 4) q.rect(x + k - 1, 30 - h + j, 1, 1, 'gold3');
      });
      q.disc(44, 6, 4, 'gold4').px(6, 4, 'white').px(14, 9, 'white').px(23, 3, 'white').px(35, 6, 'white').px(52, 3, 'white');
    });
    q.rect(21, 3, 2, 28, 'white').rect(39, 3, 2, 28, 'white').rect(1, 32, 60, 1, 'steel3');
  }), 56, 4);
  p.blit(cut(50, 11, q => q.rect(1, 1, 48, 9, 'teal2').rect(1, 1, 48, 1, 'teal3').write('NIGHT', 4, 3, 'white').write('SHIFT', 26, 3, 'gold4')), 3, 3);
  p.blit(cut(15, 15, q => q.disc(7, 7, 6, 'white').rect(7, 3, 1, 5, 'ink').rect(7, 7, 4, 1, 'red2')), 121, 3);
  /* the coffee machine at the end of the table */
  p.blit(cut(20, 32, q => q.rect(1, 1, 18, 8, 'steel2').rect(1, 1, 18, 1, 'steel3').rect(3, 3, 7, 3, 'ink').rect(4, 4, 2, 1, 'leaf3').rect(12, 3, 2, 2, 'red3').rect(15, 3, 2, 2, 'gold3').rect(2, 9, 4, 20, 'steel1').rect(1, 28, 18, 3, 'steel2').rect(1, 28, 18, 1, 'steel3')
    .rect(8, 14, 10, 13, 'steel4').rect(9, 18, 8, 8, 'wood1').rect(9, 18, 1, 8, 'wood2').rect(8, 12, 10, 2, 'ink2').rect(18, 16, 1, 8, 'ink2').rect(12, 9, 2, 3, 'steel1')), 155, 18);
}
function table(p) {
  p.rect(0, TOP, W, 1, 'ink').rect(0, TOP + 1, W, 2, 'wood4').rect(0, TOP + 3, W, 1, 'wood1').rect(0, TOP + 4, W, 12, 'wood3').rect(0, TOP + 4, W, 1, 'wood2');
  for (let x = 9; x < W; x += 20) p.rect(x, TOP + 5, 1, 11, 'wood2');
  for (const [x, y, w] of [[13, 8, 9], [44, 11, 7], [71, 7, 6], [93, 12, 10], [118, 8, 8], [146, 11, 7], [161, 7, 5]]) p.rect(x, TOP + y, w, 1, 'wood4');
}
add('night-shift', { w: W, h: H, frames: 8, paint(p, o) {
  const t = o.t % 8, ring = t > 4;
  if (!still) { still = [new Pix(W, H), new Pix(W, H)]; lounge(still[0]); table(still[1]); }
  p.d.set(still[0].d);
  TEAM.forEach((d, i) => p.blit(Art.paint('doctor', { rank: d.rank, look: d.look, pose: i === 2 ? ring ? 'oops' : 'think' : 'idle', t: (t + i) % 4 }), d.x, 14));
  p.blit(still[1]);
  /* a cup for everybody, and one that is empty already */
  [[25, 1], [57, 1], [108, 0], [120, 1], [147, 1]].forEach(([x, full], i) => {
    p.blit(cut(11, 8, q => q.map(full ? MUG : DRY, 1, 1, KEY)), x, TOP - 5);
    if (full && (t + i) % 4 < 2) p.rect(x + 3 + (t + i) % 2, TOP - 8, 1, 2, 'white').rect(x + 5 - (t + i) % 2, TOP - 10, 1, 2, 'white');
  });
  p.blit(cut(13, 5, q => q.rect(1, 1, 11, 3, 'white').rect(1, 3, 11, 1, 'steel3').rect(3, 2, 6, 1, 'blue3')), 7, TOP - 4);
  const x = 80 + (ring ? t % 2 : 0);
  p.blit(cut(20, 13, q => q.rect(2, 1, 16, 11, 'red3').rect(1, 2, 18, 9, 'red3').rect(2, 1, 16, 1, 'red4').rect(2, 11, 16, 1, 'red2').rect(3, 3, 14, 6, 'ink').rect(4, 10, 3, 1, 'white').rect(13, 10, 3, 1, 'gold3')
    .rect(5, 5, 2, 2, ring || t % 4 === 0 ? 'leaf3' : 'leaf1').rect(9, 5, 2, 2, ring || t % 4 === 1 ? 'leaf3' : 'leaf1').rect(13, 5, 2, 2, ring || t % 4 === 2 ? 'leaf3' : 'leaf1')), x - 9, TOP - 7);
  if (ring) p.blit(cut(8, 8, q => q.map(WAVE, 1, 1, KEY)), x + 12, TOP - 14).blit(cut(8, 8, q => q.map(WAVE, 2, 1, KEY, true)), x - 18, TOP - 14);
} });
})(Art);
