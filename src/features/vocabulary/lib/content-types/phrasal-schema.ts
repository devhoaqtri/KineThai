/**
 * The phrasal-verb card's own deck fields and the checks normalizeDeck runs on them.
 *
 * A phrasal card is a word card's envelope (id, word, clues, meaning, usage, level…) plus
 * three fields: the base verb, its particle, and the particles the spin page shows beside
 * it. `word` stays the answer ("pass out"), so history, share links, reports and the
 * meaning panel read it exactly as they read a word.
 *
 * Exports: phrasalFields, phrasalErrors, phrasalTeaserFallback, normalizeParticle
 * Depends on: zod, ../particles, ../answer-pattern
 */
import { z } from "zod";
import { answerPattern } from "../answer-pattern";
import { isParticle } from "../particles";

/** Lower-cased, trimmed, single-spaced: how a particle is compared and stored. @pure true */
export function normalizeParticle(value: string): string {
  return value.normalize("NFC").trim().toLowerCase().replace(/\s+/g, " ");
}

const particle = z.string().trim().min(1).max(24).transform(normalizeParticle);

/** Spread into the envelope schema for `kind: "phrasal"`. */
export const phrasalFields = {
  /** The verb the particle attaches to, as the teaser names it ("pass"). */
  base: z
    .string()
    .trim()
    .min(2)
    .max(32)
    .regex(/^\p{L}+(?:['-]\p{L}+)*$/u)
    .transform((value) => value.normalize("NFC").toLowerCase()),
  /** The particle that makes the answer ("out", or "up with" for a three-part verb). */
  particle,
  /** The other particles the spin shows: 3–7 of them, all from lib/particles PARTICLES. */
  distractors: z.array(particle).min(3).max(7),
};

/** A phrasal card's fields, as parsed. */
type PhrasalDraft = {
  word: string;
  base: string;
  particle: string;
  distractors: string[];
  leadVi: string;
  defVi: string;
};

/** Text with its `/…/` marked phrases removed, to tell a plain mention from a marked one. */
function unmarked(text: string): string {
  return text.replace(/\/[^/]+\//g, " ");
}

/**
 * Every hard error in one phrasal card. normalizeDeck refuses the whole deck on any of
 * them, so a half-valid card is never written.
 * @param card - the parsed card
 * @param at - its path prefix in error messages (`words.12`)
 * @returns Error lines, empty when the card is sound
 * @pure true
 */
export function phrasalErrors(card: PhrasalDraft, at: string): string[] {
  const errors: string[] = [];
  const answer = normalizeParticle(card.word.replaceAll("’", "'"));
  if (answer !== `${card.base} ${card.particle}`) {
    errors.push(
      `${at}.word: "${card.word}" is not base + particle ("${card.base} ${card.particle}")`,
    );
  }
  if (!isParticle(card.particle))
    errors.push(`${at}.particle: Unknown particle "${card.particle}"`);
  const seen = new Set<string>();
  card.distractors.forEach((item, index) => {
    if (!isParticle(item)) errors.push(`${at}.distractors.${index}: Unknown particle "${item}"`);
    if (item === card.particle) {
      errors.push(`${at}.distractors.${index}: The right particle cannot be a distractor`);
    }
    if (seen.has(item)) errors.push(`${at}.distractors.${index}: Duplicate distractor "${item}"`);
    seen.add(item);
  });
  if (card.leadVi) {
    // The teaser names the base in plain text; the stage builder lights it. A mark around
    // it would go to the Vietnamese highlight gate, which refuses a lone English word.
    const plain = unmarked(card.leadVi).match(answerPattern(card.base))?.length ?? 0;
    const all = card.leadVi.match(answerPattern(card.base))?.length ?? 0;
    if (all !== plain) errors.push(`${at}.leadVi: The base verb is never marked with /…/`);
    else if (plain !== 1) {
      errors.push(`${at}.leadVi: The teaser names the base verb "${card.base}" exactly once`);
    }
  }
  for (const field of ["leadVi", "defVi"] as const) {
    if (answerPattern(card.word).test(card[field])) {
      errors.push(`${at}.${field}: Contains the English answer`);
    }
  }
  return errors;
}

/**
 * The teaser a card gets when its deck wrote none: the base and the short meaning.
 * @param card - base and meaningVi of a phrasal card
 * @returns A Vietnamese teaser in deck markup (`|` phrase edge, `/…/` mark)
 * @pure true
 */
export function phrasalTeaserFallback(card: { base: string; meaningVi: string }): string {
  const meaning = card.meaningVi.trim();
  return meaning
    ? `Cụm nào đi với ${card.base} | mang nghĩa /${meaning}/?`
    : `Cụm nào đi với ${card.base}?`;
}
