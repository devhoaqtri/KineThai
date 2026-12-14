import { describe, expect, it } from "vitest";
import { cardRegion, judgeCover, SIGNATURE_SIZE } from "./cover-match";

const flat = (value: number) => Buffer.alloc(SIGNATURE_SIZE * SIGNATURE_SIZE, value);
// A clip of three pages: a blank wash (0–3 s), the hint page (3–6 s), another page (6–9 s).
const frames = Array.from({ length: 18 }, (_, i) => ({ sec: i * 0.5, sig: flat(i < 6 ? 200 : i < 12 ? 90 : 30) }));

describe("judgeCover", () => {
  it("passes a card showing any frame of the hint page", () => {
    expect(judgeCover(flat(91), frames, 4).ok).toBe(true);
    expect(judgeCover(flat(90), frames, 5.5).ok).toBe(true);
  });

  it("fails the blank wash and other pages, naming where the card really is", () => {
    const wash = judgeCover(flat(199), frames, 4.5);
    expect(wash.ok).toBe(false);
    expect(wash.bestSec).toBeLessThan(3);
    expect(judgeCover(flat(31), frames, 4.5).ok).toBe(false);
  });
});

describe("cardRegion", () => {
  it("leaves out the Preview label and the Edit cover button", () => {
    expect(cardRegion([715, 266, 1038, 657], [731, 571, 1022, 641])).toEqual([715, 326, 1038, 567]);
  });
});
