/**
 * The collocation quiz's tuning: labels, how the anchor word is lit, the coda, its share of a
 * mixed stream, and the slot spin's timing and look. Only this kind reads it; the phrasal
 * quiz has its own file. Try values in /content-lab ("Tinh chỉnh") and paste the copied
 * result here. Fields: ./tuning KindTuning.
 *
 * Starting values: the phrasal quiz's, with no spelling coda (a three-word phrase spelled
 * letter by letter is long), a slightly slower last lap (the line carries more words to
 * read around the reel) and a smaller face (the fixed words share the line).
 *
 * Exports: COLLOCATION_TUNING
 * Depends on: ./tuning (type only)
 */
import type { KindTuning } from "./tuning";

export const COLLOCATION_TUNING: KindTuning = {
  labels: {
    teaser: "Đoán cụm từ",
    definition: "Ý nghĩa",
    spin: "Từ nào đi cùng?",
    anticipation: "Bạn đoán gì?",
    reveal: "Đây rồi!",
  },
  teaserVariant: "underline",
  litAnswerPart: true,
  coda: "none",
  mixEvery: 6,
  reel: {
    startS: 0.45,
    launchCellsPerS: 15,
    laps: 3,
    holdS: 0.4,
    moveS: 0.22,
    restS: 1,
    staticStaggerS: 0.3,
    staticRestS: 1.6,
  },
  look: {
    windowRows: 3,
    cellEm: 1.32,
    gapEm: 0.3,
    framePadEm: 0.36,
    maxFontPx: 60,
    sizeScale: 1.05,
    neighbourOpacity: 0.42,
    slotRuleEm: 0.06,
  },
};
