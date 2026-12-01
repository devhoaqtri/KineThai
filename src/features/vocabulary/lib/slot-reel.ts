/**
 * The slot-spin reel as a pure function of time, shared by every quiz kind that spins (the
 * phrasal verb's particle, the collocation's partner word). The numbers come from the kind's
 * own tuning (./content-types/tuning ReelTuning), never from here.
 *
 * The reel is a column of cells: the options `laps` times over, then a `?`. It waits a beat
 * while the line arrives, runs its fast laps that coast to a stop on the first option of the
 * last lap, then ticks through that lap one option at a time (each held long enough to read
 * beside the fixed words) and comes to rest on `?`. It never rests on an option, so the page
 * cannot give the answer away.
 *
 * Any moment is exact (closed form, no stepping), which is what lets the page freeze under an
 * overlay and carry on from the same spot, and lets a still export draw the rest frame.
 *
 * Exports: REEL_REST, reelCells, reelEndCell, reelSeconds, reelOffset, spinPageSeconds,
 *   readingDwellSeconds, staticOptionDelay
 * Depends on: ./content-types/tuning (type only)
 */
import type { ReelTuning } from "./content-types/tuning";

/** The cell the reel rests on. */
export const REEL_REST = "?";

/**
 * The strip, top to bottom, with one wrap-around cell above and below so the window never
 * shows an empty row: [last option, options × laps, ?, first option].
 * @param options - the spin options in reel order
 * @param reel - the kind's reel tuning
 * @returns Cell labels; reel position 0 is index 1
 * @pure true
 */
export function reelCells(options: readonly string[], reel: ReelTuning): string[] {
  const laps = Array.from({ length: reel.laps }, () => options).flat();
  return [options[options.length - 1] ?? "", ...laps, REEL_REST, options[0] ?? ""];
}

/** @returns The reel position of the `?` cell. @pure true */
export function reelEndCell(count: number, reel: ReelTuning): number {
  return reel.laps * count;
}

/** @returns Seconds the fast laps take to coast to a stop. @pure true */
function coastSeconds(count: number, reel: ReelTuning): number {
  return (2 * (reel.laps - 1) * count) / reel.launchCellsPerS;
}

/** @returns Seconds from the page's start until the reel rests on `?`. @pure true */
export function reelSeconds(count: number, reel: ReelTuning): number {
  return reel.startS + coastSeconds(count, reel) + count * (reel.holdS + reel.moveS);
}

/** @returns How long each option of the ticking lap stays readable in the window. @pure true */
export function readingDwellSeconds(reel: ReelTuning): number {
  return reel.holdS + reel.moveS / 2;
}

/** @returns Cubic ease in and out on [0, 1]. @pure true */
function easeInOut(u: number): number {
  return u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2;
}

/**
 * Where the reel is at a moment of the page.
 * @param seconds - page time played (pauses excluded), already divided by the pace stretch
 * @param count - how many options the reel carries
 * @param reel - the kind's reel tuning
 * @returns Position in cells: 0 shows the first option, reelEndCell shows `?`
 * @pure true
 */
export function reelOffset(seconds: number, count: number, reel: ReelTuning): number {
  if (count < 1) return 0;
  const end = reelEndCell(count, reel);
  const t = seconds - reel.startS;
  if (t <= 0) return 0;
  const coast = coastSeconds(count, reel);
  const coastCells = (reel.laps - 1) * count;
  if (t < coast) {
    // Constant deceleration from the launch speed to a standstill on the last lap's start.
    return reel.launchCellsPerS * t - (reel.launchCellsPerS / (2 * coast)) * t * t;
  }
  const tick = t - coast;
  const step = reel.holdS + reel.moveS;
  const index = Math.floor(tick / step);
  if (index >= count) return end;
  const within = tick - index * step;
  const moved = within <= reel.holdS ? 0 : easeInOut((within - reel.holdS) / reel.moveS);
  return Math.min(end, coastCells + index + moved);
}

/**
 * How long the spin page stays up, before the reader's pace stretch.
 * @param count - options on the reel
 * @param reducedMotion - the still column, read option by option, instead of the reel
 * @param reel - the kind's reel tuning
 * @returns Seconds
 * @pure true
 */
export function spinPageSeconds(count: number, reducedMotion: boolean, reel: ReelTuning): number {
  if (reducedMotion) {
    return reel.startS + count * reel.staticStaggerS + reel.staticRestS + count * 0.3;
  }
  return reelSeconds(count, reel) + reel.restS;
}

/** @returns When option `index` of the still column fades in, in page seconds. @pure true */
export function staticOptionDelay(index: number, reel: ReelTuning): number {
  return reel.startS + index * reel.staticStaggerS;
}
