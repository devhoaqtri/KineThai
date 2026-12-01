/**
 * The collocation card's own deck fields and the checks normalizeDeck runs on them.
 *
 * A collocation is a pair English speakers say and a learner can't derive from meaning
 * (make a decision, heavy rain, deeply sorry). The card gives the fixed word (the anchor) and
 * asks for its partner. `frame` is the phrase with a `{partner}` slot; filling it gives
 * `word`, the answer the reveal shows. Everything else is the shared envelope.
 *
 * Exports: COLLOCATION_PATTERNS, CollocationPattern, PARTNER_POOLS, collocationFields,
 *   collocationErrors, collocationTeaserFallback, splitFrame, PARTNER_SLOT
 * Depends on: zod, ../answer-pattern
 */
import { z } from "zod";
import { answerPattern } from "../answer-pattern";

/** The word-class pairs a v1 collocation card may be. Prepositions belong to another kind. */
export const COLLOCATION_PATTERNS = ["verb-noun", "adj-noun", "adv-adj", "verb-adv"] as const;
export type CollocationPattern = (typeof COLLOCATION_PATTERNS)[number];

/** Where the partner goes in `frame`. */
export const PARTNER_SLOT = "{partner}";

/**
 * The usual suspects per pattern: the near misses a learner reaches for. A distractor outside
 * its pool is allowed (open-class words have no closed list); check:collocation warns when a
 * card uses fewer than two.
 */
export const PARTNER_POOLS: Record<CollocationPattern, readonly string[]> = {
  "verb-noun": [
    "make",
    "do",
    "take",
    "have",
    "get",
    "give",
    "pay",
    "keep",
    "catch",
    "break",
    "put",
    "set",
    "run",
    "hold",
    "tell",
    "say",
  ],
  "adj-noun": [
    "heavy",
    "strong",
    "high",
    "big",
    "large",
    "deep",
    "hard",
    "thick",
    "bitter",
    "fast",
    "great",
    "huge",
    "tall",
    "wide",
    "light",
    "powerful",
  ],
  "adv-adj": [
    "deeply",
    "highly",
    "bitterly",
    "fully",
    "badly",
    "strongly",
    "utterly",
    "totally",
    "completely",
    "very",
    "greatly",
    "seriously",
    "really",
    "extremely",
  ],
  "verb-adv": [
    "strongly",
    "highly",
    "deeply",
    "badly",
    "fully",
    "heavily",
    "hard",
    "fast",
    "greatly",
    "seriously",
    "bitterly",
    "warmly",
  ],
};

/** The word class the slot asks for, as the teaser and the label name it. */
export const PARTNER_CLASS_VI: Record<CollocationPattern, string> = {
  "verb-noun": "Động từ",
  "adj-noun": "Tính từ",
  "adv-adj": "Trạng từ",
  "verb-adv": "Trạng từ",
};

const oneWord = z
  .string()
  .trim()
  .min(1)
  .max(24)
  .transform((value) => value.normalize("NFC").toLowerCase())
  .pipe(z.string().regex(/^\p{L}+(?:['-]\p{L}+)*$/u, "One word, letters only"));

/** Spread into the envelope schema for `kind: "collocation"`. */
export const collocationFields = {
  /** The fixed word the teaser names ("decision"). */
  anchor: oneWord,
  /** The word the spin asks for ("make"). */
  partner: oneWord,
  /** The phrase with the slot: "{partner} a decision". */
  frame: z.string().trim().min(3).max(64),
  pattern: z.enum(COLLOCATION_PATTERNS),
  /** The other words the spin shows: 3–7, one word each. */
  distractors: z.array(oneWord).min(3).max(7),
};

/** A collocation card's fields, as parsed. */
type CollocationDraft = {
  word: string;
  anchor: string;
  partner: string;
  frame: string;
  distractors: string[];
  leadVi: string;
  defVi: string;
  anticipateVi: string;
};

/** Text with its `/…/` marked phrases removed, to tell a plain mention from a marked one. */
function unmarked(text: string): string {
  return text.replace(/\/[^/]+\//g, " ");
}

/**
 * The frame split at its slot: the fixed words before and after the partner.
 * @pure true
 */
export function splitFrame(frame: string): { before: string; after: string } {
  const at = frame.indexOf(PARTNER_SLOT);
  if (at < 0) return { before: frame.trim(), after: "" };
  return {
    before: frame.slice(0, at).trim(),
    after: frame.slice(at + PARTNER_SLOT.length).trim(),
  };
}

/**
 * Every hard error in one collocation card. normalizeDeck refuses the whole deck on any.
 * @param card - the parsed card
 * @param at - its path prefix in error messages (`words.12`)
 * @returns Error lines, empty when the card is sound
 * @pure true
 */
export function collocationErrors(card: CollocationDraft, at: string): string[] {
  const errors: string[] = [];
  const slots = card.frame.split(PARTNER_SLOT).length - 1;
  if (slots !== 1) errors.push(`${at}.frame: Holds ${PARTNER_SLOT} exactly once (found ${slots})`);
  const anchors =
    card.frame.replace(PARTNER_SLOT, " ").match(answerPattern(card.anchor))?.length ?? 0;
  if (anchors !== 1) errors.push(`${at}.frame: Names the anchor "${card.anchor}" exactly once`);
  const filled = card.frame.replace(PARTNER_SLOT, card.partner).replace(/\s+/g, " ").trim();
  if (filled.toLowerCase() !== card.word.toLowerCase()) {
    errors.push(`${at}.word: "${card.word}" is not the frame filled ("${filled}")`);
  }
  const seen = new Set<string>();
  card.distractors.forEach((item, index) => {
    if (item === card.partner) {
      errors.push(`${at}.distractors.${index}: The right partner cannot be a distractor`);
    }
    if (seen.has(item)) errors.push(`${at}.distractors.${index}: Duplicate distractor "${item}"`);
    seen.add(item);
  });
  if (card.leadVi) {
    // The teaser names the anchor in plain text; the stage builder lights it.
    const plain = unmarked(card.leadVi).match(answerPattern(card.anchor))?.length ?? 0;
    const all = card.leadVi.match(answerPattern(card.anchor))?.length ?? 0;
    if (all !== plain) errors.push(`${at}.leadVi: The anchor is never marked with /…/`);
    else if (plain !== 1) {
      errors.push(`${at}.leadVi: The teaser names the anchor "${card.anchor}" exactly once`);
    }
  }
  // The answer phrase, or the partner beside its anchor, may not appear in a clue. The
  // partner alone is not checked in Vietnamese text: "do" is a Vietnamese word.
  const pairs = [
    card.word,
    filled,
    `${card.partner} ${card.anchor}`,
    `${card.anchor} ${card.partner}`,
  ];
  for (const field of ["leadVi", "defVi", "anticipateVi"] as const) {
    if (pairs.some((pair) => answerPattern(pair).test(card[field]))) {
      errors.push(`${at}.${field}: Contains the English answer`);
    }
  }
  return errors;
}

/**
 * The teaser a card gets when its deck wrote none.
 * @param card - anchor, pattern and meaningVi of a collocation card
 * @returns A Vietnamese teaser in deck markup
 * @pure true
 */
export function collocationTeaserFallback(card: {
  anchor: string;
  pattern: CollocationPattern;
  meaningVi: string;
}): string {
  const asked = PARTNER_CLASS_VI[card.pattern];
  const meaning = card.meaningVi.trim();
  return meaning
    ? `${asked} nào đi với ${card.anchor} | để nói /${meaning}/?`
    : `${asked} nào đi với ${card.anchor}?`;
}
