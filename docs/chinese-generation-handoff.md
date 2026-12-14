# Chinese card generation handoff

Rules for completing the Chinese deck from the official HSK word list. The exact paste-in
generation contract is `docs/card-prompt-v4.3-zh.txt`; never start a new batch from the
archived v3.8 prompt. This handoff explains how to operate and review that contract.

The source of truth for Vietnamese layout remains:

- `docs/highlight-generation-rule.md`
- `docs/word-joiner-generation-handoff.md`
- `docs/word-grammar-fields.md`
- `docs/card-prompt-v4.3-zh.txt`

When they disagree with a summary here, those detailed rules win.

## Coverage rule

Start from an official headword, pinyin and HSK band. Never ask a model to invent the
word list. Compare against the compiled Chinese deck before generation, and generate only
the missing official senses.

If the requested target sense is sensitive under S1, do not generate a card, substitute a
different word or pretend that it was generated. Add it to
`docs/Batches/CHN/sensitive-exclusions.json` with its level, category and a short reason.
The finished coverage total is:

```text
official words = generated cards + reviewed exclusions
```

Each ledger row has this shape:

```json
{
  "word": "目标词",
  "level": "HSK7",
  "category": "government and politics",
  "reason": "The official target sense is inside S1."
}
```

Judge a homograph by the requested sense, not by a character substring. `性` meaning
"tính chất" is not sexual content merely because the same character occurs in a sexual
term. A sensitive requested sense still stays excluded even when the spelling also has a
safe sense.

## Fields inside the safety boundary

English rule 4.3 names seven authored content fields and separately rejects a sensitive
target word. Their Chinese equivalents all remain inside S1:

| English v4.3 field | Chinese source field | Rule |
|---|---|---|
| `word` | `word` | Exclude the whole card when the requested target sense is sensitive. |
| `meaningVi` | `meaningVi` | Safe Vietnamese dictionary gloss. |
| `defVi` | `defVi` | Safe Vietnamese definition. |
| `leadVi` | `leadVi` | Safe Vietnamese teaser. |
| `anticipateVi` | `anticipateVi` | Safe Vietnamese guessing line. |
| `usageEn` | `usageEn` | Despite its legacy name, this is the Chinese example sentence. |
| `usageVi` | `usageVi` | Safe Vietnamese translation of the completed Chinese example. |
| `emphasisVi` | `emphasisVi` | Contains only phrases copied from the three safe clues. |

Chinese cards add learner-visible fields that English v4.3 did not have. S1 applies to
these too:

- `measureWord.example`
- `traditional`
- `separable.split` and `separable.vi`
- `governs`
- `reduplication`
- `collocations[].zh` and `collocations[].vi`
- `contrast.word` and `contrast.noteVi`
- `toneNoteVi`
- their compiled equivalents under `grammar`: `verbInfo`, `governs`, `collocations` and
  `tipVi`

Pure pronunciation and classification metadata is not prose: `pos`, `ipa`,
`measureWord.mw`, `measureWord.pinyin`, `hanViet.reading`, `hanViet.sameWord`, `topics`
and `exams`. Keep it accurate and never use it to carry an example or commentary around
the rule.

Required fields are rewritten until they are safe. If an optional measure-word example,
collocation, contrast or note cannot be made safe without becoming false, remove that
optional item or write `null`; do not remove a safe target card. If the target sense itself
is sensitive, exclude the card and ledger it.

## S1 sensitive topics

Every reader-visible field must be suitable for a Vietnamese learner of any age, region
or background. The full China-specific list in `docs/card-prompt-v4.3-zh.txt` is mandatory,
including bilateral political or territorial disputes, cultural-ownership claims, ethnic
slurs or stereotypes, taboo-gift scenes, loaded internet slang and rude or adult alternate
meanings. Do not name, hint at, joke about or use these subjects as a scene or contrast:

- religion and belief: gods, Buddha, churches, pagodas, temples, monks, priests, prayer,
  incense, worship, heaven, hell, ghosts, spirits, superstition and death anniversaries;
- named Vietnamese provinces, cities or regions, regional stereotypes, or comparisons
  between northern, central and southern people;
- government and politics: the State, the Party, officials, national leaders, elections,
  voting, laws, policies, protests, revolutions, borders, territory, diplomacy and
  patriotism;
- emigration and immigration: moving abroad, visas, citizenship, refugees, asylum,
  exile and deportation;
- selfishness, greed and stinginess as a description of a person;
- police, crime and law: arrests, prison, courts, judges, lawyers, fines, theft, fraud,
  corruption and gangs;
- funerals, graves, dying, killing, suicide and mourning;
- depression, trauma, psychiatric care, therapy, despair and mental disorders;
- war, soldiers, weapons and violence;
- sex, nudity, pregnancy and abortion;
- drugs, alcohol, smoking and gambling;
- race, ethnicity, gender identity and discrimination;
- serious illness, cancer, epidemics and disability;
- divorce, scandals and tragedies.

Do not insult or belittle a person, their appearance, intelligence or body. Do not describe
breasts, buttocks, thighs, hips, groin, private parts, body curves or attractiveness.
Ordinary body words may appear only in plain health, washing, clothing or exercise scenes,
without touching another person or undressing.

Natural events and ordinary health words may be used calmly, without injury, death or
damage. Prefer neutral everyday settings: home, school, friends, food, hobbies, nature,
work, a generic city, the countryside or the coast.

## Chinese content rules

- Write the target and examples in simplified Chinese. Use natural modern Mandarin.
- `ipa` is pinyin with tone marks. It is not an example sentence.
- `usageEn` contains one natural Chinese sentence with the target replaced once by exactly
  `_____`. The blank stands alone and carries no slash, joiner or extra character.
- Every other word in the example should be familiar at or below the target's HSK band.
  Simplify the sentence when necessary; never raise the ceiling to keep a clever example.
- `measureWord.example`, `separable.split` and `collocations[].zh` must demonstrate the
  target accurately, without introducing an S1 scene.
- A safe target does not permit an unsafe contrast. Omit a sensitive `contrast.word` or
  rewrite the note around a safe distinction.
- Grammar values must agree with the target, pinyin, part of speech and example. Safety is
  never a reason to invent false grammar.

## Vietnamese content rules

S1 applies independently to every Vietnamese string, even when the Chinese text is safe:
`meaningVi`, `defVi`, `leadVi`, `anticipateVi`, `usageVi`, `emphasisVi`,
`measureWord.example` when it carries Vietnamese, `separable.vi`, `collocations[].vi`,
`contrast.noteVi` and `toneNoteVi`.

- Write correct, natural Vietnamese with full diacritics. Avoid translationese, bureaucratic
  padding and stacked near-synonyms.
- `meaningVi` is a compact dictionary gloss, not a sentence. It contains no highlight.
- `defVi`, `leadVi` and `anticipateVi` are complete sentences. Never delete the answer or
  another necessary word to manufacture a clue. They contain no blank.
- Vietnamese clues contain no Chinese or English. `usageVi` translates the completed
  Chinese example, not the blank.
- Join syllables of one Vietnamese word with `_`; use `=` for separate words that must stay
  together; use `|` only at a genuine phrase edge. The marks never reach the reader.
- Each clue carries exactly one valid `/.../` highlight under
  `docs/highlight-generation-rule.md`. `emphasisVi` repeats those marks in field order and
  does not replace them.
- Write counts, time, age, price and measurement in digits under Rule 9. Do not turn a word
  with another meaning into a number.
- Keep pronouns and relationships consistent between the clues and translation.
- A required Vietnamese field that touches S1 is rewritten from scratch. Replacing one
  banned noun while keeping the same sensitive scene is still a failure.

## Source shape

A WordCrawler batch is keyed by its HSK band. Every card keeps the 21 keys below in the
exact order shown and uses the field-specific empty value from the v4.3 prompt. Do not
attach review metadata to a card: the importer copies unknown keys into the deck schema.
Record exclusions in the separate ledger instead.

```json
{
  "HSK4": [
    {
      "word": "示例",
      "pos": "noun",
      "ipa": "shìlì",
      "meaningVi": "ví_dụ",
      "defVi": "Một tình_huống /cụ_thể/ | giúp điều khó hiểu rõ hơn.",
      "leadVi": "Thầy viết một câu /minh_họa/ | ngay trên bảng.",
      "anticipateVi": "Có gì /dễ_hiểu/ hơn?",
      "usageEn": "老师给了一个_____。",
      "usageVi": "Thầy_giáo | đưa ra một ví_dụ.",
      "topics": ["study"],
      "exams": [],
      "emphasisVi": ["cụ thể", "minh họa", "dễ hiểu"],
      "toneNoteVi": "",
      "measureWord": null,
      "traditional": null,
      "hanViet": { "reading": "thị lệ", "sameWord": false },
      "separable": null,
      "governs": null,
      "reduplication": null,
      "collocations": null,
      "contrast": null
    }
  ]
}
```

The example shows the structure, not an official missing-word assignment. Pack manifests
decide which official words are generated.

## Review before import

For every card, answer all of these:

1. Is the requested target sense outside S1? If not, is it in the exclusion ledger?
2. Is every Chinese sentence, phrase, contrast and grammar example outside S1?
3. Is every Vietnamese gloss, clue, translation and note independently outside S1?
4. Is the Chinese example natural, level-appropriate and blanked exactly once?
5. Are all three Vietnamese clues complete, natural and free of answer deletion?
6. Do Vietnamese joins, highlights, phrase edges and digits follow the shared rules?
7. Are optional grammar facts accurate, or `null` when they cannot be both true and safe?
8. Does the batch contain each assigned official word exactly once, with every omission
   accounted for by the exclusion ledger?

A "no" means rewrite or ledger the target. Never import first and promise to clean it up
later.
