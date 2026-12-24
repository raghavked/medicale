/* Paint pictures to PNG files, to look at them.
     node tools/art.mjs OUT.png NAME [NAME...] [--scale 6] [--t 2] [--night] [--opt '{"rank":3}'] [--cols 4] [--frames]
   Several names (or --frames, or an array in --opt) give one contact sheet. A name may end in * for all that start with it. */
import { createRequire } from 'node:module';
import { readdirSync, writeFileSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';
import { fileURLToPath } from 'node:url';
const dir = fileURLToPath(new URL('../site/js/', import.meta.url)), require = createRequire(import.meta.url);
const Art = globalThis.Art = require(dir + 'art.js');
for (const f of readdirSync(dir).filter(f => /^art-.*\.js$/.test(f)).sort()) require(dir + f);

const a = process.argv.slice(2), flag = (n, d) => { const i = a.indexOf('--' + n); if (i < 0) return d; const v = a.splice(i, typeof d === 'boolean' ? 1 : 2); return typeof d === 'boolean' ? true : v[1]; };
const scale = +flag('scale', '6'), t = +flag('t', '0'), night = flag('night', false), cols = +flag('cols', '4'), frames = flag('frames', false), opt = JSON.parse(flag('opt', '{}'));
const [out, ...asked] = a;
if (!out || !asked.length) { console.log('pictures:', Object.entries(Art.pictures).map(([n, p]) => `${n} (${p.w}x${p.h}, ${p.frames} frames)`).join(', ') || 'none yet'); process.exit(out ? 1 : 0); }
const names = asked.flatMap(n => n.endsWith('*') ? Object.keys(Art.pictures).filter(x => x.startsWith(n.slice(0, -1))) : [n]);
const shots = names.flatMap(n => [].concat(opt).flatMap(o => (frames ? [...Array(Art.pictures[n].frames).keys()] : [t]).map(f => Art.paint(n, { night, ...o, t: f }))));
const gap = shots.length > 1 ? 3 : 0, C = Math.min(cols, shots.length), R = Math.ceil(shots.length / C), W = Math.max(...shots.map(s => s.w)), H = Math.max(...shots.map(s => s.h));
const sheet = new Art.Pix(C * (W + gap) - gap, R * (H + gap) - gap);
shots.forEach((s, i) => { const x = (i % C) * (W + gap), y = Math.floor(i / C) * (H + gap); sheet.rect(x, y, W, H, night ? '#2a2850' : '#c9d6e4').blit(s, x, y + H - s.h); });
const w = sheet.w * scale, h = sheet.h * scale, raw = Buffer.alloc((w * 4 + 1) * h);
for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const s = (Math.floor(y / scale) * sheet.w + Math.floor(x / scale)) * 4, d = y * (w * 4 + 1) + 1 + x * 4; for (let k = 0; k < 4; k++) raw[d + k] = sheet.d[s + k]; }
const chunk = (type, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length); b.write(type, 4); data.copy(b, 8); b.writeUInt32BE(crc32(b.subarray(4, 8 + data.length)), 8 + data.length); return b; };
const head = Buffer.alloc(13); head.writeUInt32BE(w); head.writeUInt32BE(h, 4); head.set([8, 6, 0, 0, 0], 8);
writeFileSync(out, Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
console.log(`${out}: ${shots.length} pictures, ${w}x${h}`);
