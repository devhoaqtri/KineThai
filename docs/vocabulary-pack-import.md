# Importing a vocabulary pack (every language)

Use this when the user hands you a WordCrawler (or Word Refinery) file and says "import
this". The first step is always the same: decide which kind of file it is, because
each kind lands in a different place. Never import into a language you have not identified.

| File looks like | Language taught | Lands in | Section |
| --- | --- | --- | --- |
| `WordCrawler-A101.json` … `WordCrawler-C203.json`: a bare array of cards with `word`, `ipa`, `meaningVi`, `anticipateVi`, `emphasisVi`, no `id` | English | `public/extra-packs/tu-moi-<level>-<n>.json` (the library's "Gói bổ sung") | [1](#1-english-wordcrawler-batches--extra-packs) |
| Spanish, French or German batches (`C201`…, `es-equiv-…`, `deck-<lang>-<Level>.json`) | es / fr / de | `src/features/vocabulary/data/<lang>/<lang>-<level>.json`, plus the authoring copy in `docs/Batches/<lang>/` | [2](#2-spanish-french-german--embed-into-the-level-decks) |
| HSK packs (`hsk7-9-16.json` …) | zh | `data/zh/hsk<level>-<nn>.json` | [3](#3-chinese-korean-japanese--crawler-packs) |
| TOPIK batches (`K101.json` …) | ko (hidden from readers) | `data/ko/topik-<n>.json` | [3](#3-chinese-korean-japanese--crawler-packs) |
| JLPT batches | ja | `data/ja/jlpt-n<n>.json` | [3](#3-chinese-korean-japanese--crawler-packs) |
| A Word Refinery export (`meta.format: "word-refinery.kinemedia-deck"`) | en | `data/packs/refinery-en.json` | [docs/word-refinery-import.md](word-refinery-import.md) |

Every language has the same Vietnamese clue rules: the `_` word joiner
([word-joiner-generation-handoff.md](word-joiner-generation-handoff.md)), `/…/` highlights
and Rule 9 digits ([highlight-generation-rule.md](highlight-generation-rule.md)), and whole
sentences ([clue-deleted-word-proposal.md](clue-deleted-word-proposal.md)). The importer
checks these rules but does not fix them. Fix the text, never the checker.

## 1. English WordCrawler batches → extra packs

The main English deck (`data/packs/en-*.json`) is closed. New English batches become
**extra packs**: reader-imported, browser-only, never served by the feed. They go
through `scripts/extra-pack-import.ts`, which does steps 1–5 below for you and refuses to
write while a step still fails.

```bash
# 1. dry run: prints drops, opening clashes, digits it will write, number hits to decide
npx tsx scripts/extra-pack-import.ts --level C2 ~/Downloads/WordCrawler-C202.json ~/Downloads/WordCrawler-C203.json
# 2. write your hand fixes to a file outside the repo (scratchpad), re-run with --fixes until it prints no problems
npx tsx scripts/extra-pack-import.ts --level C2 <batches…> --fixes <fixes.json>
# 3. write the parts and register them
npx tsx scripts/extra-pack-import.ts --level C2 <batches…> --fixes <fixes.json> --write
npx vitest run src/features/vocabulary/lib/__tests__/extra-packs.test.ts
```

What the script does, in order:

1. **Dedupe.** Drops a headword (case-folded) that is already in the main deck, in any extra
   pack, or earlier in the same import. It never moves a word between packs.
2. **Stamp the level.** Every card gets `"level": "<A1…C2>"`; one pack holds one level.
   The batch name gives the level: `C202` is C2, `B107` is B1.
3. **Unique anticipation openings.** The first two words of `anticipateVi` (marks and
   `|` removed, lower-cased) must not repeat any opening in the main deck, any extra pack, or
   the import itself. A reader sees the opening first, so a repeated one makes a new word
   look like a replay. Expect half or more of a batch to clash (C202–C203: 98 of 162).
   Rewrite each clashing line in your fixes file, `{ "<word>": "<new anticipateVi>" }`:
   - keep the `/mark/` **exactly** as it was (the script refuses a moved mark);
   - start with a concrete two-word subject that fits the word's sense (`Thợ kim_hoàn …`,
     `Bảo_tàng /trưng_bày/ …`), joining multi-syllable words with `_`;
   - never name the answer or its Vietnamese meaning (`meaningVi`) in the line;
   - keep it a short question.
   Re-run until no clash is left. Your own new openings can clash too.
4. **Rule 9 digits.** For each of meaningVi, defVi, leadVi, anticipateVi and usageVi, the
   script runs `lib/worded-numbers.ts` (`classifyField`/`applyDigits`) and writes every
   `number` verdict (`Hai quả bóng` → `2 quả bóng`). It lists every `unsure` hit. Decide
   each one by hand. A count ("hai bạn", "hai luồng") goes into digits in your fixes file as
   `{ "<word>": { "leadVi": "…2 bạn…" } }`. A word that means something else (ba = father,
   năm = year) stays. Unsure hits never block the write, so read the list.
5. **Split and register.** Parts hold at most 120 words, split evenly in batch order
   (162 → 81 + 81, 281 → 94 + 94 + 93). They are numbered after the level's existing parts,
   so a later C2 batch becomes `tu-moi-c2-3.json`. Each file is
   `{ name, meta: { name, source: "WordCrawler C202, C203" }, words }`. The script adds a row
   to `EXTRA_PACKS` in `components/ImportPackPanel.tsx` and to `EXPECTED` in
   `lib/__tests__/extra-packs.test.ts`.

Then:

6. Run `extra-packs.test.ts`. It checks that every listed file exists and nothing else does,
   one level per pack, the word counts, no word shared with the main deck or another pack,
   and that the real importer (`parseCustomPack`) accepts each pack.
7. Run `npx tsc --noEmit` and the full `npx vitest run`.
8. Look at it in the browser. Under `npm run dev`, open `/feed/library` → "Gói bổ sung", import
   the new part, and play a few words with the console open. Errors must be zero and the
   level count must match.

Extra packs skip share codes, the clue-review ledger and the deck page checks. Those
cover served decks only. A pack lives only in the reader's localStorage (`lib/custom-pack.ts`).

## 2. Spanish, French, German → embed into the level decks

These decks are served on their own domains (`tbn.`, `phap.`, `duc.`; dev: `tbn.localhost`
etc., see `lib/target-language.ts`). New batches are embedded **in place**, not added as
packs. Spanish followed this policy for nine runs (commit d3d4279 is the last, C201–C206).
Its merge scripts are `.scratch/merge-es*.ts`, which is gitignored, so look in the main
checkout. Copy the newest one for the language at hand.

1. Key every card by lemma, case-folded with diacritics kept.
2. **A lemma already in some `data/<lang>/` file is patched in place.** Its `id`, `level`,
   `pos` and `shareCode` never move, because shared links, bookmarks and history point at
   them. A curated `meaningVi` is kept when the new card only narrows it or writes the same
   compound without joiner marks (`keepCuratedMeaning`).
3. **Refuse a synonym retarget.** If the card would teach a materially different sense than
   the share-coded word has (`humildad`: khiêm_nhường → khiêm_tốn), leave the deck card
   alone. List each refusal and its reason in the commit message.
4. **A new lemma is appended** to `<lang>-<level>.json` at the batch's level, with grammar
   folded (`foldGrammar`). Write the same change to the authoring copy
   `docs/Batches/<lang>/deck-<lang>-<Level>.json`.
5. Validate every touched file through `normalizeDeck` before writing anything.
6. Run `npm run share:codes` for the new words, then the guard sequence in [section 4](#4-after-any-served-deck-change-sections-23).

## 3. Chinese, Korean, Japanese → crawler packs

These files compile through the same importer, which recognises each crawler shape
(`lib/crawler-zh.ts`, `crawler-ko.ts`, `crawler-ja.ts`):

```bash
npm run vocab:import -- ~/Downloads/hsk7-9-16.json --pack hsk7-9-16 --locale zh
npm run vocab:import -- K101.json K102.json … --pack topik-1 --locale ko   # Korean batches compile together
npm run vocab:import -- <jlpt batch>.json --pack jlpt-n3 --locale ja
```

- **Chinese.** Use one pack file per crawler file (`hsk<level>-<nn>.json`). HSK 7–9 ships as
  one band, so its cards take the HSK7 floor. Before writing, check for collisions with the
  existing deck and between batches. Afterwards run `npm run build:hanzi`: the spelling coda
  needs a stroke file in `public/hanzi/` for every new character. Then run
  `npm run check:hanzi`. Before import, run the source file through
  `npx tsx docs/Batches/CHN/recheck-generated.ts <file>`; see that folder's `RECHECK.md`.
- **Korean** is in `HIDDEN_LOCALES`: readers never see it, but it is still kept correct.
  Each headword lives once, in the lowest TOPIK level that has it. A release that overlaps
  the old files means rebuilding one file per level, not stacking files (commit 79405e6).
  Repeated ids would give two words one share code. Run all incoming K-series files together
  through `npx tsx docs/Batches/KOR/recheck-generated.ts <K files...>` first; the checker
  validates Korean inflection fields before the importer folds them away.
- **Japanese** uses the same pattern with `fromJaCrawler`. Run `npm run build:hanzi` for its
  kanji too. The same few shinjitai have no stroke data, which is expected.

Then run the guard sequence in [section 4](#4-after-any-served-deck-change-sections-23).

## 4. After any served-deck change (sections 2–3)

```bash
npm run share:codes             # append-only: old codes never move, retired codes never return
npm run check:share-codes
npm run check:meanings
npm run check:word-joiners
npm run check:emphasis-runs     # ratchet MAX_DARK_CLUE_PAGES down if pages lit; never up
npm run check:text-pagination
npm run check:deck-pages
npm run check:clue-whole        # new gap candidates: read and record each in the ledger
npx vitest run src/features/vocabulary/lib/__tests__/level-ladder.test.ts -u   # level counts
npm run demo:decks              # demo copies must match their decks (demo-deck.test.ts)
npx tsc --noEmit && npx vitest run
npm run build && npm run check:deck-not-bundled
```

- After adding a **new** `data/<locale>/*.json` file, vitest's cache can serve the old
  deck. Move `node_modules/.vitest-cache` aside and run again.
- A ratchet (`MAX_DARK_CLUE_PAGES`, `MAX_UNREVIEWED_CLUE_GAPS`, `MAX_KNOWN_BROKEN_CLUES`,
  `MAX_WEAK_EN_FIELDS`) is only ever lowered. When an import makes one fail, fix the cards.
- Play it on the language's dev host (`hoa.localhost`, `tbn.localhost`, `han.localhost`,
  …) under `npm run dev`. Tools that drive a dev server read `addressLocale`, not
  `resolveTarget`.

## 5. Commit

- Put the data and its registry changes in one commit: `feat(library): …` for extra packs,
  `data(<lang>): …` for served decks. List the counts in the message: kept, dropped, patched,
  appended, refused, and the ratchet moves.
- Never commit the downloaded batch itself, unless the language keeps an authoring copy in
  `docs/Batches/<lang>/`. Fixes files and merge scripts stay outside the repo or in
  `.scratch/`.
- If the source text was wrong, the lasting fix also belongs upstream, in WordCrawler or
  word-refinery's batches. A re-import replaces these files.
