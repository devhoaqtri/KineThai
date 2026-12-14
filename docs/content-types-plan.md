# Plan: content types, with the phrasal-verb quiz as the first new one

Status: **approved 2026-12-01 and built.** How the result is laid out and how to add the next
kind: [content-types.md](content-types.md). Where the build differs from this plan:

- The type choice lives in the settings panel ("Loại thẻ"), not the difficulty drawer, and
  lasts for the session (it is not remembered across visits yet).
- The spin page is drawn inside VocabularyStage (lazy), so VocabularyCard changed in two
  places, not three: building the stages and timing a page that is not text.
- `coda` and `masks` were left out of the registry until a kind needs them: both kinds use
  the spelling coda, and the answer leak checks live in normalizeDeck.

---

## 0. The idea in one paragraph

Every deck entry becomes a **card** with a shared *envelope* (the fields every system around the
card already reads: `id`, `word`, `shareCode`, `meaningVi`, `defVi`, `leadVi`, `anticipateVi`,
`usage`, `level`, `topics`, `pos`, `ipa`, `grammar`) plus a `kind` discriminator and a
small per-kind *payload*. A per-kind **registry entry** owns only what really differs:
the deck schema of its payload, the extra validation, the page sequence, the renderer for
any new page, and which clue fields the checks must read. History, the memory sheet, share
links, reports and blocking, bookmarks, streaks, the meaning panel, the reveal burst, the
spelling coda, the measured clue layout and the highlight gate all keep reading the envelope,
so they work for a new kind **unchanged**. A card with no `kind` is `"word"`, so every compiled
deck, custom pack and test fixture keeps parsing byte for byte.

---

## 1. The phrasal-verb card

### 1.1 Deck shape (what a generator writes)

```jsonc
{
  "kind": "phrasal",
  "id": "pv-pass-out",               // ids prefixed pv- so they never meet a word id
  "word": "pass out",                // the answer, shown on the reveal; envelope field
  "base": "pass",                    // phrasal payload
  "particle": "out",                 // one or two tokens ("up with", "forward to")
  "distractors": ["on", "by", "over", "away", "up"],
  "meaningVi": "ngất_xỉu",
  "leadVi": "Cụm nào đi với pass | mang nghĩa /ngất_xỉu/?",   // the TEASER
  "defVi": "Bất_tỉnh | trong chốc_lát | vì mệt, nóng hay /sợ_hãi/.",
  "anticipateVi": "Đứng giữa trưa | nắng 38 độ | mà quên /uống_nước/?",
  "usage": [
    { "en": "He _____ in the heat.", "vi": "Anh ấy ngất_xỉu vì nóng.", "fill": "passed out" }
  ],
  "pos": "phrasal verb",
  "ipa": "/ˌpɑːs ˈaʊt/",
  "level": "B1",
  "topics": ["health"],
  "separable": null,                 // flat grammar fields, folded into word.grammar
  "transitive": "không"
}
```

Decisions (open questions answered by default):

- **The teaser is stored in `leadVi`.** It plays the lead's role (first page, Vietnamese,
  measured, gated), and every existing check that reads `leadVi` (emphasis runs, clue-whole,
  worded numbers, word joiners, pronoun agreement) then covers it with no change. A fallback
  template `Cụm nào đi với {base} | mang nghĩa /{meaningVi}/?` is used only when a card has
  no `leadVi` (and `check:deck-pages` reports how many lean on it).
- **The base verb is written plain in the teaser, never marked.** The Vietnamese gate refuses
  a one-syllable English mark, so `/pass/` would just go dark. The stage builder lights it
  structurally as `secondaryEmphasis: { phrase: base, variant: "underline" }` (underline reads
  on deep and pale cards alike; the letter clue already uses a second, independent mark this
  way). The teaser's own `/…/` marks pass through `gateHighlight` exactly like any clue page.
- **Distractors are authored**, 3–7 of them, drawn from a closed list `PARTICLES`
  (`lib/particles.ts`: up, down, out, off, on, in, over, away, back, through, around, along,
  about, across, by, for, into, after, ahead, apart, aside, forward, together, under, with,
  plus two-token ones: up with, out of, in on, forward to, down on, away with, up to, on with).
  At least two should form a real phrasal verb with the base (`pass on`, `pass by`) so the
  spin teaches something; that is a generator rule, checked as a warning, not a hard fail.
- **Separable verbs** (`turn the music down`): the usage line may be written in full with no
  blank; `FilledUsage` already shows a sentence with no blank as plain text. The blank-plus-
  `fill` form stays the normal case and handles inflection (`passed out`).
- **Grammar**: two new flat keys, `separable` and `transitive`, each a gloss row in
  `lib/grammar.ts` ("tách được", "cần tân ngữ"); the "Nâng cao" section renders them with no
  new UI (AGENTS rule).

### 1.2 Validation added to `normalizeDeck` (phrasal kind only)

Hard errors, so nothing half-valid is ever written:
- `word === base + " " + particle` (after NFC and apostrophe folding).
- `particle` and every distractor are in `PARTICLES`; distractors distinct; none equals the
  particle.
- `leadVi` (when present) contains `base` as a whole word exactly once, **unmarked**.
- The full answer (`pass out`) appears in none of `leadVi`, `defVi`, `anticipateVi`
  (generalises today's `anticipateVi` leak check via `answerPattern`). The particle alone is
  *not* checked in Vietnamese text: `in` is a Vietnamese word.
- Dedupe is per kind: `mergeCatalogs` and `normalizeDeck` key headwords as
  `${kind}:${headword}`; ids stay globally unique (reports, blocks, history are by id).

---

## 2. The generic content-type registry

New folder `src/features/vocabulary/lib/content-types/`:

```ts
// index.ts
export const CONTENT_KINDS = ["word", "phrasal"] as const;
export type ContentKind = (typeof CONTENT_KINDS)[number];
export const kindOf = (card: { kind?: ContentKind }) => card.kind ?? "word";

export type ContentType<K extends ContentKind> = {
  kind: K;
  label: string;                    // "Từ vựng", "Cụm động từ" (filter chip)
  payloadSchema: ZodObject;         // extends the envelope in the deck schema
  validate(card, index): string[];  // extra hard errors, run inside normalizeDeck
  stages(card, style): LearningStage[];  // the page sequence
  clueFields: readonly ("leadVi" | "defVi" | "anticipateVi" | string)[]; // what checks read
  masks(card): string[];            // strings no clue page may show
  coda: "spelling" | "none";        // the page after the reveal
  pageDurationMs?(stage, style): number | undefined; // for non-text pages
  countsForLevelProgress: boolean;  // word: true, phrasal: false (see §4)
};
export const CONTENT_TYPES: { [K in ContentKind]: ContentType<K> };
```

- `word.ts` wraps today's `buildStages` **unchanged** (lead, definition, letters, usage,
  anticipation, reveal).
- `phrasal.ts` holds the phrasal schema, validation and stage sequence.
- `schema.ts`: the deck schema becomes `z.preprocess(defaultKind, z.discriminatedUnion("kind",
  [wordCard, phrasalCard]))` where each member is `envelope.extend(payload)`. `normalizeDeck`
  stays the one entry point: it parses, runs the envelope checks it runs today, then
  `CONTENT_TYPES[kind].validate`. The exported `VocabularyWord` type becomes the union
  (`WordCard | PhrasalCard`); since every consumer reads envelope fields only, nothing outside
  the stage builder and the card's renderer switch has to narrow it.
- `stages.ts` gains `buildCardStages(card, style)` = `CONTENT_TYPES[kindOf(card)].stages(...)`,
  followed by the same per-page `paginateText` + `gateHighlight` tail that exists today
  (moved into a shared helper so a new kind cannot forget it).
- `LearningStage` gains one optional field, `render?: "text" | "particle-spin"` (default
  "text"), plus `spin?: { base: string; options: string[] }`. A future kind adds a render id
  and a component, nothing else.

How the next kinds fit (sketch only, not in scope):
- **grammar** (`used to`, `would rather`): envelope + `pattern`, `contrast` payload; pages
  teaser → definition → a "pick the form" spin reusing `particle-spin` with forms as options →
  anticipation → reveal.
- **word usage** (make vs do): envelope + `pair`; a two-cell spin.
- **conversation guides**: a `render: "long-text"` page built on the sentence-by-sentence
  reader now on `test/long-clues` (that branch stays a lab; the renderer would be ported to
  main only when that type is planned).

---

## 3. Page sequence and the spin page

### 3.1 Phrasal stages (from `phrasal.ts`)

| # | stage id | render | text / content | label | gated |
|---|---|---|---|---|---|
| 1 | `teaser-n` | text | `leadVi` (masked), base lit as `secondaryEmphasis` | "Đoán cụm từ" | yes |
| 2 | `definition-n` | text | `defVi` (masked) | "Ý nghĩa" | yes |
| 3 | `spin` | particle-spin | base + shuffled `[particle, ...distractors]` | "Đi với giới từ nào?" | no (no Vietnamese) |
| 4 | `anticipation-n` | text | `anticipateVi` (masked) | "Bạn đoán gì?" | yes |
| 5 | `reveal` | text (reveal) | `pass out`, particle lit as `dataEmphasis` | "Đây rồi!" | — |
| 6 | coda | spelling | today's `SpellingAnimation` (spaces already handled) | — | — |

No letters page and no usage page: the spin is this kind's hint, and the examples are on the
answer's meaning panel. `GATED_STAGE_IDS` gains `teaser`. The answer page is the existing
reveal: `VocabularyStage` + meaning panel + usage + "Nâng cao" + share + reveal burst, all
unchanged; `VIEW_ANSWER_MS` history, recall copies and streaks work off it as today.

The option order is deterministic per card id (the same 31-hash `stages.ts` uses for the
letter clue), so a replay or revisit spins the same way.

### 3.2 `ParticleSpinPage` (new, `components/ParticleSpinPage.tsx`)

Look: the base verb set large on the left, a slot-machine reel on its right showing three
cells at once (dim above, bright in the window, dim below, masked by a gradient), all in the
card's palette (`--vocab-accent`). The strip is the options repeated, ending on a `?` cell.
The reel runs fast, slows, does its last lap at reading speed (≥ 260 ms per option, so every
distractor is read once clearly next to the correct one), and **comes to rest on `?`**, never
on a particle, so the page cannot give the answer away. It then holds until its page time is up.

Motion rules it follows:
- **Entrances through `usePausableEntrance`** under the page's `EntranceClockContext`
  (`useEntranceClock(paused, playKey)`): the base word and the reel frame arrive like clue words.
- **The reel position is a pure function of played time** (`lib/particle-reel.ts`:
  `reelOffset(t, layout)`, closed-form ease, clamped at the end), read from the same entrance
  clock and written into a `MotionValue` from `useAnimationFrame` only while playing. So an
  overlay, the settings sheet, page attention or a pause freezes it exactly, resume continues
  from the same spot, a rewind to the page restarts it (new `playKey`), and a still export
  draws the settled frame (`t = end`) exactly. Same principle as the reveal burst.
- **Reduced motion**: no reel. The options appear as a static column beside the base, each
  fading in (opacity only, staggered through `usePausableEntrance`), the `?` cell framed.
- **Never skips a scene**: the component takes no `onAdvance`/`onDone`, uses no
  `onAnimationComplete`, and fires nothing at the reel's end. The page moves on only by
  `useLearningPlayback` playing out its duration (autoplay) or a reader tap/swipe.
  `scene-skip-rule.test.ts` stays as is (no new call site in `VocabularyCard`), and a new test
  asserts the spin component imports nothing from playback or word-exit.
- **Duration**: `pageDurationMs` from the registry = spin time + last-lap reading time + 900 ms
  hold, times the reader's pace factor, like any clue page.
- **Sizing**: fitted with `fitVocabularyTextSize` to `base + widest option` inside the same
  clue band (`getTextSafeInsets`), so it never meets the stage label or progress bars; the
  headless walk in §6 proves it.
- **Bundle**: lazy-loaded like `HanziStrokeSpelling` and warmed when a phrasal card mounts,
  so the word feed's chunk does not grow.

`VocabularyCard` changes in exactly three places: `buildStages` → `buildCardStages`; page
durations ask the registry first for non-text pages; and the stage render picks
`ParticleSpinPage` when `stage.render === "particle-spin"`, otherwise `VocabularyStage` as
today. Gestures, progress bars, report panel, emoji and the exit strip are untouched.

---

## 4. Feed: filtering and mixing

- **Catalog**: phrasal cards ship in the English deck as their own compiled pack files,
  `data/packs/en-phrasal-<level>.json`, picked up by the existing `enPacks` glob. One catalog
  per locale, so the revision, blocklist digest, cursors and server-only deck guard work as now.
- **Request**: `FeedRequest`/`VocabularyFilters` gain `kind: "word" | "phrasal" | "mix"`,
  default **`"word"`**, validated in `endpoint.server.ts` against `CONTENT_KINDS` (+ "mix"),
  joined into the signed stream identity and the new-stream rate-limit key.
- **Paging** (`lib/paging.ts`, still pure, still shared with custom packs):
  `matchingPool` filters by kind; the pool cache key gains kind. A `mix` stream is a fixed
  schedule over two shuffled pools: position `p` is phrasal when `(p + 1) % MIX_EVERY === 0`
  (`MIX_EVERY = 6`), and each slot indexes its pool by how many slots of that kind came before,
  in closed form. Deterministic, cursor-safe, and a backfill or a reload lands on the same card.
- **Tallies**: `levelCounts`/`levelSamples` are taken over the stream's kind (`mix` → word),
  so the onboarding picker never offers "pass out" as a sample of B1 words.
- **Default experience**: the main feed stays **words only** at launch (Vi→En launch focus;
  nothing about the shipped feed changes). The filter drawer gets a type row
  ("Từ vựng · Cụm động từ · Trộn") on the English host only. Making `mix` the default is a
  one-constant change, to be done once the phrasal deck has ≥ 150 cards and passes every check.
- **Fallbacks** (`lib/feed-fallback`): the widening order stays level → topic → track; kind is
  never widened (a reader who chose phrasal verbs should not silently get words).
- **What counts where**: a finished phrasal card counts for streak and daily goal; it is kept
  in history and the memory sheet (the envelope copy works as is); it does **not** count toward
  CEFR level progress (`countsForLevelProgress: false`), which measures vocabulary.
- **Unchanged and fine**: share links (`/w/<code>` resolves any card; phrasal cards get codes
  from `assign-share-codes` and pass the same screen), reports/blocking (per deck, by id),
  bookmarks, engagement ledgers, the first-visit demo (stays words, `DEMO_WORD_IDS`), custom
  packs (always `word`).
- **Not in v1**: the posting pipeline and carousel pick only `kind: "word"` until a phrasal
  slide passes `check:carousel-fit` (its still frame is the settled spin, so it will work, but
  it is not proven yet). The word library (`/admin/library`) shows a kind tab and edits phrasal
  cards with their payload fields; saves still go through `normalizeDeck`.

---

## 5. Reused unchanged

`normalizeDeck` (one entry point, extended), `mergeCatalogs` (dedupe key only),
`catalog-source` globbing, `withWordJoiners`, `paginateText` with phrase edges,
`gateHighlight`, measured clue layout (`useMeasuredLines`, `solveMeasuredLines`, 4-syllable
cap, `relaxBelow`), `WordSequenceText` + entrance clock, `VocabularyStage` reveal, meaning
panel, `FilledUsage`, `WordGrammar`, `RevealBurst` rotation, `SpellingAnimation`,
`useLearningPlayback`, tap gestures and word exit, page attention, history/recall/streak,
share codes, word reports/blocks, engagement, feed fallback and backfill, deck guard.

---

## 6. Checks and tests

Unit (vitest):
- `schema.test.ts`: a phrasal card parses; a card with no kind is a word; each §1.2 hard error
  fires; per-kind dedupe; a word deck's compiled output is byte-identical to today's.
- `content-types.test.ts`: every kind has a stage builder, clue fields, and a component for
  every render id it emits; the endpoint's `kind` enum equals `CONTENT_KINDS` + "mix".
- `stages.test.ts`: phrasal sequence is teaser → definition → spin → anticipation → reveal;
  no letters/usage; teaser carries the base as `secondaryEmphasis`; spin options contain the
  particle and every distractor exactly once plus the final `?`, stable per id; nothing
  shows the masked answer.
- `particle-reel.test.ts`: offset at 0 and at end; monotone; last-lap dwell per option ≥ the
  read minimum; clamped past the end; lands on `?`.
- `paging.test.ts`: kind filter; mix schedule ratio and determinism across page boundaries;
  no adjacent repeat within a kind; tallies by kind; separate pool keys.
- `grammar.test.ts`: the two new keys fold and gloss.
- `spin-no-skip.test.ts`: the spin component imports no playback/word-exit API and has no
  `onAnimationComplete`.

Repo checks:
- Every checker that walks clue text reads `CONTENT_TYPES[kind].clueFields` through one helper
  (`scripts/lib/card-clues.ts`) instead of hard-coding `leadVi/defVi/anticipateVi`:
  `check:emphasis-runs`, `check:clue-whole`, `check:word-joiners`, `check:pronoun-agreement`,
  `scan-worded-numbers`, `check:deck-pages`, `check:text-pagination`. Their ratchets
  (`MAX_DARK_CLUE_PAGES`, `MAX_KNOWN_BROKEN_CLUES`, …) are not raised: the phrasal deck must
  ship with zero dark teaser/definition/anticipation pages and zero ledger-broken clues.
- New `check:phrasal`: particle list, distractor rules, the "≥ 2 real combinations" warning,
  every card has a share code and `meaningVi`, teaser fallback count.
- `check:deck-not-bundled`, `check:share-codes`, `demo-deck.test.ts` stay green unchanged.

Headless proof (puppeteer recipe already in use, localhost dev server):
- Walk every phrasal page at 375×812, 390×844 and a landscape phone; the lowest glyph of the
  spin and of each clue page clears the stage label and progress bars.
- Pause proof: open settings mid-spin, wait 1 s, the reel offset is unchanged; close, it
  continues from there. Reduced-motion run shows the static column.
- A full card plays through on autoplay and lands in history only after the answer's
  `VIEW_ANSWER_MS`.

---

## 7. How decks get made

- **Rules doc**: `docs/phrasal-verb-generation-handoff.md`, with the deck shape above and the
  generator rules: teaser names the base plain and the meaning in a `/…/` pair; definitions
  follow `highlight-generation-rule.md` (marks, Rule 8 whole sentences, Rule 9 digits) and
  `word-joiner-generation-handoff.md` (`_`, `=`, `|`); distractors from `PARTICLES`, at least
  two real combinations with the base; usage with `_____` + `fill`; CEFR level; ids `pv-…`.
  It ends with a paste-in prompt like the word-joiner handoff has.
- **Pilot**: 40 hand-reviewed cards, B1–B2, common bases (pass, give, take, get, put, turn,
  look, come, go, break, run, set), written as a batch under `docs/Batches/phrasal-pilot.json`
  and imported with the existing path:
  `npm run vocab:import -- docs/Batches/phrasal-pilot.json --pack en-phrasal-b1`.
  (A hand-authored batch has no `meta.format`, so the refinery stamp does not gate it.)
- **At scale**: Word Refinery's KineMedia export learns `kind` and the payload, with a
  `formatVersion` bump; that is a two-repo change done there first, then
  `REFINERY_FORMAT_VERSION` here. word-crawler is a separate repo and stays unentangled; if it
  ever produces phrasal candidates, it hands them to the refinery like words.

---

## 8. Build order (each step its own commit to main, split by topic)

1. `feat(content-types)`: registry, envelope + discriminated deck schema, `buildCardStages`,
   per-kind dedupe; word kind wraps today's code. Proof: all existing tests and checks green,
   compiled decks unchanged.
2. `feat(feed)`: `kind` in request/paging/token/tallies + mix schedule (default "word").
3. `feat(phrasal)`: phrasal schema, validation, particles, stages, grammar keys.
4. `feat(phrasal)`: `particle-reel` math + `ParticleSpinPage` + the card's render switch.
5. `chore(checks)`: checkers read clue fields through the registry; `check:phrasal`.
6. `feat(feed)`: type row in the filter drawer (English host).
7. `docs`: content-types guide, phrasal generation handoff, AGENTS.md rules for the registry
   and the spin page, `catalog.schema.jsonc` update.
8. `chore(deck)`: pilot batch imported, share codes assigned, all checks and the headless walk
   run.

Rough size: steps 1–5 are about two working days; the pilot deck depends on review time.

## 9. Not in scope

Making `mix` the default feed; phrasal posts in the TikTok/Meta pipeline; other locales'
phrasal decks; the grammar, word-usage and conversation kinds themselves; anything from
`test/long-clues` (stays on that branch).
