/**
 * The phrasal-verb quiz's pages: a teaser that names the base verb, the definition, the
 * particle spin, the anticipation, then the same answer page a word has (meaning panel,
 * examples, grammar, share) and the same spelling coda.
 *
 * No letters page and no usage page: the spin is this kind's hint, and its examples are
 * on the answer's meaning panel.
 *
 * Exports: buildPhrasalStages, TEASER_LABEL, SPIN_LABEL
 * Depends on: ../stages, ../schema (types), ../particles, ./phrasal-schema
 */
import { answerPattern, type NarrativeStyle, type PhrasalCard } from "../schema";
import { paginateStages, parseEmphasisMarkers, type LearningStage } from "../stages";
import { spinOptions } from "../particles";
import { phrasalTeaserFallback } from "./phrasal-schema";

export const TEASER_LABEL = "Đoán cụm từ";
export const SPIN_LABEL = "Đi với từ nào?";

/**
 * @param card - a phrasal card
 * @param _style - narrative preset (the phrasal pages read the same in every style)
 * @returns Its pages, paginated and gated like every clue page
 * @pure true
 */
export function buildPhrasalStages(card: PhrasalCard, _style: NarrativeStyle): LearningStage[] {
  const mask = (text: string) => text.replace(answerPattern(card.word), "_____");
  const textStage = (id: string, label: string, source: string): LearningStage => {
    const { clean, markers, bound } = parseEmphasisMarkers(source);
    return {
      id,
      label,
      text: mask(clean),
      lang: "vi",
      dataEmphasis: markers.length ? markers : undefined,
      boundPhrases: bound.length ? bound : undefined,
    };
  };
  const stages: LearningStage[] = [
    {
      ...textStage("teaser", TEASER_LABEL, card.leadVi || phrasalTeaserFallback(card)),
      // The base verb is lit structurally, not by a deck mark: the Vietnamese gate refuses
      // a lone English word, and the teaser is pointless without it. Underline reads on
      // deep and pale cards alike.
      secondaryEmphasis: { phrase: card.base, variant: "underline" },
    },
    textStage("definition", "Ý nghĩa", card.defVi),
    {
      id: "spin",
      label: SPIN_LABEL,
      // What a screen reader hears; the page draws the reel instead.
      text: `${card.base} … ${spinOptions(card).join(", ")}`,
      lang: "en",
      render: "particle-spin",
      spin: { base: card.base, options: spinOptions(card) },
    },
  ];
  if (card.anticipateVi) stages.push(textStage("anticipation", "Bạn đoán gì?", card.anticipateVi));
  stages.push({
    id: "reveal",
    label: "Đây rồi!",
    text: card.word,
    lang: "en",
    reveal: true,
    // The answer lights its particle: the half of the phrase the spin asked for.
    dataEmphasis: [card.particle],
  });
  return paginateStages(stages);
}
