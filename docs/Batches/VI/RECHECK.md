# Rechecking Vietnamese clue & meaning content

This is the tracking and runbook entry point for Vietnamese content quality across all served
decks (English packs in `src/features/vocabulary/data/packs/en-*.json` + `catalog.json`,
and Vietnamese clue/meaning/grammar text in `src/features/vocabulary/data/{zh,ko,ja,fr,de,es}/*.json`).

> **Note:** Earlier notes in `docs/` (such as `docs/clue-deleted-word-proposal.md` and
> `docs/english-highlight-review-handoff.md`) cover individual passes. This file is the
> single checklist for what is already done and what remains.

---

## Quick check sequence

Run the Vietnamese content guards from the repo root:

```bash
npm run check:meanings            # meaningVi present on every published English word
npm run check:word-joiners        # _ = | marks survive; nothing strips them
npm run check:emphasis-runs       # /…/ highlights render as one run; dark pages & weak EN ratchet
npm run check:clue-whole          # no deleted-word clues; ledger & gap-candidate ratchet
npm run check:pronoun-agreement   # advisory: leadVi ↔ anticipateVi pronoun continuity
npx tsx scripts/fix-highlights.ts --scan
npx tsx scripts/scan-worded-numbers.ts
```

(If running without `node_modules` in a bare worktree, pure-FS scripts like `check-clue-whole.ts`,
`check-pronoun-agreement.ts`, `check-meanings.ts`, `fix-highlights.ts`, and `scan-worded-numbers.ts`
also run directly with `bun <script>`.)

---

## What has been done

1. **English `meaningVi` glosses — complete**
   - `check:meanings` passes on all **4,985** published English words (`0` missing).

2. **English `/…/` highlight pass — complete (`MAX_WEAK_EN_FIELDS = 0`)**
   - All **149** remaining weak/missing English fields were reviewed and fixed on 2026-11-07
     (recorded in `scripts/data/highlight-review-fixes.json` and `docs/english-highlight-review-handoff.md`).
   - `scripts/fix-highlights.ts --scan` reports `flagged 0`, and `MAX_WEAK_EN_FIELDS` in
     `scripts/check-emphasis-runs.ts` is locked at `0`.

3. **Known broken clues (deleted-word defect) — fixed (`MAX_KNOWN_BROKEN_CLUES = 0`)**
   - All **4** confirmed broken English clues (`vi-swimming`, `vi-light`, `vi-sandwich`,
     `vi-objective`) are now fixed in `src/features/vocabulary/data/packs/en-a1.json` and
     `en-b2.json`.
   - Their original broken strings stay in `scripts/data/clue-review-ledger.json` with
     `"verdict": "broken"` so any re-import that brings them back fails `check:clue-whole`
     immediately (`MAX_KNOWN_BROKEN_CLUES = 0` in `scripts/check-clue-whole.ts`).

4. **Clear worded numbers — applied (`number = 0`)**
   - `scripts/scan-worded-numbers.ts --apply` converted the remaining **20** certain `number`
     hits (all in `zh/`) into digits. Certain `number` hits are now `0` across all decks
     (English has `0` `number` hits and `3` `unsure` hits).

5. **Clue-whole gap ledger — partial (`141` reviewed `ok`)**
   - `scripts/data/clue-review-ledger.json` already records **141** gap candidates reviewed as `ok`.

---

## What remains to do

### 1. Finish English `check:clue-whole` gap candidates (`292` remaining)
- **Current ratchet:** `MAX_UNREVIEWED_CLUE_GAPS = 292` in `scripts/check-clue-whole.ts`.
- **How to run:**
  1. List unreviewed candidates:
     ```bash
     npx tsx scripts/check-clue-whole.ts --list
     ```
  2. Read each candidate in context (`meaningVi`, `defVi`, `leadVi`, `anticipateVi`, `usage[].vi`;
     see `docs/clue-deleted-word-proposal.md` §3–4).
  3. For natural sentences, add an `"ok"` entry to `scripts/data/clue-review-ledger.json`.
     For broken clues, record the old text as `"broken"` in the ledger and rewrite the pack
     field following Rule 8 (`docs/highlight-generation-rule.md`), keeping `_`, `=`, `|`, and a
     valid `/x_y/` highlight.
  4. Lower `MAX_UNREVIEWED_CLUE_GAPS` in `scripts/check-clue-whole.ts` toward `0`.
  5. Optional full-recall pass: run the LLM whole-card audit over all 4,985 English cards
     (`docs/clue-deleted-word-proposal.md` §3A) to catch deleted-word clues that the bigram
     gap detector misses.

### 2. Lower `MAX_DARK_CLUE_PAGES` (`2,979` remaining across all decks)
- **Current ratchet:** `MAX_DARK_CLUE_PAGES = 2979` in `scripts/check-emphasis-runs.ts`.
- **How to run:**
  - Any clue page whose `dataEmphasis` is empty stays dark (no fallback is allowed).
  - Add valid two-syllable `/x_y/` (or `/x=y/`) or standalone pivot marks in the affected
    decks (primarily non-English decks and multi-page splits) per `docs/highlight-generation-rule.md`,
    then lower `MAX_DARK_CLUE_PAGES` in `scripts/check-emphasis-runs.ts`.

### 3. Review `unsure` worded numbers (`1,276` across all decks; `3` in English)
- **How to run:**
  ```bash
  npx tsx scripts/scan-worded-numbers.ts --en --list unsure
  npx tsx scripts/scan-worded-numbers.ts --list unsure
  ```
- Under `npm run dev`, open `/admin/numbers` to settle English `unsure` hits into
  `scripts/data/worded-number-decisions.json`, then run:
  ```bash
  npx tsx scripts/scan-worded-numbers.ts --apply
  ```

### 4. Review advisory pronoun mismatches (`129` in English: `2` strong, `14` likely, `113` weak)
- **How to run:**
  ```bash
  npm run check:pronoun-agreement
  ```
- Inspect the `strong` and `likely` findings; only rewrite genuine `leadVi` → `anticipateVi`
  persona breaks (some `strong` flags, like `vi-immediate`, are valid shifts between speakers).

### 5. Non-English clue-whole pass (`de`, `es`, `fr`, `ja`, `ko`, `zh`)
- Once the English ledger reaches `0`, extend the clue-whole review pass to the non-English
  decks (`docs/clue-deleted-word-proposal.md` §6 step 5).

### 6. Upstream sync (`word-refinery`) & post-edit guards
- Any edits to English pack files must also be synced to `word-refinery/data/batches/*.json`
  (including `scripts/data/highlight-review-fixes.json` and the `vi-light` / `vi-sandwich` /
  `vi-objective` fixes) so a future `npm run vocab:import` does not revert them.
- After any deck edit, rebuild demo decks and run the full guard suite:
  ```bash
  npm run demo:decks
  npm run check:share-codes
  npm run check:meanings
  npm run check:word-joiners
  npm run check:emphasis-runs
  npm run check:text-pagination
  npm run check:deck-pages
  npm run check:clue-whole
  npm test
  ```
