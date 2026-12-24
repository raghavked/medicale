/* Medicale: small pictures for buttons and marks, badges of rank, and a handful of confetti. */
(function (Art) {
'use strict';
const { Pix, add } = Art;

/* One letter for each colour, the same in every map below. A dot is empty. */
const KEY = {
  k: 'ink', w: 'white', s: 'steel4', S: 'steel3', D: 'steel2', E: 'steel1', m: 'teal4', t: 'teal3', T: 'teal2', a: 'blue4', b: 'blue3', B: 'blue2', o: 'red4', r: 'red3', R: 'red2',
  l: 'gold4', y: 'gold3', Y: 'gold2', G: 'leaf3', g: 'leaf2', e: 'wood4', d: 'wood3', f: 'wood2', V: 'plum3', v: 'plum2', u: 'plum1', I: 'pink3', i: 'pink2', p: 'pink1',
};
/* An ink line around whatever draw() paints: the look of everything here. */
const cut = (w, h, draw) => { const q = new Pix(w, h); draw(q); return q.outline(); };
const icon = (name, rows) => add('i-' + name, { w: 16, h: 16, paint(p) { p.map(rows, 1, 1, KEY).outline(); } });
/* Letter pictures that stand side by side in one text, the tallest first. */
const side = art => { const rows = art.trim().split('\n').map(r => r.split(/ +/)); return rows[0].map((_, i) => rows.flatMap(r => r[i] || [])); };
const flip = rows => rows.map(r => [...r].reverse().join(''));
const turn = rows => [...rows[0]].map((_, i) => rows.map(r => r[i]).join(''));
/* Icons, 14 by 14 each: the names, then the maps. */
const maps = {};
const sheet = (names, art) => side(art).forEach((rows, i) => { const n = names.split(' ')[i]; icon(n, maps[n] = rows); });

sheet('oncall rounds workup tetrads crossmatch assay localize cascade', `
.........yyy.. .........SS... SS....SS...... oooooo..mmmmmm wwwwkwwwwkwwww ....ss........ ......kkkkk... .......yy.....
............y. ........SSS... tt....tt...... rrrrrr..tttttt wwwwkwwkwkwwww ....sSS....... .....krrrrrk.. ........yy....
.........yy..y ........DS.... tm....tT...... rrrrrr..tttttt wwwwkwkrkkwwww .....SS....... ..IIIkrowrrkI. aaaaaa...yy..y
...........y.y .......D...... tm....tT...... rrrrrr..tttttt wwwwkwkrkkwwww ....wwSS...... .IIppkrwwrrkII bbbbbb....yy.y
.rrrrrrrr..y.y .eeeeeeDeeeee. tm....tT.sss.. rrrrrr..tttttt kkkkkkrrrkkkkk ....wwSSS.DD.. .IpIIkrrrrrkpI bbbbbb.....yyy
roooooooorr... eeeeeeeeeeeeee tm....tTsSSSs. RRRRRR..TTTTTT wwwwkkrrrkkwww .....wwSSSDDD. IIIIpIkrrrkIIp bbbbbb...yyyyy
rokkkkkkkkrR.. ffffffffffffff .tt..tT.sSwSs. .............. wwwwkorrrrkwww .....wwSS..DDD IpppIIpkrkIIpi bbbbbb........
rokGkGGkGkrR.. ..dddddddddd.. ..tttT..sSSSs. .............. wwwkkorrrrkkww ......SS....DD iIIIIppIkIIpIi bbbbbbaaaa....
rokGkkGkGkrR.. ..deyydeyydf.. ...tT....sss.. llllll..VVVVVV wwwkorrrrrRkww ......VV....DD ipIIppIIpIIIIi bbbbbbbbbb....
rokGkGGkGkrR.. ..deyyyyyydf.. ...tT.....tT.. yyyyyy..vvvvvv kkkkorrrrrRkkk ......V.....DD iipppiIIppIIpi bbbbbbbbbb....
rokkkkkkkkrR.. ..dddyyyyddf.. ...tT.....tT.. yyyyyy..vvvvvv wwwkrrrrrRRkww ..mmmmmmmm.DDD .iiiiipIIIppi. bbbbbbbbbbaaaa
rorrrrrrrrrR.. ..ddddyydddf.. ...ttt...ttT.. yyyyyy..vvvvvv wwwwkrrrRRkwww ....tt....DDD. ..iiippiiiii.. bbbbbbbbbbbbbb
rwwrwwrryyrR.. ..dddddddddf.. ....ttttttT... yyyyyy..vvvvvv wwwwkkRRRkkwww .DDDDDDDDDDDD. ....ppp.eed... bbbbbbbbbbbbbb
.RRRRRRRRRR... .ffffffffffff. .....tTTTT.... YYYYYY..uuuuuu wwwwkwkkkwkwww DDDDDDDDDDDDDD ........eed... BBBBBBBBBBBBBB`);
sheet('today practice board progress account share flame check', `
...D......D... .............. ..yyyyyyyyyy.. .....SSSS..... .....DSSD..... ......tt...... ......r....... ..............
.rrDrrrrrrDrr. .............. yylwyyyyyyyYyy .ddddSDDSdddd. ......DD...... .....tmtT..... ......rr...... ...........GG.
roorrrrrrrrrrR ..mt......mt.. y.lwyyyyyyyY.y .dwwwwwwwwwwf. .tttttkkttttt. ....tmttTT.... .....rrr...... ..........GGGG
rrrrrrrrrrrrrR ..mt......mt.. y.lyyyyyyyyY.y .dwwwwwwwwwwf. .tttttttttttT. ...tmtttTTT... .....rrrr.r... .........GGGGg
RRRRRRRRRRRRRR mtmt......mtmt yylyyyyyyyyYyy .dwwwwwwwrrwf. .TTTTTTTTTTTT. ......tT...... ..r.rrrrr.rr.. .GG.....GGGGg.
wwwwwwwwwwwwws mtmt......mtmt .ylyyyyyyyyYy. .dwwwwwwwrrwf. .wwwwwwwwwwws. ......tT...... ..rrrryrrrrr.. GGGG...GGGGg..
wwwwwyyyywwwws mtmtwwwwwwmtmt ...lyyyyyyY... .dwwwwyywrrwf. .wwDDwwtttwws. SSSS..tT..SSSD .rrrryyrrrrrR. GGGGG.GGGGg...
wwwwyllyyywwws mtmtSSSSSSmtmt ....yyyyyY.... .dwwwwyywrrwf. .wDDDDwwwwwws. S.....tT.....D .rrrryyyrryrR. .gGGGGGGGg....
wwwwylyyyywwws mtmtDDDDDDmtmt .....yyYY..... .dwttwyywrrwf. .wDDDDwSSSSws. S.....tT.....D .rrryyyyyyyrR. ..gGGGGGg.....
wwwwyyyyyYwwws mTmT......mTmT ......YY...... .dwttwyywrrwf. .wwDDwwwwwwws. S............D .rrryylllyyrR. ...gGGGg......
wwwwwyyYYwwwws TTmT......mTTT .....yyYY..... .dwttwyywrrwf. .wttttwSSSwws. S............D .rrryllwllyrR. ....gGg.......
wwwwwwwwwwwwws ..mT......mT.. ...dddddddd... .dkkkkkkkkkkf. .ttttttwwwwws. S............D ..rrylwwwlyR.. .....g........
.ssssssssssss. ..TT......TT.. ..dddddddddf.. .dwwwwwwwwwwf. .ssssssssssss. DDDDDDDDDDDDDD ...rrlwwlrR... ..............
.............. .............. ..ffffffffff.. .ffffffffffff. .............. .............. .....RRRR..... ..............`);
sheet('cross lock right star clock bulb heart heart-off', `
.............. ....SSSSSS.... .............. ......yy...... ....tttttt.... ....yyyyyy.... .............. ..............
.oo.......oo.. ...SSDDDDSS... .......w...... ......yy...... ..ttwwwwwwtt.. ...yllyyyyY... ..rrr....rrr.. ..SSS....SSS..
oorr.....orrr. ...SD....SD... .......ww..... .....lyyy..... .ttwwwwwwwwtT. ..ylwyyyyyyY.. .roorr..rrrrr. .SDDDD..DDDDD.
.rrrr...orrrR. ...SD....SD... .......www.... .....lyyy..... .twwwwkwwwwwT. ..ylyyyyyyyY.. rowoorrrrrrrrR SDDDDDDkDDDDDE
..rrrr.orrrR.. ...SD....SD... wwwwwwwwwww... llllllyyyyyyyy twwwwwkwwwwwwT ..ylyyyyyyyY.. rooorrrrrrrrrR SDDDDDkDDDDDDE
...rrrrrrrR... .yyyyyyyyyyyy. wwwwwwwwwwww.. .yllyyyyyyyyY. twwwwwkwwwwwwT ..yyyyyyyyyY.. rorrrrrrrrrrrR SDDDDDDkDDDDDE
....rrrrrR.... .lyyyyyyyyyyY. wwwwwwwwwwwww. ..yyyyyyyyyY.. twwwwwkwwwwwwT ..yyyYyyYyyY.. rrrrrrrrrrrrrR SDDDDDkDDDDDDE
....orrrrr.... .lyyykkkkyyyY. SSSSSSSSSSSS.. ...yyyyyyyY... twwwwwkkkkwwwT ...yyyYYyyY... .rrrrrrrrrrrR. .DDDDkDDDDDDE.
...orrrrrrr... .lyyykkkkyyyY. SSSSSSSSSSS... ...yyyyyyyY... twwwwwwwwwwwsT ....yyyyyY.... ..rrrrrrrrrR.. ..DDDDkDDDDE..
..orrrR.rrrr.. .lyyyykkyyyyY. .......SSS.... ..yyyyyyyyyY.. twwwwwwwwwwwsT ....yyyyyY.... ...rrrrrrrR... ...DDDkDDDE...
.orrrR...rrrr. .lyyyykkyyyyY. .......SS..... ..yyyyYYyyyY.. .twwwwwwwwwsT. ....SSSSSD.... ....rrrrrR.... ....DkDDDE....
.rrrR.....rrR. .lyyyyyyyyyyY. .......S...... .yyyYY..YYyyY. .tTwwwwwwssTT. ....DDDDDD.... .....rrrR..... .....DDDE.....
..RR.......R.. .YYYYYYYYYYYY. .............. .yYY......YYY. ..TTssssssTT.. ....SSSSSD.... ......RR...... ......EE......
.............. .............. .............. .............. ....TTTTTT.... .....DDDD..... .............. ..............`);
sheet('grip filter repeat flag new source home close', `
.............. mmmmmmmmmmmmmm ....bbbbb...b. .S............ ......yy...... .........yyyyy ......tt...... ..............
...ssS..ssS... tttttttttttttT ..bbbbbbbbbbb. .SDrrrr....... ..y...yy...y.. ...........yyy .....tttt..... .ww.......ww..
...sSS..sSS... .ttttttttttTT. .bbbb...bbbbb. .SDorrrrrr.... ...y......y... bbbbbbbb..yyyy ....tttttt.... .www.....wwS..
...SSD..SSD... ..ttttttttTT.. .bbb.....bbbb. .SDorrrrrrrrr. .....yyyy..... Bbbbbbb..yyy.y ...tttwwttt... ..www...wwS...
.............. ...ttttttTT... bbb.....bbbbb. .SDorrrrrrrrr. ....yllyyy.... Bbbbbbb.yyy..y ..ttttwwtttt.. ...www.wwS....
.............. ....ttttTT.... bbb........... .SDrrrrrrrrrr. yy.yllyyyyy.yy Bbaaaabbyy.... .tttwwwwwwttt. ....wwwwS.....
...ssS..ssS... .....ttTT..... bb............ .SDrrrrrrrrRR. ...ylyyyyyY... Bbbbbbbbbbbb.. tttttwwwwttttt .....www......
...sSS..sSS... .....ttTT..... bb............ .SDRRrrrrRR... ..yyyyyyyyyY.. Bbaaaaaabbbb.. TTTTTTwwTTTTTT ....wwwww.....
...SSD..SSD... .....ttTT..... bbb........bb. .SD..RRRR..... bbbbbbbbbbbbbb Bbbbbbbbbbbb.. .wwwwwwwwwwws. ...wwS.www....
.............. .....ttTT..... bbb.......bbb. .SD........... BBBBBBBBBBBBBB Bbbbbbbbbbbb.. .waawwdddwwws. ..wwS...www...
.............. .....ttTT..... .bbb.....bbbB. .SD........... .............. Bwwwwwwwwwwb.. .waawwddfwaas. .wwS.....www..
...ssS..ssS... .....ttT...... .bbbbb.bbbbB.. .SD........... ..aaaaaaaaaa.. Bssssssssssb.. .wwwwwddfwaas. .wS.......wS..
...sSS..sSS... .....tT....... ..BbbbbbbbB... .SD........... .............. .BBBBBBBBBBB.. .wwwwwddfwwws. ..............
...SSD..SSD... .............. ....BBBBB..... SSDD.......... ....bbbbbb.... .............. .ssssssssssss. ..............`);
/* The other three arrows are the first one turned. */
icon('left', flip(maps.right));
icon('down', turn(maps.right));
icon('up', turn(maps.right).reverse());

/* ---------- badges of rank ---------- */

/* A round badge lit from the top left: a thin rim in three steps, a face in two. */
function coin(q, x, y, r, [hi, mid, lo], face, low) {
  for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
    const d = i * i + j * j;
    if (d > (r + 0.35) * (r + 0.35)) continue;
    if (d > (r - 0.8) * (r - 0.8)) q.px(x + i, y + j, i + j < -r * 0.5 ? hi : i + j > r * 0.5 ? lo : mid);
    else q.px(x + i, y + j, (i + 1.5) * (i + 1.5) + (j + 1.5) * (j + 1.5) > (r - 0.4) * (r - 0.4) ? low : face);
  }
}
const SILVER = ['white', 'steel4', 'steel3'], GOLD = ['gold4', 'gold3', 'gold2'];
/* The left branch of the laurel (the right one is its mirror image), crossed instruments, a book, a heart, a small star. */
const [BRANCH, TOOLS, BOOK, LOVE, STAR] = side(`
......l....  .ww.........rr.  .wwwwww.wwwwww.  .rrr.rrr.  ...w...
.....lyy...  wwsw.......orrr  wwwwwwwkwwwwwww  rowrrrrrr  ..www..
....lyyY...  .wssw.....orrrR  wwSSSSwkwSSSSww  rorrrrrrR  wwwwwws
....lyY.l..  ..wssS.....rrR.  wwwwwwwkwwwwwww  rrrrrrrrR  .wwwws.
..l.YY.lyy.  ...sSSD...SDR..  wwSSSSwkwSSSSww  .rrrrrrR.  .wwwws.
.lyyYYlyyY.  ....DSSD.SSD...  wwwwwwwkwwwwwww  ..rrrrR..  .ws.ss.
.lyyYYyyY..  .....DSSSSD....  wwSSSwwkwSSSwww  ...rrR...
..yyYYYY...  ......DSSD.....  wwwwwwwkwwwwwww  ....R....
l..YYY.....  .....SSDSSD....  rwwwwwwkwwwwwwr
lyyYYlyy...  ....SSD.DSSD...  rrrrrrrrrrrrrrr
lyyYYyyyY..  ...SSD...DSSD..  .RRRRRRRRRRRRR.
.yyYYYYY...  ..SSD.....DSSD.
l..YYY.....  .SSD.......DSS.
lyyYYlyy...  .SD.........DD.
.yyYYyyyY..
.YyyYYYY...
...YYYl....
..lyyYlyy..
..YyyyYyyYl
....YYyyylY
......YYyyY
........YY.`);
/* Each layer of a badge has its own ink line. */
const badge = (n, ...layers) => add('badge-' + n, { w: 24, h: 24, paint(p) { layers.forEach(draw => p.blit(cut(24, 24, draw))); } });
const mark = (rows, x, y) => q => q.map(rows, x, y, KEY);

badge(0, q => coin(q, 11, 11, 10, ['wood4', 'wood4', 'wood3'], 'wood3', 'wood2'), mark(BOOK, 4, 7));
/* Student years: a shoulder board with a bar for each. */
for (const n of [1, 2, 3]) badge(n, q => {
  for (let j = 0; j < 22; j++) { const s = Math.max(0, 5 - j); q.rect(3 + s, 1 + j, 17 - 2 * s, 1, 'teal3').rect(3 + s, 1 + j, 1, 1, 'teal4').rect(19 - s, 1 + j, 1, 1, 'teal2'); }
  q.rect(8, 1, 7, 1, 'teal4').rect(3, 22, 17, 1, 'teal2');
  for (let k = 0; k < n; k++) q.rect(6, 18 - 4 * k, 11, 3, 'gold3').rect(6, 18 - 4 * k, 11, 1, 'gold4').rect(6, 20 - 4 * k, 11, 1, 'gold2');
}, q => q.rect(10, 4, 3, 3, 'gold3').px(10, 4, 'gold4').px(12, 6, 'gold2'));
badge(4, q => coin(q, 11, 11, 10, SILVER, 'cream', 'wood4'), mark(maps.workup, 5, 5));
badge(5, q => coin(q, 11, 11, 10, SILVER, 'blue3', 'blue2'), mark(maps.oncall, 5, 4));
badge(6, q => coin(q, 11, 11, 10, SILVER, 'plum3', 'plum2'), mark(TOOLS, 4, 5));
badge(7, q => coin(q, 11, 11, 10, GOLD, 'teal3', 'teal2'), mark(maps.star, 4, 4));
badge(8, q => q.poly([[4, 13], [10, 17], [8, 22], [5, 20], [1, 21]], 'blue3').poly([[18, 13], [12, 17], [14, 22], [17, 20], [21, 21]], 'blue2'), q => { coin(q, 11, 10, 9, GOLD, 'red2', 'red1'); q.map(STAR, 4, 7, KEY).map(STAR, 12, 7, KEY); });
badge(9, q => {
  const half = y => y === 0 ? 8 : y < 12 ? 10 : Math.round(10 * Math.sqrt(1 - (y - 11) * (y - 11) / 116));
  for (let y = 0; y < 22; y++) { const w = half(y); q.rect(11 - w, 1 + y, 2 * w + 1, 1, 'gold3').rect(11 - w, 1 + y, 1, 1, 'gold4').rect(11 + w, 1 + y, 1, 1, 'gold2'); }
  for (let y = 2; y < 20; y++) { const w = half(y + 1) - 2; q.rect(11 - w, 1 + y, w + 1, 1, 'teal3').rect(12, 1 + y, w, 1, 'teal2'); }
  for (const [d, c] of [[1, 'teal1'], [0, 'white']]) q.rect(9 + d, 5 + d, 5, 11, c).rect(6 + d, 8 + d, 11, 5, c);
});
badge(10, q => q.map(BRANCH, 0, 1, KEY).map(BRANCH, 12, 1, KEY, true), q => q.rect(10, 20, 3, 2, 'red3').rect(7, 21, 3, 2, 'red2').rect(13, 21, 3, 2, 'red2'), mark(LOVE, 7, 7));

/* ---------- confetti ---------- */

const [TILT, PLUS, HEART, SPARK, PILL] = side(`
....www  ..rrr..  .rr.rr.  ...r...  .rrrwww.
...wwww  ..orr..  rorrrrR  ..orr..  rorrwwws
..orwws  rrrrrrr  rrrrrrR  orrrrrR  rrrrwwws
.orrrs.  orrrrrr  .rrrrR.  .rrrrR.  .RRRsss.
orrrR..  RRrrrRR  ..rrR..  .rrrrR.
rrrR...  ..orr..  ...R...  .rR.RR.
.RR....  ..RRR..`);
/* Seen half from the side: every second column. */
const thin = rows => rows.map(r => [...r].filter((_, i) => i % 2).join(''));
/* Each kind of bit: how it looks while it tumbles, and the colours it comes in. */
const BITS = [
  [[PILL, TILT, turn(PILL), flip(TILT)], ['red', 'teal', 'pink', 'gold', 'blue', 'leaf']],
  [[PLUS, PLUS, thin(PLUS)], ['teal', 'leaf']],
  [[HEART, HEART, thin(HEART)], ['red', 'pink']],
  [[SPARK, SPARK, thin(SPARK)], ['gold']],
];
/* Main colour, light and dark. */
const DYES = { red: ['red3', 'red4', 'red2'], teal: ['teal3', 'teal4', 'teal2'], pink: ['pink2', 'pink3', 'pink1'], gold: ['gold3', 'gold4', 'gold2'], blue: ['blue3', 'blue4', 'blue2'], leaf: ['leaf3', 'leaf3', 'leaf2'] };
/* Thrown up from the middle of the lower edge, down again within twelve frames. */
add('confetti', { w: 96, h: 64, frames: 12, paint(p, o) {
  const t = o.t + 0.6;
  for (let i = 0; i < 24; i++) {
    const a = (i * 0.618) % 1, b = (i * 0.57) % 1, top = 4 + 32 * b, rise = 3.6 - 1.4 * b, fall = 6.6 + 2.8 * ((i * 0.3) % 1);
    const x = 48 + (a * 2 - 1) * 46 * (1 - Math.exp(-t / 2.4)) + 1.5 * Math.sin(t + i);
    const y = t < rise ? top + 66 * (1 - t / rise) ** 2 : top + 72 * ((t - rise) / fall) ** 1.6;
    const [looks, dyes] = BITS[i % 4], [r, light, dark] = DYES[dyes[(i >> 2) % dyes.length]], rows = looks[(o.t + i) % looks.length];
    p.blit(cut(10, 10, q => q.map(rows, 1, 1, { ...KEY, r, o: light, R: dark })), Math.round(x) - 4, Math.round(y) - 4);
  }
} });

})(typeof module === 'object' ? globalThis.Art : Art);
