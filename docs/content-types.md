# Content types

KineMedia's feed plays more than one kind of card. The vocabulary quiz is the `word` kind; the
phrasal-verb quiz (`phrasal`) and the collocation quiz (`collocation`) are the two spinning
quiz kinds beside it. Grammar, word usage and conversation guides are expected to follow. This
page is how the pieces fit, and what a new kind has to bring.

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

| Kind          | Own fields                                                   | Pages                                                           |
| ------------- | ------------------------------------------------------------ | --------------------------------------------------------------- |
| `word`        | none                                                         | lead, definition, letters, usage, anticipation, reveal, coda    |
| `phrasal`     | `base`, `particle`, `distractors` (3–7)                      | teaser (`leadVi`), definition, spin, anticipation, reveal, coda |
| `collocation` | `anchor`, `partner`, `frame`, `pattern`, `distractors` (3–7) | teaser (`leadVi`), definition, spin, anticipation, reveal       |

The two quiz kinds share one page sequence (`content-types/spin-quiz.ts`): the teaser names the
fixed English word (base verb, anchor) in plain text and the builder lights it; the spin shows
the line with a reel in the slot (`pass [ out ]`, `[ make ] a decision`, `work [ hard ]`); the
answer lights the asked-for word. Whether a spelling page follows is the kind's tuning.

## Where each piece lives

| Piece                          | File                                                                       |
| ------------------------------ | -------------------------------------------------------------------------- |
| Kind names, feed choices       | `src/features/vocabulary/lib/content-types/kinds.ts` (leaf)                |
| Registry                       | `lib/content-types/index.ts` (pages, clue fields, label, level progress, coda) |
| Deck schema (envelope + union) | `lib/schema.ts` (`normalizeDeck` is the one entry point)                   |
| A kind's own fields + checks   | `lib/content-types/phrasal-schema.ts`, `collocation-schema.ts`             |
| A kind's page sequence         | `lib/content-types/phrasal.ts`, `collocation.ts` (both via `spin-quiz.ts`) |
| A kind's tuning                | `lib/content-types/phrasal-tuning.ts`, `collocation-tuning.ts` (shape: `tuning.ts`) |
| The reel and the spin page     | `lib/slot-reel.ts` (pure math), `components/SlotSpinPage.tsx` (lazy)       |
| A page that is not text        | `LearningStage.render` + a branch in `VocabularyStage`                     |
| Paging by kind, the mix        | `lib/paging.ts` (`kind` on the request, `mixPattern`, `mixSlot`)           |
| The reader's choice            | "Loại thẻ" in the settings panel (`FeedControls`, English host)            |

## Tuning, one file per kind

Everything a tuning pass touches for a quiz kind is in its own file, so tuning one kind never
moves another: the page labels, how the fixed English word is lit on the teaser, whether the
answer lights the asked-for word, the coda (`spelling` or `none`), the kind's share of a mixed
stream (`mixEvery`), and the reel's timing (wait, launch speed, laps, hold per option, step,
rest on `?`, the reduced-motion column) and look (rows, font scale and cap, row height, gaps,
neighbour fade, slot rule). The reel math and the spin page hold no numbers of their own.

`phrasal-tuning.ts` keeps the values the particle spin had before the files existed
(`slot-reel.test.ts` pins them). `collocation-tuning.ts` starts from them with no spelling page,
a slightly slower last lap and a smaller face.

A kind whose coda is `none` ends on its answer: the answer's own clock ends the word, a forward
tap there ends it the way a tap on the coda does, and the centre still pauses so the meaning
panel can be read.

## The feed

A stream asks for one kind or `mix`; no kind means words, the launch feed. `kind` is part of
the request, the signed stream token and the rate-limit key, but only when it is not `word`, so
every word stream's URL, token and occurrence ids are exactly what they were. A `mix` stream
lays out one cycle (`mixPattern`): words fill, and each quiz kind with cards under the filters
takes one slot in every `mixEvery` from its tuning, two kinds of the same spacing set apart
(word, word, collocation, word, word, phrasal). Each kind is read in its own shuffled order
(`mixSlot`, closed form, so any page can be cut on its own). The difficulty picker is sized by
the stream's kind (a mix by its words). Feed fallbacks widen level, topic and track, never
kind. The default stream stays words only.

A finished quiz card counts for the streak and the daily goal but not for CEFR level progress,
which measures vocabulary (`countsForLevelProgress`).

## Adding a kind

1. Name it in `CONTENT_KINDS` (`kinds.ts`).
2. Give it its fields in `schema.ts`'s union (`envelopeSchema.extend({ kind: z.literal(…), … })`)
   and its hard checks next to it, run inside `normalizeDeck`.
3. Write its stage builder; end it in `paginateStages` so text pages are paginated and gated. A
   spinning quiz uses `buildSpinQuizStages` and gets a tuning file in `QUIZ_KINDS`.
4. Register it in `CONTENT_TYPES` with its label, clue fields, renders and tuning.
5. A page that is not text: add a `render` id to `LearningStage`, a lazy component in
   `VocabularyStage`, and a duration in `stageDurationMs`. The component follows the motion
   rules below.
6. Its decks are ordinary packs (`npm run vocab:import -- <batch> --pack en-<kind>`), with its
   own check script and generation handoff.
7. A tab in /content-lab: a mock deck of about 20 cards in `lab/lab-decks.ts`.

`content-types.test.ts` fails until the registry and the renderers agree.

## Motion rules for a new page

- Entrances go through `usePausableEntrance` under the page's own `useEntranceClock`.
- Anything continuous is a pure function of that clock's played time (see `lib/slot-reel.ts`),
  so a pause, an overlay or page attention freezes it exactly and a still export draws its
  final frame.
- Reduced motion gets an opacity-only form, never nothing.
- A page never moves the card on: no `onAnimationComplete`, no callback. Its time is
  `stageDurationMs` × the reader's pace; only that clock or a reader's tap advances it.

## Looking and tuning: /content-lab

Under `npm run dev`, /content-lab plays a kind's mock cards (`src/features/vocabulary/lab`, 20
per kind, one mock deck per kind in `lab-decks.ts`) in the reader's own card, inside a
phone-sized frame (/content-lab-play, so the card lays out for the phone, not the desktop).
Beside it: the reader's settings (pace, palette, reduced motion, loop), the frame's size, the
playing card's pages as the stage builder writes them (lit and underlined words, the spin's
options and timings), and the **Tinh chỉnh** panel: every value of the kind's tuning as a slider
or field. An edit is laid over that kind's file in the frame a moment later and kept in this
browser until "Về mặc định"; "Chép cấu hình" copies the result as the TypeScript to paste into
the kind's tuning file. The mocks pass normalizeDeck and the highlight checks
(`lab-mocks.test.ts`); nothing in the lab is served or recorded.

## Checks

- `npm run check:phrasal`: every phrasal card re-parses, has a teaser, a meaning and a share
  code, and spins 4–8 options; it warns when fewer than two distractors are real phrasal verbs
  with the base.
- `npm run check:collocation`: the same for collocation cards; it warns when fewer than two
  distractors come from the pattern's pool of usual suspects.
- `check:emphasis-runs` walks each card through its own kind's pages (a teaser counts as a
  lead). The clue checks (`check:clue-whole`, `check:word-joiners`, `check:deck-pages`,
  `scan-worded-numbers`, `check:pronoun-agreement`) read `leadVi`, `defVi` and
  `anticipateVi`, which every kind shares.

Generation rules: [phrasal-verb-generation-handoff.md](phrasal-verb-generation-handoff.md),
[collocation-generation-handoff.md](collocation-generation-handoff.md).
