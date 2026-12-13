import { describe, expect, it } from "vitest";
import { interleaveFeedCompanions } from "../feed-companions";

const word = (position: number, occurrenceId = `word-${position}`) => ({ position, occurrenceId });
const companions = [{ id: "one" }, { id: "two" }, { id: "three" }];

describe("feed companions", () => {
  it("mixes a bounded pool into the word order without counting companions as words", () => {
    const words = Array.from({ length: 11 }, (_, position) => word(position));
    const rows = interleaveFeedCompanions(words, companions);
    expect(rows.filter((row) => "position" in row)).toEqual(words);
    const inserts = rows.filter((row) => "companion" in row);
    expect(inserts.map((row) => row.wordIndex)).toEqual([0, 3, 6]);
    expect(inserts.map((row) => row.companion.id)).toEqual(["one", "two", "three"]);
  });

  it("keeps an insert's identity when the preceding window is evicted", () => {
    const anchor = word(6);
    const prev = interleaveFeedCompanions([word(3), word(4), anchor], companions).at(-1);
    const next = interleaveFeedCompanions([anchor, word(7)], companions)[1];
    expect(next?.occurrenceId).toBe(prev?.occurrenceId);
    expect(next).toMatchObject({ after: anchor, wordIndex: 0 });
  });

  it("does not duplicate a companion when a recovered word page restarts a position", () => {
    const rows = interleaveFeedCompanions([word(-1), word(0), word(0, "restarted")], companions);
    expect(rows.filter((row) => "companion" in row)).toHaveLength(1);
  });
});
