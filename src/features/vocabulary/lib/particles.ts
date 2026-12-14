/**
 * The particles a phrasal verb is built from, and the order its spin page shows them in.
 *
 * The list is closed on purpose: a distractor the reel shows has to be a real English
 * particle or the spin teaches nothing, and a typo in a deck ("ot") should fail the import
 * rather than spin. Two-token entries cover the three-part verbs (put up with, look
 * forward to), whose particle is everything after the base.
 *
 * Exports: PARTICLES, isParticle, spinOptions, hashCardId
 * Depends on: none (leaf module)
 */

export const PARTICLES = [
  "up",
  "down",
  "out",
  "off",
  "on",
  "in",
  "over",
  "away",
  "back",
  "through",
  "around",
  "along",
  "about",
  "across",
  "by",
  "for",
  "into",
  "after",
  "ahead",
  "apart",
  "aside",
  "forward",
  "together",
  "under",
  "with",
  "up with",
  "out of",
  "in on",
  "forward to",
  "down on",
  "away with",
  "up to",
  "on with",
  "out for",
  "in for",
  "back on",
] as const;

const PARTICLE_SET = new Set<string>(PARTICLES);

/** @returns Whether `value` (already lower-cased, single-spaced) is a known particle. @pure true */
export function isParticle(value: string): boolean {
  return PARTICLE_SET.has(value);
}

/**
 * The same 31-based string hash lib/stages uses for the letter clue, so a card id maps to
 * one stable choice across renders and devices.
 * @param seed - stable per-card string
 * @returns A non-negative integer
 * @pure true
 */
export function hashCardId(seed: string): number {
  let hash = 0;
  for (let index = 0; index < seed.length; index += 1) {
    hash = (hash * 31 + seed.charCodeAt(index)) | 0;
  }
  return Math.abs(hash);
}

/**
 * The options a spin page shows: the right word among the distractors, shuffled by the card
 * id (Fisher–Yates on a small LCG seeded from it), so a replay or a revisit spins in the same
 * order while neighbouring cards differ. The right word never opens the reel. Shared by every
 * spinning kind (a phrasal verb's particle, a collocation's partner).
 * @param card - id, the right word and the distractors
 * @returns Every option exactly once
 * @pure true
 */
export function spinOptions(card: {
  id: string;
  answer: string;
  distractors: readonly string[];
}): string[] {
  const options = [card.answer, ...card.distractors.filter((item) => item !== card.answer)];
  let state = hashCardId(card.id) || 1;
  const next = () => {
    state = (Math.imul(state, 1103515245) + 12345) >>> 0;
    return state / 0x1_0000_0000;
  };
  for (let index = options.length - 1; index > 0; index -= 1) {
    const other = Math.floor(next() * (index + 1));
    [options[index], options[other]] = [options[other]!, options[index]!];
  }
  // The reel comes to rest on its first option of the last lap before ticking on, so
  // opening on the answer would read as the machine choosing it.
  if (options[0] === card.answer && options.length > 1) {
    [options[0], options[1]] = [options[1]!, options[0]!];
  }
  return options;
}
