#!/usr/bin/env python3
"""Turn content/ into the files the site loads (site/bank/). Items that fail a check are left out and listed.

    python3 tools/build.py [--strict]        --strict: stop with an error if anything was left out

Needs the source index (tools/bank/index_sources.py), against which every fact is checked and which names the sources."""
import collections, glob, json, multiprocessing, os, re, subprocess, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'bank'))
import check, mentions
from check import norm, ROOT

OUT = f'{ROOT}/site/bank'
outline = json.load(open(f'{ROOT}/content/outline.json'))
SYS = [s['key'] for s in outline['systems']]
dropped = []


def checked(job):
    """The items of one file that passed every check, its problems, and its map: see keep() in tools/bank/check.py."""
    kind, path = job
    body = open(path, 'rb').read()
    out = check.kept(path, body)
    if out is None:
        check.problems.clear()
        out = check.keep(kind, path, body, check.TYPES[kind](path), list(check.problems))
    return out


def clean(kind):
    good = []
    for items, problems, extra in DONE[kind]:
        good += items
        dropped.extend(problems)
        if extra:
            MAPS[extra.pop('key')] = extra
    return good


def code(text, n=6):
    h = 0xcbf29ce484222325
    for b in norm(text).encode():
        h = (h ^ b) * 0x100000001b3 & 0xffffffffffffffff
    s = ''
    for _ in range(n):
        s, h = '0123456789abcdefghijklmnopqrstuvwxyz'[h % 36] + s, h // 36
    return s


def write(name, thing, rows=False):
    with open(f'{OUT}/{name}.json', 'w', encoding='utf8') as f:
        d = lambda x: json.dumps(x, ensure_ascii=False, separators=(',', ':'))
        f.write('[\n' + ',\n'.join(map(d, thing)) + '\n]\n' if rows else d(thing) + '\n')


def tag(units, text):
    """Six letters: the first names the system, so that the page knows which file an id lives in."""
    return '0123456789abcdefghijklmnopqrstuvwxyz'[SYS.index(units[0].split('.')[0])] + code(text, 5)


def crosswords(t):
    """Names of a topic that fit a small grid: [WORD, what kind of name]."""
    out = {}
    for k, n in enumerate([t['n']] + t['al']):
        plain = re.sub(r'\s*\(.*?\)', '', n)
        parts = norm(plain).split()
        w = ''.join(parts).upper()
        first = ''.join(x[0] for x in norm(t['n']).split()).upper()
        short = k > 0 and (w == first or len(w) < 5 and len(parts) == 1)
        if not re.fullmatch('[A-Z]{3,11}', w) or len(parts) > (2 if k == 0 else 1) or k > 0 and not short and len(w) < 5:
            continue
        if any(w in o or o in w for o in out):
            continue
        out[w] = 'abbreviation' if short else f'{len(parts[0])}, {len(parts[1])}' if len(parts) == 2 else 'other name' if k else ''
        if len(out) == 3:
            break
    return [[w, h] for w, h in out.items()]


MAPS, bank = {}, collections.OrderedDict()
jobs = [(kind, path) for kind in ('cards', 'calls', 'rounds', 'tetrads', 'cascade', 'localize') for path in sorted(glob.glob(f'{ROOT}/content/{kind}/*.txt'))]
with multiprocessing.get_context('fork').Pool(3) as pool:
    DONE = collections.defaultdict(list)
    for job, out in zip(jobs, pool.imap(checked, jobs, chunksize=1)):
        DONE[job[0]].append(out)
# How much of the bank a second reader has compared with its sources (content/read.txt), in facts, questions and answers.
SIZE = {'cards': lambda x: len(x['f']) + len(x['c']) // 5, 'calls': lambda x: 1, 'rounds': lambda x: len(x['a']), 'tetrads': lambda x: 4, 'cascade': lambda x: len(x['o']), 'localize': lambda x: 1}
listed = f'{ROOT}/content/read.txt'
read = {l.strip() for l in open(listed, encoding='utf8')} if os.path.exists(listed) else set()
size = {(kind, os.path.basename(path)[:-4]): sum(map(SIZE[kind], out[0])) for kind in DONE for path, out in zip([p for k, p in jobs if k == kind], DONE[kind])}
share = int(100 * sum(n for (k, f), n in size.items() if f'{k}/{f}' in read) / max(1, sum(size.values())))
os.makedirs(OUT, exist_ok=True)
topics = {t['n']: t for t in json.load(open(f'{ROOT}/content/topics.json', encoding='utf8'))}

cards = []
for c in clean('cards'):
    t = topics.get(c['t']['n'])
    if not t:
        dropped.append(f"card for a topic that is no longer listed: {c['t']['n']}")
        continue
    src = list(dict.fromkeys(x for f in c['f'] for x in f[2]))
    one = {'i': tag(t['u'], t['n']), 'n': t['n'], 'a': t['al'], 'k': t['k'], 'd': t['d'], 'y': t['y'], 'u': t['u'], 'f': [[l, x, [src.index(s) for s in ss]] for l, x, ss in c['f'][:12]], 'x': c['x'], 'w': c['why'], 's': src}
    if 'v' in c:
        one['v'] = c['v']
    z = crosswords(t)
    if z:
        one['z'] = z
    if c['c']:
        one['c'] = [c['c'][k:k + 5] for k in range(0, len(c['c']), 5)][:3]
    cards.append(one)
seen, twice = {}, []
for c in cards:
    if c['i'] in seen:
        twice.append(c['n'])
    seen[c['i']] = c
bank['cards'] = list(seen.values())
base = lambda r: {'d': r['d'], 'y': r['y'], 'u': r['u'].split(), 'w': r['why'], 's': r['src']}
bank['calls'] = [{'i': tag([r['u']], r['q']), 'q': r['q'], 'o': r['o'], **base(r)} for r in clean('calls')]
bank['rounds'] = [{'i': tag([r['u']], r['q']), 'q': r['q'], 'a': sorted(r['a'], key=lambda a: a[0]), **base(r)} for r in clean('rounds')]
bank['tetrads'] = [{'i': tag([r['u']], ' '.join(sorted(x for _, ts in r['g'] for x in ts))), 'g': r['g'], **base(r)} for r in clean('tetrads')]
bank['cascade'] = [{'i': tag([r['u']], r['t'] + ' ' + ' '.join(r['o'])), 't': r['t'], 'o': r['o'], **base(r)} for r in clean('cascade')]
bank['localize'] = [{'i': tag([r['u']], ' '.join(r['c'])), 'm': os.path.basename(r['where'].split(':')[0])[:-4], 'p': r['s'], 'c': r['c'], **base(r)} for r in clean('localize')]
for m in bank['localize']:
    m['m'] = next(k for k, v in MAPS.items() if any(s['k'] == m['p'] for s in v['sites']) and (k == m['m'] or m['m'] not in MAPS))
for kind, items in bank.items():
    ids = collections.Counter(x['i'] for x in items)
    for i, n in ids.items():
        if n > 1:
            dropped.append(f'{kind}: id {i} used {n} times, first kept')
    first = {}
    for x in items:
        first.setdefault(x['i'], x)
    bank[kind] = list(first.values())

# What the facts of a topic say of others: the words that Dictation leaves out, and the ways from topic to topic of Referral.
links, gaps = mentions.scan(bank['cards'])
net = mentions.network(links)
for c in bank['cards']:
    if c['i'] in gaps:
        c['g'] = gaps[c['i']]

# One file per kind and system. An item filed under two systems is in both files, so that a filter needs only the files of its systems.
for f in glob.glob(f'{OUT}/*.json'):
    os.remove(f)
unit_no = {f"{s['key']}.{u['key']}": i for i, (s, u) in enumerate((s, u) for s in outline['systems'] for u in s['units'])}
subj = list(sorted(check.SUBJECTS))
count = {}
for kind, items in bank.items():
    for s in SYS:
        mine = [x for x in items if any(u.startswith(s + '.') for u in x['u'])]
        if mine:
            write(f'{kind}-{s}', mine, True)
    rows = {}
    for x in items:
        k = (tuple(sorted(unit_no[u] for u in x['u'])), sum(1 << subj.index(d) for d in x['d']), x['y'])
        n = rows.setdefault(k, [0] * 7)
        for j, v in enumerate([1, len(x['f']), len(x.get('c', [])), len(x['f']) if 'z' in x else 0, int(x.get('v', ['Varies'] * 2).count('Varies') < 2), len(x.get('g', [])), int(x['i'] in net)] if kind == 'cards' else [1]):
            n[j] += v
    # [units, subjects as bits, yield, entries, facts, cases, crossword clues, trait lines, facts with a gap, topics on the net of links]
    count[kind] = [[list(k[0]), k[1], k[2], *(n if kind == 'cards' else n[:1])] for k, n in rows.items()]

names = [[c['i'], c['n'], c['a'], c['k'], [unit_no[u] for u in c['u']]] for c in bank['cards']]
have = {norm(c['n']) for c in bank['cards']}
names += [[tag(t['u'], t['n']), t['n'], t['al'], t['k'], [unit_no[u] for u in t['u']]] for t in topics.values() if norm(t['n']) not in have]
# Words that are no name of a topic but lead to it in the list of suggestions: content/see.txt.
known, see = {norm(n): i for i, (_, n, *_) in enumerate(names)}, collections.defaultdict(list)
for line in open(f'{ROOT}/content/see.txt', encoding='utf8'):
    if line.strip() and not line.startswith('#'):
        word, tops = line.strip().split(' > ')
        for t in tops.split(' | '):
            see[known[norm(t)]].append(word)
for i, words in see.items():
    names[i].append(words)
write('names', names, True)
decks = collections.OrderedDict([('bacteria', ('Bacterium', 'multi.bacteria')), ('virus', ('Virus', 'multi.virus')), ('eukaryote', ('Fungus or parasite', 'multi.fungi')), ('drug', ('Drug', 'drug')), ('dx', ('Disease', 'dx'))])
traits = {}
for key, (label, kind) in decks.items():
    cols = check.TRAITS[kind]
    rows = [c for c in bank['cards'] if 'v' in c and (c['k'] == kind if key in ('drug', 'dx') else c['k'] == 'bug' and (c['u'][0] == kind or key == 'eukaryote' and c['u'][0] == 'multi.parasite'))]
    vals = [[*v.split('|'), 'Varies'] for _, v in cols]
    traits[key] = {'label': label, 'cols': [c for c, _ in cols], 'vals': vals, 'rows': [[c['i'], *[vals[j].index(v) for j, v in enumerate(c['v'])]] for c in rows]}
write('traits', traits)
write('maps', MAPS)

# The net of links: near[a] holds 24 * b + the number of the fact, and 12 more if that fact is b's, for every b after a. The facts
# themselves are split over sixteen small files by the topic they belong to, because a player needs only a handful of them:
# [text, sources, {the other topic: where the text names it}].
order = {c['i']: k for k, c in enumerate(c for c in bank['cards'] if c['i'] in net)}
near, lines = [[] for _ in order], [{} for _ in range(16)]
for c in bank['cards']:
    a = order.get(c['i'])
    for i, (whose, bit, _, start, end) in links.get(c['i'], {}).items() if a is not None else ():
        if order.get(i, -1) > a:
            mine = whose == c['i']
            near[a].append(24 * order[i] + bit + (0 if mine else 12))
            _, text, from_ = seen[whose]['f'][bit]
            lines[order[whose] % 16].setdefault(f'{order[whose]}:{bit}', [text, [seen[whose]['s'][k] for k in from_], {}])[2][order[i] if mine else a] = [start, end]
KINDS = ['dx', 'drug', 'bug', 'body', 'mol', 'sign', 'idea']
write('links', {'ids': ''.join(order), 'kinds': ''.join(str(KINDS.index(seen[i]['k'])) for i in order), 'names': [seen[i]['n'] for i in order], 'near': near})
for k, part in enumerate(lines):
    write(f'lines-{k}', part)

# What may be typed as a guess in Dictation: everyday words and every word of the bank, by length.
said = ' '.join(x for kind in bank for r in bank[kind] for x in [r['w'], r.get('n', ''), r.get('q', ''), *r.get('a', []), *r.get('o', [])] + [f[1] for f in r.get('f', [])] if isinstance(x, str))
said += ' '.join(x for r in bank['rounds'] for _, n, al in r['a'] for x in [n, *al])
said += ' '.join(l for l in open(f'{ROOT}/content/english.txt', encoding='utf8') if l[0] != '#')
spelled = {w for w in re.findall(r"[^\W\d_]+", said.lower()) if re.fullmatch('[a-z]{%d,%d}' % (mentions.SHORT, mentions.LONG), w)}
write('spell', {n: ' '.join(sorted(w for w in spelled if len(w) == n)) for n in range(mentions.SHORT, mentions.LONG + 1)})

# Every real term in the bank: a real word is never "corrected" into another when an answer is typed.
terms = {norm(x) for r in bank['rounds'] for _, n, al in r['a'] for x in [n, *al]} | {norm(x) for _, n, al, *_ in names for x in [n, *al]}
same, kinds = [], []
syn = f'{ROOT}/content/synonyms.txt'
for line in open(syn, encoding='utf8') if os.path.exists(syn) else ():
    line = line.strip()
    if line and not line.startswith('#'):
        if ' > ' in line:
            top, rest = line.split(' > ', 1)
            kinds.append([top.strip()] + [m.strip() for m in rest.split(',')])
        else:
            same.append([n.strip() for n in line.split(' = ')])
known = set(' '.join(terms).split())
loose = {w for kind in ('cards', 'rounds', 'calls') for x in bank[kind] for w in norm(' '.join([x['w'], x.get('q', '')] + [f[1] for f in x.get('f', [])])).split() if len(w) > 4 and not w.isdigit()}

# Every cited source by name, for the line under an answer, one file for each place. Wikipedia codes already hold the title of their article.
cited = sorted({s for items in bank.values() for x in items for s in x['s'] if s[:2] != 'W:'})
for letter in 'OMNDH':
    write(f'sources-{letter}', {i: [n, u] for i, n, u in (check.look.db.execute('select id, name, url from doc where id = ?', (c,)).fetchone() or (c, c, '') for c in cited if c[0] == letter)})
write('words', {'terms': sorted(t for t in terms if t), 'words': sorted(loose - known), 'same': same, 'kinds': kinds})

facts = sum(len(c['f']) for c in bank['cards'])
# Boards that tools/bank/mix.py put together from prompts say nothing new: their groups are not counted again.
mixed = sum(n for (_, f), n in size.items() if f.endswith('.mix'))
totals = {'topics': len(bank['cards']), 'facts': facts, 'cases': sum(len(c.get('c', [])) for c in bank['cards']), 'lessons': sum(len(v) for v in bank.values()) - mixed // 4, 'calls': len(bank['calls']),
          'prompts': len(bank['rounds']), 'answers': sum(len(r['a']) for r in bank['rounds']), 'boards': len(bank['tetrads']), 'groups': 4 * len(bank['tetrads']) - mixed, 'sequences': len(bank['cascade']), 'steps': sum(len(r['o']) for r in bank['cascade']),
          'lesions': len(bank['localize']), 'maps': len(MAPS), 'traits': sum(len(t['rows']) * len(t['cols']) for t in traits.values()), 'gaps': sum(map(len, gaps.values())), 'links': sum(map(len, near)), 'read': share}
write('index', {'systems': [{'key': s['key'], 'name': s['name'], 'share': s['share'], 'units': [[u['key'], u['name']] for u in s['units']]} for s in outline['systems']], 'unit': list(unit_no), 'subjects': subj, 'count': count, 'totals': totals})
subprocess.run(['node', f'{ROOT}/tools/words.mjs'], check=True)
weight = sum(os.path.getsize(f) for f in glob.glob(f'{OUT}/*.json'))
print(json.dumps(totals))
print(f'{len(glob.glob(OUT + "/*.json"))} files, {weight / 1e6:.1f} MB')
if dropped:
    print(f'{len(dropped)} problems, their items left out:')
    print('\n'.join(dropped[:60]))
    if '--strict' in sys.argv:
        sys.exit(1)
