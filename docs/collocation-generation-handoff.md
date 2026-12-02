# HANDOFF: generating collocation cards

**For:** whoever writes collocation decks (a wording agent, Word Refinery's export, a person).
**Builds on:** [highlight-generation-rule.md](highlight-generation-rule.md) (marks, Rules 1–9)
and [word-joiner-generation-handoff.md](word-joiner-generation-handoff.md) (`_`, `=`, `|`).
Where this page is silent, those rules apply unchanged. The sibling for phrasal verbs is
[phrasal-verb-generation-handoff.md](phrasal-verb-generation-handoff.md); the two kinds are
generated, checked and tuned separately. How the kind fits the app:
[content-types.md](content-types.md).

## What the card asks

A collocation is a pair English speakers say and a learner can't derive from meaning:
**make** a decision (not *do*), **heavy** rain (not *strong*), **deeply** sorry. The card gives
the fixed word (the **anchor**) and asks for its **partner**. Prepositions after a word
("interested in") are not collocation cards; they belong to a later kind.

## The card

```jsonc
{
  "kind": "collocation",
  "id": "co-make-progress",           // co-<the answer, spaces as ->
  "word": "make progress",            // the frame filled with the partner
  "anchor": "progress",
  "partner": "make",
  "frame": "{partner} progress",      // the phrase with the slot, articles included
  "pattern": "verb-noun",             // verb-noun | adj-noun | adv-adj | verb-adv
  "distractors": ["do", "get", "take", "have"],
  "meaningVi": "tiến_bộ",
  "leadVi": "Động từ nào đi với progress | để nói /tiến_bộ/?",   // the teaser
  "defVi": "Ngày càng | giỏi hơn | nhờ /kiên_trì/ luyện_tập.",
  "anticipateVi": "Tháng trước | còn ấp_úng, | giờ nói /trôi_chảy/?",
  "usage": [{ "en": "You're _____ with your English.", "fill": "making progress", "vi": "…" }],
  "pos": "collocation",
  "level": "B1",
  "topic": "study",
  "topics": ["study"],
  "tipVi": "Không nói do progress."   // the wrong pair learners say, or another right one
}
```

The pages it plays: teaser (`leadVi`) → definition (`defVi`) → the slot spin (the frame with a
reel where the partner goes, resting on `?`) → anticipation (`anticipateVi`) → the answer with
its meaning panel, example and "Nâng cao" (where `tipVi` shows). No spelling page follows
(the collocation tuning's `coda` is "none").

## Text to paste into the generator's prompt

```
COLLOCATION CARDS. MANDATORY, ON TOP OF THE HIGHLIGHT AND CONNECTOR RULES.

C1. THE PAIR
- pattern is one of: verb-noun (make a decision), adj-noun (heavy rain),
  adv-adj (deeply sorry), verb-adv (work hard, drive carefully).
- partner is ONE word, the one the reader must find. anchor is ONE word, the one the
  teaser gives.
- frame is the whole phrase with {partner} where the partner goes, articles included:
  "{partner} a decision", "work {partner}". word is frame with {partner} filled in.
- Only pairs a learner gets wrong are worth a card: the partner can't be guessed from the
  Vietnamese meaning alone.

C2. DISTRACTORS
- 4 of them (3 to 7 accepted), one word each, all different, never the partner.
- The words a Vietnamese learner actually reaches for: the literal translation (strong
  rain, do a mistake), the other delexical verbs (make / do / take / have / get / give),
  the usual intensifiers (strong / heavy / big / high; deeply / highly / strongly).
- NEVER a distractor that is also right for the meaning: no "take a look" beside "have a
  look", no "highly recommend" beside "strongly recommend", no "hard" beside "rain
  heavily". If a second partner is right, say so in tipVi ("highly recommend cũng đúng")
  and leave it out of the distractors.
- A known trap is welcome: "hardly" beside "work hard".

C3. THE TEASER (leadVi)
- One Vietnamese question naming the word class asked for, the anchor in plain text exactly
  once, and the meaning: "Động từ nào đi với progress | để nói /tiến_bộ/?",
  "Tính từ nào đi với rain | để nói mưa /tầm_tã/?", "Trạng từ nào đi với work | để nói
  /chăm_chỉ/?". Động từ for verb-noun, Tính từ for adj-noun, Trạng từ for adv-adj and
  verb-adv.
- NEVER mark the anchor (/decision/ is refused). The app lights it itself.
- The one mark is a two-syllable Vietnamese word, Rules 1–4.

C4. DEFINITION AND ANTICIPATION
- As for a vocabulary card: one sentence, one mark, whole (Rule 8), digits (Rule 9).
- anticipateVi is a moment where the phrase would be said, not a definition.
- No clue holds the English phrase, or the partner beside the anchor.

C5. USAGE AND TIP
- One English sentence with _____ where the phrase goes and "fill" holding the form that
  fills it ("making progress", "caught fire").
- tipVi: the wrong pair learners say ("Không nói do progress."), or a second right partner
  ("run a risk cũng đúng."), or null.
```

## Importing

```bash
npm run vocab:import -- docs/Batches/en/<batch>.json --pack en-collocation
```

```bash
npx tsx scripts/assign-share-codes.ts
```

```bash
npm run check:collocation && npm run check:emphasis-runs && npm run check:clue-whole
```

`normalizeDeck` refuses the whole batch on a frame without exactly one slot or one anchor, an
answer that isn't the frame filled, a partner or distractor of more than one word, the partner
among the distractors, a marked or missing anchor in the teaser, or the answer inside a clue.
`check:collocation` warns when fewer than two distractors come from the pattern's pool of usual
suspects (`PARTNER_POOLS` in `lib/content-types/collocation-schema.ts`); read the card, and keep
it if its near misses are right for that pair. `check:clue-whole` may list a clue as an
unreviewed gap candidate; read it, and if it is a whole sentence record an `ok` verdict in
`scripts/data/clue-review-ledger.json` rather than raising the ratchet.

## Tuning

How the cards play (labels, how the anchor is lit, the spin's timing and look, the mix share)
is `src/features/vocabulary/lib/content-types/collocation-tuning.ts`, tried live in
/content-lab ("Tinh chỉnh") under `npm run dev`. It never touches the phrasal quiz's file.

## Word Refinery

The pilot batch (`docs/Batches/en/collocation-pilot.json`, 40 cards) was written by hand. For
decks at scale, Word Refinery's KineMedia export learns `kind: "collocation"` and its five fields
under a new `formatVersion`: raise it there first, then `REFINERY_FORMAT_VERSION` in
`scripts/import-vocabulary.ts` (docs/word-refinery-import.md).
