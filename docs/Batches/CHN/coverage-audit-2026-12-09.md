# Chinese vocabulary coverage audit

Audit date: 2026-12-09

The app targets the 11,092-entry vocabulary appendix in GF 0025-2021. The compiled
Chinese deck contains 7,459 cards across 81 packs. Because the standard repeats some
written forms for another band or sense, those cards cover 7,581 official rows. Two more
official rows have reviewed S1 exclusions, so the repository accounts for 7,583 rows.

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
| HSK6 | 1,140 | 965 | 0 | 175 | 84.6% |
| HSK7-9 | 5,636 | 2,483 | 0 | 3,153 | 44.1% |
| **Total** | **11,092** | **7,581** | **2** | **3,509** | **68.4%** |

Physical card generation is 7,459 / 11,092 (67.2%). Official-row coverage is slightly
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
| HSK6 | 947 |
| HSK7 | 2,453 |
| **Total** | **7,459** |

## This import

The five `hsk*-v43-01.json` source batches add 96 compiled cards: 14 HSK1, 23 HSK2,
18 HSK3, 15 HSK4, and 26 HSK5. `运气` and `好运` were not imported because their target
senses are luck or fate, which S1 explicitly excludes; both decisions are recorded in
`sensitive-exclusions.json`.

The ten official targets previously stranded in the legacy `hsk1.json`, `hsk2.json`, and
`hsk3.json` sources now have reviewed v4.3 replacements in the supplemental packs. The
other two uncompiled legacy cards, `你好` and `马马虎虎`, are not entries in this GF
0025-2021 manifest and are not counted toward coverage.

## Provenance

Counts come from the Ministry of Education's GF 0025-2021 standard. The comparison uses
the CC BY 4.0 machine-readable transcription from `ayman-ezz/hsk-3.0-word-list`, pinned by
commit in the JSON manifest. Matching accepts the standard's explicit variants,
parenthetical examples and optional forms, ellipsis forms, and trailing sense numbers
because the app stores one plain headword per card.
