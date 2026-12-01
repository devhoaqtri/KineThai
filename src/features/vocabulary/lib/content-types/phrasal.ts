/**
 * The phrasal-verb quiz's pages: the shared spin-quiz sequence (./spin-quiz) with the base
 * verb as the fixed word and the particle in the slot after it. Labels, lighting and timing
 * are ./phrasal-tuning.
 *
 * Exports: buildPhrasalStages
 * Depends on: ./spin-quiz, ../particles, ./phrasal-schema
 */
import type { NarrativeStyle, PhrasalCard } from "../schema";
import type { LearningStage } from "../stages";
import { spinOptions } from "../particles";
import { phrasalTeaserFallback } from "./phrasal-schema";
import { buildSpinQuizStages } from "./spin-quiz";

/**
 * @param card - a phrasal card
 * @param _style - narrative preset (the phrasal pages read the same in every style)
 * @returns Its pages, paginated and gated like every clue page
 */
export function buildPhrasalStages(card: PhrasalCard, _style: NarrativeStyle): LearningStage[] {
  return buildSpinQuizStages({
    card,
    kind: "phrasal",
    teaser: card.leadVi || phrasalTeaserFallback(card),
    fixed: card.base,
    spin: {
      before: card.base,
      after: "",
      options: spinOptions({ id: card.id, answer: card.particle, distractors: card.distractors }),
    },
    answerPart: card.particle,
  });
}
