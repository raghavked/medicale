/* Medicale: the people. The doctor (`doctor`), the same doctor's portrait (`face`) and six patients (`patient-0` to `patient-5`).
   Everybody is put together from parts: legs, clothes, coat, arms, things, head, hair, face. A part is a few rows of letters with a fixed
   place on the figure. A key says which colour each letter has for this person in this outfit:
     l s d m  skin: light, base, shade, mouth     j h i  hair or cloth: light, base, shade     r p q g  trousers      o k  shoe
     v t u n  clothes: light, base, shade, line   1 2 3 4  sleeve   5 6 7  forearm   8 9  cuff      f  the leg behind  e c  shoe behind
   All other letters are fixed colours: see FIXED. */
(function (Art) {
'use strict';
const { Pix } = Art, W = 28, H = 38;

/* Parts written side by side: 'name@x,y name@x,y' over columns of text. x and y are the place on the figure. */
function sheet(heads, art) {
  const rows = art.trim().split('\n').map(r => r.trim().split(/\s+/)), out = {};
  heads.split(' ').forEach((head, i) => {
    const [name, at] = head.split('@'), [x, y] = at.split(',').map(Number);
    out[name] = { x, y, rows: rows.map(r => r[i]).filter(Boolean) };
  });
  return out;
}
const put = (p, part, key, dx = 0, dy = 0) => p.map(part.rows, part.x + dx, part.y + dy, key);
const below = (part, y) => ({ ...part, y, rows: part.rows.slice(y - part.y) }); // what a cap leaves of the hair
const dye = (letters, colours) => Object.fromEntries([...letters].map((l, i) => [l, colours[i]]));
const nth = (table, n) => Object.values(table)[n];

/* ---------- colours ---------- */

const SKIN = {
  Fair: ['#ffeddc', '#fcd5b8', '#e9a88f', '#b0524e'], Light: ['#ffdcb8', '#f2ba8e', '#d58a68', '#9c463f'],
  Medium: ['#f7c997', '#dea06d', '#b87250', '#7f3a38'], Tan: ['#dba273', '#bd7c51', '#92553a', '#632c30'],
  Brown: ['#b47a52', '#945a3b', '#6e3d30', '#43202b'], Deep: ['#8d5a42', '#6d4032', '#4d2a2b', '#2b1628'],
};
const HAIRS = {
  Black: ['#5f5987', '#39335a', '#262145'], Brown: ['#a26c43', '#6f4330', '#4b2a29'], Auburn: ['#e08048', '#ac4a2f', '#752b2d'],
  Blond: ['#ffe592', '#eab852', '#b87c36'], Grey: ['#dfe3ec', '#aab0c4', '#777e9b'], Teal: ['#7fe0c8', '#25b0a4', '#0f7d80'],
};
const CLOTHS = {
  Blue: ['blue3', 'blue2', 'blue1'], Plum: ['plum3', 'plum2', 'plum1'], Red: ['red4', 'red3', 'red2'],
  Gold: ['gold4', 'gold3', 'gold2'], White: ['white', 'steel4', 'steel3'], Teal: ['teal4', 'teal3', 'teal2'],
};
const STYLES = {
  short: 'Short', part: 'Side part', curly: 'Curly', afro: 'Afro', bob: 'Bob', long: 'Long', bun: 'Bun', braids: 'Braids', hijab: 'Hijab', turban: 'Turban',
};
/* Names for a chooser, in the order of the numbers in `look`. With a hijab or a turban the number `hair` picks a cloth.
   start: the look of somebody who has not chosen yet. */
const names = list => list.map(name => ({ name }));
Art.LOOKS = {
  skin: names(Object.keys(SKIN)), hair: names(Object.keys(HAIRS)), style: names(Object.values(STYLES)), cloth: names(Object.keys(CLOTHS)),
  start: { skin: 2, hair: 0, style: 2, glasses: true, beard: false },
};
/* Looks and ranks also come from other players' records, so every number is brought into range. */
function lookOf(o) {
  const look = { ...Art.LOOKS.start, ...o.look };
  for (const k of ['skin', 'hair', 'style']) look[k] = Math.abs(look[k] | 0) % Art.LOOKS[k].length;
  return look;
}
const rankOf = o => Math.min(10, Math.max(0, o.rank | 0));

const DYE = {
  white: ['white', 'white', 'steel4', 'steel3'], paper: ['white', 'paper', 'steel4', 'steel3'], khaki: ['cream', 'wood4', 'wood3', 'wood2'],
  teal: ['teal4', 'teal3', 'teal2', 'teal1'], blue: ['blue4', 'blue3', 'blue2', 'blue1'], navy: ['blue3', 'blue2', 'blue1', 'blue1'],
  red: ['red4', 'red3', 'red2', 'red1'], pink: ['pink3', 'pink2', 'pink1', 'pink1'], plum: ['plum3', 'plum2', 'plum1', 'plum1'],
  gold: ['gold4', 'gold3', 'gold2', 'gold1'], leaf: ['leaf3', 'leaf2', 'leaf1', 'teal1'], steel: ['steel3', 'steel2', 'steel1', 'ink2'],
  brown: ['wood3', 'wood2', 'wood1', 'ink'], dark: ['ink3', 'ink2', 'ink', 'ink'],
};
const FIXED = {
  '#': 'ink', '%': 'ink2', '=': 'ink2', W: 'white', P: 'paper', C: 'cream', K: 'pink2', R: 'red3', Q: 'red2', Y: 'gold4', G: 'gold3', O: 'gold2',
  b: 'blue4', a: 'blue3', B: 'blue3', N: 'blue2', T: 'teal3', A: 'leaf3', L: 'leaf2', U: 'leaf1', F: 'wood3', D: 'wood2',
  X: 'steel4', S: 'steel3', E: 'steel2', Z: 'steel1', w: 'white', x: 'steel4', y: 'steel3', z: 'steel2',
};
function colours(look, wear) {
  const skin = nth(SKIN, look.skin), hair = nth(look.style > 7 ? CLOTHS : HAIRS, look.hair), legs = DYE[wear.legs], shoe = DYE[wear.shoes];
  const sleeve = DYE[wear.coat ? 'white' : wear.sleeve || wear.dye], bare = wear.top === 'scrubs' && !wear.coat;
  return {
    ...FIXED, ...dye('lsdm', skin), ...dye('jhi', hair), ...dye('vtun', DYE[wear.dye]), ...dye('1234', sleeve), ...dye('567', bare ? skin : sleeve),
    ...dye('89', bare ? skin.slice(1) : wear.coat ? ['steel4', 'steel3'] : sleeve.slice(2)), ...dye('rpqgf', [...legs, legs[2]]), ...dye('okec', [shoe[1], shoe[2], shoe[2], shoe[3]]),
  };
}

/* ---------- heads ---------- */

const HEAD = { ...sheet('skull@7,3 bouffant@4,2 cap@6,2 beard@9,11 mask@8,13', `
...ssssssss... ....bbbaaaaaaaaa.... ....baaaaaaaa.... h........... X............
.ssssssssssss. ..bbaaaaWaaaaaaWaaa. ..bbaaWaaaaaaaa.. h........... .X..........X
ssssssssssssss .bbaaWaaaaaaWaaaaaaN .bbaaaaaaaWaaaaa. hh.......... .X..........X
ssssssssssssss bbaaaaaaaaaaaaaaaaaN bbaWaaaaaaaaaaaaN hhh........h ..X........X.
ssssssssssssss baaaaaaWaaaaaaaWaaaN baaaaaaWaaaaaWaaN hhhhhhhhhhhh ..bbbbbbbbb..
ssssssssssssss baaWaaaaaaaWaaaaaaNN baaWaaaaaaWaaaaNN .hhhhhhhhhi. ..aaaaaaaaa..
sddddddddddddd .aNaaaNaaaaNaaaaNaN. NNNNNNNNNNNNNNNNN .hhhhhhhii.. ..bbbbbbbbb..
slllssssssssss ..NNNNNNNNNNNNNNNN.. aaNaaaaaaaaaaaaNN ...iiiii.... ...aaaaaaa...
ssssssssssssss
ssssssssssssss
.sssssssssssss
.sssssssssssss
.ssssssssssssd
..ssssssssssd.
...dsssssssd..
.....ddddd....
`), ...sheet('glasses@10,10 ear@8,11 tufts@9,0 band@7,8', `
.RQQQ.RQQQ. .ss .....h.. RRRRRRRRRRRRRQ
QllllQllllQ sds h...hj.. QQQQQQQQQQQQQQ
Qllll.llllQ sds hh..hh.h
Qllll.llllQ .d.
.QQ.....QQ.
`) };
const HAIR = { ...sheet('long@5,2 braids@5,2 hijab@5,2 bob@6,2', `
......hhhhhhh...... .....hhhhhhhhh..... ....jjjjhhhhhh..... ....hhhhhhhhh....
....jjjhihhhhhh.... ...jhhihhjhihhhh... ..jjjjhhhhhhhhhh... ..hhjjjjhhhhhhh..
..jjjhhhihhhhhhhh.. ..jhhihhjhhihhhhh.. .jjjhhhhhhhhhhhhhh. .hjjjhhhhhhhhhhh.
.hjjhhhhihhhhhhhhh. .jhhihhhjhhhihhhhh. .jjhhhhhhhhhhhhhhh. hjjhhhhhhhhhhhhhh
.hjhhhhihhhhhhhhhh. .hhhihhjhhhhihhhhi. hjhhhhhhhhhhhhhhhhh hjhhhhhhhhhhhhhhh
.hhhhhhihhhhhhhhhi. .hhihhhihhhihhhihi. hjhhhhhiiiiiihhhhhh hhhhhhhhhhhhhhhhi
.hhhhhi.iihhhhhhhi. .hhihhi.iii.ihhihi. hhhhhiiiiiiiiiihhhi hhhhhhihhhhihhhhi
.hhhhi.....iihhhhi. jhihhi........ihihi hhhhii.........ihhi hhhhiiiihiiiihhhi
.hhhi.........iihi. hhihh...........hhi hhhii...........ihi hhhi...........hi
.hhi............hi. jiihi...........jii hhhi............ihi hhhi...........hi
.hhi............hi. hhijh...........hhi hhhi............ihi hhhi...........hi
.hhi............hi. jiihi...........jii hhhi............ihi hhhi...........hi
.hhhi...........hi. hhijh...........hhi hhhi............ihi hjhi...........hi
.jhhi...........hhi jiihi...........jii hhhhi..........ihhi hjhhi..........hi
jjhhi..........ihhi hhijh..........jhhi jhhhhi........ihhi. hhhhi.........ihi
jhhhhi........ihhhi jiihi..........hjii jjhhhhii....iihhhi. .hhhhi.......ihii
jhhhhi........ihhhi hhijh..........jhhi hhjjhhhhiiiihhhhii. .ihhi.........ii.
hhhhhi........ihhhi jiihi..........hjii hhhjjhhhhhhhhhiihi.
hhhhi..........ihhi hhijh..........jhhi .ihhhhjjhhhiiihhi..
ihhhi..........ihhi jiihi..........hGOi ...iiihhhhhhii.....
ihhhi...........hhi hhGO...........GO..
.hhhi...........hi. GO.................
.ihi............hi.
..i................
`), ...sheet('afro@4,2 kid@6,0 curly@5,2 bun@5,2 short@7,2 part@7,2 helmet@6,2', `
.....hhhhhhhhhh..... ........hh....... .....hhh..hhh...... ..hhh............. .....jjjj...... ....hhhhhhh..... .....YGGGGG......
...hhjjhhhjjhhhhh... ..h....hjh...h... ...hhjjhhhjjhhh.... hhjjhhihhhhhh..... ...jjjhhhhhhh.. ..ijjjjhhhhhhh.. ...YYGGYGGGGG....
.hhjhhhjhhhhhjjhhhi. .hhh.jjhhhhh.hh.. ..hjjhhhihjhhhihh.. hjjhhhihjjjhhhh... .jjjhhhhhhhhhhh .hijjjhhhhhhhhhh ..YYGGYYGGGGGG...
hjhhjjhhhhhhhhhhjhhi ..hhjjhhhhhhhhhh. .hhjhhhihhhhhihhhh. hhhhhihjjhhhhhhhh. jjhhhhhhhhhhhhh jhijhhhhhhhhhhhh .YYGGGYYGGGGGGO..
hhhjhhhhhhhhhhhhhhhi .hjjjhhhhhhhhhhhh .hhhhhiihjjhiihjhi. ihhhiijhhhhhhhhhhh jhhhhhhhhhhhhhh jhihhhhhhhhhhhhh .YGGGGYGGGGGGGO..
hjhhhhhihhhhihhhhhhi hhjhhhhihhhhhhhhh hhhhiihhjhhhihhhhhi .iiiijhhhhhhhhhhhh jhhhhhhhhhhhhhi jhihhhhhhhhhhhhi .YGGGGGGGGGGGGO..
hhhhhiihhiihhiihhhhi hjhhhhhhhhhhihhhh hjjhihjjhhhihjhhihi ..hhhhhhhhhhhhhhhi hhhhhiihhhiihhi hhi.iihhhhhhhhhi .GGGGGGGGGGGGOO..
hhhhii.ii.iii.iihhhi hjhhhihhhhhhhhhhi hjhhihjhhiiihhhiihi ..hhhhii....iiihhi hhhii......iihi hhi....iiihhhhii OOOOOOOOOOOOOOOOO
hjhhi.........iihhii hhhhhihhihhhihhhi hhhiiihi.iii.iiihhi ..hhhi.........ihi hhhi.........ii hhi.........ihi. ............DDDDD
hhhhi...........ihhi hhhii.ii.iii.ihhi ihhi............jhi ..hh.............i hh............i hh............i.
ihhhi...........ihhi .hhi..........hi. hjhi............hhi ..hi.............. hi............. hi..............
.hhhi............hi. .hh............i. hhhi............ii. ..hi.............. .i............. .i..............
.ihhhi..........ihi. .hi.............. ihii............... ...i..............
..iihi..........ii.. ..i.............. .ii................
....ii..............
`), ...sheet('turban@4,2', `
......jjjhhhhh......
...jjjhhhiihhhhhh...
.jjhhhhiihhhihhhhhi.
.jhhhihhhhhhiihhhhhi
jhhiihhhhhhhhhiihhhi
jhihhhhhiihhhhhhihhi
hhhhhhiihhiihhhhhihi
.hhhiihhhhhhiihhhhi.
..iiiiiiiiiiiiiiii..
`) };
const EYES = sheet('sad@12,11 open@12,11 up@12,10 tired@12,11 happy@11,11 shut@11,13', `
.#...#. W#...W# W#...W# dd...dd .#...#. ###..###
W#...W# ##...## ##...## W#...W# #.#.#.#
##...## ##...## WW...WW ##...##
`);
const MOUTH = sheet('hmm@12,15 smile@13,15 glad@13,15 frown@13,15 flat@14,16', `
.mm m...m mWWWm .mmm. mmm
m.. .mmm. .RRR. m...m
`);

const beardKey = (key, look) => look.style > 7 ? { ...key, ...dye('jhi', HAIRS.Black) } : key;
function headOf(key, look, style, hair, eyes, mouth) {
  const p = new Pix(W, H);
  put(p, HEAD.skull, key);
  if (look.beard) put(p, HEAD.beard, beardKey(key, look));
  put(p, MOUTH[mouth], look.beard ? { ...key, m: key.l } : key);
  put(p, hair, key);
  if (!['afro', 'bob', 'long', 'braids', 'hijab'].includes(style)) put(p, HEAD.ear, key);
  if (look.glasses) put(p, HEAD.glasses, key);
  return put(p, EYES[eyes], key);
}

/* ---------- the doctor ---------- */

const LEGS = sheet('pass@7,28 stride@5,28 stand@8,28 flap@5,28', `
..ppppppppqq ....fppppppppq.. .ppppppppqq. ..w
..rppppppqqq ....ffrpppppppq. .rpppppppqq. .ww
...rpppqffff ....fffrppppppq. .rpppqqpppq. www
...rpppqfff. ...ffff..rppppq. .rpppqqpppq. wwx
...rpppqff.. ...fff....rpppq. .rppq..rppq. xx.
.ecrpppqg... ..fff.....rpppq. .rppq..rppq.
eeerpppq.... eefg.......rppq. .rppq..rppq.
ee.oook..... eeec.......oook. .oook..oook.
...ooook.... ..ee.......ooook ooook..ooook
`);
const TOPS = sheet('hoodie@9,18 suit@11,18 scrubs@9,18 shirt@9,18 hood@6,16', `
.vt.sss.t. .WWsWW.. ....sss... ...tsssu.. .tt...........tu.
tvttsssttu tvWWWvtu vttussuttu tttttstutu vttt.........ttuu
ttuttttuuu ttvWvttu tttuusuttu tttuttutuu vtttt.......tttuu
tttuuuuttu tttvtttu ttttuuuttu tttttuttuu .ttttt.....ttttu.
tttWttWttu tttutttu tttttttttu tttttuttuu
tttWttWttu tttutttu tttttttttu tttttuttuu
ttttttWttu tttutttu tttttttttu tttttuttuu
ttuuuuuutu tttutttu tttttttttu tttttuttuu
tutttttttu tttutttu tttttttttu tttttuttuu
tutttttttu tttutttu tttttttttu tttttuttuu
tttttttttu tttutttu uuuuuuuuuu %%%%%OG%%%
uuuuuuuuuu tttutttu
`);
const COATS = sheet('grand@8,19 longOpen@8,19 shortShut@9,19 shortOpen@9,19', `
.wwG.....Owx .wwxwy..yww. wwxwt.twww wwxwy..yww
.wwG.....Owx .wwxwy..ywx. wwywtttywx wwxwy..ywx
wwwO.....Owx .wwwxwy.ywx. wwwywuywxx wwwxwy.ywx
wwwO.....Owx .wwwxy...yx. wwwwyywwxx wwwxy...yx
wwwO.....Owx .wwwy....yx. wyyywywwxx wwwy....yx
wwwG.....Owx .wwwy....yx. wwwwwywwxx wwwy....yx
wwwG.....Owx .wwwy....yx. wwwwwzwwxx wwwy....yx
yyyG.....Oyy .yyyy....yy. yyywwyyyyx yyyy....yy
wwwG.....Owx .wwwy....yx. wwwwwywwxx wwwy....yx
wwwG.....Owx .wwwy....yx. wwwwwzwwxx wwwy....yx
wwwG.....Owx wwwwy....ywx xxxxxyxxxx xxxy....yx
wwwG.....Owx wwwwy....ywx
wwwG.....Owx wwwwy....ywx
GGGG.....OOO xxxxy....yxx
`);
/* Arms: a.. is the one on the left of the picture, b.. the one on the right. */
const ARMS = { ...sheet('boops@18,3 bup@18,8 aup@2,8 ahang@6,19 bhang@18,19 bfore@18,19 afore@7,19 aback@3,19', `
.ls...... .....ls. .ls..... ..12 23.. 23.... .12... .....12
lsss..... ....lsss lsss.... .122 223. 223... 122... ....122
lssss8... ....lssd lssd.... .124 423. 4223.. 1224.. ....124
.ddd867.. ....lsd. .ssd.... .124 423. 4223.. 1224.. ...1224
....5667. ....899. .888.... .124 4223 .4223. .1224. ...124.
.....5667 ....567. .567.... 1224 .423 .4667. .5664. ..5664.
......567 ....567. .567.... 564. .467 ..4667 ..5664 ..567..
......567 ....567. .567.... 564. .467 ..4667 ..5664 .5667..
......567 ...1223. .1223... 564. .467 ...899 ...888 .888...
......567 ...1223. .1223... 888. .899 ...lsd ...lss lss....
......123 ..1223.. ..1223.. lsd. .lsd ...ss. ....sd .sd....
......123 .12223.. ..12223. .s.. ..s.
......123 22223... ...12222
.....1223 2223.... ....1222
.....123. 233..... .....332
....1223.
2212223..
222223...
42233....
`), ...sheet('bthink@14,17 across@7,19 ahip@4,19 fold@7,19 apocket@6,19 bpocket@17,19 bback@18,19 ahold@5,19 bpoint@18,19 grip@0,0', `
.lss... .12........ ....12 .12........23. ..12. .23.. 23. ...12 23....... lss
lssss.. 122........ ...122 122........223 .122. .223. 223 ..122 221558ls. ssd
lssd23. 124........ ..1224 124........423 .124. .423. 423 ..124 222668sss
.dd8922 124........ .1224. 124........423 1224. .4223 423 8.124 433779sd.
..56723 124........ 1224.. 1lss.......423 124.. ..423 43. 86124
..56723 122........ 124... 2ssslllllll223 1224. .4223 47. 56624
..56723 1225555.... 56.... lddsssssssssss 56664 46667 47. .777.
...5663 266666688ss 5664s. lsssdddddddddd .7yyy yyy7.
...5667 .777777ssss .778ss .sssssssssdd..
....77. ......dddd. ....d. ..ddddddddd...
`) };
const CARRY = { ...ARMS.ahang, rows: ARMS.ahang.rows.slice(0, 9) }; // hangs, but the hand is on the thing it carries
/* Small things on the chest, and big things to hold. */
const ON = { ...sheet('pack@2,18 medal@12,19 tie@14,20 straps@10,18 badge@13,19 scope3@11,19 scope@10,19 notes@10,24', `
....GG. Q...Q RQ O.......O G..G =....=. .=....= KK......
..GGGGG QQ.QQ RQ GO.....GO G..G =....=. .=....= KKGG....
.GYGGGG .Q.Q. RQ GO.....GO .GG. =....=. .=....= KSGG.BBG
GYGGGGG .QQQ. RQ GO.....GO NNNN =...=== ===...= yyyyzyyy
GGGGGGG .YYG. RQ GO.....GO WWWW S...=W= =W=...= wwwwzwww
GGOOOOO .YOG. RQ GO.....GO FWSS ....=== ===...S
GGGGGGG .GGG. Q. GO.....GO WWWW
GOGGGGG
GOGGGGG
GOOOOOO
.GGGGGG
..OOOOO
`), ...sheet('bow@12,20 pens@9,23 pager@16,26 plate@8,23', `
RQ..RQ .NL %%% YG
RQQQRQ .NL %T% GO
RQ..RQ yyy %%%
`) };
const ITEMS = sheet('cards@1,13 cup@1,13 board@1,15 book0@9,19 book1@2,20 folder@2,20', `
..BBBBBB ..WWW.. ..SES.. .PPPPPPP RRRRRRR. .WWWW..
.KKKKKKB .WWWWX. FFSSSFD PSSSSSSS QRRRRRRP GGWWWWW
WWWWWWKB XXXXXXS FWWWWWD LLLLLLLU QRWWWWRP GYGGGGG
WW%%WWKB .WWWWX. FWEEEWD LAAAAALU QR#W#WRP GGGGGGO
WWWW%WKB .FFFFD. FWWWWWD LLLLLLLU QRWWWWRP GGGGGGO
WWW%WWKB .FCCFD. FWEEWWD LLAAALLU QRRWWRRP GGGGGGO
WWWWWWKB .FFFFD. FWWWWWD LLLLLLLU QRRRRRRP GGGGGGO
WWW%WWK. .FFFFD. FWEEEWD LLLLLLLU QRRRRRRP GGGGGGO
WWWWWW.. .WWWX.. FWWWWWD LLLLLLLU .PPPPPPP .OOOOOO
WWWWWW.. .WWWX.. DDDDDDD
`);
const FX = sheet('star@22,17 drop@2,8 steam@3,9', `
..Y.. .W. .W
..W.. .b. W.
YWWWY Wba W.
..W.. bba .W
..Y.. .a.
`);

/* The outfits. a and b: the arms. grip: where the fingers lie on the item. low: rows shorter than fully grown. cut: the last row that rises with a breath. */
const RANKS = [
  { top: 'hoodie', dye: 'red', legs: 'navy', shoes: 'white', a: 'cross', b: 'hang', item: 'book0', on: ['straps'], pack: true, cut: 24, low: 2, mouth: 'glad' },
  { top: 'shirt', dye: 'blue', coat: 'shortShut', legs: 'khaki', shoes: 'brown', a: 'hang', b: 'hang', item: 'book1', grip: [5, 27], low: 1 },
  { top: 'hoodie', dye: 'gold', coat: 'shortOpen', legs: 'navy', shoes: 'white', a: 'hold', b: 'hang', item: 'cards', grip: [4, 22], low: 1 },
  { top: 'shirt', dye: 'leaf', coat: 'shortShut', legs: 'steel', shoes: 'brown', a: 'hang', b: 'hang', on: ['scope3', 'notes'], cut: 28, low: 1 },
  { top: 'shirt', dye: 'paper', coat: 'shortOpen', legs: 'dark', shoes: 'brown', a: 'hang', b: 'hang', item: 'folder', on: ['tie'], grip: [5, 27] },
  { top: 'scrubs', dye: 'teal', legs: 'teal', shoes: 'white', a: 'hold', b: 'hang', item: 'cup', on: ['pager'], grip: [4, 20], eyes: 'tired', mouth: 'flat', tufts: true, cut: 25, low: 2 },
  { top: 'scrubs', dye: 'teal', coat: 'longOpen', legs: 'teal', shoes: 'white', a: 'hang', b: 'hang', on: ['scope'] },
  { top: 'scrubs', dye: 'plum', coat: 'longOpen', legs: 'plum', shoes: 'white', a: 'hold', b: 'hang', item: 'board', on: ['badge'], grip: [5, 21] },
  { top: 'scrubs', dye: 'navy', legs: 'navy', shoes: 'white', a: 'fold', cap: true, cut: 29 },
  { top: 'shirt', dye: 'blue', coat: 'longOpen', legs: 'steel', shoes: 'brown', a: 'pocket', b: 'pocket', on: ['bow', 'pens'] },
  { top: 'suit', dye: 'dark', coat: 'grand', legs: 'dark', shoes: 'dark', a: 'hip', b: 'hang', on: ['medal'], pin: 'plate' },
];
const MOODS = { cheer: ['happy', 'glad'], think: ['up', 'hmm'], oops: ['sad', 'frown'] };

/* Layers from back to front: backpack; legs, clothes and arms; head; what is in front of the head. */
function doctor(p, o) {
  const look = lookOf(o), rank = rankOf(o), r = RANKS[rank], pose = o.pose || 'idle', t = o.t % 4, key = colours(look, r), style = Object.keys(STYLES)[look.style];
  const walk = pose === 'walk', cheer = pose === 'cheer', calm = !walk && !cheer, inner = t === 1 || t === 2;
  const up = calm && inner ? 1 : 0;                                          // breathing in lifts the upper body
  const dy = (r.low || 0) + (walk ? 1 - t % 2 : cheer && !t ? 1 : 0);        // a stride and a crouch lower it
  const body = new Pix(W, H), front = new Pix(W, H);

  let { a, b } = r;
  if (a === 'fold' && pose !== 'idle') { a = 'cross'; b = 'hang'; }
  if (walk) { b = ['fore', 'hang', 'back', 'hang'][t]; if (!r.item) a = ['back', 'hang', 'fore', 'hang'][t]; }
  if (cheer) a = b = 'up';
  if (pose === 'think' || pose === 'oops' || pose === 'point') b = pose;
  const over = cheer || b === pose; // this arm goes in front of the head and its hair

  const swap = { ...key, r: key.f, p: key.f, q: key.g, o: key.e, k: key.c, f: key.p, g: key.q, e: key.o, c: key.k }; // the other leg in front
  put(body, !walk ? LEGS.stand : t % 2 ? LEGS.pass : LEGS.stride, walk && t > 1 ? swap : key);
  if (walk && !(t % 2) && (r.coat === 'longOpen' || r.coat === 'grand')) put(body, LEGS.flap, key, 0, dy);
  if (r.pack) put(body, TOPS.hood, key, 0, dy);
  put(body, TOPS[r.top], key, 0, dy);
  if (r.coat) put(body, COATS[r.coat], key, 0, dy);
  for (const e of r.on || []) put(body, ON[e], key, 0, dy);
  if (a === 'cross' && r.item) put(body, ITEMS[r.item], key, 0, dy);
  if (!cheer) put(body, a === 'fold' ? ARMS.fold : a === 'hang' && r.item ? CARRY : ARMS['a' + a], key, 0, dy);
  if (b && !over) put(body, ARMS['b' + b], key, 0, dy);
  if (r.pin) put(body, ON[r.pin], key, 0, dy);
  body.outline();
  if (up) body.d.copyWithin(0, W * 4, ((r.cut || 27) + dy + 1) * W * 4);

  if (cheer) put(front, ARMS.aup, key, 0, dy);
  if (over) put(front, ARMS['b' + b], key, 0, dy).outline();
  if (r.item && a !== 'cross') {
    const thing = new Pix(W, H), item = ITEMS[r.item], still = a === 'hang' ? up : 0;
    if (cheer) put(put(thing, item, key, 1 - item.x, 12 - item.y - item.rows.length + dy).outline(), ARMS.grip, key, 3, 9 + dy);
    else put(put(thing, item, key, 0, dy + still).outline(), ARMS.grip, key, r.grip[0], r.grip[1] + dy + still);
    front.blit(thing);
  }

  let [eyes, mouth] = MOODS[pose] || [r.eyes || 'open', r.mouth || 'smile'];
  if (pose === 'idle' && t === 3) eyes = 'shut';
  const hair = HAIR[style], cap = r.cap && look.style < 8, head = headOf(key, look, style, cap ? below(hair, 10) : hair, eyes, mouth);
  if (r.tufts && look.style < 8) put(head, HEAD.tufts, key, 0, hair.y + hair.rows.findIndex(row => /\w/.test(row[15 - hair.x] || '')) - 2);
  if (r.cap) put(head, HEAD.mask, key);
  if (cap) put(head, style === 'afro' || style === 'curly' ? HEAD.bouffant : HEAD.cap, key);

  const y = cheer && inner ? -1 : 0, top = dy + y - up; // the jump, and how low the head is
  if (r.pack) p.blit(put(new Pix(W, H), ON.pack, key, 0, dy).outline(), 0, y - up);
  if (cheer) p.rect(6, 10 + top, 16, 9, 'ink'); // the slits between the head and a raised arm are dark
  if (pose === 'oops') p.rect(19, 8 + top, 4, 11, 'ink');
  p.blit(body, 0, y).blit(head.outline(), 0, top);
  if (over || r.item) p.blit(front, 0, y - up);
  if (o.flat) return;
  if (pose === 'oops') p.blit(put(new Pix(W, H), FX.drop, key, 0, dy + Math.min(t, 2)).outline());
  if (r.item === 'cup' && calm) put(p, FX.steam, key, t % 2, dy - (t >> 1));
  if (rank === 1 && pose === 'idle' && up) put(p, FX.star, key, 0, dy);
}

/* The player: rank 0 to 10, look, pose ('idle', 'cheer', 'think', 'oops', 'point', 'walk'), flat for a silhouette. */
Art.add('doctor', { w: W, h: H, frames: 4, paint(p, o) {
  doctor(p, o);
  if (!o.flat) return;
  const on = (x, y) => x >= 0 && x < W && p.get(x, y);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (on(x, y) || (on(x - 1, y) && on(x + 1, y))) p.px(x, y, 'ink3');
} });

/* ---------- the portrait ---------- */

const MINI = { ...sheet('long@1,1 braids@1,1 hijab@1,1 afro@1,1 bob@2,1 skull@3,2 curly@1,1 bun@1,1 short@2,1 part@2,1', `
....hhhhhh..... ....hhhhhhh.... ....jjhhhh.... ...hhhhhhhh.... ...hhhhhhh... .sssssss.. ...hhh..hhh.... .hhh.......... ....jjhh.... ...hhhhhhh...
..jjjhihhhhh... ..hjihhjhihhh.. ..jjhhhhhhhh.. .hhjjhhjhhhhh.. .hjjjhhhhhhh. sssssssss. .hhjjhhhjjhhh.. hjjhhihhhhh... ..jjhhhhhhh. .hijjhhhhhhh.
.hjjhhihhhhhh.. .hjihhjhhihhhh. .hjhhhhhhhhhh. hjjhhhhhhjhhhh. hjjhhhhhhhhhh ssssssssss hjjhhihjhhhhhh. hjhhhijjhhhhh. jjhhhhhhhhhh hhijhhhhhhhhh
.hjhhhhihhhhhh. .hihhjhhhihhhi. .jhhhhhhhhhhhh hjhhhjhhhhhhhh. hjhhhhhhhhhhh dddddddddd hjhhihhhhiijhi. ihhhijhhhhhhhh jhhhhhhhhhhh hhihhhhhhhhhh
.hhhhi.iihhhhi. .hihii.ii.iihi. .hhhiiiiiiihhh hhhhhhhhhhhhhi. hhhiihhhiihhi ssssssssss hhhiihjhihhhhi. .iihhhhhhhhhhi hhhiihhhiihh hhi.iiihhhhhi
.hhhi.....ihhi. hhih........hi. .hhi........hh hjhii..ii..ihhi hhi........hi dsssssssss ihhi.ii..ii.hhi .hhi.......ihi hhi.......ii hi.......iihi
.hhi........hi. jiji........jhi .hhi........hh hhhi........hhi hhi........hi dsssssssss hjhi........jhi .hi.........i. hi.......... hi........ii.
.hhi........hi. hhih........hii .hhi........hh hhhi........hhi hhi........hi sssssssssd hhhi........ii. .hi........... i........... i............
.hhi........hi. jiji........jhi .hhi........hh ihhi........hi. hhi........hi .sssssssd. ihhi........... ..i...........
.hhhi......ihi. hhih........hii .jhhi......ihi .iihi......ii.. hhhi......ihi ..ddddd... .ii............
jhhhi......ihhi jiji........jhi .jjhhiiiiiihhi ...i........... ihhi......iii
hhhhi......ihhi hhih........hii hhjjhhhhhhhhii
hhhi........hhi jiji........jhi hhhhjjhhhiihhh
ihhi........hhi GOGO........GOO ..iihhhhhhii..
ihhi........hhi
`), ...sheet('turban@1,1 cap@2,1 mask@2,9 beard@3,8 glasses@4,5 eyes@6,6 mouth@7,9', `
....jjhhh...... ...baaaaaa... X..........X h......... .RQQ.RQQ. W#..W# m..m
..jjhhhihhhh... .bbaaWaaaaaa. .X........X. hhhhhhhhhh QlW#QlW#Q ##..## .mm.
.jhhhiihhiihhh. bbaWaaaaWaaaN ..bbbbbbbb.. .hhWWWWhi. Ql##.l##Q
jhhiihhhhhiihhi baaaaaWaaaaaN ..aaaaaaaa.. ..iiiii... .QQ...QQ.
hhihhhiihhhhihi NNNNNNNNNNNNN ...bbbbbb...
.iiiiiiiiiiiii.
.d.............
`) };
/* Shoulders by rank. */
const BUST = { ...sheet('b0@1,12 b1@1,12 b2@1,12 b3@1,12 b4@1,12 b5@1,12 b6@1,12 b7@1,12 b8@1,12', `
..tttu..uttt.. ..wwwttttww... ..wwyttttyw... ..w=yttttyw=.. ..wwyttttyw... ..tttussutt... ..w=ytsstyw=.. ..wwyGssGyw... ..tttussutt...
OvttttuuttttuO wwwwwwttuwwwx. wwwwyttuuywwx. www=yttuuyw=x. wwwwytRQtywwx. vtttttusutttu. www=yuttuyw=x. wwwwyGutGywwx. vtttttusutttu.
GOttWttWttttGO wwwwwwwywwwwxx wwwwwyWtWywwxx www=wyttuyw=xx wwwwwyRQtywwxx vttttttuttttuu www=wyttuyw=xx wwwwwyGGtywwxx vttttttuttttuu
GOttWttWttttGO wwwwwwwywwwwxx wwwwwyWtWywwxx ww===wytuyxSxx wwwwwyRQtywwxx vtntttttttnttu ww===wttuyxSxx wwwwwyNNNywwxx vtntttttttnttu
`), ...sheet('b9@1,12 b10@1,12', `
..wwyttttyw... ..wwGQWWQOw...
wwwwRQttRQwwx. wwwwGvQQtOwwx.
wwwwRQQQRQwwxx wYGGwGYGuOwwxx
wwwwwyttuywwxx wGGGwGGGuOwwxx
`) };

/* The doctor's head and shoulders for lists and buttons: the same rank and look. */
Art.add('face', { w: 16, h: 16, paint(p, o) {
  const look = lookOf(o), rank = rankOf(o), r = RANKS[rank], key = colours(look, r), cap = r.cap && look.style < 8, hair = MINI[Object.keys(STYLES)[look.style]], head = new Pix(16, 16);
  put(head, MINI.skull, key);
  put(head, look.beard ? MINI.beard : MINI.mouth, beardKey(key, look));
  put(head, cap ? below(hair, 6) : hair, key);
  put(head, MINI.eyes, key);
  if (look.glasses) put(head, MINI.glasses, key);
  if (r.cap) put(head, MINI.mask, key);
  if (cap) put(head, MINI.cap, key);
  put(p, BUST['b' + rank], key).outline().blit(head.outline());
} });

/* ---------- the patients ---------- */

const PEOPLE = sheet('p1@5,17 p2@5,18 p3@3,18 p4@1,18 p5@4,20 wheel@1,22 p0@1,24', `
..vttttttttt..... ..12tCsssCtt23.... ..12AWNsssNWAA23... ......vt.sss.tu...... ....12tssstt23..... RQQ........ FF...FF..tsssst.....
.12tttttttttt.... .122ttCCCuttu223.. .122AAWNNNWAAL223.. %%%%lstttssstttuss... ..122tttsttuu23.... ..Q........ FDFFFDF12tttsstt23..
122ttttttttttu... .124ttCCuttuu423.. .124AAAWNWAAALL423. S..lsdttttstttuudsd.. ..122tttttuuu423... ..QZlss.... .FFFFF124ttttttu223.
124tttttttttt23.. 1224ttCGuttuu.423. .124AAAAWNAAALL423. S..lsdttRRRRttuudsd.. .1224ttttttuu423... .ZZSssdSZZ. .F#F#F124WttttWu.223
124nnnnnnnnnn223. 124.ttCCuttuu.4223 1224XXXXXWXXXXX4223 S..lsdttttRRttuu.dsd. .122.ttttttuu4223.. .ZS%%S%%SZ. .FCCCF124ttttttu..23
1224vvttttttt423. 124.ttCGuttuu..423 122AAAAAAAWWWlsd423 S.lsd.tttRRtttuu..sd. .12..ttttttuu.423.. ZS%S%S%S%SZ .FC#CF124ttWtttu..ls
1224vvtttttt4223. 564.ttCCuttuu..899 122WWWWWWWWWWssd423 S.lsd.tttRRtttuu..lsd .....ttttttuu.899.. ZS%%SSS%%SZ ..RQR1224tttttWu..sd
.1224vttttt4223tu 564.ttCGuttuu.FFls XWWWWWWWWWWWWWXL467 S.RRR.ttttttttuu..RRR .....rrrrppppplsppp ZSSSSWSSSSZ FFFFFlsuttttttuu....
.1224ttttss223ttu 888.uuuuuuuuu.D.sd .XXWWWWWWWWWXXLL467 %lss%.rppppppppq..lsd QQQQrppppppppppsdpp ZS%%SSS%%SZ FFCCFssduuuuuuuu....
..1224ttsssd3tttu lsdrpppppppqq....D ...XXXXXXXXXXXXX899 Sssd..rppppppppq...s. QQQQQppppppppppppqq ZS%S%S%S%SZ .FCCF.....ls.ls.....
..12222dtttttttuu .s.rpppppppqq....D ....rppppppppqq.lsd S..E..rpppqqpppq..... .......QQQQQrppqqq. .ZS%%S%%SZ. .FF.FF...KWWWKWWW...
...3322lssttttttu ...rppqqpppqq....D ....rppppppppqq..s. .SE...rppqq.rppq..... ...........Qrppq... .ZZSSSSSZZ.
..tuu33ddstttttuu ...rppq..rppq....D ....rpppqqpppqq.... .SE...lssd..lssd..... ...........Qrppq... ...ZZZZZ...
..tttuuuuttuuuuu. ...rppq..rppq....D ....rppq..rppq..... .SE...lssd..WWWX..... ..........%%%oook..
..ttttttuuuuuuu.. ...rppq..rppq....D ....rppq..rppq..... .SE...WWWX..WWWX..... ..........%%%ooook.
..tttttttttttu... ...oook..oook....D ....oook..oook..... .SE...oook..WWWXss...
.uuuuuuuuuuuuu... ..ooook..ooook...D ...ooook..ooook.... .%%..ooook..WWWWXs...
..ooook.ooook....
`);
/* head: where the doctor's kind of head sits on them. cut: they sink by one row down to here when they breathe out. */
const CAST = [
  { look: { skin: 4, hair: 0 }, hair: 'kid', dye: 'blue', legs: 'blue', shoes: 'red', head: [-1, 6], cut: 29, mouth: 'glad' },
  { look: { skin: 2, hair: 5, style: 8 }, hair: 'hijab', dye: 'pink', sleeve: 'paper', legs: 'dark', shoes: 'brown', head: [-2, -1], cut: 23 },
  { look: { skin: 1, hair: 4, glasses: true }, hair: 'part', dye: 'plum', legs: 'steel', shoes: 'red', head: [-1, 0], cut: 23, tint: { R: 'plum3', Q: 'plum2' } },
  { look: { skin: 3, hair: 0, beard: true }, hair: 'helmet', dye: 'blue', legs: 'navy', shoes: 'brown', head: [-2, -1], cut: 26 },
  { look: { skin: 5, hair: 0 }, hair: 'afro', band: true, dye: 'white', legs: 'red', shoes: 'red', head: [-2, -1], cut: 29, mouth: 'glad' },
  { look: { skin: 0, hair: 2 }, hair: 'curly', dye: 'gold', legs: 'navy', shoes: 'brown', head: [-1, 2], cut: 22, wheel: true },
];
/* A child with a teddy bear, somebody who is pregnant, an old person with a cane, a worker with an arm in a sling, an athlete on a crutch, somebody in a wheelchair. */
CAST.forEach((who, n) => Art.add('patient-' + n, { w: 24, h: 36, frames: 2, paint(p, o) {
  const key = { ...colours(who.look, who), ...who.tint }, sink = o.t % 2, head = headOf(key, who.look, who.hair, HAIR[who.hair], 'open', who.mouth || 'smile');
  put(p, PEOPLE['p' + n], key).outline();
  if (sink) p.d.copyWithin(24 * 4, 0, who.cut * 24 * 4);
  if (who.wheel) p.blit(put(new Pix(24, 36), PEOPLE.wheel, key).outline());
  if (who.band) put(head, HEAD.band, key);
  p.blit(head.outline(), who.head[0], who.head[1] + sink);
} }));
/* The patient who suits an age in years and a sex ('f' or 'm'). Nobody is pregnant by chance. */
Art.PATIENTS = ({ age, sex }) => {
  const adults = sex === 'm' ? [3, 4, 5] : [4, 5];
  return age < 13 ? 0 : age > 59 ? 2 : adults[age % adults.length];
};
})(typeof module === 'object' ? globalThis.Art : Art);
