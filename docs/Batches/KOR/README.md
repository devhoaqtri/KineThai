# Korean source and review decks

The complete Korean catalog is kept here beside its language-specific checker so a reviewing
agent needs only this folder. The six files are review mirrors of the served decks under
`src/features/vocabulary/data/ko/`:

| File | Release batches | Words |
| --- | --- | ---: |
| `topik-1.json` | K101–K109 | 777 |
| `topik-2.json` | K201–K212 | 1,013 |
| `topik-3.json` | K301–K312 | 873 |
| `topik-4.json` | K401–K417 | 1,350 |
| `topik-5.json` | K501–K520 | 1,463 |
| `topik-6.json` | K601–K611 | 830 |
| **Total** | **81 batches** | **6,306** |

Commit `79405e6` compiled the 2026-11-11 WordCrawler release into these six non-overlapping
levels. The original 81 bare `Kxxx.json` inputs were never committed; the importer kept only
their compiled output and intentionally folded or dropped crawler-only fields. These six files
are therefore the complete recoverable release inside git, not a claim that the original raw
authoring JSONs were preserved.

Run `npm run check:generated:ko` to review this folder and write a per-word handoff with
`--report <path>`. See [RECHECK.md](RECHECK.md) for the Korean rules and strict mode. Any
accepted text correction must be applied to both this review mirror and the matching served
file; `npm run check:generated:ko:parity` proves the copies are byte-identical.
