# HANDOFF: generating phrasal-verb cards

**For:** whoever writes phrasal-verb decks (a wording agent, Word Refinery's export, a person).
**Builds on:** [highlight-generation-rule.md](highlight-generation-rule.md) (marks, Rules 1–9)
and [word-joiner-generation-handoff.md](word-joiner-generation-handoff.md) (`_`, `=`, `|`).
Where this page is silent, those rules apply unchanged. How the kind fits the app:
[content-types.md](content-types.md).

## The card

```jsonc
{
  "kind": "phrasal",
  "id": "pv-pass-out",               // pv-<base>-<particle, spaces as ->
  "word": "pass out",                // exactly base + " " + particle
  "base": "pass",
  "particle": "out",                 // may be two tokens: "up with", "forward to", "out of"
  "distractors": ["on", "by", "over", "away", "up"],
  "meaningVi": "ngất_xỉu",
  "leadVi": "Cụm nào đi với pass | mang nghĩa /ngất_xỉu/?",   // the teaser
  "defVi": "Bất_tỉnh | trong chốc_lát | vì mệt, nóng hay /sợ_hãi/.",
  "anticipateVi": "Đứng giữa trưa | nắng 38 độ | mà /mặt_mày/ tái_mét?",
  "usage": [{ "en": "He _____ in the heat.", "vi": "Anh ấy ngất_xỉu vì nóng.", "fill": "passed out" }],
  "pos": "phrasal verb",
  "ipa": "/ˌpɑːs ˈaʊt/",
  "level": "B1",
  "topic": "health",
  "topics": ["health"],
  "separable": null,                 // "có: turn it down", or null
  "transitive": "không"              // "có: pass sth on", "không", or "cả hai: …"
}
```

The pages it plays: teaser (`leadVi`) → definition (`defVi`) → the particle spin (base +
the particle among the distractors, resting on `?`) → anticipation (`anticipateVi`) → the
answer with its meaning panel, example and grammar → the spelling coda.

## Text to paste into the generator's prompt

```
PHRASAL-VERB CARDS. MANDATORY, ON TOP OF THE HIGHLIGHT AND CONNECTOR RULES.

P1. THE ANSWER
- word is exactly base + one space + particle: "pass out", "put up with".
- particle and every distractor come from this list and nothing else:
  up down out off on in over away back through around along about across by for into
  after ahead apart aside forward together under with
  "up with" "out of" "in on" "forward to" "down on" "away with" "up to" "on with"
  "out for" "in for" "back on"

P2. DISTRACTORS
- 5 of them (3 to 7 accepted), all different, never the right particle.
- At least 2 must make a real phrasal verb with the base (pass on, pass by), so the spin
  shows real near misses.
- Never a particle that makes a near-synonym of the answer (not "hang around" beside
  "hang out"): the reader must be able to tell the right one from the meaning.

P3. THE TEASER (leadVi)
- One Vietnamese question that names the base verb in plain text, exactly once, and the
  meaning: "Cụm nào đi với pass | mang nghĩa /ngất_xỉu/?". Vary the frame:
  "Ghép take với từ nào | để có nghĩa /cất_cánh/?", "Thêm gì sau put | để nói /trì_hoãn/?".
- NEVER mark the base verb (/pass/ is refused). The app underlines it itself.
- The one mark is the Vietnamese meaning, two syllables, Rules 1–4. If the meaning is one
  syllable or a verb + ra/lên/xuống, mark a real word around it instead
  ("mặc /quần_áo/ vào", "một kết_cục /bất_ngờ/").

P4. DEFINITION AND ANTICIPATION
- Exactly as for a vocabulary card: one sentence, one mark, whole (Rule 8), digits (Rule 9).
- anticipateVi is a moment where the verb would be said, not a definition.
- Neither may contain the English answer.

P5. USAGE
- One English sentence with _____ where the verb goes and "fill" holding the form that
  fills it ("passed out", "looking forward to").
- A separable verb split by its object ("turn the music down") may be written in full with
  no blank; prefer the blank form.
- vi translates the whole sentence, with _ joins.

P6. GRAMMAR
- separable: "có: <example with the object inside>" or null.
- transitive: "không", "có: <pattern>", or "cả hai: <both patterns>".
```

## Importing

```bash
npm run vocab:import -- docs/Batches/en/<batch>.json --pack en-phrasal
```

```bash
npx tsx scripts/assign-share-codes.ts
```

```bash
npm run check:phrasal && npm run check:emphasis-runs && npm run check:clue-whole
```

`normalizeDeck` refuses the whole batch on any P1 error, a marked or missing base verb in
the teaser, or the answer inside a clue. `check:clue-whole` may list a phrasal clue as an
unreviewed gap candidate; read it, and if it is a whole sentence record an `ok` verdict in
`scripts/data/clue-review-ledger.json` rather than raising the ratchet.

## Word Refinery

The pilot batch (`docs/Batches/en/phrasal-pilot.json`, 40 cards, B1–B2) was written by hand.
For decks at scale, Word Refinery's KineMedia export learns `kind` and the three phrasal
fields under a new `formatVersion`: raise it there first, then `REFINERY_FORMAT_VERSION` in
`scripts/import-vocabulary.ts` (docs/word-refinery-import.md). word-crawler stays out of it.
