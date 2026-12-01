import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  REEL_REST,
  readingDwellSeconds,
  reelCells,
  reelEndCell,
  reelOffset,
  reelSeconds,
  spinPageSeconds,
} from "../slot-reel";
import { PHRASAL_TUNING } from "../content-types/phrasal-tuning";

const reel = PHRASAL_TUNING.reel;

const options = ["on", "by", "out", "over", "away", "up"];

describe("the reel strip", () => {
  it("is the options three times over, then ?, with a wrap cell either end", () => {
    const cells = reelCells(options, reel);
    expect(cells).toHaveLength(3 * options.length + 3);
    expect(cells[0]).toBe("up");
    expect(cells[1]).toBe("on");
    expect(cells[reelEndCell(options.length, reel) + 1]).toBe(REEL_REST);
    expect(cells.at(-1)).toBe("on");
  });
});

describe("reelOffset", () => {
  const count = options.length;
  const end = reelEndCell(count, reel);

  it("waits at the first option while the page arrives", () =>
    expect(reelOffset(0, count, reel)).toBe(0));

  it("comes to rest on ?, and stays there", () => {
    expect(reelOffset(reelSeconds(count, reel), count, reel)).toBe(end);
    expect(reelOffset(reelSeconds(count, reel) + 10, count, reel)).toBe(end);
  });

  it("only ever moves forward", () => {
    let last = -1;
    for (let t = 0; t <= reelSeconds(count, reel) + 0.5; t += 0.01) {
      const at = reelOffset(t, count, reel);
      expect(at).toBeGreaterThanOrEqual(last - 1e-9);
      last = at;
    }
  });

  it("holds every option of the last lap still long enough to read", () => {
    expect(readingDwellSeconds(reel)).toBeGreaterThanOrEqual(0.26);
    // Sample the ticking lap: each whole cell index is held for at least 0.3 s.
    const held = new Map<number, number>();
    const step = 0.005;
    for (let t = 0; t <= reelSeconds(count, reel); t += step) {
      const at = reelOffset(t, count, reel);
      if (Number.isInteger(at) && at >= 2 * count) held.set(at, (held.get(at) ?? 0) + step);
    }
    for (let cell = 2 * count; cell < end; cell += 1) {
      expect(held.get(cell) ?? 0).toBeGreaterThanOrEqual(0.3);
    }
  });

  it("is exact at any moment, so a frozen page resumes where it stopped", () =>
    expect(reelOffset(1.234, count, reel)).toBe(reelOffset(1.234, count, reel)));

  it("gives the page time to rest after the reel stops", () => {
    expect(spinPageSeconds(count, false, reel)).toBeGreaterThan(reelSeconds(count, reel));
    expect(spinPageSeconds(count, true, reel)).toBeGreaterThan(0);
  });
});

describe("phrasal tuning", () => {
  // Pinned to the values the reel had before they moved into the tuning file, so the move
  // changed nothing a reader sees. Change these only with the tuning file, on purpose.
  it("keeps the particle spin's timing and look", () => {
    expect(PHRASAL_TUNING.reel).toEqual({
      startS: 0.4,
      launchCellsPerS: 16,
      laps: 3,
      holdS: 0.34,
      moveS: 0.2,
      restS: 0.9,
      staticStaggerS: 0.28,
      staticRestS: 1.4,
    });
    expect(PHRASAL_TUNING.look).toMatchObject({
      windowRows: 3,
      cellEm: 1.32,
      gapEm: 0.38,
      framePadEm: 0.42,
      maxFontPx: 72,
      sizeScale: 1.2,
    });
    expect(PHRASAL_TUNING.coda).toBe("spelling");
    expect(spinPageSeconds(6, false, reel)).toBeCloseTo(6.04, 2);
  });
});

describe("the spin page never moves the card on", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../../components/SlotSpinPage.tsx", import.meta.url)),
    "utf8",
  );
  it("has no animation-end handler and no playback or exit API", () => {
    expect(source).not.toMatch(/onAnimationComplete|onAnimationEnd|onTransitionEnd/);
    expect(source).not.toMatch(/word-exit|useLearningPlayback|onAdvance|advanceWithExit|onDone/);
  });
  it("runs its entrances through usePausableEntrance under its own page clock", () => {
    expect(source).toContain("usePausableEntrance(");
    expect(source).toContain("useEntranceClock(!playing");
  });
});
