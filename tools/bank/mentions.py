"""Which topics the facts of a topic speak of. Two games live on it: Referral walks from topic to topic along these mentions,
and Dictation leaves one word of a fact out.

    links, gaps = scan(cards)      cards: the entries of the bank as tools/build.py makes them

links[a][b] = (whose fact it is, which fact, its level, where the name of the other topic starts in it and where it ends):
topics a and b are joined by a fact of one that names the other.
gaps[a] = [(which fact, where the word starts, its length)], one gap at most for every fact.

Word lists: content/mentions.txt (names that mean something else as often as not) and content/gaps.txt (words worth asking for).
What readers took out: content/not-links.txt (mentions that mean something else) and content/not-gaps.txt (words not worth asking for
in that fact). content/read-mentions.txt names the topics whose links and gaps have been read. Elsewhere the rules are stricter: only the
main name of a topic makes a link, and a word that readers often took out is not asked for."""
import collections, functools, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from check import norm, ROOT

SHORT, LONG = 5, 9          # letters a word in Dictation may have
POOR = 0.12                 # a word that readers took out more often than this is left alone in topics nobody has read
HUB = 60                    # a topic that is linked to more than this many others would make every way short: Referral leaves it out
TOKEN = re.compile(r"[^\W_]+(?:['’][^\W_]+)*")
one = lambda w: w[:-1] if w.endswith('s') and not w.endswith(('ss', 'us', 'is')) else w


def lists():
    never = {norm(w) for l in open(f'{ROOT}/content/mentions.txt', encoding='utf8') if l[0] != '#' for w in (l.split(',') if ',' in l else l.split())}
    good = collections.defaultdict(set)      # '' holds the words that are good anywhere
    for line in open(f'{ROOT}/content/gaps.txt', encoding='utf8'):
        if line.strip() and line[0] != '#':
            unit, words = line.split(':') if ':' in line else ('', line)
            good[unit].update(map(one, words.split()))
    return never, good


def taken_out(file):
    """Topic -> what readers took out of its facts."""
    rows = [l.rstrip('\n').split(' > ') for l in open(f'{ROOT}/content/{file}.txt', encoding='utf8') if l.strip() and l[0] != '#']
    return {topic: set(rest.split(' | ')) for topic, rest in rows}


def read():
    """The ids of the topics that readers have gone through: {'links': …, 'gaps': …}."""
    done, kind = {}, None
    for line in open(f'{ROOT}/content/read-mentions.txt', encoding='utf8'):
        if line.strip() in ('links', 'gaps'):
            kind = done[line.strip()] = set()
        elif line[0] != '#':
            kind.update(line.split())
    return done


def owners(cards, never):
    """Every name that belongs to one topic only, and the main names."""
    owner, main = collections.defaultdict(set), set()
    for c in cards:
        main.add(norm(c['n']))
        for n in [c['n'], *c['a']]:
            k = norm(n)
            if len(k) > 2 and k not in never:
                owner[k].add(c['i'])
    return {k: next(iter(v)) for k, v in owner.items() if len(v) == 1}, main


def scan(cards):
    never, good = lists()
    owner, main = owners(cards, never)
    named, no_link, no_gap, done = {c['i']: c['n'] for c in cards}, taken_out('not-links'), taken_out('not-gaps'), read()
    reach = collections.defaultdict(lambda: 1)      # how many words the longest name has that starts with this one
    for k in owner:
        first, *rest = k.split()
        reach[one(first)] = max(reach[one(first)], 1 + len(rest))
    plain = functools.lru_cache(None)(norm)
    links, gaps, asked = collections.defaultdict(dict), {}, collections.Counter()
    for c in cards:
        own = {w[:5] for n in [c['n'], *c['a']] for w in norm(n).split()}
        fits = lambda w: any(one(w) in good[u] for u in ['', *c['u']] if u in good)
        mine = []
        for bit, (level, text, _) in enumerate(c['f']):
            spans = [(plain(m[0]), m.start(), m[0]) for m in TOKEN.finditer(text)]
            at, open_ = 0, []
            while at < len(spans):
                word, start, raw = spans[at]
                step, topic = 1, None
                for n in range(min(reach.get(one(word), 1), len(spans) - at), 0, -1):
                    k = ' '.join(s[0] for s in spans[at:at + n])
                    k = None if k in never or one(k) in never else next((x for x in (k, one(k), k + 's') if x in owner), None)
                    if k and at and spans[at - 1][0] == 'non':      # non-Hodgkin lymphoma is not Hodgkin lymphoma
                        k = None
                    # a short other name is an abbreviation: "ACE" is the enzyme, "ace" is not
                    if k and (n > 1 or len(k) > 4 or k in main or sum(x.isupper() or x.isdigit() for x in raw) > 1):
                        step, topic = n, owner[k]
                        break
                if topic and topic != c['i'] and named[topic] not in no_link.get(c['n'], ()) and (c['i'] in done['links'] or one(k) == one(plain(named[topic]))):
                    # of several facts that join two topics, the most telling one is shown
                    end = spans[at + step - 1]
                    for a, b in ((c['i'], topic), (topic, c['i'])):
                        if b not in links[a] or links[a][b][2] < level:
                            links[a][b] = (c['i'], bit, level, start, end[1] + len(end[2]))
                w = raw.lower()
                if step == 1 and level > 1 and SHORT <= len(w) <= LONG and re.fullmatch('[a-z]+', w) and sum(x.isupper() for x in raw) < 2 and w[:5] not in own and (topic or fits(w)):
                    before, after = text[:start], text[start + len(raw):]
                    listed = re.search(r'(,| and| or) $', before) or re.match(r',| (and|or) ', after)
                    if sum(s[0][:5] == w[:5] for s in spans) == 1 and '-' not in before[-1:] + after[:1] and not (listed and level < 4):
                        open_.append((w, start, len(raw)))
                at += step
            if open_:
                # the word that was asked least so far, so that common ones do not crowd out the rest
                w, start, n = min(open_, key=lambda g: (asked[one(g[0])], -len(g[0]), g[1]))
                asked[one(w)] += 1
                if w not in no_gap.get(c['n'], ()):
                    mine.append((bit, start, n))
        if mine:
            gaps[c['i']] = mine
    # how often readers saw a word asked for, and how often they took it out
    text = {c['i']: c for c in cards}
    word = lambda i, gap: one(text[i]['f'][gap[0]][1][gap[1]:gap[1] + gap[2]].lower())
    kept = collections.Counter(word(i, g) for i in gaps if i in done['gaps'] for g in gaps[i])
    out = collections.Counter(one(w) for words in no_gap.values() for w in words)
    usual = sum(out.values()) / (sum(out.values()) + sum(kept.values()))
    poor = {w for w, n in out.items() if (n + 3 * usual) / (n + kept[w] + 3) > POOR}
    for i in [i for i in gaps if i not in done['gaps']]:
        gaps[i] = [g for g in gaps[i] if word(i, g) not in poor]
        if not gaps[i]:
            del gaps[i]
    return links, gaps


def network(links):
    """The topics Referral plays on: no hubs, no dead ends, and every one can be reached from every other."""
    keep = {a for a, d in links.items() if len(d) <= HUB}
    while True:
        ends = {a for a in keep if sum(b in keep for b in links[a]) < 2}
        if not ends:
            break
        keep -= ends
    best = set()
    while keep:
        todo = [keep.pop()]
        part = set(todo)
        while todo:
            for b in links[todo.pop()]:
                if b in keep:
                    keep.discard(b)
                    part.add(b)
                    todo.append(b)
        best = max(best, part, key=len)
    return best
