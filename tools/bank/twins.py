#!/usr/bin/env python3
"""Find items that ask nearly the same thing twice, in one file or in two. Prints pairs, the most alike first; it decides nothing.

    python3 tools/bank/twins.py [calls] [rounds] [tetrads] [cascade] [localize] [facts]      all of them without a name

Reads the stored results of the checker, so build first."""
import collections, glob, math, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import check
from check import norm, ROOT

SKIP = set('a an and are as at be been by can do does for from has have he her his how if in into is it its most no not of on one or she that the their them then there they this to was what when which who why with year old man woman girl boy patient patients people name after before'.split())
stem = lambda w: re.sub(r'(ies|es|s|ing|ed)$', '', w) if len(w) > 5 else w
words = lambda s: {stem(w) for w in norm(s).split() if w not in SKIP}


def load(kind):
    out = []
    for path in sorted(glob.glob(f'{ROOT}/content/{kind}/*.txt')):
        got = check.kept(path, open(path, 'rb').read())
        if got:
            out += [{'where': os.path.relpath(path, f'{ROOT}/content')[:-4], **x} if 'where' not in x else {**x, 'where': re.sub(r'^.*?content/|^.*/(?=%s/)' % kind, '', x['where'])} for x in got[0]]
    return out


def pairs(sets, floor, near=2, rare=9):
    """Pairs of word sets that share enough of their weight; a rare word weighs more."""
    n = collections.Counter(w for s in sets for w in s)
    weight = {w: math.log(1 + len(sets) / c) for w, c in n.items()}
    index, seen = collections.defaultdict(list), collections.Counter()
    for i, s in enumerate(sets):
        for w in sorted(s, key=lambda w: n[w])[:rare]:
            if n[w] < 400:
                for j in index[w]:
                    seen[j, i] += 1
                index[w].append(i)
    out = []
    for (i, j), k in seen.items():
        if k >= near:
            both, all_ = sum(weight[w] for w in sets[i] & sets[j]), sum(weight[w] for w in sets[i] | sets[j])
            if both >= floor * all_:
                out.append((both / all_, i, j))
    return sorted(out, reverse=True)


def show(kind, got, items, text):
    print(f'== {kind}: {len(got)} pairs')
    for s, i, j in got:
        a, b = items[i], items[j]
        print(f'{round(100 * s):3}  {a["where"]}  {text(a)[:200]}\n     {b["where"]}  {text(b)[:200]}')


def calls():
    x = load('calls')
    show('calls', pairs([words(r['q'] + ' ' + r['o'][0]) for r in x], .5), x, lambda r: f'{r["q"]} [{r["o"][0]}]')


def rounds():
    x = load('rounds')
    asked, said = [words(r['q']) for r in x], [{norm(a[1]) for a in r['a']} for r in x]
    got = {}
    for s, i, j in pairs(asked, .3, near=1):
        share = len(said[i] & said[j]) / min(len(said[i]), len(said[j]))
        if s >= .72 or share >= .5 or s + share >= .95:
            got[i, j] = max(s, share)
    show('rounds', sorted(((s, i, j) for (i, j), s in got.items()), reverse=True), x, lambda r: f'{r["q"]} ({len(r["a"])} answers: {", ".join(a[1] for a in r["a"][:6])})')


def tetrads():
    x = load('tetrads')
    tiles = [{norm(t) for _, ts in r['g'] for t in ts} for r in x]
    index, seen = collections.defaultdict(list), collections.Counter()
    for i, s in enumerate(tiles):
        for t in s:
            for j in index[t]:
                seen[j, i] += 1
            index[t].append(i)
    got = [(k / 16, i, j) for (i, j), k in seen.items() if k >= 6]
    show('tetrads', sorted(got, reverse=True), x, lambda r: ' / '.join(g[0] for g in r['g']))


def cascade():
    x = load('cascade')
    steps = [[words(o) for o in r['o']] for r in x]
    got = []
    for s, i, j in pairs([words(r['t'] + ' ' + ' '.join(r['o'])) for r in x], .3):
        a, b = sorted((steps[i], steps[j]), key=len)
        same = sum(max(len(p & q) / max(1, len(p | q)) for q in b) >= .4 for p in a) / len(a)
        if s >= .5 or same >= .5:
            got.append((max(s, same), i, j))
    show('cascade', sorted(got, reverse=True), x, lambda r: f'{r["t"]}: {" > ".join(r["o"])}')


def localize():
    x = load('localize')
    show('localize', pairs([words(' '.join(r['c'])) for r in x], .5), x, lambda r: f'{r["s"]}: {" ".join(r["c"])}')


def facts():
    """Only within one topic: the same line about two diseases is no mistake."""
    x = [{'where': c['where'], 'n': c['n'], 't': f[1]} for c in load('cards') for f in c['f']]
    topic = collections.defaultdict(list)
    for i, f in enumerate(x):
        topic[f['n']].append(i)
    got = []
    for of in topic.values():
        sets = {i: words(x[i]['t']) for i in of}
        got += [(len(sets[i] & sets[j]) / max(1, len(sets[i] | sets[j])), i, j) for i in of for j in of if i < j and len(sets[i] & sets[j]) >= .6 * len(sets[i] | sets[j])]
    show('facts', sorted(got, reverse=True), x, lambda f: f'{f["n"]}: {f["t"]}')


if __name__ == '__main__':
    for name in sys.argv[1:] or ['calls', 'rounds', 'tetrads', 'cascade', 'localize', 'facts']:
        globals()[name]()
