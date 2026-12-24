#!/usr/bin/env python3
"""Print content next to what its cited sources say, for a second reader.

    review.py content/<type>/<file>.txt ...     every fact, and under it the closest passages of the entries it cites
    review.py --blind content/tetrads/<file>.txt     only the sixteen tiles of each board, shuffled, to solve before looking

"not in source" lists words of the fact that the cited entries never use: a place to look twice, not an error by itself."""
import functools, math, os, random, re, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import check, look

norm, STOP = check.norm, check.STOP


def keys(text):
    return [w[:6] if len(w) > 6 else w for w in norm(text).split() if w not in STOP and (len(w) > 1 or w.isdigit())]


@functools.lru_cache(maxsize=600)
def passages(code):
    """A source entry as [(sentence, its words)], and how telling each word is there."""
    d = look.get(code)
    if not d:
        return [], {}
    body = d[3]
    if code[0] == 'H':
        body = look.common_first(body).replace('; ', '.\n')
    elif code[0] == 'W':
        body = '\n'.join(f'{h}: {t}' if h else t for h, t in look.parts(body))
    out = []
    for p in body.split('\n'):
        for s in re.split(r'(?<=[a-z0-9)\]%"”][.!?])\s+(?=[A-Z0-9"“(])', p.strip()):
            if len(s) > 15:
                out.append((s, set(keys(s))))
    df = {}
    for _, ks in out:
        for k in ks:
            df[k] = df.get(k, 0) + 1
    return out, {k: math.log(1 + len(out) / n) for k, n in df.items()}


def cut(s, ks, size):
    """The part of a long sentence around the words that matter."""
    if len(s) <= size:
        return s
    at = [m.start() for m in re.finditer(r'\w+', s) if (keys(m[0]) or [''])[0] in ks]
    start = max(0, min(at or [0]) - 30)
    if at and max(at) - start > size:
        start = max(range(0, len(s) - size + 40, 40), key=lambda a: sum(a <= x < a + size for x in at))
    return ('...' if start else '') + s[start:start + size].strip() + ('...' if start + size < len(s) else '')


def evidence(text, codes, n=1, size=240):
    want, found = set(keys(text)), []
    for c in codes:
        ps, idf = passages(c)
        best = sorted(((sum(idf[k] for k in ks & want) / (1 + len(ks) / 60), s, ks & want) for s, ks in ps if ks & want), key=lambda x: -x[0])[:3]
        found += [(sc, c, s, ks) for sc, s, ks in best]
    found.sort(key=lambda x: -x[0])
    out, have = [], set()
    for sc, c, s, ks in found:
        if len(out) < n or ks - have and len(out) < n + 1 and len(want - have) > 0.5 * len(want):
            if not out or ks - have:
                out.append(('      ' if len(codes) == 1 else f'      [{c}] ') + '"' + cut(s, want, size) + '"')
                have |= ks
    miss = check.supported(text, codes)[1]
    if miss:
        out.append('      not in source: ' + ', '.join(miss[:8]))
    return out or ['      (nothing similar in the cited entries)']


def mention(names, codes, size=150):
    """The shortest useful sentence of the cited entries that names one of these."""
    pats = [re.compile(r'(?<![a-z0-9])' + re.escape(norm(n)).replace(r'\ ', ' ') + r's?(?![a-z0-9])') for n in names if norm(n)]
    best = None
    for c in codes:
        d = look.get(c)
        if d and any(p.search(norm(d[1])) for p in pats):
            best = best or (999, c, d[1] + ' (the entry itself)')
        for s, _ in passages(c)[0]:
            t = norm(s)
            m = next((m for p in pats for m in [p.search(t)] if m), None)
            if m and (best is None or abs(len(s) - 140) < best[0]):
                at = max(0, int(m.start() / max(1, len(t)) * len(s)) - size // 2)
                best = (abs(len(s) - 140), c, ('...' if at else '') + s[at:at + size].strip())
    return f'[{best[1]}] {best[2]}' if best else 'NOT NAMED in the cited entries'


def lines(path):
    with open(path, encoding='utf8') as f:
        return [''] + [x.rstrip() for x in f]


def tail_of(r, all_lines):
    """Line numbers and text of the teaching line and the source line of a record."""
    n = int(r['where'].rsplit(':', 1)[1])
    end = next((i for i in range(n + 1, len(all_lines)) if all_lines[i].startswith('@')), len(all_lines))
    return [(i, all_lines[i]) for i in range(n + 1, end) if all_lines[i][:1] in ('>', '~')]


def finish(r, all_lines, size=260):
    for i, text in tail_of(r, all_lines):
        print(f'{i} {text}')
        if text[0] == '>':
            print('\n'.join(evidence(text[1:], r['src'], 1, size)))


def cards(path):
    known = check.all_topics()
    t = None
    for i, line in check.rows(path):
        if line.startswith('@'):
            t = known.get(norm(check.names_of(line[1:])[0]), {'k': '?', 'c': [], 'al': []})
            print(f'\n{i} {line}   [{t["k"]}] also called: {", ".join(t["al"]) or "-"}')
            cited, case = list(t.get('src', t.get('c', []))), []
        elif line.startswith('='):
            cols = check.traits_for(t) if t.get('k') != '?' else []
            print(f'{i} {line}\n      (' + ' | '.join(c for c, _ in cols) + ')')
        elif line.startswith('! '):
            print(f'{i} {line}')
        elif line.startswith('+ '):
            print(f'{i} {line}')
            case.append(line[2:])
            if len(case) == 5:
                print('\n'.join(evidence(' '.join(case), list(dict.fromkeys(cited)), 2, 220)))
                case = []
        else:
            text, _, tail = line.rpartition(' ~')
            codes = [c for c in tail.split() if check.source(c)]
            cited += codes
            print(f'{i} {line}')
            print('\n'.join(evidence(text.lstrip('>12345 '), codes)))


def calls(path):
    for i, line in check.rows(path):
        p = [x.strip() for x in line.split(' | ')]
        if len(p) != 9:
            continue
        codes = [c for c in p[8].split() if check.source(c)]
        print(f'\n{i} {p[0]}\n   right: {p[1]}   wrong: {" / ".join(p[2:5])}\n   why: {p[5]}   ({p[6]}, {p[7]}) {p[8]}')
        print('\n'.join(evidence(p[1] + ' ' + p[5], codes, 2, 260)))


def rounds(path):
    raw = lines(path)
    for r in check.rounds(path):
        print(f'\n{r["where"].rsplit(":", 1)[1]} @{r["id"]} [{r["u"]}, {r["y"]}] {r["q"]}')
        for w, line in r['body']:
            m = re.match(r'^([1-5]): (.+)$', line)
            if not m:
                continue
            print(f' line {w.rsplit(":", 1)[1]}, tier {m[1]}')
            for cell in m[2].split(' | '):
                name, al = check.names_of(cell)
                print(f'   {name} {{{", ".join(al)}}}\n        {mention([name] + al, r["src"])}')
        finish(r, raw)


def tetrads(path):
    raw = lines(path)
    for r in check.tetrads(path):
        print(f'\n{r["where"].rsplit(":", 1)[1]} @{r["id"]} [{r["u"]}]')
        for (w, line), (label, ts) in zip(r['body'], r['g']):
            print(f' {w.rsplit(":", 1)[1]} {line}')
            for t in ts:
                print(f'      {t}: ' + evidence(f'{t} {label}', r['src'], 1, 190)[0].strip())
        finish(r, raw)


def blind(path):
    for r in check.tetrads(path):
        ts = [t for _, g in r['g'] for t in g]
        random.Random(r['id']).shuffle(ts)
        print(f'@{r["id"]}: ' + ' | '.join(ts))


def cascade(path):
    raw = lines(path)
    for r in check.cascade(path):
        print(f'\n{r["where"].rsplit(":", 1)[1]} @{r["id"]} [{r["u"]}] {r["t"]}')
        for n, (w, s) in enumerate(r['body'], 1):
            print(f' {w.rsplit(":", 1)[1]} step {n}: {s}')
            print('\n'.join(evidence(s + ' ' + r['t'], r['src'], 1, 220)))
        finish(r, raw)


def localize(path):
    raw = lines(path)
    for i, line in enumerate(raw):
        if line.startswith('%'):
            print(f'{i} {line}')
    m, rs = check.localize(path)
    names = {s['k']: s['n'] for s in m['sites']}
    for r in rs:
        print(f'\n{r["where"].rsplit(":", 1)[1]} @{r["id"]} [{r["u"]}, {r["y"]}] answer: {names.get(r["s"], r["s"])}')
        for w, c in r['body']:
            print(f' {w.rsplit(":", 1)[1]} {c}')
        print('\n'.join(evidence(' '.join(r['c']), r['src'], 2, 260)))
        finish(r, raw)


if __name__ == '__main__':
    files = [a for a in sys.argv[1:] if not a.startswith('-')]
    if not files:
        sys.exit(__doc__)
    for f in files:
        kind = os.path.basename(os.path.dirname(os.path.abspath(f)))
        print(f'#### {f}')
        (blind if '--blind' in sys.argv else globals()[kind])(f)
