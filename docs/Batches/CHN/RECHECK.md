# Rechecking generated Chinese packs

Run this before accepting a generated HSK batch and again after it is compiled:

```bash
npm run check:generated:zh
npx tsx docs/Batches/CHN/recheck-generated.ts /path/to/Chinese-ZH5-02.json
npm run check:generated:zh:compiled
```

Add `--report /tmp/zh-recheck.json` for a machine-readable record containing every word,
including words that passed. `--json` writes that same record to stdout. `--strict` also
makes warnings and human-review flags fail the command.

## What is proved automatically

- every source card keeps the 21 fields and v4.3 Chinese types;
- every compiled file still passes `normalizeDeck`;
- headwords, ids and HSK placement do not collide;
- clues, marks, `emphasisVi`, joins and the five-underscore answer gap agree;
- the example is Simplified Chinese, no more than 20 visible characters, and uses Chinese
  word joins rather than spaces;
- joined example words do not exceed the card's HSK ceiling when the compiled HSK index can
  identify them;
- measure words, separable verbs and collocations retain their Chinese-specific shape;
- a generated headword is not also in `sensitive-exclusions.json`.

## What an agent must review

`zh-s1-*` and `zh-level-unknown` are review flags, not claims that a card is wrong. Read the
target sense and the whole scene under `docs/card-prompt-v4.3-zh.txt`; safe homographs are
judged by their intended sense, never by a character substring. A reviewer must also judge
native Mandarin, pinyin, HSK sense/level, translation fidelity, and whether clues describe
the complete answer. The script cannot prove those semantic facts.

The accepted source remains the files in this folder. Fix the source card, re-run this
check, import it, then run the served-deck guard sequence in `docs/vocabulary-pack-import.md`.
