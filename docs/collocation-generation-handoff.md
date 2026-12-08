# HANDOFF: generating collocation cards

**For:** a wording agent, Word Refinery export, or a person writing collocation decks.
**Builds on:** [highlight-generation-rule.md](highlight-generation-rule.md) and
[word-joiner-generation-handoff.md](word-joiner-generation-handoff.md). Where this page is
silent, those rules apply unchanged. The runtime architecture is in
[content-types.md](content-types.md).

## The card

```jsonc
{
  "kind": "collocation",
  "id": "co-reach-an-agreement", // co-<answer, spaces as ->
  "word": "reach an agreement", // exactly frame with partner inserted
  "anchor": "agreement", // one lower-case word, plain in the teaser
  "partner": "reach", // one lower-case word, the answer in the reel
  "frame": "{partner} an agreement", // exactly one slot and one anchor
  "pattern": "verb-noun", // verb-noun | adj-noun | adv-adj | verb-adv
  "distractors": ["make", "do", "take", "have"],
  "meaningVi": "đạt được thỏa_thuận",
  "leadVi": "Động từ nào đi với agreement | để nói /thống_nhất/?",
  "defVi": "Hai bên | cùng chấp_nhận | một /phương_án/ chung.",
  "anticipateVi": "Thương_lượng cả tuần, | cuối cùng | đôi bên cùng /gật_đầu/?",
  "usage": [
    {
      "en": "The two sides finally _____.",
      "fill": "reached an agreement",
      "vi": "Hai bên cuối cùng đã đạt được thỏa_thuận.",
    },
  ],
  "pos": "collocation",
  "level": "B1",
  "topic": "communication",
  "topics": ["communication"],
  "collocations": [{ "text": "reach a broad agreement", "vi": "đạt đồng_thuận rộng_rãi" }],
  "tipVi": "Không nói make an agreement trong nghĩa này.",
}
```

The pages are teaser → definition → slot spin → anticipation → answer. Collocation tuning
ends there; it deliberately has no spelling coda.

## Text to paste into a generator prompt

```text
COLLOCATION CARDS. MANDATORY, ON TOP OF THE HIGHLIGHT AND CONNECTOR RULES.

C1. THE ANSWER
- Use exactly one pattern: verb-noun, adj-noun, adv-adj or verb-adv.
- anchor and partner are each one lower-case English word. Hyphen/apostrophe inside a word
  is accepted; spaces are not.
- frame contains {partner} exactly once and anchor exactly once. Replacing the slot with
  partner, then normalizing spaces, must equal word exactly.
- Keep articles and other fixed words in frame: "{partner} a decision", not a second slot.

C2. DISTRACTORS
- Write 4 distractors (3 to 7 accepted), all one lower-case word, all different, never the
  right partner.
- At least 2 come from the usual near-miss pool for that pattern:
  verb-noun: make do take have get give pay keep catch break put set run hold tell say
  adj-noun: heavy strong high big large deep hard thick bitter fast great huge tall wide light powerful
  adverbs: deeply highly bitterly fully badly strongly utterly totally completely very greatly seriously really extremely
- A distractor must not also make an equally correct phrase in the intended sense. Do not
  teach a false distinction merely to fill the reel.

C3. THE TEASER (leadVi)
- Ask in Vietnamese which partner goes with the anchor. Name anchor in plain English exactly
  once: "Động từ nào đi với agreement | để nói /thống_nhất/?".
- NEVER mark the anchor. The stage builder underlines it.
- Mark one whole Vietnamese meaning or image under the shared Rules 1-9.

C4. DEFINITION AND ANTICIPATION
- One Vietnamese sentence and one whole mark in each field.
- defVi explains the complete phrase without saying the English answer.
- anticipateVi is a moment where someone would use the phrase, not another definition.
- Neither clue may contain word, or partner beside anchor.

C5. USAGE AND GRAMMAR
- Give one natural English sentence. Use _____ where the complete phrase belongs and put the
  inflected text in fill. Vietnamese translates the complete sentence and keeps _ joins.
- Use existing grammar keys only: collocations for related pairings and tipVi for the common
  wrong pairing. Add neither when there is nothing useful to teach.
```

## Importing and checking

```bash
npm run vocab:import -- docs/Batches/en/<batch>.json --pack en-collocation
npm run share:codes
npm run check:collocation
npm run check:emphasis-runs
npm run check:clue-whole
```

`normalizeDeck` refuses a malformed slot, repeated/missing anchor, multi-word partner or
distractor, duplicate option, marked teaser anchor, answer leak, or a filled frame that does
not equal `word`. `check:collocation` also requires the 40-card pilot, share codes, 4–8 spin
options and an English pack; pool quality remains a readable warning.

The hand-authored pilot is `docs/Batches/en/collocation-pilot.json`. The 20 cards in
`src/features/vocabulary/lab/collocation-mock.ts` are visual fixtures only and must never be
copied into a served deck; the lab test compares them with the shipped pack.

## Word Refinery

At scale, Word Refinery should export `kind` plus `anchor`, `partner`, `frame`, `pattern` and
`distractors` under a new KineMedia `formatVersion`. Raise that version in Word Refinery
first, then `REFINERY_FORMAT_VERSION` in `scripts/import-vocabulary.ts`. word-crawler remains
outside this content kind.
