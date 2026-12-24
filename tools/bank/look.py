#!/usr/bin/env python3
"""Look things up in the source index.

    look.py find WORDS            entries whose name has these words, shortest names first
    look.py grep WORDS [-n 8]     passages that mention these words (use "quotes" inside for an exact phrase)
    look.py read CODE [WORD] [-c 4000]   one entry; with WORD, only the parts that mention it
    look.py pack NAME [CODE ...]  what all the sources say about one topic, cut to the useful parts"""
import os, re, sqlite3, sys

DB = os.environ.get('SOURCE_INDEX') or os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../../sources/index.db')   # made by index_sources.py
db = sqlite3.connect(f'file:{DB}?mode=ro', uri=True)
DULL = re.compile(r'^(history|etymology|society and culture|see also|references|external links|further reading|other animals|veterinary\w*|research|economics|names?|brand names|legal status|notable \w+|in popular culture|culture|synthesis|chemistry|discovery|terminology|pronunciation|footnotes|notes|gallery|additional images|society|cost|availability|recreational use|research directions)\b', re.I)


def words(q):
    return [w for w in re.findall(r'[A-Za-z0-9α-ω]+', q) if len(w) > 1 or w.isdigit()]


def find(q, n=14):
    ws = words(q)
    if not ws:
        return []
    m = 'name:(' + ' AND '.join(f'"{w}"' for w in ws) + ')'
    return db.execute('select d.id, d.name from ft join doc d on d.rowid=ft.rowid where ft match ? order by length(d.name) limit ?', (m, n)).fetchall()


def grep(q, n=8, kinds=None):
    phrases = re.findall(r'"([^"]+)"', q)
    rest = words(re.sub(r'"[^"]+"', ' ', q))
    m = ' AND '.join([f'"{p}"' for p in phrases] + [f'"{w}"' for w in rest])
    return db.execute('''select d.id, d.name, snippet(ft, 1, '[', ']', ' ... ', 48) from ft join doc d on d.rowid=ft.rowid
        where ft match ? order by bm25(ft, 6.0, 1.0) limit ?''', (m, n)).fetchall()


def get(code):
    return db.execute('select id, name, url, body, extra from doc where id=?', (code,)).fetchone()


def parts(body):
    """An article as [(heading, text)], leaving out sections that never hold exam facts."""
    out, head, buf = [], '', []
    for line in body.split('\n'):
        s = line.strip()
        if not s:
            continue
        if len(s) < 60 and not re.search(r'[.:;,]$', s) and not s.startswith(('*', '-')) and len(s.split()) < 8:
            if buf:
                out.append((head, ' '.join(buf)))
            head, buf = s, []
        else:
            buf.append(s)
    if buf:
        out.append((head, ' '.join(buf)))
    return [(h, t) for h, t in out if not DULL.match(h or 'x')]


def clip(t, n):
    if len(t) <= n:
        return t
    cut = t[:n]
    at = max(cut.rfind('. '), cut.rfind('; '))
    return cut[:at + 1] if at > n * 0.5 else cut + '...'


def about(name, body, n=2, size=420):
    """The paragraphs of a textbook section that mention a name."""
    hits = [p for p in body.split('\n') if name.lower() in p.lower() and len(p) > 80]
    hits.sort(key=lambda p: -p.lower().count(name.lower()) * 100 - min(len(p), 600))
    out = []
    for p in hits[:n]:
        at = p.lower().find(name.lower())
        start = max(0, p.rfind('. ', 0, max(0, at - 120)) + 1)
        out.append(clip(p[start:].strip(), size))
    return out


WORDS = {'always': 1, 'very frequent': .9, 'frequent': .55, 'occasional': .17, 'very rare': .02, 'excluded': -1}


def common_first(body):
    """Findings of a phenotype record, the most frequent ones first."""
    lead, _, rest = body.partition('Recorded findings: ')

    def share(f):
        m = re.search(r'\((\d+)/(\d+)\)', f)
        if m:
            return int(m[1]) / max(1, int(m[2]))
        m = re.search(r'\(([a-z ]+)\)\s*$', f)
        return WORDS.get(m[1], .3) if m else .3
    return lead + 'Recorded findings, most frequent first: ' + '; '.join(sorted(rest.rstrip('. \n').split('; '), key=share, reverse=True)) if rest else body


def pack(name, codes=(), room=3400):
    out, used, seen = [f'## {name}'], 0, set()
    exact = db.execute('select id from doc where name=? collate nocase', (name,)).fetchall()
    ids = list(dict.fromkeys([c for c in codes if c] + [i for (i,) in exact if i[0] in 'WMND']))[:6]
    for i in ids:
        d = get(i)
        if not d:
            continue
        seen.add(i)
        if i[0] == 'W':
            ps = parts(d[3])
            bits = []
            left = room
            for k, (h, t) in enumerate(ps):
                b = clip(t, 900 if k == 0 else 380 if len(ps) > 6 else 700)
                if left - len(b) < 0:
                    break
                left -= len(b)
                bits.append((f'<{h}> ' if h else '') + b)
            out.append(f'[{i}] ' + '\n  '.join(bits))
        else:
            out.append(f'[{i}] ' + clip(common_first(d[3]) if i[0] == 'H' else d[3], 520))
    q = f'"{name}"'
    try:
        for i, nm, body in db.execute('''select d.id, d.name, d.body from ft join doc d on d.rowid=ft.rowid where ft match ? and d.id glob 'O:*' order by bm25(ft, 6.0, 1.0) limit 3''', (q,)).fetchall():
            for p in about(name, body, 1 if used else 2):
                used += 1
                out.append(f'[{i}] {p}')
        for i, nm, body in db.execute('''select d.id, d.name, d.body from ft join doc d on d.rowid=ft.rowid where ft match ? and d.id glob 'H:*' order by length(d.name) limit 1''', (f'name:{q}',)).fetchall():
            out.append(f'[{i}] {nm}: ' + clip(common_first(body), 700))
    except sqlite3.OperationalError:
        pass
    return '\n'.join(out)


if __name__ == '__main__':
    a = sys.argv[1:]
    if not a or a[0] not in ('find', 'grep', 'read', 'pack'):
        sys.exit(__doc__)
    opt = {}
    for f in ('-n', '-c'):
        if f in a:
            k = a.index(f)
            opt[f] = int(a[k + 1])
            del a[k:k + 2]
    cmd, rest = a[0], a[1:]
    if cmd == 'find':
        for i, n in find(' '.join(rest), opt.get('-n', 14)):
            print(i, '|', n)
    elif cmd == 'grep':
        for i, n, s in grep(' '.join(rest), opt.get('-n', 8)):
            print(f'{i} | {n}\n    ' + re.sub(r'\s+', ' ', s))
    elif cmd == 'read':
        d = get(rest[0])
        if not d:
            sys.exit(f'no entry {rest[0]}; try: look.py find ...')
        body = d[3]
        if len(rest) > 1:
            w = ' '.join(rest[1:]).lower()
            body = '\n'.join(p for p in body.split('\n') if w in p.lower()) or f'(nothing here mentions {w})'
        print(d[0], '|', d[1], '|', d[2], '\n' + body[:opt.get('-c', 4000)])
    else:
        print(pack(rest[0], rest[1:]))
