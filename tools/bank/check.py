#!/usr/bin/env python3
"""Check question files: format, clues that give the answer away, and whether the cited source really says it.

    python3 tools/bank/check.py content/cards/pulm.restrict.txt [more files]

Prints every problem with its line. "weak" means the cited entry does not contain the words of the fact: cite the entry
that does (look.py grep), or reword the fact, or drop it."""
import functools, hashlib, json, os, re, sys, unicodedata
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import look

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SUBJECTS = set('path physio nutr anat micro pharm behav biochem histo immuno gen stats'.split())
UNITS = {f"{s['key']}.{u['key']}" for s in json.load(open(f'{ROOT}/content/outline.json'))['systems'] for u in s['units']}
KINDS = {'dx', 'drug', 'bug', 'body', 'mol', 'sign', 'idea'}
TRAITS = {
    'dx': [('Cause', 'Genetic|Developmental|Infection|Autoimmune|Tumor|Vascular|Metabolic|Toxic or drug|Injury|Degenerative|Mental health|Unknown or mixed'),
           ('Usual age', 'Newborn|Child|Young adult|Middle age|Older adult|Any age'), ('Sex', 'More men|More women|Either'),
           ('Pace', 'Sudden|Days to weeks|Months to years|Comes and goes'),
           ('Inheritance', 'Autosomal dominant|Autosomal recessive|X-linked|Mitochondrial|Not single-gene')],
    'drug': [('Used for', 'Heart and vessels|Kidney and fluid|Blood|Infection|Cancer|Immune and joints|Hormones|Lungs and allergy|Gut|Brain and nerves|Mental health|Eye|Reproduction|Bone|Poisoning'),
             ('Acts on', 'Receptor|Enzyme|Ion channel|Transporter|DNA or RNA|Ribosome|Cell wall or membrane|Microtubule|Free protein or cytokine|Chemical in the body'),
             ('Effect', 'Blocks|Activates|Replaces|Binds and removes|Damages|Changes release'),
             ('Given by', 'Mouth|Injection|Mouth or injection|Inhaled|On skin or eye'),
             ('Leaves by', 'Kidney|Liver|Kidney and liver|Breakdown in blood or tissue|Not absorbed'),
             ('Harm to know', 'Liver|Kidney|Heart rhythm|Low blood pressure|High blood pressure|Heart failure|Bone marrow|Bleeding|Clotting|Skin|Gut|Nerves|Brain and mind|Hearing|Eyes|Lungs|Sugar, weight or lipids|Electrolytes|Muscle|Bone|Infection|Allergy|Fetus|Hormones|Few'.replace(', ', '; '))],
}
TRAITS['multi.bacteria'] = [('Gram stain', 'Positive|Negative|Not visible|Acid-fast|Variable'), ('Shape', 'Rod|Coccobacillus|Cocci|Spiral or comma|Spirochete|Filament|No cell wall'),
    ('Oxygen', 'Facultative|Aerobe|Anaerobe|Depends on host|Microaerophile'), ('Lives', 'Outside cells|Inside or out|Only inside cells'),
    ('Spread', 'Own flora|Swallowed|Environment|Droplets|Animals|Bug bite|Sex|Skin contact|Birth')]
TRAITS['multi.virus'] = [('Genome', 'RNA|DNA'), ('Strand', 'Single, positive|Double|Single, negative|Single'), ('Envelope', 'Yes|No'), ('Capsid', 'Icosahedral|Helical|Complex|Conical'),
    ('Spread', 'Droplets|Blood or sex|Swallowed|Bug bite|Saliva|Animals|Skin contact'), ('US vaccine', 'None|Not live|Live|More than one kind')]
TRAITS['multi.fungi'] = TRAITS['multi.parasite'] = [('Kind', 'Protozoan|Roundworm|Dimorphic fungus|Yeast|Mold|Tapeworm|Fluke|Mite or louse'),
    ('Gets in by', 'Swallowed|Bug bite|Inhaled|Skin|Own flora|Up the nose|Sex'),
    ('Main target', 'Gut|Lungs|Skin|Brain|Blood|Liver and spleen|Skin and eyes|Skin or mucosa|Sinuses and brain|Heart|Genital tract|Muscle|Liver and eyes|Lymph vessels|Liver and lungs|Bladder|Bile ducts'),
    ('Where', 'Worldwide|Tropics|United States|Africa|Latin America|Asia'),
    ('Treatment', 'Azole or amphotericin|Albendazole or mebendazole|Metronidazole or tinidazole|Albendazole or praziquantel|Praziquantel|Other antiparasitic|Antimalarial|Ivermectin|Diethylcarbamazine|Permethrin|Trimethoprim-sulfamethoxazole|Terbinafine|Nitazoxanide|Sulfadiazine and pyrimethamine|Atovaquone and azithromycin')]


# Filed as organisms, but no value of the parasite or virus columns is true of them.
PLAIN = {'Kissing bug', 'Tsetse fly', 'Anopheles', 'Sandfly', 'Bacteriophage'}


def traits_for(t):
    if t.get('n') in PLAIN:
        return None
    return TRAITS.get(t['k']) if t['k'] != 'bug' else TRAITS.get(t.get('u', [''])[0])


GENERIC = set('''disease diseases syndrome disorder disorders acute chronic primary secondary tertiary congenital familial hereditary
idiopathic infection infections type cell cells tumor tumors cancer carcinoma deficiency artery arteries vein veins nerve nerves muscle muscles ligament gland
glands duct valve bone bones node nodes superior inferior anterior posterior medial lateral left right deep superficial common internal
external major minor long short small large great lesser greater first second third fourth fifth sixth seventh eighth ninth tenth factor protein
proteins hormone receptor receptors enzyme acid acids drug drugs agent agents inhibitor inhibitors blocker blockers agonist agonists antagonist antagonists antibody antibodies
virus viruses bacteria fungus system tissue membrane layer body reflex sign test reaction phase stage index rate ratio level levels benign malignant
invasive adult child childhood infant neonatal newborn blood heart kidney renal liver hepatic lung pulmonary brain spinal cord bowel stomach skin joint pain failure
injury syndromes associated induced related human simple complex loss high low normal abnormal group class study studies error bias value the and with from'''.split())
STOP = set('''the a an of and or with in to by from for on at as is are was were be been it its this that these those than then but not no nor so if into over under after
before during while when where which who whom whose what how can could may might must will would has have had do does did done one two three many more most much few less least very
often usually usual commonly rarely rare typical typically classic classically known called named seen found gives give given makes make made shows show shown causes cause caused causing due
leads lead led leading people person patients patient men women man woman first second only also both each other another such any all some same like about across through
between among within without against until since because up down out off per via there here their them they he she his her him you your needs need used use uses using
help helps helped keep keeps kept take takes taken get gets set sets part parts main chief key point new old later early sign signs symptom symptoms disease disorder condition
treat treats treated treatment therapy drug drugs raises raise raised lowers lower lowered high low higher lower comes come goes go turns turn left right side sides
half third quarter time times day days week weeks month months year years hour hours minute minutes least best worst better worse alone together still even just'''.split())
GREEK = dict(zip('αβγδεζηθκλμµνπρστφχψω', 'alpha beta gamma delta epsilon zeta eta theta kappa lambda mu mu nu pi rho sigma tau phi chi psi omega'.split()))
problems, notes = [], []


def norm(s):
    s = unicodedata.normalize('NFKD', s.lower())
    s = ''.join(GREEK.get(c, c) for c in s if not unicodedata.combining(c))
    return re.sub(r'[^a-z0-9]+', ' ', re.sub(r"['’`]", '', s)).strip()


def bad(where, msg):
    problems.append(f'{where}: {msg}')


@functools.lru_cache(maxsize=4000)
def source(code):
    d = look.get(code)
    if not d:
        return None
    t = norm(d[1] + ' ' + d[3] + ' ' + (d[4] if code[0] == 'W' else ''))
    ws = set(t.split())
    return t, ws, {w[:5] for w in ws if len(w) > 4}


def supported(text, codes):
    """Share of the meaningful words of a fact that the cited entries contain."""
    src = [source(c) for c in codes]
    src = [s for s in src if s]
    ws = [w for w in norm(text).split() if w not in STOP and (len(w) > 1 or w.isdigit())]
    if not src or not ws:
        return 1.0 if src else 0.0, []
    miss = [w for w in ws if not any(w in s[1] or len(w) > 4 and w[:5] in s[2] for s in src)]
    return 1 - len(miss) / len(ws), miss


def says(names, codes):
    """Is one of these names written anywhere in the cited entries?"""
    for c in codes:
        s = source(c)
        for n in names:
            k = norm(n)
            if s and k and (f' {k} ' in f' {s[0]} ' or f' {k}s ' in f' {s[0]} ' or k.endswith('s') and f' {k[:-1]} ' in f' {s[0]} '):
                return True
    return False


def cut_codes(line, where):
    text, _, tail = line.rpartition(' ~')
    if not text:
        return line.lstrip('~ ').strip(), [] if not line.startswith('~') else check_codes(line[1:].split(), where)
    return text.strip(), check_codes(tail.split(), where)


def check_codes(codes, where):
    for c in codes:
        if not re.match(r'^[WOMNDH]:\S+$', c):
            bad(where, f'"{c}" is not a source code')
        elif not source(c):
            bad(where, f'no source entry {c} (look.py find)')
    return [c for c in codes if re.match(r'^[WOMNDH]:\S+$', c) and source(c)]


NAME = re.compile(r'^(.*?)(?:\s*\{(.*)\})?$')


def names_of(cell):
    n, al = NAME.match(cell.strip()).groups()
    return n.strip(), [a.strip() for a in re.split(r',(?=\s|$)', al or '') if a.strip()]   # 45,X and 1,25-dihydroxyvitamin D are one name each


def tight(where, al):
    for a in al:
        if re.search(r'[^\W\d_]{3},[^\W\d_]{3}', a):
            bad(where, f'put a space after the comma: {a}')


def leaks(text, name, aliases):
    t = f' {norm(text)} '
    for n in [name] + aliases:
        k = norm(n)
        if len(k) > 2 and f' {k} ' in t:
            return n
    for w in norm(re.sub(r'\(.*?\)', '', name)).split():
        if len(w) > 4 and w not in GENERIC and re.search(rf' {re.escape(w[:max(5, len(w) - 3)])}', t):
            return w
    return None


def tags(where, subj, unit, y):
    ds = subj.split()
    if not ds or not set(ds) <= SUBJECTS:
        bad(where, f'subjects must come from {sorted(SUBJECTS)}: "{subj}"')
    for u in unit.split() or ['']:
        if u not in UNITS:
            bad(where, f'"{u}" is not a unit in content/outline.json')
    if y not in ('H', 'L'):
        bad(where, f'yield must be H or L, not "{y}"')
    return ds


def rows(path):
    with open(path, encoding='utf8') as f:
        for i, line in enumerate(f, 1):
            line = line.rstrip()
            if line and not line.startswith('#'):
                yield i, line


# ---------------------------------------------------------------- topics: Name {aliases} | kind | subjects | yield | also units | codes
def topics(path):
    out, unit, seen = [], os.path.basename(path)[:-4], {}
    if unit not in UNITS:
        bad(path, f'file name must be a unit: {unit}')
    for i, line in rows(path):
        w, p = f'{path}:{i}', [x.strip() for x in line.split(' | ')]
        if len(p) != 6:
            bad(w, f'{len(p)} fields, need 6')
            continue
        name, al = names_of(p[0])
        tight(w, al)
        if p[1] not in KINDS:
            bad(w, f'kind must be one of {sorted(KINDS)}')
        ds = tags(w, p[2], unit, p[3])
        more = [] if p[4] == '-' else p[4].split()
        for u in more:
            if u not in UNITS or u == unit:
                bad(w, f'also-unit "{u}" is not another unit')
        codes = [] if p[5] == '-' else check_codes(p[5].split(), w)
        auto = [c for n in [name] + al for (c,) in look.db.execute('select id from doc where name=? collate nocase', (n,)) if c[0] in 'WMND']
        codes = list(dict.fromkeys(codes + auto))
        if not codes:
            bad(w, f'no source entry is called "{name}": add a code (look.py find)')
        for n in [name] + al:
            if norm(n) in seen and seen[norm(n)] != name:
                bad(w, f'"{n}" is already used by {seen[norm(n)]}')
            seen[norm(n)] = name
        if len(name) > 48:
            bad(w, f'name is {len(name)} letters')
        out.append({'n': name, 'al': al, 'k': p[1], 'd': ds, 'y': p[3], 'u': [unit] + more, 'src': codes})
    return out


# ---------------------------------------------------------------- cards: @ Name / = traits / level fact ~codes / > line ~codes
def cards(path, known=None):
    out, cur = [], None
    known = known if known is not None else all_topics()
    for i, line in rows(path):
        w = f'{path}:{i}'
        if line.startswith('@'):
            name = names_of(line[1:])[0]
            t = known.get(norm(name))
            if not t:
                bad(w, f'"{name}" is not in content/topics')
            cur = {'n': name, 't': t or {'al': [], 'k': 'dx', 'n': name}, 'f': [], 'c': [], 'where': w}
            out.append(cur)
        elif not cur:
            bad(w, 'line before the first @')
        elif line.startswith('='):
            cur['v'] = [x.strip() for x in line[1:].split(' | ')]
            cols = traits_for(cur['t'])
            if not cols:
                bad(w, 'only dx, drug and bug topics have a trait line')
            elif len(cur['v']) != len(cols):
                bad(w, f'{len(cur["v"])} traits, need {len(cols)}: {", ".join(c for c, _ in cols)}')
            else:
                for (c, vals), v in zip(cols, cur['v']):
                    if v not in vals.split('|') and v != 'Varies':
                        bad(w, f'{c} cannot be "{v}": {vals}|Varies')
        elif line.startswith('! '):
            cur['x'] = [x.strip() for x in line[2:].split(',') if x.strip()]
            mine = {norm(n) for n in [cur['t']['n']] + cur['t']['al']}
            if not 4 <= len({norm(x) for x in cur['x']}) <= 6 or any(norm(x) in mine for x in cur['x']) or max(map(len, cur['x'])) > 48:
                bad(w, 'needs four to six different look-alikes, none of them the topic itself, at most 48 letters each')
        elif line.startswith('+ '):
            text = line[2:].strip()
            hit = leaks(text, cur['t']['n'], cur['t']['al'])
            if hit:
                bad(w, f'gives away "{hit}": {text[:70]}')
            if not 12 <= len(text) <= 150:
                bad(w, f'case line is {len(text)} letters, need 12 to 150')
            cur['c'].append(text)
        elif line.startswith('>') or re.match(r'^[1-5] ', line):
            text, codes = cut_codes(line[1:].strip(), w)
            if not codes:
                bad(w, 'no source code after ~')
            hit = None if line.startswith('>') else leaks(text, cur['t']['n'], cur['t']['al'])
            if hit:
                bad(w, f'gives away "{hit}": {text[:70]}')
            share, miss = supported(text, codes)
            if codes and share < 0.5:
                bad(w, f'weak: cited entry lacks {", ".join(miss[:7])}: {text[:80]}')
            n = len(text)
            if line.startswith('>'):
                cur['why'] = text
                if n > 200:
                    bad(w, f'teaching line is {n} letters, at most 200')
            else:
                if not 12 <= n <= 125:
                    bad(w, f'fact is {n} letters, need 12 to 125')
                cur['f'].append([int(line[0]), text, codes])
        else:
            bad(w, f'cannot read: {line[:60]}')
    for c in out:
        k = c['t']['k']
        lv = [f[0] for f in c['f']]
        if len(lv) < 7:
            bad(c['where'], f'{c["n"]}: only {len(lv)} facts, need at least 7')
        if sum(x > 3 for x in lv) < 2 or sum(x < 4 for x in lv) < 3:
            bad(c['where'], f'{c["n"]}: needs 2 or more facts at level 4 to 5 and 3 or more at level 1 to 3 (has {sorted(lv)})')
        if traits_for(c['t']) and 'v' not in c:
            bad(c['where'], f'{c["n"]}: no trait line')
        if 'why' not in c:
            bad(c['where'], f'{c["n"]}: no > teaching line')
        if 'x' not in c:
            bad(c['where'], f'{c["n"]}: no ! line with look-alikes')
        if len(c['c']) % 5 or k == 'dx' and not c['c'] or k != 'dx' and c['c']:
            bad(c['where'], f'{c["n"]}: {len(c["c"])} case lines; a dx topic needs one or two cases of exactly five + lines, other kinds none')
        cited = list(dict.fromkeys([x for f in c['f'] for x in f[2]] + c['t'].get('src', [])))
        for j in range(0, len(c['c']) - 4, 5):
            share, miss = supported(' '.join(c['c'][j:j + 5]), cited)
            if share < 0.4:
                bad(c['where'], f'{c["n"]}, case {j // 5 + 1}: weak: cited entries lack {", ".join(miss[:9])}')
        for a in range(len(c['f'])):
            for b in range(a):
                x, y = set(norm(c['f'][a][1]).split()) - STOP, set(norm(c['f'][b][1]).split()) - STOP
                if x and y and len(x & y) / min(len(x), len(y)) > 0.75:
                    bad(c['where'], f'{c["n"]}: two facts say the same: "{c["f"][a][1][:50]}" and "{c["f"][b][1][:50]}"')
    return out


# ---------------------------------------------------------------- records that start with @id | ...
def records(path, fields, lines=None):
    cur = None
    for i, line in lines if lines is not None else rows(path):
        w = f'{path}:{i}'
        if line.startswith('@'):
            if cur:
                yield cur
            p = [x.strip() for x in line[1:].split(' | ')]
            if len(p) != fields:
                bad(w, f'{len(p)} fields after @, need {fields}')
                cur = None
                continue
            cur = {'id': p[0], 'd': tags(w, p[1], p[2], p[3]), 'u': p[2], 'y': p[3], 'head': p[4:], 'body': [], 'why': '', 'src': [], 'where': w}
            if not re.match(r'^[a-z0-9_]{2,40}$', p[0]):
                bad(w, f'id "{p[0]}" must be small letters, digits and _')
        elif cur is None:
            bad(w, f'line outside a record: {line[:50]}')
        elif line.startswith('>'):
            cur['why'] = line[1:].strip()
        elif line.startswith('~'):
            cur['src'] = check_codes(line[1:].split(), w)
        else:
            cur['body'].append((w, line))
    if cur:
        yield cur


def common(r, need=True):
    if not r['why']:
        bad(r['where'], 'no > teaching line')
    elif len(r['why']) > 260:
        bad(r['where'], f'teaching line is {len(r["why"])} letters, at most 260')
    if need and not r['src']:
        bad(r['where'], 'no ~ source line')


def rounds(path):
    out = []
    for r in records(path, 5):
        common(r)
        r['q'], r['a'], owner, tiers, lost = r['head'][0], [], {}, [], []
        for w, line in r['body']:
            m = re.match(r'^([1-5]): (.+)$', line)
            if not m:
                bad(w, f'cannot read: {line[:60]}')
                continue
            for cell in m[2].split(' | '):
                name, al = names_of(cell)
                tight(w, al)
                # {=wording} is how the source puts it. It proves the answer but is not one itself: "No pacifier {=pacifier}".
                for a, b in zip(al, al[1:]):   # a comma inside the quoted words would turn their second half into an accepted answer
                    x, y = norm(a).split(), norm(b).split()
                    if a[0] == '=' != b[0] and not set(y) <= set(x) and norm(b) != ''.join(w[0] for w in x) and says([f'{a} {b}'], r['src']):
                        bad(w, f'leave out the comma in the quoted wording "{a[1:]}, {b}"')
                proof, al = [a[1:].strip() for a in al if a[0] == '='], [a for a in al if a[0] != '=']
                if '{' in name or '}' in name or not name:
                    bad(w, f'bad answer: {cell[:50]}')
                    continue
                for n in [name] + al:
                    if owner.get(norm(n), name) != name:
                        bad(w, f'"{n}" belongs to both {owner[norm(n)]} and {name}')
                    owner[norm(n)] = name
                if not says([name] + al + proof, r['src']):
                    lost.append(name)
                tiers.append(int(m[1]))
                r['a'].append([int(m[1]), name, al])
        if len(r['a']) < 8:
            bad(r['where'], f'{len(r["a"])} answers, need at least 8')
        if tiers.count(1) < 1 or len(set(tiers)) < 3:
            bad(r['where'], 'needs a common answer (tier 1) and at least three tiers')
        if lost:
            bad(r['where'], f'weak: not named in the cited entries: {", ".join(lost)}')
        if not r['q'].startswith('Name '):
            bad(r['where'], 'prompt must start with "Name "')
        out.append(r)
    return out


def tetrads(path):
    out = []
    for r in records(path, 4):
        common(r)
        r['g'], lost = [], []
        for w, line in r['body']:
            label, _, rest = line.partition(': ')
            ts = [t.strip() for t in rest.split(' | ')]
            if len(ts) != 4 or not label:
                bad(w, f'{len(ts)} tiles in "{label[:40]}", need 4')
            for t in ts:
                if len(t) > 30:
                    bad(w, f'tile too long: {t}')
                if leaks(label, t, []) and len(t) > 4:
                    bad(w, f'group name contains the tile {t}')
                if not says([t], r['src']) and supported(t, r['src'])[0] < 0.99:
                    lost.append(t)
            r['g'].append([label, ts])
        flat = [norm(t) for _, ts in r['g'] for t in ts]
        if len(r['g']) != 4 or len(set(flat)) != 16:
            bad(r['where'], f'{len(r["g"])} groups with {len(set(flat))} different tiles, need 4 and 16')
        if lost:
            bad(r['where'], f'weak: not named in the cited entries: {", ".join(lost)}')
        out.append(r)
    return out


def cascade(path):
    out = []
    for r in records(path, 5):
        common(r)
        r['t'], r['o'] = r['head'][0], [x for _, x in r['body']]
        if not 5 <= len(r['o']) <= 8 or len(set(r['o'])) != len(r['o']):
            bad(r['where'], f'{len(r["o"])} steps, need 5 to 8 different ones')
        for w, s in r['body']:
            if len(s) > 60:
                bad(w, f'step is {len(s)} letters, at most 60')
            if re.match(r'^(\d|[a-z]\)|first|second|third|finally|last)\b', s, re.I) and not re.match(r'^\d+[,-]', s):
                bad(w, f'step gives its place away: {s}')
            share, miss = supported(s, r['src'])
            if r['src'] and share < 0.5:
                bad(w, f'weak: cited entry lacks {", ".join(miss[:6])}: {s}')
        out.append(r)
    return out


def localize(path):
    out, m = [], None
    lines = list(rows(path))
    sites, levels, attrs = {}, [], []
    for i, line in lines:
        w = f'{path}:{i}'
        if line.startswith('%map '):
            p = [x.strip() for x in line[5:].split(' | ')]
            m = {'key': p[0], 'label': p[1], 'axis': p[2], 'attrs': p[3:], 'levels': [], 'sites': []}
            attrs = p[3:]
            if not 2 <= len(attrs) <= 3:
                bad(w, 'a map needs 2 or 3 attribute columns')
        elif line.startswith('%levels '):
            levels = m['levels'] = [x.strip() for x in line[8:].split(' | ')]
            if not 6 <= len(levels) <= 14:
                bad(w, f'{len(levels)} levels, need 6 to 14')
        elif line.startswith('%site '):
            p = [x.strip() for x in line[6:].split(' | ')]
            if len(p) != 3 + len(attrs):
                bad(w, f'{len(p)} fields in site, need {3 + len(attrs)}')
                continue
            name, al = names_of(p[1])
            tight(w, al)
            if not p[2].isdigit() or not 1 <= int(p[2]) <= len(levels):
                bad(w, f'level {p[2]} is off the map')
            sites[p[0]] = (name, al)
            m['sites'].append({'k': p[0], 'n': name, 'al': al, 'l': int(p[2]) if p[2].isdigit() else 1, 'v': p[3:]})
    if not m:
        bad(path, 'no %map line')
        return None, []
    for r in records(path, 5, [x for x in lines if not x[1].startswith('%')]):
        common(r)
        r['s'], r['c'] = r['head'][0], [x for _, x in r['body']]
        if r['s'] not in sites:
            bad(r['where'], f'unknown site {r["s"]}')
            continue
        if not 4 <= len(r['c']) <= 5:
            bad(r['where'], f'{len(r["c"])} clues, need 4 or 5')
        for w, c in r['body']:
            hit = leaks(c, sites[r['s']][0], sites[r['s']][1])
            if hit:
                bad(w, f'gives away "{hit}": {c[:60]}')
            if len(c) > 130:
                bad(w, f'clue is {len(c)} letters, at most 130')
        share, miss = supported(' '.join(r['c']), r['src'])
        if r['src'] and share < 0.45:
            bad(r['where'], f'weak: cited entries lack {", ".join(miss[:9])}')
        out.append(r)
    m['items'] = out
    return m, out


# ---------------------------------------------------------------- calls: stem | right | wrong | wrong | wrong | why | subject | yield | codes
def calls(path):
    out, seen = [], set()
    unit = os.path.basename(path)[:-4]
    if unit not in UNITS:
        bad(path, f'file name must be a unit: {unit}')
    for i, line in rows(path):
        w, p = f'{path}:{i}', [x.strip() for x in line.split(' | ')]
        if len(p) != 9:
            bad(w, f'{len(p)} fields, need 9')
            continue
        q, opts, why = p[0], p[1:5], p[5]
        tags(w, p[6], unit, p[7])
        codes = check_codes(p[8].split(), w)
        if not codes:
            bad(w, 'no source code')
        if not 20 <= len(q) <= 230:
            bad(w, f'question is {len(q)} letters, need 20 to 230')
        if len({norm(o) for o in opts}) != 4 or max(map(len, opts)) > 64:
            bad(w, 'needs four different options of at most 64 letters')
        if not 20 <= len(why) <= 240:
            bad(w, f'explanation is {len(why)} letters, need 20 to 240')
        if leaks(q, opts[0], []) and not any(leaks(q, o, []) for o in opts[1:]):
            bad(w, f'question gives away "{opts[0]}"')
        if len(opts[0]) > 14 and len(opts[0]) > 1.7 * max(map(len, opts[1:])):
            bad(w, 'right option is much longer than the others')
        if re.search(r'\b(all|none) of the above\b|\bEXCEPT\b', line, re.I):
            bad(w, 'no "all of the above", "none of the above" or "except"')
        share, miss = supported(opts[0] + ' ' + why, codes)
        if codes and share < 0.5:
            bad(w, f'weak: cited entries lack {", ".join(miss[:7])}: {q[:60]}')
        if norm(q) in seen:
            bad(w, 'same question twice')
        seen.add(norm(q))
        out.append({'q': q, 'o': opts, 'why': why, 'd': p[6].split(), 'u': unit, 'y': p[7], 'src': codes})
    return out


def all_topics():
    """name -> topic, from content/topics.json (written by merge_topics.py)."""
    p = f'{ROOT}/content/topics.json'
    return {norm(t['n']): {**t, 'src': t['c']} for t in json.load(open(p, encoding='utf8'))} if os.path.exists(p) else {}


TYPES = {'topics': topics, 'cards': cards, 'rounds': rounds, 'tetrads': tetrads, 'cascade': cascade, 'localize': localize, 'calls': calls}


# Results are kept in .cache/ until the file or a rule changes, so that tools/build.py need not check again what a writer just checked.
def place(path, body):
    rules = b''.join(open(f'{ROOT}/tools/bank/{f}.py', 'rb').read() for f in ('check', 'look'))
    return f'{ROOT}/.cache/check/{hashlib.sha1(rules + path.encode() + body).hexdigest()}.json'


def kept(path, body):
    try:
        with open(place(path, body), encoding='utf8') as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def keep(kind, path, body, got, found):
    """The items of one file that passed every check, its problems, and the map of a "localize" file. A problem names its line;
    it belongs to the last item that starts at or above it."""
    extra, items = got if kind == 'localize' else (None, got)
    at = lambda w: int(w.rsplit(':', 1)[-1]) if w.rsplit(':', 1)[-1].isdigit() else 0
    starts = sorted((at(x.get('where', '')), k) for k, x in enumerate(items))
    ill = set()
    for p in found:
        m = re.match(re.escape(path) + r':(\d+): ', p)
        line = int(m[1]) if m else 0
        hit = [k for s, k in starts if s <= line]
        if hit and starts[0][0]:
            ill.add(hit[-1])
    out = [[x for k, x in enumerate(items) if k not in ill], [p.replace(ROOT + '/', '') for p in found], {k: extra[k] for k in ('key', 'label', 'axis', 'attrs', 'levels', 'sites')} if extra and items else None]
    out = json.loads(json.dumps(out, ensure_ascii=False))
    if open(path, 'rb').read() == body:
        store = place(path, body)
        os.makedirs(os.path.dirname(store), exist_ok=True)
        with open(f'{store}.{os.getpid()}', 'w', encoding='utf8') as f:
            json.dump(out, f, ensure_ascii=False)
        os.replace(f'{store}.{os.getpid()}', store)
    return out


if __name__ == '__main__':
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    if sys.argv[1] == '--traits':
        print('Varies is allowed everywhere: when it truly varies, or when no source settles it. A topic with two of them is never the sample itself.')
        for k, cols in TRAITS.items():
            print(k)
            for c, v in cols:
                print(f'   {c}: {v.replace("|", " | ")}')
        sys.exit()
    for path in sys.argv[1:]:
        full, before = os.path.abspath(path), len(problems)
        kind = os.path.basename(os.path.dirname(full))
        if kind not in TYPES:
            sys.exit(f'{path}: the folder must be one of {", ".join(TYPES)}')
        body = open(full, 'rb').read()
        got = TYPES[kind](full)
        if kind != 'topics':
            keep(kind, full, body, got, problems[before:])
        items = got[1] if kind == 'localize' else got
        more = f', {sum(len(c["f"]) for c in items)} facts, {sum(len(c["c"]) // 5 for c in items)} cases' if kind == 'cards' else f', {sum(len(r["a"]) for r in items)} answers' if kind == 'rounds' else ''
        print(f'{path}: {len(items)} {kind}{more}')
    if problems:
        print(f'{len(problems)} problems:')
        print('\n'.join(p.replace(ROOT + '/', '') for p in problems[:120]))
        sys.exit(1)
    print('ok')
