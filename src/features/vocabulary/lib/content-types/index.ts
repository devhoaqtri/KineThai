/**
 * The content-type registry: what differs between kinds of card, and nothing else.
 *
 * A kind owns its page sequence, the clue fields the deck checks read, its filter label,
 * whether it counts toward CEFR level progress and its tuning file (labels, lighting, coda,
 * mix share, spin timing and look). Its deck fields and their checks live beside it
 * (./phrasal-schema, ./collocation-schema) and are wired into normalizeDeck (../schema).
 * Everything around a card (history, memory sheet, share links, reports, bookmarks, the
 * meaning panel, the reveal burst) reads the shared envelope and needs no entry.
 *
 * Adding a kind: name it in ./kinds, give it deck fields in ../schema's union, a stage
 * builder, a tuning file if it spins (./tuning QUIZ_KINDS) and an entry here; a page that is
 * not text adds a `render` id to LearningStage and a component in VocabularyStage.
 * content-types.test.ts fails until every piece exists.
 *
 * Exports: CONTENT_TYPES, ContentType, buildCardStages, cardClueTexts, stageDurationMs,
 *   countsForLevelProgress, cardCoda, kinds and tuning re-exports
 * Depends on: ./kinds, ./tuning, ./phrasal, ./collocation, ../stages, ../slot-reel, ../schema
 */
import type {
  CollocationCard,
  ErrorMarkingCard,
  NarrativeStyle,
  PhrasalCard,
  VocabularyWord,
} from "../schema";
import { buildStages, type LearningStage } from "../stages";
import { spinPageSeconds } from "../slot-reel";
import { buildPhrasalStages } from "./phrasal";
import { buildCollocationStages } from "./collocation";
import { buildErrorMarkingStages, errorSceneTiming } from "./error-marking";
import { kindOf, type ContentKind } from "./kinds";
import { getTuning, type QuizKind } from "./tuning";

export * from "./kinds";
export { getTuning, mixWeights, QUIZ_KINDS, type QuizKind, type KindTuning } from "./tuning";

/** The deck's Vietnamese clue fields, in the order a card plays them. */
export type ClueField = "leadVi" | "defVi" | "anticipateVi";

export type ContentType = {
  kind: ContentKind;
  /** The filter chip's name. */
  label: string;
  /** The page sequence, paginated and gated (every builder ends in paginateStages). */
  stages(card: VocabularyWord, style: NarrativeStyle): LearningStage[];
  /** Which Vietnamese clue fields this kind plays; every deck check reads these. */
  clueFields: readonly ClueField[];
  /** Page renderers this kind emits beyond kinetic text. */
  renders: readonly NonNullable<LearningStage["render"]>[];
  /** Whether a finished card counts toward CEFR level progress (vocabulary only). */
  countsForLevelProgress: boolean;
  /** The kind's tuning file, when it has one (the spinning quizzes). */
  tuning?: QuizKind;
  coda?: "none";
};

export const CONTENT_TYPES: Record<ContentKind, ContentType> = {
  word: {
    kind: "word",
    label: "Từ vựng",
    stages: (card, style) => buildStages(card, style),
    clueFields: ["leadVi", "defVi", "anticipateVi"],
    renders: [],
    countsForLevelProgress: true,
  },
  phrasal: {
    kind: "phrasal",
    label: "Cụm động từ",
    stages: (card, style) => buildPhrasalStages(card as PhrasalCard, style),
    // leadVi is the teaser.
    clueFields: ["leadVi", "defVi", "anticipateVi"],
    renders: ["slot-spin"],
    countsForLevelProgress: false,
    tuning: "phrasal",
  },
  collocation: {
    kind: "collocation",
    label: "Cụm từ cố định",
    stages: (card, style) => buildCollocationStages(card as CollocationCard, style),
    // leadVi is the teaser.
    clueFields: ["leadVi", "defVi", "anticipateVi"],
    renders: ["slot-spin"],
    countsForLevelProgress: false,
    tuning: "collocation",
  },
  "error-marking": {
    kind: "error-marking",
    label: "Sửa lỗi",
    stages: (card) => buildErrorMarkingStages(card as ErrorMarkingCard),
    clueFields: [],
    renders: ["error-marking"],
    countsForLevelProgress: false,
    coda: "none",
  },
};

/** @returns The card's pages, from its kind's builder. */
export function buildCardStages(card: VocabularyWord, style: NarrativeStyle): LearningStage[] {
  return CONTENT_TYPES[kindOf(card)].stages(card, style);
}

/**
 * The Vietnamese clue text a card really plays, field by field, for the deck checks. Empty
 * fields are left out.
 * @pure true
 */
export function cardClueTexts(card: VocabularyWord): { field: ClueField; text: string }[] {
  return CONTENT_TYPES[kindOf(card)].clueFields
    .map((field) => ({ field, text: card[field] ?? "" }))
    .filter((entry) => entry.text);
}

/**
 * How long a page that is not text stays up, before the reader's pace stretch.
 * @param stage - one page
 * @param reducedMotion - the reader asked for less motion
 * @returns Milliseconds, or undefined for a text page (timed from its words)
 */
export function stageDurationMs(stage: LearningStage, reducedMotion: boolean): number | undefined {
  if (stage.render === "error-marking" && stage.errorScene) {
    return Math.round(errorSceneTiming(stage.errorScene).duration * 1000);
  }
  if (stage.render === "slot-spin" && stage.spin) {
    const { reel } = getTuning(stage.spin.kind);
    return Math.round(spinPageSeconds(stage.spin.options.length, reducedMotion, reel) * 1000);
  }
  return undefined;
}

/** @returns Whether a finished card counts toward CEFR level progress. @pure true */
export function countsForLevelProgress(card: { kind?: ContentKind }): boolean {
  return CONTENT_TYPES[kindOf(card)].countsForLevelProgress;
}

/**
 * What follows the card's answer: the letter-by-letter spelling page, or nothing. Words always
 * spell; a quiz kind says so in its tuning.
 */
export function cardCoda(card: { kind?: ContentKind }): "spelling" | "none" {
  const { tuning, coda } = CONTENT_TYPES[kindOf(card)];
  return tuning ? getTuning(tuning).coda : (coda ?? "spelling");
}
