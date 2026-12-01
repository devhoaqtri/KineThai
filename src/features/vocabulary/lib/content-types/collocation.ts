/**
 * The collocation quiz's pages: the shared spin-quiz sequence (./spin-quiz) with the anchor as
 * the fixed word and the partner's slot wherever the frame puts it (`[ make ] a decision`,
 * `recommend [ strongly ]`). Labels, lighting, coda and timing are ./collocation-tuning.
 *
 * Exports: buildCollocationStages
 * Depends on: ./spin-quiz, ../particles (spinOptions), ./collocation-schema
 */
import type { CollocationCard, NarrativeStyle } from "../schema";
import type { LearningStage } from "../stages";
import { spinOptions } from "../particles";
import { collocationTeaserFallback, splitFrame } from "./collocation-schema";
import { buildSpinQuizStages } from "./spin-quiz";

/**
 * @param card - a collocation card
 * @param _style - narrative preset (the pages read the same in every style)
 * @returns Its pages, paginated and gated like every clue page
 */
export function buildCollocationStages(
  card: CollocationCard,
  _style: NarrativeStyle,
): LearningStage[] {
  return buildSpinQuizStages({
    card,
    kind: "collocation",
    teaser: card.leadVi || collocationTeaserFallback(card),
    fixed: card.anchor,
    spin: {
      ...splitFrame(card.frame),
      options: spinOptions({ id: card.id, answer: card.partner, distractors: card.distractors }),
    },
    answerPart: card.partner,
  });
}
