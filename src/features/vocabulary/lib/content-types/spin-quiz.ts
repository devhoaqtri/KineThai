/**
 * The page sequence every spinning quiz kind plays: a teaser that names the fixed English
 * word, the definition, the slot spin, the anticipation, then the word's own answer page
 * (meaning panel, examples, grammar, share). Whether the spelling coda follows is the kind's
 * tuning (`coda`), read by the card. Labels, how the fixed word is lit and whether the answer
 * lights the asked-for part also come from the kind's tuning, so each kind is tuned alone.
 *
 * No letters page and no usage page: the spin is the hint, and the examples are on the
 * answer's meaning panel.
 *
 * Exports: buildSpinQuizStages
 * Depends on: ../stages, ../schema (answerPattern), ./tuning
 */
import { answerPattern, type VocabularyWord } from "../schema";
import { paginateStages, parseEmphasisMarkers, type LearningStage } from "../stages";
import { getTuning, type QuizKind } from "./tuning";

/**
 * @param input.card - the card (its envelope: word, leadVi, defVi, anticipateVi)
 * @param input.kind - whose tuning labels and lights the pages
 * @param input.teaser - the teaser text: the card's leadVi, or the kind's fallback
 * @param input.fixed - the English word the teaser names (base verb, anchor), lit there
 * @param input.spin - the fixed words either side of the slot, and the options in reel order
 * @param input.answerPart - the part of the answer the spin asked for (particle, partner)
 * @returns The pages, paginated and gated like every clue page
 * @pure true (given the tuning)
 */
export function buildSpinQuizStages(input: {
  card: VocabularyWord;
  kind: QuizKind;
  teaser: string;
  fixed: string;
  spin: { before: string; after: string; options: string[] };
  answerPart: string;
}): LearningStage[] {
  const { card, kind } = input;
  const tuning = getTuning(kind);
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
      ...textStage("teaser", tuning.labels.teaser, input.teaser),
      // The fixed English word is lit structurally, not by a deck mark: the Vietnamese gate
      // refuses a lone English word, and the teaser is pointless without it.
      secondaryEmphasis: { phrase: input.fixed, variant: tuning.teaserVariant },
    },
    textStage("definition", tuning.labels.definition, card.defVi),
    {
      id: "spin",
      label: tuning.labels.spin,
      // What a screen reader hears; the page draws the reel instead.
      text:
        [input.spin.before, "…", input.spin.after].filter(Boolean).join(" ") +
        ` (${input.spin.options.join(", ")})`,
      lang: "en",
      render: "slot-spin",
      spin: { kind, ...input.spin },
    },
  ];
  if (card.anticipateVi) {
    stages.push(textStage("anticipation", tuning.labels.anticipation, card.anticipateVi));
  }
  stages.push({
    id: "reveal",
    label: tuning.labels.reveal,
    text: card.word,
    lang: "en",
    reveal: true,
    dataEmphasis: tuning.litAnswerPart ? [input.answerPart] : undefined,
  });
  return paginateStages(stages);
}
