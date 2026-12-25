# Medicale

Ten short USMLE Step 1 puzzles a day in a pixel-art hospital, the same ten for everyone. Every organ system and every unit has a daily set of its own as well, and each game has free, endless practice by deck, organ system, unit, subject and yield. Grand Rounds can also be played live with friends.

| Game | What you do |
| --- | --- |
| On Call | Ten quick questions from the ward |
| Grand Rounds | Name the correct answer that the fewest players will think of |
| Workup | Reach the diagnosis with as few clues as possible |
| Dictation | Find the missing word of a note, letter by letter |
| Tetrads | Sort sixteen terms into four groups |
| Crossmatch | A small medical crossword |
| Referral | Get from one topic to another through the facts they share, in as few steps as possible |
| Assay | Find the hidden drug, microbe or disease by comparing its traits |
| Localize | Put the lesion where the findings point |
| Cascade | Put the steps in order |

## A daily set for every unit

**Choose a unit** above the hospital switches from the whole exam to one of 18 organ systems or 149 units. Everyone who picks that unit that day gets the same puzzles. Results, share texts and leaderboards are kept for each unit, and a link such as `#unit-cardio.valve` opens one directly.

A game goes through everything the bank has for a unit before a question comes back. In a unit of middle size that takes about 10 days in Grand Rounds, two weeks in Tetrads, Localize and Cascade, and two months in Workup. The smallest units come round in about half that time or less. The words of the crossword return after a few days, with other clues.

Assay needs topics whose traits can be compared, so 17 units and the statistics system play nine games instead of ten.

## Put it online with Replit

1. Open https://replit.com/github.com/raghavked/medicale and import the repository.
2. Press **Run**. The site opens in the preview, and the log says `Accounts: made the tables` and then `Accounts are on`. This step matters: Replit copies the tables of this development database to the live one when you publish.
3. Press **Publish** and keep the type **Autoscale**. If Replit shows database changes, approve them.

There is nothing to configure and no key to paste. The site reads the address of Replit's Postgres database from `DATABASE_URL`, which Replit sets by itself. If the log says `There is no DATABASE_URL`, open the Database tool once and press Run again.

After changes on GitHub, pull them in Replit's Git tool, press **Run** once, and then publish again. Run comes first because it adds new tables to the development database, and publishing passes them on to the live one. The two databases hold separate players.

## Group rounds

Under Grand Rounds, **Group** opens a private room for 2 to 12 players. Friends come in with a link or a four-letter code, and nobody needs an account. The host picks the deck, system or unit. Whoever holds the pager names an answer that nobody has said yet and passes it on. When it goes off, its holder loses a cup of coffee, and the last one awake wins.

Rooms live in the database and are deleted after six quiet hours. They do not count toward ranks or the leaderboard. To try a match alone, open the site in two tabs: each tab is a player of its own.

## Accounts

A player signs in with a name and a password. The site sends no mail and asks for no address, so everyone gets a recovery code when they join, which sets a new password if the old one is forgotten.

| Table | What it holds |
| --- | --- |
| `players` | name, password hash, rank, the look of the doctor and the whole record |
| `sessions` | who is signed in, for up to half a year |
| `scores` | one row per player for every day and week, and one for all time, for the whole exam and for each unit they played |
| `votes` | which answers players gave in Grand Rounds |
| `reports` | answers that players think should count. Read them in Replit's Database tool |
| `rooms`, `seats` | the open group rounds, and who is at the table |
| `tries` | failed sign-ins and wrong room codes of the last quarter of an hour |
| `about` | the version of these tables |

`tables.sql` holds the SQL for all of them. The site runs it by itself on the first Run, so there is nothing to do. To make the tables by hand, paste the file into the Database tool under **My Data**, **SQL console**.

Scores are counted in the browser. The server checks that they are possible, not that they were earned.

Without a database everything but the group rounds still works, and each record stays in the player's own browser.

## Run it on your own computer

```bash
npm install
```

```bash
npm start
```

The site is then on http://localhost:5000. Set `DATABASE_URL` to a Postgres database to have accounts and group rounds.

## Change the questions

The bank is plain text in `content/`: one line per fact, each with the sources it rests on. `tools/bank/WRITING.md` describes the format.

```bash
npm run build
```

checks every line and writes the files that the site loads (`site/bank/`). A line that fails a check is left out and listed. Checking a changed line needs the source index, which is too large for this repository; `tools/bank/index_sources.py` makes it from the open downloads listed below.

```bash
npm run daily
```

fills the calendar of shared puzzles (`site/daily/`) for a year and brings the lists that units deal from (`site/units/`) up to date. Run it after every build. Days that are there already keep their questions; their copies of the answers are brought up to date with the bank. New questions join a unit's lists at the end, so what it deals today does not change.

## Test it

```bash
npm test
```

checks that no question comes back within the calendar and that every unit deals sound puzzles, tries every part of the accounts and the group rounds against a throwaway Postgres, and plays every game in a browser at desktop and phone size. It needs Playwright and the Postgres programs.

## Sources

The list of topics follows the public USMLE Step 1 content outline. Facts were written from, and cite, OpenStax textbooks (CC BY-NC-SA 4.0), Wikipedia (CC BY-SA 4.0), MeSH (National Library of Medicine), the NCI Thesaurus (CC BY 4.0), the Disease Ontology (CC0) and the Human Phenotype Ontology. The wording is the site's own. Nothing was copied from First Aid, Boards & Beyond, Pathoma, Sketchy, UWorld, AnKing or official practice questions; their names only label study filters.

The words that Dictation accepts come from SCOWL, the Spell Checker Oriented Word Lists by Kevin Atkinson. Its copyright notice is in `site/english-copyright.txt`.

Questions were written and checked by AI. No doctor has reviewed them, so treat the site as practice and not as medical advice.

Medicale is not affiliated with or endorsed by the USMLE program, the NBME or any of the products named here.
