# Chinese source batches

Before accepting or importing a generated batch, run the language-specific checker in
[RECHECK.md](RECHECK.md). It checks every source card and can write a complete per-word JSON
handoff for another reviewing agent.

Future Chinese generation uses `docs/card-prompt-v4.3-zh.txt` as the exact paste-in prompt
and follows `docs/chinese-generation-handoff.md` before import. The archived v3.8 prompt is
not an accepted source for a new batch.

- Generate only from the frozen official missing-word manifest.
- Apply S1 to the target sense and every reader-visible Chinese and Vietnamese field.
- Record a sensitive target in `sensitive-exclusions.json`; never silently skip it.
- Keep one reviewed source file for every compiled pack written under
  `src/features/vocabulary/data/zh/`.
- Run the shared deck, clue, emphasis, pagination, share-code, Hanzi and build checks after
  every import wave.

The older `hsk1.json`, `hsk2.json` and `hsk3.json` files predate this handoff. Do not use
their omissions as permission to weaken the new rule.
