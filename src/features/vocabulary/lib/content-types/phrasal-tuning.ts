/**
 * The phrasal-verb quiz's tuning: labels, how the base verb is lit, the coda, its share of a
 * mixed stream, and the particle spin's timing and look. Only this kind reads it; the
 * collocation quiz has its own file. Try values in /content-lab ("Tinh chỉnh") and paste the
 * copied result here. Fields: ./tuning KindTuning.
 *
 * Exports: PHRASAL_TUNING
 * Depends on: ./tuning (type only)
 */
import type { KindTuning } from "./tuning";

export const PHRASAL_TUNING: KindTuning = {
  labels: {
    teaser: "Đoán cụm từ",
    definition: "Ý nghĩa",
    spin: "Đi với từ nào?",
    anticipation: "Bạn đoán gì?",
    reveal: "Đây rồi!",
  },
  teaserVariant: "underline",
  litAnswerPart: true,
  coda: "spelling",
  mixEvery: 6,
  reel: {
    startS: 0.4,
    launchCellsPerS: 16,
    laps: 3,
    holdS: 0.34,
    moveS: 0.2,
    restS: 0.9,
    staticStaggerS: 0.28,
    staticRestS: 1.4,
  },
  look: {
    windowRows: 3,
    cellEm: 1.32,
    gapEm: 0.38,
    framePadEm: 0.42,
    maxFontPx: 72,
    sizeScale: 1.2,
    neighbourOpacity: 0.42,
    slotRuleEm: 0.06,
  },
};
