/* Medicale: the paint box. Every picture is painted pixel by pixel in code and shown enlarged.
   Runs in the page and in Node, where tools/art.mjs turns a picture into a PNG to look at. */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.Art = make();
})(typeof self !== 'undefined' ? self : this, function () {
'use strict';

/* One palette for everything. 1 is the darkest step of a ramp. */
const PAL = {
  ink: '#1d1b3a', ink2: '#35315e', ink3: '#5a5690',
  white: '#ffffff', paper: '#f4f1e6', cream: '#ffe9c9',
  teal1: '#0a4a54', teal2: '#0f7d80', teal3: '#25b0a4', teal4: '#7fe0c8', teal5: '#cdf5e6',
  blue1: '#16306e', blue2: '#2a5fc4', blue3: '#58a6f2', blue4: '#b0deff',
  red1: '#7a1233', red2: '#c81e46', red3: '#f2545f', red4: '#ff9c94',
  pink1: '#a83a78', pink2: '#ee83b0', pink3: '#ffc9d9',
  gold1: '#8a4b12', gold2: '#d98a1f', gold3: '#ffc23d', gold4: '#ffe79a',
  plum1: '#43206b', plum2: '#7b3fb0', plum3: '#b985e6', plum4: '#e5cdfa',
  leaf1: '#1f5b33', leaf2: '#3f9a4a', leaf3: '#93d36a',
  steel1: '#3b4560', steel2: '#6d7a96', steel3: '#a7b4c9', steel4: '#d7deea',
  wood1: '#4e2a24', wood2: '#8a4f38', wood3: '#c98555', wood4: '#efc08d',
};
const seen = new Map();
function rgb(c) {
  if (Array.isArray(c)) return c;
  let v = seen.get(c);
  if (!v) {
    const x = (PAL[c] || c).replace('#', '');
    if (!/^([0-9a-f]{6}|[0-9a-f]{8})$/i.test(x)) throw new Error('no such colour: ' + c);
    v = [0, 2, 4].map(i => parseInt(x.slice(i, i + 2), 16)); v.push(x.length === 8 ? parseInt(x.slice(6), 16) : 255);
    seen.set(c, v);
  }
  return v;
}

/* Capitals, digits and a few marks, three wide and five high, for signs inside pictures. */
const FONT = {};
('A757D5 B65656 C64446 D65556 E74647 F74644 G74557 H55755 I72227 J11157 K55655 L44447 M57755 N57775 O75557 P75744 Q75573 R75655 S74717 T72222 U55557 V55552 W55775 X55255 Y55722 Z71247 ' +
 '075557 126227 271747 371317 455711 574717 674757 771111 875757 975717 +02720 -00700 .00002 !22202 ?71302 /11244 :02020 %51245').split(' ').forEach(s => { if (s) FONT[s[0]] = [...s.slice(1)].map(x => parseInt(x, 16)); });

class Pix {
  constructor(w, h) { this.w = w; this.h = h; this.d = new Uint8ClampedArray(w * h * 4); this.x0 = 0; this.y0 = 0; }
  /* Draw relative to a corner: p.at(10, 5, () => { ... }) */
  at(x, y, f) { this.x0 += x; this.y0 += y; f(this); this.x0 -= x; this.y0 -= y; return this; }
  px(x, y, c) {
    x = Math.round(x) + this.x0; y = Math.round(y) + this.y0;
    if (x < 0 || y < 0 || x >= this.w || y >= this.h || !c) return this;
    const [r, g, b, a] = rgb(c), i = (y * this.w + x) * 4, d = this.d;
    if (a === 255 || !d[i + 3]) { d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = a; } else { const k = a / 255; d[i] += (r - d[i]) * k; d[i + 1] += (g - d[i + 1]) * k; d[i + 2] += (b - d[i + 2]) * k; }
    return this;
  }
  get(x, y) { const i = ((y + this.y0) * this.w + x + this.x0) * 4; return this.d[i + 3] ? [...this.d.slice(i, i + 4)] : null; }
  rect(x, y, w, h, c) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.px(x + i, y + j, c); return this; }
  frame(x, y, w, h, c) { return this.rect(x, y, w, 1, c).rect(x, y + h - 1, w, 1, c).rect(x, y, 1, h, c).rect(x + w - 1, y, 1, h, c); }
  /* A solid thing lit from the top left: fill, light top and left edge, dark bottom and right edge, optional outline. Corners cut by r. */
  box(x, y, w, h, fill, light, dark, edge, r = 0) {
    this.rect(x, y, w, h, fill);
    if (light) this.rect(x, y, w, 1, light).rect(x, y, 1, h, light);
    if (dark) this.rect(x, y + h - 1, w, 1, dark).rect(x + w - 1, y, 1, h, dark);
    if (edge) { this.rect(x + r, y - 1, w - 2 * r, 1, edge).rect(x + r, y + h, w - 2 * r, 1, edge).rect(x - 1, y + r, 1, h - 2 * r, edge).rect(x + w, y + r, 1, h - 2 * r, edge); }
    return this;
  }
  line(x0, y0, x1, y1, c) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    for (let e = dx + dy; ;) { this.px(x0, y0, c); if (x0 === x1 && y0 === y1) return this; const f = 2 * e; if (f >= dy) { e += dy; x0 += sx; } if (f <= dx) { e += dx; y0 += sy; } }
  }
  path(points, c) { for (let i = 1; i < points.length; i++) this.line(...points[i - 1], ...points[i], c); return this; }
  ellipse(cx, cy, rx, ry, c) {
    for (let y = -ry; y <= ry; y++) { const w = Math.round(rx * Math.sqrt(Math.max(0, 1 - (y * y) / ((ry + 0.35) * (ry + 0.35))))); this.rect(Math.round(cx - w), Math.round(cy + y), 2 * w + 1, 1, c); }
    return this;
  }
  disc(cx, cy, r, c) { return this.ellipse(cx, cy, r, r, c); }
  ring(cx, cy, r, c) { let x = r, y = 0, e = 1 - r; while (x >= y) { for (const [a, b] of [[x, y], [y, x], [-x, y], [-y, x], [x, -y], [y, -x], [-x, -y], [-y, -x]]) this.px(cx + a, cy + b, c); y++; if (e < 0) e += 2 * y + 1; else { x--; e += 2 * (y - x) + 1; } } return this; }
  poly(pts, c) {
    const ys = pts.map(p => p[1]);
    for (let y = Math.floor(Math.min(...ys)); y <= Math.ceil(Math.max(...ys)); y++) {
      const xs = [];
      for (let i = 0; i < pts.length; i++) { const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length], Y = y + 0.01; if ((ay <= Y) !== (by <= Y)) xs.push(ax + (Y - ay) / (by - ay) * (bx - ax)); }
      xs.sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i += 2) for (let x = Math.round(xs[i]); x <= Math.round(xs[i + 1]); x++) this.px(x, y, c);
    }
    return this;
  }
  /* Every second pixel of an area, for soft shade. step 4 gives a quarter of the pixels. */
  dither(x, y, w, h, c, step = 2) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (step === 4 ? !((x + i) % 2) && !((y + j) % 2) : !((x + i + y + j) % 2)) this.px(x + i, y + j, c);
    return this;
  }
  /* Bands of colour from top to bottom with dithered seams: skies and big walls. */
  sky(x, y, w, h, colours) {
    const n = colours.length, b = h / n;
    colours.forEach((c, i) => { const top = Math.round(y + i * b), end = Math.round(y + (i + 1) * b); this.rect(x, top, w, end - top, c); if (i) this.dither(x, top, w, 2, colours[i - 1]).dither(x, top + 2, w, 1, colours[i - 1], 4); });
    return this;
  }
  /* A picture written as rows of letters. key says which colour each letter is; a space or dot is empty. */
  map(rows, x, y, key, flip) {
    if (typeof rows === 'string') rows = rows.replace(/^\n|\n\s*$/g, '').split('\n');
    const w = Math.max(...rows.map(r => r.length));
    rows.forEach((r, j) => { for (let i = 0; i < r.length; i++) { const k = r[i]; if (k === ' ' || k === '.') continue; if (!(k in key)) throw new Error(`no colour for "${k}"`); this.px(x + (flip ? w - 1 - i : i), y + j, key[k]); } });
    return this;
  }
  /* Paste another picture. */
  blit(o, x = 0, y = 0, flip) {
    for (let j = 0; j < o.h; j++) for (let i = 0; i < o.w; i++) { const k = (j * o.w + (flip ? o.w - 1 - i : i)) * 4; if (o.d[k + 3]) this.px(x + i, y + j, [o.d[k], o.d[k + 1], o.d[k + 2], o.d[k + 3]]); }
    return this;
  }
  /* One pixel of colour around everything painted so far, so that a figure stands out from any background. */
  outline(c = 'ink') {
    const had = this.d.slice(), on = (x, y) => x >= 0 && y >= 0 && x < this.w && y < this.h && had[(y * this.w + x) * 4 + 3];
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) if (!on(x, y) && (on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1))) this.px(x - this.x0, y - this.y0, c);
    return this;
  }
  /* Small capitals for signs, three by five. */
  write(text, x, y, c) {
    for (const ch of String(text).toUpperCase()) { const g = FONT[ch]; if (g) g.forEach((row, j) => { for (let i = 0; i < 3; i++) if (row & (4 >> i)) this.px(x + i, y + j, c); }); x += ch === ' ' ? 2 : 4; }
    return this;
  }
  /* Multiply everything by a colour: night over a day picture. */
  tint(c, x = 0, y = 0, w = this.w, h = this.h) {
    const [r, g, b] = rgb(c);
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) { const k = (j * this.w + i) * 4; this.d[k] *= r / 255; this.d[k + 1] *= g / 255; this.d[k + 2] *= b / 255; }
    return this;
  }
}

/* name -> {w, h, frames, paint(p, opt)}. opt: {t: frame, night, rank: 0-10, look, pose, ...} */
const pictures = {};
const add = (name, picture) => { pictures[name] = { frames: 1, ...picture }; };
function paint(name, opt = {}) {
  const it = pictures[name];
  if (!it) throw new Error('no picture called ' + name);
  const p = new Pix(it.w, it.h);
  it.paint(p, { t: 0, night: false, ...opt });
  return p;
}

/* ---------- in the page ---------- */

function show(canvas, name, opt) {
  const p = paint(name, opt);
  if (canvas.width !== p.w || canvas.height !== p.h) { canvas.width = p.w; canvas.height = p.h; }
  canvas.getContext('2d').putImageData(new ImageData(p.d, p.w, p.h), 0, 0);
}
/* A <canvas> that keeps itself painted. Its size on screen is a whole number of screen pixels per painted pixel: --px in the style sheet. */
const alive = new Set();
let dark = false, clock = 0;
function canvas(name, opt = {}, cls = '') {
  const c = document.createElement('canvas'), it = pictures[name] || (name = 'none', pictures.none);
  c.className = 'pix ' + cls;
  c.setAttribute('aria-hidden', 'true');
  c.style.setProperty('--w', it.w); c.style.setProperty('--h', it.h);
  c.picture = { name, opt, last: '' };
  alive.add(c);
  draw(c);
  return c;
}
function draw(c, more) {
  const it = c.picture;
  if (more) it.opt = { ...it.opt, ...more };
  const t = pictures[it.name].frames > 1 ? clock % pictures[it.name].frames : 0, key = t + (dark ? 'n' : 'd') + JSON.stringify(it.opt);
  if (key === it.last) return;
  it.last = key;
  show(c, it.name, { night: dark, ...it.opt, t });
}
/* Four frames a second for whatever is on the page; nothing moves for people who asked for less motion. */
function run() {
  const calm = matchMedia('(prefers-reduced-motion: reduce)'), night = matchMedia('(prefers-color-scheme: dark)');
  const look = () => { const t = document.documentElement.dataset.theme; dark = t ? t === 'dark' : night.matches; };
  const tick = () => { if (document.hidden) return; look(); if (!calm.matches) clock++; for (const c of alive) if (c.isConnected) draw(c); else if (clock % 40 === 0) alive.delete(c); };
  look(); setInterval(tick, 250); night.addEventListener('change', tick);
  new MutationObserver(tick).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
}

/* A picture that failed to load leaves a gap, not a broken page. */
add('none', { w: 16, h: 16, paint() {} });

return { PAL, Pix, add, paint, canvas, draw, show, run, pictures, isDark: () => dark };
});
