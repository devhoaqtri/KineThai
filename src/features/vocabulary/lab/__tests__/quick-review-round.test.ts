import { describe, expect, it } from "vitest";
import { makeQuickReviewRound, QUICK_REVIEW_SIZE } from "../quick-review-round";

const samples = Array.from({ length: 12 }, (_, at) => ({
  id: `sample-${at}`,
  word: `word ${at}`,
  meaning: `meaning ${at}`,
}));

describe("quick review rounds", () => {
  it("picks seven different words in a shuffled order", () => {
    const first = makeQuickReviewRound({}, {}, samples, () => 0);
    const second = makeQuickReviewRound({}, {}, samples, () => 0.9);
    expect(first).toHaveLength(QUICK_REVIEW_SIZE);
    expect(first.map(({ id }) => id)).not.toEqual(second.map(({ id }) => id));
    expect(new Set(first.map(({ id }) => id)).size).toBe(QUICK_REVIEW_SIZE);
    expect(first.every(({ fromHistory }) => !fromHistory)).toBe(true);
  });

  it("uses viewing history first and leaves duplicate or stale words out", () => {
    const round = makeQuickReviewRound(
      { past: [123], noGloss: [123] },
      {
        past: { word: "WORD\u00a00", meaning: "saved meaning" },
        stale: { word: "stale copy", meaning: "old meaning" },
        noGloss: { word: "no gloss", meaning: "" },
      },
      samples,
      () => 0,
    );
    expect(round).toHaveLength(QUICK_REVIEW_SIZE);
    expect(round.filter(({ fromHistory }) => fromHistory).map(({ id }) => id)).toEqual(["past"]);
    expect(round.some(({ id }) => id === "sample-0" || id === "stale" || id === "noGloss")).toBe(false);
  });

  it("does not fill history with samples when seven viewed words are available", () => {
    const history = Object.fromEntries(samples.map(({ id }) => [id, [123]]));
    const copies = Object.fromEntries(samples.map(({ id, word, meaning }) => [id, { word, meaning }]));
    const round = makeQuickReviewRound(history, copies, samples, () => 0.3);
    expect(round).toHaveLength(QUICK_REVIEW_SIZE);
    expect(round.every(({ fromHistory }) => fromHistory)).toBe(true);
  });

  it("excludes other card types even from older viewing history", () => {
    const entries = ["error-sentence", "lab-error-example", "pv-carry-on", "co-take-a-break", "custom", "apple"];
    const history = Object.fromEntries(entries.map((id) => [id, [123]]));
    const copies = Object.fromEntries(entries.map((id) => [id, { word: id, meaning: "gloss" }]));
    const round = makeQuickReviewRound(
      history,
      { ...copies, custom: { word: "A whole sentence.", meaning: "gloss", kind: "error-marking" } },
      samples,
    );
    expect(round.filter(({ fromHistory }) => fromHistory).map(({ id }) => id)).toEqual(["apple"]);
  });
});
