# Medicale

Eight short USMLE Step 1 puzzles a day in a pixel-art hospital. Everyone gets the same eight, and every game also has free, endless practice by deck, organ system, unit, subject and yield.

| Game | What you do |
| --- | --- |
| On Call | Ten quick questions from the ward |
| Grand Rounds | Name the correct answer that the fewest players will think of |
| Workup | Reach the diagnosis with as few clues as possible |
| Tetrads | Sort sixteen terms into four groups |
| Crossmatch | A small medical crossword |
| Assay | Find the hidden drug, microbe or disease by comparing its traits |
| Localize | Put the lesion where the findings point |
| Cascade | Put the steps in order |

## Run it

```bash
npm start
```

The site is then on http://localhost:5000.

On Replit, open https://replit.com/github.com/raghavked/medicale to import the repository, then press Run.

## Change the questions

The bank is plain text in `content/`: one line per fact, each with the sources it rests on. `tools/bank/WRITING.md` describes the format.

```bash
npm run build
```

checks every line and writes the files that the site loads (`site/bank/`). A line that fails a check is left out and listed. Checking a changed line needs the source index, which is too large for this repository; `tools/bank/index_sources.py` makes it from the open downloads listed below.

```bash
npm run daily
```

fills the calendar of shared puzzles (`site/daily/`) for a year. Weeks that exist already stay as they are.

## Test it

```bash
npm test
```

plays every game in a browser at desktop and phone size, and checks that no question comes back within the calendar. It needs Playwright.

## Sources

The list of topics follows the public USMLE Step 1 content outline. Facts were written from, and cite, OpenStax textbooks (CC BY-NC-SA 4.0), Wikipedia (CC BY-SA 4.0), MeSH (National Library of Medicine), the NCI Thesaurus (CC BY 4.0), the Disease Ontology (CC0) and the Human Phenotype Ontology. The wording is the site's own. Nothing was copied from First Aid, Boards & Beyond, Pathoma, Sketchy, UWorld, AnKing or official practice questions; their names only label study filters.

Questions were written and checked by AI. No doctor has reviewed them, so treat the site as practice and not as medical advice.

Medicale is not affiliated with or endorsed by the USMLE program, the NBME or any of the products named here.
