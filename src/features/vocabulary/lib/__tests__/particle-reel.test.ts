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
} from "../particle-reel";

const options = ["on", "by", "out", "over", "away", "up"];

describe("the reel strip", () => {
  it("is the options three times over, then ?, with a wrap cell either end", () => {
    const cells = reelCells(options);
    expect(cells).toHaveLength(3 * options.length + 3);
    expect(cells[0]).toBe("up");
    expect(cells[1]).toBe("on");
    expect(cells[reelEndCell(options.length) + 1]).toBe(REEL_REST);
    expect(cells.at(-1)).toBe("on");
  });
});

describe("reelOffset", () => {
  const count = options.length;
  const end = reelEndCell(count);

  it("waits at the first option while the page arrives", () =>
    expect(reelOffset(0, count)).toBe(0));

  it("comes to rest on ?, and stays there", () => {
    expect(reelOffset(reelSeconds(count), count)).toBe(end);
    expect(reelOffset(reelSeconds(count) + 10, count)).toBe(end);
  });

  it("only ever moves forward", () => {
    let last = -1;
    for (let t = 0; t <= reelSeconds(count) + 0.5; t += 0.01) {
      const at = reelOffset(t, count);
      expect(at).toBeGreaterThanOrEqual(last - 1e-9);
      last = at;
    }
  });

  it("holds every option of the last lap still long enough to read", () => {
    expect(readingDwellSeconds()).toBeGreaterThanOrEqual(0.26);
    // Sample the ticking lap: each whole cell index is held for at least 0.3 s.
    const held = new Map<number, number>();
    const step = 0.005;
    for (let t = 0; t <= reelSeconds(count); t += step) {
      const at = reelOffset(t, count);
      if (Number.isInteger(at) && at >= 2 * count) held.set(at, (held.get(at) ?? 0) + step);
    }
    for (let cell = 2 * count; cell < end; cell += 1) {
      expect(held.get(cell) ?? 0).toBeGreaterThanOrEqual(0.3);
    }
  });

  it("is exact at any moment, so a frozen page resumes where it stopped", () =>
    expect(reelOffset(1.234, count)).toBe(reelOffset(1.234, count)));

  it("gives the page time to rest after the reel stops", () => {
    expect(spinPageSeconds(count, false)).toBeGreaterThan(reelSeconds(count));
    expect(spinPageSeconds(count, true)).toBeGreaterThan(0);
  });
});

describe("the spin page never moves the card on", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../../components/ParticleSpinPage.tsx", import.meta.url)),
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
