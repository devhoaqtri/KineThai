# Chinese vocabulary coverage audit

Audit date: 2026-12-11

The app targets the 11,092-entry vocabulary appendix in GF 0025-2021. The compiled
Chinese deck contains 9,862 cards across 115 packs. Because the standard repeats some
written forms for another band or sense, those cards cover 9,986 official rows. Five more
official rows have reviewed S1 exclusions, so the repository accounts for 9,991 rows.

The complete uncovered list is in
[`remaining-official-words.json`](remaining-official-words.json). Every listed row remains
`unreviewed`: review its target sense under S1, then either generate a v4.3 card or add a
reviewed entry to `sensitive-exclusions.json`.

## Coverage

| Official band | Official rows | Covered rows | Excluded | Remaining | Accounted |
|---|---:|---:|---:|---:|---:|
| HSK1 | 500 | 492 | 0 | 8 | 98.4% |
| HSK2 | 772 | 755 | 0 | 17 | 97.8% |
| HSK3 | 973 | 931 | 0 | 42 | 95.7% |
| HSK4 | 1,000 | 954 | 1 | 45 | 95.5% |
| HSK5 | 1,071 | 1,001 | 1 | 69 | 93.6% |
| HSK6 | 1,140 | 994 | 0 | 146 | 87.2% |
| HSK7-9 | 5,636 | 4,859 | 3 | 774 | 86.3% |
| **Total** | **11,092** | **9,986** | **5** | **1,101** | **90.1%** |

Physical card generation is 9,862 / 11,092 (88.9%). Official-row coverage is slightly
higher because one app card can cover repeated written forms in the standard. The app
cannot store duplicate headwords within one content kind, so those two figures must not be
treated as interchangeable.

## Compiled cards

| App level | Cards |
|---|---:|
| HSK1 | 498 |
| HSK2 | 734 |
| HSK3 | 911 |
| HSK4 | 927 |
| HSK5 | 989 |
| HSK6 | 976 |
| HSK7 | 4,827 |
| **Total** | **9,862** |

## Latest import

The seven `hsk7-9-v43-26` through `hsk7-9-v43-32` source batches add 473 compiled
HSK7-9 cards and account for the same number of official rows. All 473 target senses and
their reader-visible fields passed the v4.3 S1 review, so this import adds no exclusion.

The earlier nine `hsk7-9-v43-17` through `hsk7-9-v43-25` source batches added 683
compiled HSK7-9 cards and covered 684 official rows because `命` appears twice in the
standard. `守株待兔` was not imported because its authored target sense is waiting
passively for luck, which S1 excludes; the decision is recorded in
`sensitive-exclusions.json`.

The earlier five `hsk7-9-v43-12` through `hsk7-9-v43-16` source batches added 398
compiled HSK7-9 cards and accounted for the same number of official rows. All 398 target
senses and their reader-visible fields passed the v4.3 S1 review.

The earlier two `hsk6-v43-*` and eleven `hsk7-9-v43-*` source batches added 849
compiled cards: 29 HSK6 and 820 HSK7-9. They account for 850 official rows because
`大意` appears twice in the standard. `倒霉` and `福气` were not imported because their
target senses are luck or fate, which S1 explicitly excludes; both decisions are recorded
in `sensitive-exclusions.json`.

The earlier five `hsk1-v43-*` through `hsk5-v43-*` source batches added 96 cards.
Their two exclusions, `运气` and `好运`, remain in the same ledger.

The ten official targets previously stranded in the legacy `hsk1.json`, `hsk2.json`, and
`hsk3.json` sources have reviewed v4.3 replacements. The other two uncompiled legacy
cards, `你好` and `马马虎虎`, are not entries in this GF 0025-2021 manifest and are not
counted toward coverage.

## Provenance

Counts come from the Ministry of Education's GF 0025-2021 standard. The comparison uses
the CC BY 4.0 machine-readable transcription from `ayman-ezz/hsk-3.0-word-list`, pinned
by commit in the JSON manifest. Matching accepts the standard's explicit variants,
parenthetical examples and optional forms, ellipsis forms, and trailing sense numbers
because the app stores one plain headword per card.
