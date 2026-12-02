# Popular words the English deck is missing (checked 2026-12-02)

The admin noticed "unconventional" and "appetizing" were not in the deck. A check against
open CEFR word lists shows the gap is far larger than a handful of words.

## How it was checked

- Reference: CEFR-J Vocabulary Profile 1.5 (A1–B2) and Octanove Vocabulary Profile C1/C2 1.0
  (github.com/openlanguageprofiles/olp-en-cefrj), compared with every word in
  `src/features/vocabulary/data/packs/en-*.json` (4,903 words).
- Plain inflections of a deck word (-s, -ed, -ing, -ly) were not counted as missing.
- Ranked by how common each word is in English (google-10000-english, 20k list).

## What is missing

- 4,213 reference words are not in the deck; 3,541 of them at B1 and above are new words,
  not inflections. 1,374 of those are adjectives or verbs.
- Whole topics are thin on purpose or by accident: politics and government (policy,
  president, election), religion, crime and violence, health conditions (cancer, therapy),
  sex. A guessing game may want to keep some of these out; that is the admin's call.
- Connectives are missing too (until, whether, unless, despite), which are hard to clue.
- "appetizing" is in neither reference list; it can be added by hand if wanted.

## Curated list: about 100 descriptive words like "unconventional"

Picked for being common or popular with learners, easy to clue as a riddle, and safe for
the feed. Levels are the reference lists' own.

**B1 (25):** vegetarian, reliable, accurate, essential, stylish, scenic, vivid, ripe,
informative, inconvenient, unbelievable, unclear, unfriendly, uninteresting, unlucky,
unpredictable, unrelated, uncontrollable, unwanted, disgusting, disastrous, irregular,
useless, primitive, faithful

**B2 (40):** genuine, subtle, seasonal, decorative, antique, waterproof, satisfactory,
revolutionary, inspirational, approximate, unaware, unfamiliar, unpopular, unrealistic,
unreasonable, unreliable, unsuitable, unsuccessful, unstoppable, unbearable, unbeatable,
uncommon, understandable, unmistakable, unnatural, unwilling, unforeseen, dissatisfied,
disorganized, distinguished, impractical, impolite, improbable, inaccurate, ineffective,
inexperienced, irresponsible, irritating, unselfish, clarify (verb)

**C1 (25):** unconventional, ingenious, insightful, intuitive, instinctive, inexplicable,
insensitive, impersonal, unconvincing, unsettling, unwavering, undaunted, inexcusable,
nondescript, gourmet, spacious, durable, portable, adjustable, collaborative, inclusive,
atmospheric, complementary, synthetic, acoustic

**C2 (15):** impeccable, nonchalant, uncanny, unequivocal, infallible, inscrutable,
unobtrusive, unsurpassed, indignant, disdainful, irrevocable, imperceptible, unnerving,
cosmic, hypothetical

For the restaurant's fanpage in particular: vegetarian, ripe, seasonal, gourmet, spacious,
genuine.

## Where the words get added

Cards are generated in word-refinery's batches (the source of the shipped deck), following
docs/highlight-generation-rule.md and docs/word-joiner-generation-handoff.md; a word added
only here is replaced by the next word-crawler import.
