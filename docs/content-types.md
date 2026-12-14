# Content types

KineMedia's feed plays more than one kind of card. The vocabulary quiz is the `word` kind;
`phrasal` teaches a base plus particle and `collocation` teaches the partner that naturally
goes with an anchor. Grammar, word usage and conversation guides may follow. This page is
how the pieces fit, and what a new kind has to bring.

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

| Kind          | Own fields                                                   | Pages                                                  | Coda     |
| ------------- | ------------------------------------------------------------ | ------------------------------------------------------ | -------- |
| `word`        | none                                                         | lead, definition, letters, usage, anticipation, reveal | spelling |
| `phrasal`     | `base`, `particle`, `distractors` (3–7)                      | teaser, definition, slot spin, anticipation, reveal    | spelling |
| `collocation` | `anchor`, `partner`, `frame`, `pattern`, `distractors` (3–7) | teaser, definition, slot spin, anticipation, reveal    | none     |
| `error-marking` (dedicated feed) | proficiency, skill focus and ordered `segments` with 2–4 edits | sentence and proofreader marks, one explanation per edit, corrected sentence | none |

## Where each piece lives

| Piece                                                | File                                                            |
| ---------------------------------------------------- | --------------------------------------------------------------- |
| Kind names, feed choices                             | `src/features/vocabulary/lib/content-types/kinds.ts` (leaf)     |
| Registry (pages, clue fields, label, level progress) | `lib/content-types/index.ts`                                    |
| Deck schema (envelope + union)                       | `lib/schema.ts` (`normalizeDeck` is the one entry point)        |
| A kind's own fields + checks                         | `lib/content-types/<kind>-schema.ts`                            |
| A kind's page sequence                               | `lib/content-types/<kind>.ts`, ending in `paginateStages`       |
| Labels, coda, mix and spin tuning                    | `lib/content-types/<kind>-tuning.ts`                            |
| A page that is not text                              | `LearningStage.render` + a branch in `VocabularyStage`          |
| Shared slot motion                                   | `components/SlotSpinPage.tsx` + `lib/slot-reel.ts`              |
| Paging by kind, the mix                              | `lib/paging.ts` (`kind` on the request, per-kind schedule)      |
| The reader's choice                                  | "Loại thẻ" in the settings panel (`FeedControls`, English host) |

## The feed

A stream asks for one kind or `mix`; no kind means words, the launch feed. `kind` is part of
the request, the signed stream token and the rate-limit key, but only when it is not
`word`, so every word stream's URL, token and occurrence ids are exactly what they were.
A `mix` stream reads each non-word kind's `mixEvery` from its own tuning file. With both
current kinds set to 6, the six-slot cycle is word, word, collocation, word, word, phrasal.
Each kind has its own shuffled order (`mixSlot`, closed form, so any page can be cut on its
own). The difficulty picker is sized by the stream's kind (a mix by its words). Feed
fallbacks widen level, topic and track, never kind.

A finished phrasal or collocation card counts for the streak and daily goal but not for
CEFR level progress, which measures vocabulary (`countsForLevelProgress`).

## Adding a kind

1. Name it in `CONTENT_KINDS` (`kinds.ts`).
2. Give it a `<kind>-schema.ts`, add those fields to `schema.ts`'s union, and run its hard
   checks inside `normalizeDeck`.
3. Write its stage builder; end it in `paginateStages` so text pages are paginated and gated.
4. Give it `<kind>-tuning.ts`, then register it in `CONTENT_TYPES` with its label, clue
   fields, coda, mix weight and renders.
5. A page that is not text: add a `render` id to `LearningStage`, a lazy component in
   `VocabularyStage`, and a duration in `stageDurationMs`. The component follows the motion
   rules below.
6. Its decks are ordinary packs (`npm run vocab:import -- <batch> --pack en-<kind>`), with its
   own check script and generation handoff.
7. A tab in /content-lab: a mock deck of about 20 cards in `lab/lab-decks.ts`.

`content-types.test.ts` fails until the registry and the renderers agree.

## Motion rules for a new page

- Entrances go through `usePausableEntrance` under the page's own `useEntranceClock`.
- Anything continuous is a pure function of that clock's played time (see
  `lib/slot-reel.ts`), so a pause, an overlay or page attention freezes it exactly and a
  still export draws its final frame.
- Reduced motion gets an opacity-only form, never nothing.
- A page never moves the card on: no `onAnimationComplete`, no callback. Its time is
  `stageDurationMs` × the reader's pace; only that clock or a reader's tap advances it.

## Looking and tuning: /content-lab

Under `npm run dev`, /content-lab plays a kind's mock cards (`src/features/vocabulary/lab`,
20 phrasal and 20 collocation cards, one mock deck per kind in `lab-decks.ts`) in the reader's own card,
inside a phone-sized frame (/content-lab-play, so the card lays out for the phone, not the
desktop). Beside it: pace, palette, frame size, reduced motion, loop, and the card's pages as
the stage builder writes them (lit and underlined words, the spin's options and timings). The
mocks pass normalizeDeck and the highlight checks (`lab-mocks.test.ts`), and the test keeps
them distinct from each shipped pilot; nothing in the lab is served or recorded. The Tinh
chỉnh panel edits only the selected kind's live tuning and copies a TypeScript object for its
own tuning file.

The **Sửa lỗi** tab filters cards by CEFR level and primary focus: basic grammar, common
misconceptions, look-alike words, natural English and IELTS Writing precision. The last two
treat edits as suggestions; a grammatical sentence is not marked incorrect for being less
idiomatic or less precise. IELTS levels here are teaching levels, not predicted band scores.
The card list and playback order run from A1 to C2, including when filtered by skill.
Ordered segments reconstruct the incorrect and corrected sentences without looking up words
by spelling. Marks draw in sentence order after the words arrive. Each explanation keeps
earlier fixes clean and leaves the original strokes on the upcoming errors. The active mark
draws before its edit plays in place. Its
line layout reserves the wider form of the edit before playback. English correction
highlights use one word or value per correction, including on the final sentence; the
Vietnamese clue gate is unchanged.

On the English host, Settings → Loại thẻ → Sửa lỗi opens `/feed/error-marking`. The
dedicated route uses the same reader, sound and playback controls as the vocabulary
feed, with skill and CEFR filters in Settings. Flicks move between lessons and the
left/right tap zones turn scenes. Timed playback follows the regular feed settings;
there is no early reveal button on an error-marking lesson. The stream orders the
matching lessons from easier to harder and cycles through them.
The deck is not included in the usual word stream or the mix. The original
22-card pilot and the 60- and 65-card batches ship as separate packs. See the
[Error Marking curriculum](error-marking-curriculum.md) for the 125-pattern map,
batch coverage, and import instructions.

## Checks

- `npm run check:phrasal`: every phrasal card re-parses, has a teaser, a meaning and a share
  code, and spins 4–8 options; it warns when fewer than two distractors are real phrasal
  verbs with the base.
- `npm run check:collocation`: requires the 40-card English pilot, re-parses every card,
  requires teaser, meaning and share code, and holds the spin to 4–8 options; it warns when
  fewer than two distractors come from the pattern's near-miss pool.
- `check:emphasis-runs` walks each card through its own kind's pages (a teaser counts as a
  lead). The clue checks (`check:clue-whole`, `check:word-joiners`, `check:deck-pages`,
  `scan-worded-numbers`, `check:pronoun-agreement`) read `leadVi`, `defVi` and
  `anticipateVi`, which every kind shares.

Generation rules: [phrasal-verb-generation-handoff.md](phrasal-verb-generation-handoff.md)
and [collocation-generation-handoff.md](collocation-generation-handoff.md).
