/* Medicale: small page helpers used by every view. */
const UI = (() => {
'use strict';

const nodes = kids => kids.flat(Infinity).filter(k => k !== null && k !== undefined && k !== false && k !== true && k !== '')
  .map(k => k instanceof Node ? k : document.createTextNode(String(k)));

/* h('button.big#go', {onclick: f, disabled: true}, 'Text', child, [more]) */
function h(tag, props, ...kids) {
  if (props === null || typeof props !== 'object' || props instanceof Node || Array.isArray(props)) { kids.unshift(props); props = {}; }
  const [, name, rest] = /^([a-z0-9-]+)(.*)$/.exec(tag);
  const el = document.createElement(name);
  for (const [, k, v] of rest.matchAll(/([.#])([^.#]+)/g)) k === '#' ? el.id = v : el.classList.add(v);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className += (el.className ? ' ' : '') + v;
    else if (k === 'style' && typeof v === 'object') for (const [p, x] of Object.entries(v)) el.style.setProperty(p, x);
    else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'open') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...nodes(kids));
  return el;
}
const mount = (el, ...kids) => { el.replaceChildren(...nodes(kids)); return el; };

/* A painted picture. scale: screen pixels per painted pixel; left out, the style sheet decides. */
const pic = (name, opt = {}, cls = '', scale) => { const c = Art.canvas(name, opt, cls); if (scale) c.style.setProperty('--px', scale + 'px'); return c; };
const icon = (name, cls = '') => pic('i-' + name, {}, 'icon ' + cls);

/* Confetti plays once and is gone. */
function confetti() {
  const c = h('canvas.pix.confetti', { 'aria-hidden': 'true', style: { '--w': 96, '--h': 64 } });
  let t = 0;
  const step = () => { if (t === 12) return c.remove(); Art.show(c, 'confetti', { t: t++ }); setTimeout(step, 110); };
  step();
  return c;
}

/* Announce to screen readers without moving focus. */
let sayer;
function say(text) {
  sayer = sayer || document.getElementById('say');
  sayer.textContent = '';
  setTimeout(() => { sayer.textContent = text; }, 40);
}

const plural = (n, one, many = one + 's') => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
const pct = x => Math.round(x * 100) + '%';
const longDate = key => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }); };
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const glide = () => calm() ? 'auto' : 'smooth';
/* On a phone the puzzle sits below its room: bring it to the top of the window. */
const toStage = el => scrollTo({ top: innerWidth < 900 ? Math.max(0, el.getBoundingClientRect().top + scrollY - 10) : 0, behavior: glide() });
/* The least scrolling that shows all of it. */
const intoView = el => el && el.scrollIntoView({ block: 'nearest', behavior: glide() });
/* After a guess: the least scrolling that shows what is new, from first to last, above the answer box. On a phone that box lies over the page. */
function showNew(first, last = first) {
  const under = last.getBoundingClientRect().bottom + 10 + document.querySelector('.dock').offsetHeight - innerHeight;
  const by = Math.max(under, Math.min(0, first.getBoundingClientRect().top - 16));
  if (by) scrollBy({ top: by, behavior: glide() });
}

/* ---------- where a fact comes from ---------- */

const PLACE = { W: 'Wikipedia', O: 'OpenStax', M: 'MeSH, National Library of Medicine', N: 'NCI Thesaurus', D: 'Disease Ontology', H: 'Human Phenotype Ontology' };
function sources(codes) {
  if (!codes || !codes.length) return null;
  const list = h('ul');
  return h('details.sources', { ontoggle: async e => {
    if (!e.currentTarget.open || list.childNodes.length) return;
    const book = Object.assign({}, ...await Promise.all([...new Set(codes.map(c => c[0]))].filter(l => l !== 'W').map(l => Bank.load('bank/sources-' + l).catch(() => ({})))));
    mount(list, codes.map(c => {
      const [name, url] = c[0] === 'W' ? [c.slice(2).replace(/_/g, ' '), 'https://en.wikipedia.org/wiki/' + encodeURIComponent(c.slice(2))] : book[c] || [c, ''];
      return h('li', url ? h('a', { href: url, target: '_blank', rel: 'noopener' }, name) : name, h('span', PLACE[c[0]]));
    }));
  } }, h('summary', codes.length === 1 ? 'Source' : 'Sources'), list);
}

/* A text box that suggests names as you type. Picking fills the box; the button sends it.
   options: [{id, names: [shown, other spellings...], see: [words that only lead to it]}]. onguess(option) */
function picker({ id, label, options, onguess, placeholder, used = new Set(), action = 'Guess' }) {
  let shown = [], at = -1;
  const list = h('ul.suggest', { id: id + '-list', role: 'listbox', 'aria-label': label, hidden: true });
  const input = h('input', {
    id, type: 'text', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder, role: 'combobox', 'aria-label': label,
    'aria-expanded': 'false', 'aria-controls': id + '-list', 'aria-autocomplete': 'list', enterkeyhint: 'go',
    oninput: () => draw(), onkeydown: key, onfocus: () => draw(), onblur: () => setTimeout(close, 150),
  });
  const note = h('p.note', { id: id + '-note', 'aria-live': 'polite' });
  const form = h('form.picker', { onsubmit: e => { e.preventDefault(); send(); } }, h('div.field', input, list), h('button.go', { type: 'submit', id: id + '-go' }, action), note);
  function close() { list.hidden = true; input.setAttribute('aria-expanded', 'false'); at = -1; input.removeAttribute('aria-activedescendant'); }
  function draw() {
    note.textContent = '';
    shown = Core.suggest(options, input.value, 7);
    if (!shown.length || (shown.length === 1 && Core.norm(shown[0].names[0]) === Core.norm(input.value))) return close();
    at = Math.min(at, shown.length - 1);
    mount(list, shown.map((o, i) => h('li', {
      id: `${id}-o${i}`, role: 'option', 'aria-selected': String(i === at), class: used.has(o.id) ? 'used' : '',
      /* A tap picks, a finger that scrolls the list does not. The box keeps the focus. */
      onmousedown: e => e.preventDefault(), onclick: () => choose(i),
    }, o.names[0], o.by ? h('small', o.near ? 'closest to ' + o.by : o.by) : null)));
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    if (at >= 0) { input.setAttribute('aria-activedescendant', `${id}-o${at}`); list.children[at].scrollIntoView({ block: 'nearest' }); }
  }
  function choose(i) { input.value = shown[i].names[0]; close(); input.focus({ preventScroll: true }); list.hidden = true; }
  function key(e) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (list.hidden) { draw(); if (list.hidden) return; }
      e.preventDefault();
      at = (at + (e.key === 'ArrowDown' ? 1 : -1) + shown.length + (at < 0 && e.key === 'ArrowUp' ? 1 : 0)) % shown.length;
      draw();
    } else if (e.key === 'Escape' && !list.hidden) { e.stopPropagation(); close(); }
    else if (e.key === 'Enter' && at >= 0 && !list.hidden) { e.preventDefault(); choose(at); }
  }
  function send() {
    const text = input.value;
    if (!text.trim()) return input.focus();
    const key = Core.norm(text), wide = Core.full(text);
    let hit = options.filter(o => Core.norm(o.names[0]) === key);
    if (hit.length !== 1) hit = options.filter(o => o.names.some(n => Core.norm(n) === key));
    if (!hit.length) hit = options.filter(o => o.names.some(n => Core.full(n) === wide));
    if (!hit.length) { const s = Core.suggest(options, text, 3); if (s.length === 1 && !s[0].near) hit = s; }
    if (hit.length !== 1) { draw(); note.textContent = shown.length ? 'Pick one from the list.' : 'That is not one of the choices. Try another name for it.'; return; }
    if (used.has(hit[0].id)) { note.textContent = 'You already tried that.'; return; }
    input.value = ''; close();
    onguess(hit[0]);
  }
  return { el: form, focus: () => input.focus({ preventScroll: true }), note: t => { note.textContent = t; } };
}

/* Counts down from a saved start time, so reloading the page does not buy more time. */
function countdown(startedAt, seconds, ontick, onend) {
  let stop = false, wait = 0, last = null;
  const left = () => Math.max(0, seconds - (Date.now() - startedAt) / 1000);
  (function tick() {
    if (stop) return;
    const l = left();
    if (l !== last) ontick(last = l);
    if (l <= 0) { stop = true; onend(); } else wait = setTimeout(tick, 100);
  })();
  return () => { stop = true; clearTimeout(wait); };
}

async function copy(text, button) {
  const was = button.textContent;
  try { await navigator.clipboard.writeText(text); button.textContent = 'Copied'; } catch {
    const box = h('textarea', { id: 'copy-text', rows: 9, readonly: true, 'aria-label': 'Your result, ready to copy' }, text);
    if (document.getElementById('copy-text')) document.getElementById('copy-text').remove();
    button.after(box); box.focus(); box.select();
    return;
  }
  setTimeout(() => { button.textContent = was; }, 1800);
}

return { h, mount, pic, icon, confetti, say, sources, plural, pct, longDate, calm, glide, toStage, intoView, showNew, picker, countdown, copy };
})();
