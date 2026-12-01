# Content types

KineMedia's feed plays more than one kind of card. The vocabulary quiz is the `word` kind;
the phrasal-verb quiz (`phrasal`) is the first other kind. Grammar, word usage and
conversation guides are expected to follow. This page is how the pieces fit, and what a new
kind has to bring.

## One envelope, one payload

Every deck card has the **envelope** every system around a card already reads:

`id`, `word` (the answer), `shareCode`, `meaningVi`, `defVi`, `leadVi`, `anticipateVi`,
`usage`, `pos`, `ipa`, `level`, `topic(s)`, `grammar` (folded from flat fields).

History and the memory sheet, share links (`/w/<code>`), word reports and blocking,
bookmarks, engagement totals, streaks, the meaning panel, the reveal burst and the spelling
coda read only these, so a new kind needs none of them changed.

A kind adds a **`kind`** discriminator and its own fields. A card that names no kind is a
word: every deck compiled before kinds existed, every reader-imported pack and every test
fixture keeps meaning what it meant, and `normalizeDeck` drops `kind: "word"` again on the
way out so a word deck compiles byte for byte as before.

| Kind      | Own fields                              | Pages                                                         |
| --------- | --------------------------------------- | ------------------------------------------------------------- |
| `word`    | none                                    | lead, definition, letters, usage, anticipation, reveal, coda  |
| `phrasal` | `base`, `particle`, `distractors` (3–7) | teaser (`leadVi`), definition, spin, anticipation, reveal, coda |

## Where each piece lives

| Piece                       | File                                                            |
| --------------------------- | --------------------------------------------------------------- |
| Kind names, feed choices    | `src/features/vocabulary/lib/content-types/kinds.ts` (leaf)     |
| Registry (pages, clue fields, label, level progress) | `lib/content-types/index.ts`         |
| Deck schema (envelope + union) | `lib/schema.ts` (`normalizeDeck` is the one entry point)     |
| A kind's own fields + checks | `lib/content-types/phrasal-schema.ts`                          |
| A kind's page sequence       | `lib/content-types/phrasal.ts`, ending in `paginateStages`     |
| A page that is not text      | `LearningStage.render` + a branch in `VocabularyStage`         |
| Paging by kind, the mix      | `lib/paging.ts` (`kind` on the request, `mixSlot`)             |
| The reader's choice          | "Loại thẻ" in the settings panel (`FeedControls`, English host) |

## The feed

A stream asks for one kind or `mix`; no kind means words, the launch feed. `kind` is part of
the request, the signed stream token and the rate-limit key, but only when it is not
`word`, so every word stream's URL, token and occurrence ids are exactly what they were.
A `mix` stream puts a phrasal card in every `MIX_EVERY`-th slot (6) and reads each kind in
its own shuffled order (`mixSlot`, closed form, so any page can be cut on its own). The
difficulty picker is sized by the stream's kind (a mix by its words). Feed fallbacks widen
level, topic and track, never kind.

A finished phrasal card counts for the streak and the daily goal but not for CEFR level
progress, which measures vocabulary (`countsForLevelProgress`).

## Adding a kind

1. Name it in `CONTENT_KINDS` (`kinds.ts`).
2. Give it its fields in `schema.ts`'s union (`envelopeSchema.extend({ kind: z.literal(…), … })`)
   and its hard checks next to it, run inside `normalizeDeck`.
3. Write its stage builder; end it in `paginateStages` so text pages are paginated and gated.
4. Register it in `CONTENT_TYPES` with its label, clue fields and renders.
5. A page that is not text: add a `render` id to `LearningStage`, a lazy component in
   `VocabularyStage`, and a duration in `stageDurationMs`. The component follows the motion
   rules below.
6. Its decks are ordinary packs (`npm run vocab:import -- <batch> --pack en-<kind>`).

`content-types.test.ts` fails until the registry and the renderers agree.

## Motion rules for a new page

- Entrances go through `usePausableEntrance` under the page's own `useEntranceClock`.
- Anything continuous is a pure function of that clock's played time (see
  `lib/particle-reel.ts`), so a pause, an overlay or page attention freezes it exactly and a
  still export draws its final frame.
- Reduced motion gets an opacity-only form, never nothing.
- A page never moves the card on: no `onAnimationComplete`, no callback. Its time is
  `stageDurationMs` × the reader's pace; only that clock or a reader's tap advances it.

## Looking at a kind: /content-lab

Under `npm run dev`, /content-lab plays a kind's mock cards (`src/features/vocabulary/lab`,
20 phrasal verbs today, one mock deck per kind in `lab-decks.ts`) in the reader's own card,
inside a phone-sized frame (/content-lab-play, so the card lays out for the phone, not the
desktop). Beside it: pace, palette, frame size, reduced motion, loop, and the card's pages as
the stage builder writes them (lit and underlined words, the spin's options and timings). The
mocks pass normalizeDeck and the highlight checks (`phrasal-mock.test.ts`); nothing in the lab
is served or recorded.

## Checks

- `npm run check:phrasal`: every phrasal card re-parses, has a teaser, a meaning and a share
  code, and spins 4–8 options; it warns when fewer than two distractors are real phrasal
  verbs with the base.
- `check:emphasis-runs` walks each card through its own kind's pages (a teaser counts as a
  lead). The clue checks (`check:clue-whole`, `check:word-joiners`, `check:deck-pages`,
  `scan-worded-numbers`, `check:pronoun-agreement`) read `leadVi`, `defVi` and
  `anticipateVi`, which every kind shares.

Generation rules for the phrasal deck: [phrasal-verb-generation-handoff.md](phrasal-verb-generation-handoff.md).
