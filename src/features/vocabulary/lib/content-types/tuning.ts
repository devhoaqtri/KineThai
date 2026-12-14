/**
 * Everything a tuning pass touches for a quiz kind, in one shape, so each kind keeps its own
 * values in its own file (./phrasal-tuning, ./collocation-tuning) and tuning one can never
 * move another. The reel math (../slot-reel) and the spin page (SlotSpinPage) are shared code
 * that read these numbers; nothing in them is a per-kind constant.
 *
 * /content-lab can try values live: setTuningOverride (development builds only) lays a
 * partial override over a kind's file until the page reloads, and the lab copies the result
 * back out as the TypeScript to paste into that file.
 *
 * Exports: KindTuning, ReelTuning, SpinLook, TuningOverride, QuizKind, QUIZ_KINDS, getTuning,
 *   mergeTuning, setTuningOverride, baseTuning, tuningSource, mixWeights
 * Depends on: ./phrasal-tuning, ./collocation-tuning, kinetic-text (types)
 */
import type { EmphasisVariant } from "@/features/kinetic-text";
import { PHRASAL_TUNING } from "./phrasal-tuning";
import { COLLOCATION_TUNING } from "./collocation-tuning";

/** The reel's timing, in seconds before the reader's pace stretch. */
export type ReelTuning = {
  /** Still beat before the reel moves, while the line arrives. */
  startS: number;
  /** Speed of the fast laps as they start, cells per second; they coast to a stop. */
  launchCellsPerS: number;
  /** Laps of options in the strip; the last one ticks at reading pace. */
  laps: number;
  /** In the ticking lap: how long each option holds still in the window. */
  holdS: number;
  /** …and how long the step to the next one takes. */
  moveS: number;
  /** Stillness on `?` before the page's time is up. */
  restS: number;
  /** Reduced motion: the delay between one option fading in and the next. */
  staticStaggerS: number;
  /** Reduced motion: time left to read the still column. */
  staticRestS: number;
};

/** How the spin page is drawn. */
export type SpinLook = {
  /** Rows visible through the window (odd: the focus row and the rest around it). */
  windowRows: number;
  /** Row height, in em of the reel's font size. */
  cellEm: number;
  /** Space between the fixed words and the reel, in em. */
  gapEm: number;
  /** The frame's padding either side of the widest option, in em. */
  framePadEm: number;
  /** The reel's font never grows past this, px. */
  maxFontPx: number;
  /** The font, as a share of the card's clue size, before fitting. */
  sizeScale: number;
  /** Opacity the window's neighbours fade to, 0 (gone) to 1 (as bright as the focus). */
  neighbourOpacity: number;
  /** Thickness of the slot's two rules, in em. */
  slotRuleEm: number;
};

export type KindTuning = {
  /** The label over each page. */
  labels: {
    teaser: string;
    definition: string;
    spin: string;
    anticipation: string;
    reveal: string;
  };
  /** How the fixed English word (base verb, anchor) is lit on the teaser. */
  teaserVariant: EmphasisVariant;
  /** Whether the answer page lights the word the spin asked for. */
  litAnswerPart: boolean;
  /** What follows the answer: the letter-by-letter spelling page, or nothing. */
  coda: "spelling" | "none";
  /** In a mixed stream, one card of this kind every this many slots; 0 keeps it out. */
  mixEvery: number;
  reel: ReelTuning;
  look: SpinLook;
};

export const QUIZ_KINDS = ["phrasal", "collocation"] as const;
export type QuizKind = (typeof QUIZ_KINDS)[number];

const BASE: Record<QuizKind, KindTuning> = {
  phrasal: PHRASAL_TUNING,
  collocation: COLLOCATION_TUNING,
};

/** A partial tuning, as the lab sends it. */
export type TuningOverride = {
  [K in keyof KindTuning]?: KindTuning[K] extends object ? Partial<KindTuning[K]> : KindTuning[K];
};

const overrides = new Map<QuizKind, TuningOverride>();

/**
 * @param base - a kind's tuning
 * @param over - a partial override, or nothing
 * @returns The two merged section by section
 * @pure true
 */
export function mergeTuning(base: KindTuning, over: TuningOverride | null | undefined): KindTuning {
  if (!over) return base;
  return {
    ...base,
    ...over,
    labels: { ...base.labels, ...over.labels },
    reel: { ...base.reel, ...over.reel },
    look: { ...base.look, ...over.look },
  } as KindTuning;
}

/** @returns The kind's tuning: its file, with any lab override laid over it. */
export function getTuning(kind: QuizKind): KindTuning {
  return mergeTuning(BASE[kind], overrides.get(kind));
}

/**
 * Lay a lab override over a kind's tuning, or clear it with null. Development builds only:
 * a production build ignores it, so a reader only ever sees the files.
 */
export function setTuningOverride(kind: QuizKind, override: TuningOverride | null): void {
  if (!(import.meta as { env?: { DEV?: boolean } }).env?.DEV) return;
  if (override) overrides.set(kind, override);
  else overrides.delete(kind);
}

/** @returns The kind's file as written, without overrides (what the lab diffs against). */
export function baseTuning(kind: QuizKind): KindTuning {
  return BASE[kind];
}

/**
 * The TypeScript a tuning file holds, for the lab's copy button.
 * @param kind - which file
 * @param tuning - the values to write
 * @returns Source text for `./<kind>-tuning.ts`
 * @pure true
 */
export function tuningSource(kind: QuizKind, tuning: KindTuning): string {
  const name = `${kind.toUpperCase()}_TUNING`;
  return `export const ${name}: KindTuning = ${JSON.stringify(tuning, null, 2)};\n`;
}

/**
 * Each quiz kind's share of a mixed stream, from its tuning: one card every `every` slots, in
 * QUIZ_KINDS order. A kind tuned to 0 (or 1) stays out of the mix. Read by lib/paging, which
 * is why this lives in the leaf tuning module and not the registry.
 * @returns The kinds that join a mix, with their spacing
 */
export function mixWeights(): { kind: QuizKind; every: number }[] {
  return QUIZ_KINDS.flatMap((kind) => {
    const every = getTuning(kind).mixEvery;
    return every > 1 ? [{ kind, every: Math.round(every) }] : [];
  });
}
