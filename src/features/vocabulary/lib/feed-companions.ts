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

const TITLE_TRAVEL_PX = 48;

/** Follow the card's real offset at an identity boundary, not a second transition clock. */
export function mixedFeedTitleMotion(
  offset: number,
  sameIdentity: boolean,
): { y: number; opacity: number } {
  if (sameIdentity || Math.abs(offset) < 1) return { y: 0, opacity: 1 };
  const y = Math.max(-TITLE_TRAVEL_PX, Math.min(TITLE_TRAVEL_PX, offset));
  return { y, opacity: 1 - Math.abs(y) / TITLE_TRAVEL_PX };
}
