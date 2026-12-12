/**
 * The decks /content-lab plays, one per content kind, each its own mock set so a kind can be
 * looked at and tuned without touching another. They are compiled the way a shipped pack is
 * (normalizeDeck, then the word joiners a catalog load applies), so the lab shows exactly
 * what the feed would. Mock data only: never a shipped deck (the deck guard forbids those in
 * a client module), never served.
 *
 * A new kind's lab deck is one entry here.
 *
 * Exports: LAB_DECKS, LabKind, LAB_KINDS, labCards
 * Depends on: ../lib/schema, ../lib/word-joiner, ./phrasal-mock, ./collocation-mock
 */
import {
  CEFR_LEVELS,
  normalizeDeck,
  type ErrorMarkingCard,
  type VocabularyWord,
} from "../lib/schema";
import type { ErrorFocus } from "../lib/content-types/error-marking-schema";
import { withWordJoiners } from "../lib/word-joiner";
import { PHRASAL_MOCK } from "./phrasal-mock";
import { COLLOCATION_MOCK } from "./collocation-mock";
import { ERROR_MARKING_MOCK } from "./error-marking-mock";

export const LAB_KINDS = ["phrasal", "collocation", "error-marking"] as const;
export type LabKind = (typeof LAB_KINDS)[number];

/** Compile a mock deck as an import would, then as a catalog load would. */
function compile(words: unknown[]): VocabularyWord[] {
  return withWordJoiners({ revision: "0".repeat(24), ...normalizeDeck({ words }) }).words;
}

export const LAB_DECKS: Record<LabKind, { label: string; build: () => VocabularyWord[] }> = {
  phrasal: { label: "Cụm động từ", build: () => compile(PHRASAL_MOCK) },
  collocation: { label: "Cụm từ cố định", build: () => compile(COLLOCATION_MOCK) },
  "error-marking": { label: "Sửa lỗi", build: () => compile(ERROR_MARKING_MOCK) },
};

const built = new Map<LabKind, VocabularyWord[]>();

/** @returns The kind's lab cards, compiled once. */
export function labCards(kind: LabKind): VocabularyWord[] {
  let cards = built.get(kind);
  if (!cards) {
    cards = LAB_DECKS[kind].build();
    built.set(kind, cards);
  }
  return cards;
}

export type ErrorLabFilters = { focus?: ErrorFocus; level?: (typeof CEFR_LEVELS)[number] };

export function errorLabCards({ focus, level }: ErrorLabFilters = {}): ErrorMarkingCard[] {
  return labCards("error-marking")
    .filter(
      (card): card is ErrorMarkingCard =>
        card.kind === "error-marking" &&
        (!focus || card.focus === focus) &&
        (!level || card.level === level),
    )
    .sort((a, b) => CEFR_LEVELS.indexOf(a.level) - CEFR_LEVELS.indexOf(b.level));
}
