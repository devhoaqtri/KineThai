/**
 * Short-version clue mode: skips `lead` (leadVi) and `anticipation` (anticipateVi),
 * showing only `definition` -> `letters` -> `usage` -> `reveal` (plus the spelling coda).
 * Default on for Korean (`ko`) and Chinese (`zh`), and toggleable off in Settings for
 * full content.
 *
 * Exports: SHORT_CLUES_KEY, hasShortCluesSetting, readShortClues, writeShortClues,
 *   filterShortClueStages
 */
import type { LearningStage } from "./stages";
import type { TargetLocale } from "./target-language";

export const SHORT_CLUES_KEY = "kinetic.vocab.short-clues";

const SHORT_CLUES_LOCALES = new Set<TargetLocale>(["ko", "zh"]);

/** Whether this deck locale offers the short-version toggle (and defaults it on). */
export function hasShortCluesSetting(locale: TargetLocale): boolean {
  return SHORT_CLUES_LOCALES.has(locale);
}

/**
 * Read the short-version preference for `locale`, falling back to `true` on `ko` / `zh`
 * and `false` elsewhere when nothing is stored yet.
 */
export function readShortClues(locale: TargetLocale): boolean {
  const fallback = hasShortCluesSetting(locale);
  if (!fallback) return false;
  try {
    if (typeof localStorage === "undefined") return fallback;
    const raw = localStorage.getItem(SHORT_CLUES_KEY);
    if (raw === "0") return false;
    if (raw === "1") return true;
    return fallback;
  } catch {
    return fallback;
  }
}

/** Persist the reader's short-version choice for `locale`; never throws. */
export function writeShortClues(locale: TargetLocale, shortClues: boolean): void {
  if (!hasShortCluesSetting(locale)) return;
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(SHORT_CLUES_KEY, shortClues ? "1" : "0");
  } catch {
    // Quota or privacy mode — resets to default next visit.
  }
}

/**
 * Drop `lead` and `anticipation` stages while preserving the order of the rest.
 * @pure true
 */
export function filterShortClueStages(stages: LearningStage[]): LearningStage[] {
  return stages.filter(
    (stage) =>
      stage.id !== "lead" &&
      !stage.id.startsWith("lead-") &&
      stage.id !== "anticipation" &&
      !stage.id.startsWith("anticipation-"),
  );
}
