# Plan: the collocation quiz, a kind of its own

Status: **completed 2026-12-01; steps 1–8 built** (per-kind tuning, shared SlotSpinPage,
collocation schema and stages, per-kind coda, feed mix, lab with 20 mocks and live tuning,
strict check, authoring docs and a 40-card B1–B2 pilot). Written 2026-12-01 against main after the
phrasal-verb kind and /content-lab landed. Background: [content-types.md](content-types.md).

The ask: a collocation section in the same spirit as phrasal verbs, kept separate so each can
be fine-tuned on its own. So this plan does two things: it adds `collocation` as a kind
beside `phrasal`, and it first moves every knob a tuning pass touches out of shared code
into a tuning file per kind.

---

## 1. What a collocation card asks

A collocation is a pair English speakers say and a Vietnamese learner can't derive from
meaning: **make** a decision (not _do_), **heavy** rain (not _strong_), **deeply** sorry. The
card gives the fixed word (the **anchor**) and asks for its **partner**.

| Page                          | What it shows                                                                                                                                                                                                                    |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Teaser (`leadVi`)             | "Động từ nào đi với decision \| để nói /quyết_định/?" The anchor is written plain and underlined by the builder, as `base` is on a phrasal teaser.                                                                               |
| Definition (`defVi`)          | The meaning of the whole phrase.                                                                                                                                                                                                 |
| Slot spin                     | The phrase with a reel in the partner's slot: `[ make · do · take · have … ] a decision`, resting on `?`. The reel sits wherever the partner goes: before the anchor for verb + noun and adj + noun, after it for verb + adverb. |
| Anticipation (`anticipateVi`) | A moment where the phrase would be said.                                                                                                                                                                                         |
| Answer                        | The word's own answer page: "make a decision" with **make** lit, meaning panel, example, Nâng cao.                                                                                                                               |

v1 patterns: **verb + noun**, **adjective + noun**, **adverb + adjective**, **verb + adverb**.
Prepositions after a word ("interested in", "depend on") are left for the later "word usage"
kind, so the two quizzes never ask the same thing.

## 2. The card

```jsonc
{
  "kind": "collocation",
  "id": "co-make-a-decision",
  "word": "make a decision", // the answer phrase, as the reveal shows it
  "anchor": "decision",
  "partner": "make",
  "frame": "{partner} a decision", // the phrase with the slot; filling it must give `word`
  "pattern": "verb-noun", // verb-noun | adj-noun | adv-adj | verb-adv
  "distractors": ["do", "take", "have", "get"],
  "meaningVi": "đưa ra quyết_định",
  "leadVi": "Động từ nào đi với decision | để nói /quyết_định/?",
  "defVi": "Chọn một hướng | sau khi đã /cân_nhắc/ | kỹ càng.",
  "anticipateVi": "Hai lời mời | cùng một lúc, | chọn bên nào /bây_giờ/?",
  "usage": [{ "en": "I need to _____ by Friday.", "fill": "make a decision", "vi": "…" }],
  "level": "B1",
  "topics": ["work"],
  "collocations": [{ "text": "make a big decision", "vi": "…" }], // existing grammar key
  "tipVi": "Không nói do a decision.", // existing grammar key
}
```

Hard checks in `normalizeDeck` (the collocation's own `collocation-schema.ts`, as
`phrasal-schema.ts` is for phrasal verbs):

- `frame` holds `{partner}` exactly once and the anchor exactly once; filling it gives `word`.
- `partner` and every distractor are one lower-case word; 3–7 distractors, all different,
  none equal to the partner.
- `pattern` is one of the four.
- The teaser names the anchor plain, exactly once, never marked.
- Neither the answer phrase nor the partner beside the anchor appears in a clue.

Distractors are open-class words, so unlike particles there is no closed list. Each pattern
has a pool of the usual suspects (verb + noun: make, do, take, have, get, give, pay, keep,
catch, break; adj + noun: heavy, strong, high, big, large, deep, hard, thick, bitter, fast;
adverbs: deeply, highly, bitterly, fully, badly, strongly, utterly, totally). `check:collocation`
warns, without failing, when a card uses fewer than two pool words: the near misses should be
the ones a learner reaches for.

## 3. Separate, so each kind is tuned on its own

**Tuning files, one per kind.** The extraction moved the old phrasal-only timing, look and
labels into `content-types/phrasal-tuning.ts`; collocation owns the same knobs independently
in `collocation-tuning.ts`:

| Knob                  | What it changes                                                                                                                       |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Page order and labels | which pages play and what the label above each says                                                                                   |
| Teaser fallback       | the template used when a card has no teaser                                                                                           |
| Reel timing           | wait before spinning, launch speed, laps, hold per option, step time, rest on `?`                                                     |
| Reel look             | rows in the window, slot rule colour/weight, how far the neighbours fade                                                              |
| Highlight             | how the anchor/base is lit on the teaser, and whether the answer lights the partner                                                   |
| Coda                  | spelling animation after the answer, or none (a three-word phrase spelled letter by letter is long; collocation starts with **none**) |
| Mix weight            | how often the kind appears in a mixed stream                                                                                          |

The reel math stays shared and pure (same function, different numbers), and the spin page is
one `SlotSpinPage`, drawn from what the kind's stages give it (`before`,
`options`, `after`, tuning). Phrasal is `before: base`; collocation is the frame split at its
slot. The extraction changed nothing a phrasal reader sees; a test pins its original timings.

**Everything else is per kind too:** its deck pack (`data/packs/en-collocation.json`) and source
batch, its check (`check:collocation`), its generation handoff
(`docs/collocation-generation-handoff.md`), its entry in "Loại thẻ", its own tab and 20 mock
cards in /content-lab.

**Tuning in the lab.** /content-lab gets a "Tinh chỉnh" panel per tab that shows the kind's
tuning values as sliders and fields, applies them to the frame live (dev only, through the same
postMessage the transport uses), and has a "Chép cấu hình" button that copies the values as the
TypeScript to paste into that kind's tuning file. A tuning pass never needs a rebuild, and one
kind's sliders can't reach the other's file.

## 4. The feed

`collocation` joins `CONTENT_KINDS`, so "Loại thẻ" offers Từ vựng, Cụm động từ, Cụm từ
cố định and Trộn. The mix becomes a per-kind schedule read from each tuning file's mix weight
(still closed form). The default stream stays words only. Collocation cards count for streaks,
not CEFR level progress, as phrasal verbs do.

## 5. Build order

1. `refactor(content-types)`: phrasal tuning file and `SlotSpinPage`, no visible change.
2. `feat(content-types)`: collocation schema, its checks in normalizeDeck, the stage builder.
3. `feat(content-types)`: per-kind coda (none for collocation).
4. `feat(feed)`: collocation in "Loại thẻ" and the per-kind mix schedule.
5. `feat(lab)`: collocation tab with 20 mock cards, then the "Tinh chỉnh" panel for both kinds.
6. `chore(checks)`: `check:collocation`; emphasis and clue checks already read the shared fields.
7. `docs`: collocation handoff (rules and a paste-in prompt), AGENTS rule, content-types.md.
8. Tune it in the lab, then ship a 40-card pilot pack, as phrasal verbs had.

All eight steps are now represented in the implementation and documentation.

## 6. Decided by default

- The partner is always one word (no "take _a_ break" where the article varies); a pair with a
  set article keeps it in `frame`.
- "Cụm từ cố định" is the reader-facing label; the code name is `collocation`.
- No new grammar keys: `collocations` (other pairs with the anchor) and `tipVi` (the wrong pair
  learners say) already exist and render in Nâng cao.
- Mock cards stay in the lab only; nothing mock is ever served.

## 7. Not in scope

Prepositional patterns ("interested in"), idioms, non-English decks, posting collocation clips.
