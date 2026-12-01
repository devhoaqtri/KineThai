/**
 * The particle-spin reel as a pure function of time.
 *
 * The reel is a column of cells: the options three times over, then a `?`. It waits a beat
 * while the base verb arrives, runs two laps that slow to a stop on the first option of
 * the last lap, then ticks through that lap one option at a time (each held long enough to
 * read beside the base verb) and comes to rest on `?`. It never rests on a particle, so the
 * page cannot give the answer away.
 *
 * Any moment is exact (closed form, no stepping), which is what lets the page freeze under
 * an overlay and carry on from the same spot, and lets a still export draw the rest frame.
 *
 * Exports: REEL_LAPS, REEL_REST, reelCells, reelEndCell, reelSeconds, reelOffset,
 *   spinPageSeconds, readingDwellSeconds, staticOptionDelay
 * Depends on: none (leaf module)
 */

/** Laps of options in the strip; the last one is ticked through at reading pace. */
export const REEL_LAPS = 3;
/** The cell the reel rests on. */
export const REEL_REST = "?";

/** Beat before the reel moves, while the base verb and the frame arrive. */
const START_S = 0.4;
/** Speed of the first two laps as they start, in cells per second; they slow to zero. */
const LAUNCH_CELLS_PER_S = 16;
/** In the ticking lap: how long each option holds still in the window… */
const HOLD_S = 0.34;
/** …and how long the step to the next one takes. */
const MOVE_S = 0.2;
/** Stillness on `?` before the page's time is up. */
const REST_S = 0.9;
/** Reduced motion: each option fades in this long after the one before, then a rest. */
const STATIC_STAGGER_S = 0.28;
const STATIC_REST_S = 1.4;

/**
 * The strip, top to bottom, with one wrap-around cell above and below so the window never
 * shows an empty row: [last option, options × REEL_LAPS, ?, first option].
 * @param options - the spin options in reel order
 * @returns Cell labels; reel position 0 is index 1
 * @pure true
 */
export function reelCells(options: readonly string[]): string[] {
  const laps = Array.from({ length: REEL_LAPS }, () => options).flat();
  return [options[options.length - 1] ?? "", ...laps, REEL_REST, options[0] ?? ""];
}

/** @returns The reel position of the `?` cell. @pure true */
export function reelEndCell(count: number): number {
  return REEL_LAPS * count;
}

/** @returns Seconds the two fast laps take to coast to a stop. @pure true */
function coastSeconds(count: number): number {
  return (2 * (REEL_LAPS - 1) * count) / LAUNCH_CELLS_PER_S;
}

/** @returns Seconds from the page's start until the reel rests on `?`. @pure true */
export function reelSeconds(count: number): number {
  return START_S + coastSeconds(count) + count * (HOLD_S + MOVE_S);
}

/** @returns How long each option of the ticking lap stays readable in the window. @pure true */
export function readingDwellSeconds(): number {
  return HOLD_S + MOVE_S / 2;
}

/** @returns Cubic ease in and out on [0, 1]. @pure true */
function easeInOut(u: number): number {
  return u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2;
}

/**
 * Where the reel is at a moment of the page.
 * @param seconds - page time played (pauses excluded), already divided by the pace stretch
 * @param count - how many options the reel carries
 * @returns Position in cells: 0 shows the first option, reelEndCell(count) shows `?`
 * @pure true
 */
export function reelOffset(seconds: number, count: number): number {
  if (count < 1) return 0;
  const end = reelEndCell(count);
  const t = seconds - START_S;
  if (t <= 0) return 0;
  const coast = coastSeconds(count);
  const coastCells = (REEL_LAPS - 1) * count;
  if (t < coast) {
    // Constant deceleration from the launch speed to a standstill on the last lap's start.
    return LAUNCH_CELLS_PER_S * t - (LAUNCH_CELLS_PER_S / (2 * coast)) * t * t;
  }
  const tick = t - coast;
  const step = HOLD_S + MOVE_S;
  const index = Math.floor(tick / step);
  if (index >= count) return end;
  const within = tick - index * step;
  const moved = within <= HOLD_S ? 0 : easeInOut((within - HOLD_S) / MOVE_S);
  return Math.min(end, coastCells + index + moved);
}

/**
 * How long the spin page stays up, before the reader's pace stretch.
 * @param count - options on the reel
 * @param reducedMotion - the static column, read option by option, instead of the reel
 * @returns Seconds
 * @pure true
 */
export function spinPageSeconds(count: number, reducedMotion: boolean): number {
  if (reducedMotion) return START_S + count * STATIC_STAGGER_S + STATIC_REST_S + count * 0.3;
  return reelSeconds(count) + REST_S;
}

/** @returns When option `index` of the static column fades in, in page seconds. @pure true */
export function staticOptionDelay(index: number): number {
  return START_S + index * STATIC_STAGGER_S;
}
