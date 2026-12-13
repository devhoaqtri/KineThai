/** Place a bounded preview pool after stable word positions, not after visible row indices. */
export function interleaveFeedCompanions<
  Word extends { occurrenceId: string; position: number },
  Companion extends { id: string },
>(words: readonly Word[], companions: readonly Companion[]) {
  const used = new Set<string>();
  return words.flatMap<Word | {
    occurrenceId: string;
    after: Word;
    wordIndex: number;
    companion: Companion;
  }>((entry, wordIndex) => {
    const companion =
      entry.position >= 0 && entry.position % 3 === 0 ? companions[entry.position / 3] : undefined;
    if (!companion || used.has(companion.id)) return [entry];
    used.add(companion.id);
    return [
      entry,
      {
        occurrenceId: `companion:${entry.occurrenceId}:${companion.id}`,
        after: entry,
        wordIndex,
        companion,
      },
    ];
  });
}
