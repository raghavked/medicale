/* The last step of tools/build.py: works out, once, what the page would otherwise work out on every visit.
   names.json gets every other spelling of a name; words.json holds each known term in the form in which answers are compared. */
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
const Core = createRequire(import.meta.url)('../site/js/core.js'), bank = new URL('../site/bank/', import.meta.url);
const read = n => JSON.parse(readFileSync(new URL(n + '.json', bank), 'utf8'));
const names = read('names'), { terms, words, same, kinds } = read('words');
const more = Core.thesaurus({ same, kinds }), known = new Set(names.flatMap(x => [x[1], ...x[2]]).map(Core.full));
for (const x of names) x[2] = [...new Set([...x[2], ...more([x[1], ...x[2]]).same.filter(n => !known.has(Core.full(n)))])];
const lexicon = Core.lexiconOf([terms], words, { same, kinds });
writeFileSync(new URL('names.json', bank), '[\n' + names.map(x => JSON.stringify(x)).join(',\n') + '\n]\n');
writeFileSync(new URL('words.json', bank), JSON.stringify({ keys: [...lexicon].sort(), words: [...lexicon.words].sort(), same, kinds }) + '\n');
