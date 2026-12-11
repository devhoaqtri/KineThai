# Rechecking generated Korean packs

This folder contains the complete six-level Korean review deck (6,306 words) beside its
checker. The files mirror the served TOPIK decks; see `README.md` for their batch provenance.
Future raw `K101.json`, `K102.json`, and later crawler batches can be checked here before
import without replacing the six review decks.

```bash
# Current shipped TOPIK 1–6 decks
npm run check:generated:ko

# Prove the review copies still match the served copies
npm run check:generated:ko:parity

# New crawler output before import; several files may be checked together
npx tsx docs/Batches/KOR/recheck-generated.ts /path/to/K101.json /path/to/K102.json

# Complete per-word handoff for another agent
npx tsx docs/Batches/KOR/recheck-generated.ts /path/to/K101.json \
  --report /tmp/ko-recheck.json --strict
```

The report contains every word, not only failures. Structural errors fail normally;
`--strict` also fails warnings and semantic-review flags.

## Korean-specific automated rules

- a source filename supplies exactly one TOPIK level (`K101` means TOPIK 1);
- a Korean headword and example contain Hangul, and compiled cards stay in the matching
  `topik-<level>.json` file;
- the example has one five-underscore answer gap and no Vietnamese/Chinese layout markers;
- `blankKo` supplies the exact inflected form that restores the sentence;
- verbs and adjectives use the `-다` dictionary form and carry polite, banmal and formal
  conjugations;
- `irregularKo` uses only the importer-supported Korean irregular classes;
- pronunciation brackets, Hangul block counts, initials, duplicate headwords and duplicate
  ids are checked;
- Vietnamese clue text cannot leak Hangul or Hanja.

## Human review boundary

`ko-s1-*` findings point to a scene or sense that must be reviewed under the same S1 safety
boundary as the other decks. They are not automatic deletions. An agent must also verify
natural Korean, RR romanization and pronunciation, particle choice, conjugation, honorifics,
counter use, Hanja/Hán-Việt, TOPIK level, Vietnamese fidelity, and whole-clue meaning.

After a raw source pack passes, import all files for one level together through the Korean
path documented in `docs/vocabulary-pack-import.md`, refresh the corresponding review copy,
run the parity check, then run the full served-deck guards.
