#!/usr/bin/env python3
"""Join the topic lists of all units into one, content/topics.json: no topic twice, no name shared by two topics.

    python3 tools/bank/merge_topics.py            write the file and print what was joined
A topic listed in several units keeps the first home in this order: its own kind of unit (drugs, bugs, chemo), then the most
specific unit; the other units become cross-references."""
import collections, json, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import check
from check import norm, names_of, ROOT

PLURAL = lambda k: re.sub(r'(?<=[a-rt-z]{3})s\b', '', k)
KEY = lambda n: PLURAL(norm(re.sub(r'\s*\(.*?\)', '', n)))
rows, order = [], [f"{s['key']}.{u['key']}" for s in json.load(open(f'{ROOT}/content/outline.json'))['systems'] for u in s['units']]
for unit in order:
    path = f'{ROOT}/content/topics/{unit}.txt'
    if not os.path.exists(path):
        print('missing', unit)
        continue
    for line in open(path, encoding='utf8'):
        p = [x.strip() for x in line.rstrip().split(' | ')]
        if line.startswith('#') or len(p) != 6:
            continue
        n, al = names_of(p[0])
        rows.append({'n': n, 'al': al, 'k': p[1], 'd': p[2].split(), 'y': p[3], 'u': [unit] + ([] if p[4] == '-' else p[4].split()), 'c': [] if p[5] == '-' else p[5].split()})


def fit(t):
    """How well a topic sits in its unit: smaller is better."""
    u = t['u'][0]
    s, x = u.split('.')
    home = {'drug': x in ('drugs', 'antimicrobial', 'chemo'), 'bug': u in ('multi.bacteria', 'multi.virus', 'multi.fungi', 'multi.parasite'),
            'body': x in ('normal', 'embryo', 'cell'), 'dx': x not in ('normal', 'drugs', 'cell', 'biochem', 'genetics', 'pharm')}.get(t['k'], True)
    return (not home, s == 'multi', s in ('dev', 'social', 'stats'), order.index(u))


byname, out, joined, clash = {}, [], [], []
for t in sorted(rows, key=fit):
    k = KEY(t['n'])
    had = byname.get(k)
    if not had:
        # The same thing under another main name: both lists carry the other's name.
        for a in t['al']:
            o = byname.get(KEY(a))
            if o and o['k'] == t['k'] and any(KEY(b) == k for b in o['al']):
                had = o
                break
    if had and (had['k'] == t['k'] or KEY(had['n']) == k):
        had['u'] += [u for u in t['u'] if u not in had['u']]
        had['al'] += [a for a in t['al'] + ([t['n']] if KEY(t['n']) != KEY(had['n']) else []) if norm(a) not in {norm(b) for b in had['al'] + [had['n']]}]
        had['c'] += [c for c in t['c'] if c not in had['c']]
        had['d'] = list(dict.fromkeys(had['d'] + t['d']))[:3]
        if t['y'] == 'H':
            had['y'] = 'H'
        joined.append(f"{t['n']} ({t['u'][0]}) -> {had['n']} ({had['u'][0]})")
        continue
    byname[k] = t
    out.append(t)
# A main name belongs to its topic alone. An abbreviation such as ASD may stand for two topics: both keep it, and the page then asks which one is meant.
main, owner = {norm(t['n']): t for t in out}, collections.defaultdict(set)
for t in out:
    keep, had = [], {norm(t['n'])}
    for a in t['al']:
        k = norm(a)
        if k and k not in had and main.get(k, t) is t:
            keep.append(a)
            owner[k].add(t['n'])
        elif k and k not in had:
            clash.append(f"{a}: main name of {main[k]['n']}, dropped from {t['n']}")
        had.add(k)
    t['al'], t['u'] = keep, t['u'][:4]
shared = {k: v for k, v in owner.items() if len(v) > 1}
seen = {}
for t in sorted(out, key=lambda t: order.index(t['u'][0])):
    h = 2166136261
    for ch in norm(t['n']):
        h = (h ^ ord(ch)) * 16777619 & 0xffffffff
    while True:
        i, x = '', h
        for _ in range(5):
            i, x = '0123456789abcdefghijklmnopqrstuvwxyz'[x % 36] + i, x // 36
        if i not in seen:
            break
        h = (h * 31 + 7) & 0xffffffff
    seen[i] = t
    t['i'] = i
out.sort(key=lambda t: order.index(t['u'][0]))
json.dump(out, open(f'{ROOT}/content/topics.json', 'w', encoding='utf8'), ensure_ascii=False, indent=0, separators=(',', ':'))
kinds = collections.Counter(t['k'] for t in out)
print(f"{len(rows)} lines, {len(out)} topics, {len(joined)} joined, {len(clash)} names given up to another topic, {len(shared)} shared by two; {dict(kinds)}; H {sum(t['y'] == 'H' for t in out)}")
if '-v' in sys.argv:
    print('\n'.join(joined)); print('\n'.join(clash)); print('\n'.join(f'{k}: {" / ".join(v)}' for k, v in shared.items()))
