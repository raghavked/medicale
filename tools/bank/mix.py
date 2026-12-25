"""Tetrads boards put together from what is there already: four Grand Rounds prompts of one unit, four answers of each.

    python3 tools/bank/mix.py [16]      brings every unit that has fewer boards than that nearer to it: content/tetrads/<system>.mix.txt

Exactly one division into four groups must work. The bank says whether a tile could belong to another group as well: the answers of the
other three prompts, their wording (which names what does not count), the facts of the topics they are about, the facts of the tile's own
topic, and answers that many prompts of a sort share (fever, alcohol). At most three tiles of a board may look as if they belonged elsewhere,
and never in a circle: with a tile of A that fits B and one of B that fits A, two divisions would work. What the bank does not know is
for a reader to notice: read every new board before you keep it. Where a unit has too few prompts, one of the four groups comes from
another unit of its system. names.txt holds the short names of prompts whose own words are too long for a group.
Boards that are in the file already stay as they are. Build the site before and after.
"""
import collections, functools, hashlib, itertools, json, os, random, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import check
from check import norm

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
WANT = int(sys.argv[1]) if len(sys.argv) > 1 else 16
USES, LABEL = 4, 60   # boards that one prompt may help to make; letters of a group name
site = lambda name: json.load(open(f'{ROOT}/site/bank/{name}.json', encoding='utf8'))
IX = site('index')

# ---------- a prompt as the name of a group ----------

FIND = '(?:symptom|sign|finding|complication|feature|clue|change|result|problem|effect|behavior|trait|habit|belief)'
W = r"[A-Za-z0-9’'-]+"
LISTED = re.compile(rf'^((?:{W} ){{0,3}}?{FIND}(?:,| or| and)? ?(?:(?:{W} ){{0,4}}?{W}(?:,| or| and) ?)*(?:{W} ){{0,4}}?{W}) (of|in|that|seen in|seen with|from) (.*)$')
CAUSES = re.compile(r'^(?:[A-Za-z-]+ ){0,2}(?:disease|condition|drug|disorder|illness|event|injury|habit|exposure|infection|operation|factor|trait|state|problem|cause|chemical|poison|germ|thing|situation)s?(?:,| or| and).*? that '
                    r'(can .*|raises? .*|lowers? .*|makes? .*|causes? .*|damages? .*|brings? .*|triggers? .*|affects? .*|increases? .*|leads? .*|slows? .*|blocks? .*|worsens? .*)$')


NAMED = dict(l.rstrip('\n').split(' ', 1) for l in open(f'{ROOT}/tools/bank/names.txt', encoding='utf8'))
# What the rules below cannot put in short words needs a line in names.txt.
ODD = re.compile(r'^(?:Feature (?:in|that|from|seen)\b|Condition or situation|Feature of (?:its|a copy)\b|[A-Z][a-z]+ does |An? |The |You |Eleven|People with|Found in|Seen |About|Part of|Drug that is a peptide)|:|\(| which acts$')


DRUGS = set('a an drug drugs class medicine medical hormone substance treatment herb supplement or and not that single'.split())


def label(q):
    t = re.sub(r'\s+', ' ', re.sub(r'[.?!]\s*$', '', re.sub(r'\s*\([^()]*\)', '', q))).strip()
    m = re.match(r'^Name (?:something|anything|someone|a thing) that (?:typically |often |usually )?(.*)$', t)
    thing = bool(m)
    t = m[1] if m else re.sub(r'^Name (?:one of the|an?|one|any|the|something) ', '', t)
    t = re.split(r'[:;.] ', t)[0]
    t = re.sub(r',? (?:such as|like|as after|as in|be it|including|whether|with or without|wanted or not|by number or by name) .*$', '', t)
    t = re.sub(r',? (?:in an? adult or an? \w+|at any age|in people|in the patient or.*|as its main job.*|directly or .*|of any (?:type|kind).*|any type|normal or abnormal|left or right|new or old|old or new|or either)$', '', t)
    if not thing:
        m = LISTED.match(t)
        if m and re.search(' or |, ', m[1]):
            t = {'that': 'feature that ', 'of': 'feature of '}.get(m[2], f'feature {m[2]} ') + m[3]
        else:
            m = CAUSES.match(t)
            kinds = set(re.findall('[a-z]+', t[:m.start(1)].lower())) if m else set()
            t = t if not m else ('drug that ' if 'drug' in kinds and kinds <= DRUGS else '') + m[1]
    t = re.sub(r"^(feature of [^,]+?)(?:, (?!EVALI).*| in a (?:man or a woman|child or an adult)| at any age.*)$", r'\1', t)
    t = re.sub(r'^(?:cause, trigger or risk factor|cause or trigger|cause or risk factor|risk factor or cause)', 'cause', t)
    t = re.sub(r'^(?:adverse effect|unwanted effect|side effect or toxic effect|side effect or harm|harm or side effect)', 'side effect', t).strip()
    return t[:1].upper() + t[1:]


# Which sort of group it is, so that a board is not four lists of symptoms.
SORTS = [('feature', r'feature|symptom|sign|finding|complication|clue|problem|complaint|trait|behavior|thought'), ('cause', r'can |cause|raises|makes|risk|trigger|reason|leads|brings|disease that|condition that|condition,|worsens|damages'),
         ('side effect', r'side effect|harm'), ('drug', r'drug|treatment|antibiotic|antimicrobial|medicine|agent|vaccine|cancer drug'), ('disease', r'disease|disorder|syndrome|infection|cancer|tumor|inherited|birth defect|illness|autosomal|x-linked|kind of|type of'),
         ('germ', r'bacteri|virus|fungus|parasite|germ|microbe|organism|worm')]


def sort_of(l):
    low = l.lower()
    return next((k for k, r in SORTS if re.match(r, low)), low.split()[0])


# ---------- what the bank knows ----------

topics, texts = {}, {}   # every name of a topic -> the topic; topic -> everything the bank says of it
prompts, boards = {}, collections.defaultdict(list)
for s in IX['systems']:
    for c in site('cards-' + s['key']):
        if c['n'] not in texts:
            for n in [c['n']] + c['a']:
                topics.setdefault(norm(n), c['n'])
            texts[c['n']] = f" {norm(json.dumps([c['n'], c['a'], [f[1] for f in c['f']], c.get('x'), c['w'], c.get('c')], ensure_ascii=False))} "
    for p in site('rounds-' + s['key']):
        prompts[p['i']] = p
    for b in site('tetrads-' + s['key']):
        for u in b['u']:
            if b['i'] not in boards[u]:
                boards[u].append(b['i'])
COMMON = {norm(x) for x in 'pain drug drugs cancer tumor disease infection fever stress age aging death surgery blood skin bone brain heart lung kidney liver smoking alcohol child children women men virus bacteria protein enzyme gene cell cells muscle nerve artery vein'.split()}


def subjects(q):
    """The topics a prompt is about: the longest names of topics in its words."""
    ws, got, k = norm(re.sub(r'\([^()]*\)', '', q)).split(), [], 0
    while k < len(ws):
        n = next((n for n in range(min(6, len(ws) - k), 0, -1) if ' '.join(ws[k:k + n]) in topics and (n > 1 or len(ws[k]) > 3 and ws[k] not in COMMON)), 0)
        if n:
            got.append(topics[' '.join(ws[k:k + n])])
        k += n or 1
    return got


def runs(text):
    """Every run of one to five words of a text."""
    ws = text.split()
    return {' '.join(ws[k:k + n]) for n in range(1, 6) for k in range(len(ws) - n + 1)}


GENERIC = set('feature features cause causes caused symptom symptoms finding findings disease diseases disorder condition complication complications drug drugs human blood typical typically inherited normal person people patient severe acute chronic linked structure protein raises lowers makes brings during after before their which other against patients common'.split())
stems = lambda t: {w[:6] for w in norm(t).split() if len(w) > 4 and w not in GENERIC}


class Prompt:
    def __init__(self, p):
        self.p, self.i, self.l = p, p['i'], NAMED.get(p['i']) or label(p['q'])
        self.good = p['i'] in NAMED or len(self.l) <= LABEL and not ODD.search(self.l) and not (self.l.startswith('Feature of') and ' can cause' in self.l)
        self.sort, self.names = sort_of(self.l), {norm(n) for a in p['a'] for n in [a[1], *a[2]]}
        self.about, self.words, self.long = subjects(p['q']), stems(self.l), {n for n in self.names if len(n) > 4}
        self.topics = [f' {norm(t)} ' for t in self.about]
        self.tiles = [Tile(a, p['s']) for a in p['a'] if a[0] < 5 and 2 < len(a[1]) <= 30 and not re.search(r'[:|;]|\(.*\)', a[1]) and not check.leaks(self.l, a[1], [])]


    @functools.cached_property
    def said(self):
        """What its answers, its own words and the facts of its topics say, in runs of words."""
        return set().union(*map(runs, self.names), runs(norm(self.p['q'] + ' ' + self.p['w'])), *(runs(texts[t]) for t in self.about))


class Tile:
    def __init__(self, a, codes):
        self.tier, self.t, self.names, self.codes = a[0], a[1], {norm(n) for n in [a[1], *a[2]]}, codes
        self.long, self.runs = {n for n in self.names if len(n) > 3}, set().union(*map(runs, self.names))
        self.forms = self.long | {n + 's' for n in self.long} | {n[:-1] for n in self.long if n[-1] == 's'}
        own = topics.get(norm(a[1])) or next((topics[n] for n in sorted(self.names) if n in topics), None)
        self.own = texts[own] if own else ''


def fits(tile, q):
    """Could this tile belong to the group of prompt q, as far as the bank knows?"""
    if tile.names & q.names or not tile.names.isdisjoint(EVERYDAY.get(q.sort, ())):
        return True
    if not q.said.isdisjoint(tile.forms) or not tile.runs.isdisjoint(q.long):
        return True
    if tile.own:
        if any(t in tile.own for t in q.topics) or not q.about and q.words and all(' ' + w in tile.own for w in q.words):
            return True
    return False


# ---------- putting four together ----------

ALL = [Prompt(p) for p in prompts.values()]
# Answers that a tenth of all prompts of a sort share would fit there even if this one prompt does not list them.
EVERYDAY = {s: {n for n, k in collections.Counter(n for p in ALL if p.sort == s for n in p.names).items() if k >= max(15, m / 10)} for s, m in collections.Counter(p.sort for p in ALL).items()}
ALL = [p for p in ALL if p.good and len(p.tiles) > 5]
clash = {}


def free(p, q):
    """The tiles of p that cannot be mistaken for tiles of q."""
    if (p.i, q.i) not in clash:
        clash[p.i, q.i] = {t.t for t in p.tiles if not fits(t, q) and not check.leaks(q.l, t.t, [])}
    return clash[p.i, q.i]


def apart(p, q):
    """Two groups that a player can tell from each other: not the same question in other words, and most answers fit only one."""
    same = set(p.about) & set(q.about) or len(p.words & q.words) > 1 or p.words and p.words == q.words
    return not (p.sort == q.sort and same) and len(free(p, q)) + len(free(q, p)) >= .6 * (len(p.tiles) + len(q.tiles))


def round_trip(ways):
    """Do these ways from group to group lead back to where they started?"""
    left = set(ways)
    while True:
        end = {b for _, b in left} - {a for a, _ in left}
        if not end:
            return bool(left)
        left = {w for w in left if w[1] not in end}


def mix(unit, want):
    rand = random.Random(f'mix {unit}')
    mine, near = ([p for p in ALL if (unit in p.p['u']) == own and (own or any(u.startswith(unit.split('.')[0] + '.') for u in p.p['u']))] for own in (True, False))
    use, spent, sets, out = collections.Counter(), collections.Counter(), [], []
    near = rand.sample(near, min(len(near), 40))
    for guest, sorts in ((False, 3), (False, 2), (True, 3), (True, 2)):
        fours, tried = [], 0 if len(out) < want else 1e9
        while len(fours) < 1500 and tried < 12000 and len(mine) >= 4 - guest:
            tried += 1
            f = rand.sample(mine, 4 - guest) + ([rand.choice(near)] if guest and near else [])
            if len(f) == 4 and len({p.sort for p in f}) >= sorts and all(apart(p, q) for p, q in itertools.combinations(f, 2)):
                fours.append(f)
        while len(out) < want and fours:
            fours = [f for f in fours if all(use[p.i] < USES for p in f) and all(len({p.i for p in f} & s) < 3 for s in sets)]
            fours.sort(key=lambda f: sum(use[p.i] ** 2 for p in f))
            for f in fours[:150]:
                g, names, ways, looks = [], set(), set(), 0
                for k, p in enumerate(f):
                    also = {t.t: [(k, j) for j, q in enumerate(f) if q is not p and t.t not in free(p, q)] for t in p.tiles}
                    left = [t for t in p.tiles if len(also[t.t]) < 2]
                    rand.shuffle(left)
                    left.sort(key=lambda t: (len(also[t.t]), spent[p.i, t.t], max(0, t.tier - 2), len(t.t) > 22))
                    got = []
                    for t in left:
                        if len(got) < 4 and looks + len(also[t.t]) < 4 and not round_trip(ways | set(also[t.t])) \
                                and not any(f' {a} ' in f' {b} ' or f' {b} ' in f' {a} ' for a in t.long | {norm(t.t)} for b in names) and check.says([t.t], t.codes):
                            got.append(t)
                            names |= t.names
                            ways |= set(also[t.t])
                            looks += len(also[t.t])
                    if len(got) < 4 or not any(t.tier < 3 for t in got):
                        break
                    g.append((p, got))
                if len(g) == 4:
                    for p, ts in g:
                        use[p.i] += 1
                        spent.update((p.i, t.t) for t in ts)
                    sets.append({p.i for p in f})
                    out.append(g)
                    break
            else:
                break
    return out


def write(unit, g):
    """One board in the format of tools/bank/WRITING.md."""
    codes = []
    for p, ts in g:   # the fewest entries that name all four
        left = {t.t for t in ts}
        while left:
            best = max(p.p['s'], key=lambda c: sum(check.says([t], [c]) for t in left))
            left -= {t for t in left if check.says([t], [best])}
            codes += [best] * (best not in codes)
    d = collections.Counter(x for p, _ in g for x in p.p['d'])
    tiles = [norm(t.t) for _, ts in g for t in ts]
    why = max((p.p['w'] for p, _ in g), key=lambda w: (sum(f' {t} ' in f' {norm(w)} ' for t in tiles), -len(w)))
    name = 'x_' + hashlib.sha256(' '.join(sorted(tiles)).encode()).hexdigest()[:8]
    y = 'H' if sum(p.p['y'] == 'H' for p, _ in g) > 1 else 'L'
    return '\n'.join([f"@{name} | {' '.join(k for k, _ in d.most_common(3))} | {unit} | {y}", *(f"{p.l}: {' | '.join(t.t for t in ts)}" for p, ts in g), f'> {why}', '~ ' + ' '.join(codes)]) + '\n'


def system(key):
    path, made = f'{ROOT}/content/tetrads/{key}.mix.txt', 0
    had = open(path, encoding='utf8').read() if os.path.exists(path) else ''
    text, s = had, next(s for s in IX['systems'] if s['key'] == key)
    for k, _ in s['units']:
        unit = f'{key}.{k}'
        for g in mix(unit, max(0, WANT - len(boards[unit]))):
            text += ('\n' if text else '') + write(unit, g)
            made += 1
    if text != had:
        open(path, 'w', encoding='utf8').write(text)
    return key, made


if __name__ == '__main__':
    import multiprocessing
    with multiprocessing.get_context('fork').Pool(4) as pool:
        got = dict(pool.imap_unordered(system, [s['key'] for s in IX['systems']], chunksize=1))
    print(sum(got.values()), 'boards:', ', '.join(f'{k} {n}' for k, n in got.items()))
