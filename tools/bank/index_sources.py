#!/usr/bin/env python3
"""Turn the downloaded references into one searchable file, so a question can be checked against its source.

    python3 -I tools/bank/index_sources.py SOURCES_DIR INDEX.db

SOURCES_DIR holds the OpenStax book repositories (osbooks-*), and data/ with mesh, meshtree, ncit, doid, hpo and wiki.
Every passage gets a short code that the bank cites:
  W:Title        an encyclopedia article            O:book/page   an OpenStax textbook section
  M:D012507      an NLM MeSH entry                  N:C515        an NCI Thesaurus entry
  D:0050700      a Disease Ontology entry           H:OMIM:154700 a disease in the Human Phenotype Ontology"""
import collections, glob, html, json, os, re, sqlite3, sys
import xml.etree.ElementTree as ET

src, out = sys.argv[1], sys.argv[2]
if os.path.exists(out):
    sys.exit(f'{out} already exists: choose a new name')
db = sqlite3.connect(out)
db.executescript('''pragma journal_mode=off; pragma synchronous=off;
create table doc(id text primary key, name text, url text, body text, extra text);
create virtual table ft using fts5(name, body, content='doc', tokenize='porter unicode61');''')
count = collections.Counter()


def add(rows, kind):
    n = 0
    for r in rows:
        db.execute('insert or ignore into doc values(?,?,?,?,?)', r)
        n += 1
    db.commit()
    count[kind] = n


# ---- OpenStax
BOOKS = {'anatomy-and-physiology-2e', 'microbiology', 'biology-2e', 'pharmacology', 'nutrition', 'population-health',
         'psychology-2e', 'introduction-behavioral-neuroscience', 'lifespan-development', 'introductory-statistics-2e',
         'chemistry-2e', 'organic-chemistry'}
CN = '{http://cnx.rice.edu/cnxml}'
SKIP = {'media', 'metadata', 'exercise', 'problem', 'solution', 'image'}


def text_of(el, out):
    tag = el.tag.split('}')[-1] if isinstance(el.tag, str) else ''
    if tag in SKIP:
        return
    block = tag in ('para', 'title', 'item', 'section', 'note', 'caption', 'row', 'definition', 'list', 'table', 'figure', 'glossary')
    if block:
        out.append('\n')
    if el.text:
        out.append(re.sub(r'\s+', ' ', el.text))
    for c in el:
        text_of(c, out)
        if tag == 'row' or c.tag == CN + 'term' and tag == 'definition':
            out.append(' | ' if tag == 'row' else ': ')
        if c.tail:
            out.append(re.sub(r'\s+', ' ', c.tail))
    if block:
        out.append('\n')


slugify = lambda s: re.sub(r'[^a-z0-9]+', '-', s.lower().replace("'", '').replace('’', '')).strip('-')


def openstax():
    for repo in sorted(glob.glob(f'{src}/osbooks-*')):
        for coll in glob.glob(f'{repo}/collections/*.xml'):
            tree = ET.parse(coll).getroot()
            book = os.path.basename(coll).replace('.collection.xml', '')
            if book not in BOOKS:
                continue
            title = next(e.text for e in tree.iter() if e.tag.endswith('}title'))
            chapter = 0

            def walk(node, inside):
                nonlocal chapter
                k = 0
                for e in node:
                    t = e.tag.split('}')[-1]
                    if t == 'subcollection':
                        kids = [x for x in e.iter() if x.tag.endswith('}subcollection')]
                        if len(kids) > 1:
                            yield from walk(e.find('./{*}content'), False)
                        else:
                            chapter += 1
                            yield from walk(e.find('./{*}content'), True)
                    elif t == 'module':
                        yield e.get('document'), chapter if inside else 0, k
                        k += 1
            content = tree.find('./{*}content')
            for mod, ch, k in walk(content, False):
                path = f'{repo}/modules/{mod}/index.cnxml'
                if not os.path.exists(path):
                    continue
                root = ET.parse(path).getroot()
                name = ''.join(root.find(CN + 'title').itertext()).strip()
                buf = []
                for part in root:
                    if part.tag in (CN + 'content', CN + 'glossary'):
                        text_of(part, buf)
                body = re.sub(r'\n\s*\n+', '\n', re.sub(r'[ \t]+', ' ', ''.join(buf))).strip()
                if len(body) < 300 or not ch:
                    continue
                page = f'{ch}-introduction' if k == 0 and name.lower().startswith('introduction') else f'{ch}-{k}-{slugify(name)}'
                yield f'O:{book}/{page}', f'{name} ({title})', f'https://openstax.org/books/{book}/pages/{page}', body, book


add(openstax(), 'OpenStax sections')

# ---- NLM MeSH
trees = collections.defaultdict(list)
for line in open(f'{src}/data/meshtree/tree-numbers.tsv', encoding='utf8'):
    p = line.rstrip('\n').split('\t')
    if len(p) == 3:
        trees[p[0]].append(p[2])


def mesh():
    for line in open(f'{src}/data/mesh/mesh_2020.jsonl', encoding='utf8'):
        d = json.loads(line)
        if not d.get('definition'):
            continue
        i = d['concept_id']
        yield (f'M:{i}', d['canonical_name'], f'https://meshb.nlm.nih.gov/record/ui?ui={i}',
               d['definition'] + ('\nAlso called: ' + '; '.join(d['aliases'][:12]) if d['aliases'] else ''), ' '.join(trees.get(i, [])))


add(mesh(), 'MeSH entries')


# ---- ontologies in OBO format
def obo(path):
    t = None
    for line in open(path, encoding='utf8', errors='replace'):
        line = line.rstrip('\n')
        if line.startswith('['):
            if t:
                yield t
            t = {'syn': [], 'isa': [], 'type': []} if line == '[Term]' else None
        elif t is not None and ': ' in line:
            k, v = line.split(': ', 1)
            if k in ('id', 'name'):
                t[k] = v
            elif k == 'def':
                m = re.match(r'"((?:[^"\\]|\\.)*)"', v)
                t['def'] = m[1].replace('\\"', '"') if m else ''
            elif k == 'synonym':
                m = re.match(r'"((?:[^"\\]|\\.)*)"', v)
                if m:
                    t['syn'].append(m[1])
            elif k == 'is_a':
                t['isa'].append(v.split(' ! ')[-1])
            elif k == 'property_value' and v.startswith('NCIT:P106 '):
                t['type'].append(v.split('"')[1])
            elif k == 'is_obsolete':
                t['gone'] = 1
    if t:
        yield t


def also(t):
    names = [s for s in dict.fromkeys(t['syn']) if s.lower() != t['name'].lower()][:10]
    return ('\nAlso called: ' + '; '.join(names) if names else '') + ('\nKind of: ' + '; '.join(t['isa'][:6]) if t['isa'] else '')


def ncit():
    for t in obo(f'{src}/data/ncit/ncit.obo'):
        if t.get('def') and not t.get('gone') and len(t['def']) > 40:
            c = t['id'].split(':')[-1]
            yield (f'N:{c}', t['name'], f'https://evsexplore.semantics.cancer.gov/evsexplore/concept/ncit/{c}', t['def'] + also(t), ' '.join(t['type']))


add(ncit(), 'NCI Thesaurus entries')


def doid():
    for t in obo(f'{src}/data/doid/doid.obo'):
        if t.get('def') and not t.get('gone'):
            c = t['id'].split(':')[-1]
            yield f'D:{c}', t['name'], f'https://disease-ontology.org/?id=DOID:{c}', t['def'] + also(t), ''


add(doid(), 'Disease Ontology entries')

# ---- Human Phenotype Ontology: the findings recorded for each disease
hp = {t['id']: t['name'] for t in obo(f'{src}/data/hpo/hp.obo') if 'name' in t}
OFTEN = {'HP:0040280': 'always', 'HP:0040281': 'very frequent', 'HP:0040282': 'frequent', 'HP:0040283': 'occasional', 'HP:0040284': 'very rare', 'HP:0040285': 'excluded'}
genes = collections.defaultdict(set)
for line in open(f'{src}/data/hpo/genes_to_disease.txt', encoding='utf8'):
    p = line.rstrip('\n').split('\t')
    if len(p) >= 4 and p[0] != 'ncbi_gene_id':
        genes[p[3]].add(p[1])


def hpo():
    rows, names = collections.defaultdict(list), {}
    for line in open(f'{src}/data/hpo/phenotype.hpoa', encoding='utf8'):
        p = line.rstrip('\n').split('\t')
        if line.startswith('#') or p[0] == 'database_id' or len(p) < 11 or p[2] == 'NOT':
            continue
        names[p[0]] = p[1]
        rows[p[0]].append(hp.get(p[3], p[3]) + (f' ({OFTEN.get(p[7], p[7])})' if p[7] else ''))
    for i, items in rows.items():
        url = f'https://hpo.jax.org/browse/disease/{i}'
        body = 'Recorded findings: ' + '; '.join(dict.fromkeys(items)) + ('\nGenes: ' + ', '.join(sorted(genes[i])[:12]) if genes.get(i) else '')
        yield f'H:{i}', names[i], url, body, ''


add(hpo(), 'Phenotype records')


# ---- encyclopedia articles, medical categories only
def wiki():
    for path in sorted(glob.glob(f'{src}/data/wiki/wiki_*.jsonl')):
        for line in open(path, encoding='utf8'):
            d = json.loads(line)
            t = d['t'].replace(' ', '_')
            yield f'W:{t}', d['t'], 'https://en.wikipedia.org/wiki/' + t, d['x'][:60000], '; '.join(d['c'][:14])


add(wiki(), 'Encyclopedia articles')
db.executescript("insert into ft(ft) values('rebuild'); create index doc_name on doc(name collate nocase);")
db.commit()
print(dict(count), 'total', sum(count.values()))
