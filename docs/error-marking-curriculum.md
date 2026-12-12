# Error Marking curriculum

The [pattern map](Batches/en/error-marking-patterns.json) gives each of 125 teaching
patterns a stable ID. It's an editorial map, not a claim that the patterns are
equally common or that every row is a grammatical mistake. The last two categories
teach optional refinements for a stated context.

| Feed category | Pattern IDs | Patterns | Batch 01 | 500-card target |
| --- | --- | ---: | ---: | ---: |
| Basic grammar | G01–G35 | 35 | 18 | 150 |
| Common misconceptions | M01–M25 | 25 | 12 | 100 |
| Easily confused words | L01–L20 | 20 | 9 | 75 |
| Natural English | N01–N25 | 25 | 12 | 100 |
| IELTS Writing precision | I01–I20 | 20 | 9 | 75 |
| **Total** | | **125** | **60** | **500** |

The feed serves Batch 01 alongside the original 22-card pilot. Each new card covers
one distinct primary pattern, so 65 patterns remain without a primary card in the
tracked batch series. This count does not include secondary edits or attempt to
retroactively classify the pilot.

## Authoring

- Use [Cambridge's common-mistake categories](https://dictionary.cambridge.org/grammar/british-grammar/common-mistakes)
  and [Vietnamese learner research](https://jst.tnu.edu.vn/jst/article/view/10966/0)
  to prioritize patterns. Author original English sentences and Vietnamese
  explanations. Do not lift learner submissions or publisher examples into the deck.
- Write the intended sentence first. Add distinct edits that could plausibly occur
  together. Normally use two, occasionally three; the schema allows two to four,
  distinct marks, and up to 16 words on either side. Build the segments in reading
  order so applying one edit doesn't undo another.
- In Natural English, give the context that makes the alternative a better fit.
  In IELTS cards, use the [writing criteria](https://ielts.org/take-a-test/preparation-resources/writing-test-resources/)
  for teaching priorities, not band predictions. State assumed data where an edit
  introduces a figure or narrows a claim. Mark these cards as suggestions, not
  grammatical errors.
- Record the main pattern in the source card's `pattern` field. It is editorial
  metadata and is not included in the reader's catalog. Give each edit a concise
  Vietnamese reason and a separate short English example. Keep either English
  variant if the distinction is dialect or register rather than correctness.
- Review examples for meaning, level, duplicates and phone fit. Keep stored
  Vietnamese word joiners and write quantities in digits.

## Import

The [pilot](Batches/en/error-marking-pilot.json) remains the source for
`en-error-marking`; [Batch 01](Batches/en/error-marking-01.json) is the source for
`en-error-marking-01`. Recompile the pack you edited, then restore or assign its
share codes:

```sh
npm run vocab:import -- docs/Batches/en/error-marking-01.json --pack en-error-marking-01
npm run share:codes
npm run check:share-codes
npm test -- src/features/vocabulary/lib/__tests__/error-marking-feed.test.ts
```

Restart the dev server or rebuild the deployment to pick up the new pack. On the
English site, open `/feed/error-marking` and use the Settings filters to jump
between the five categories or pick a proficiency level.
