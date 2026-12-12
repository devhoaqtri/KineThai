import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { errorFeedRequest, readErrorMarkingFeed } from "../error-marking-feed";
import { CEFR_LEVELS, normalizeDeck, type Catalog } from "../schema";
import { isShareCode } from "../share-code";

const read = (url: URL) => JSON.parse(readFileSync(url, "utf8"));
const pack = read(new URL("../../data/packs/en-error-marking.json", import.meta.url)) as Catalog;
const source = read(
  new URL("../../../../../docs/Batches/en/error-marking-pilot.json", import.meta.url),
);
const ledger = read(new URL("../../data/share-codes.json", import.meta.url)) as {
  en: Record<string, string>;
};
const page = (
  offset: number,
  filters: Partial<Omit<ReturnType<typeof errorFeedRequest.parse>, "offset">> = {},
) => readErrorMarkingFeed(pack, errorFeedRequest.parse({ offset, ...filters }));

describe("dedicated error-marking feed", () => {
  it("publishes the validated practice deck with English share codes", () => {
    const normalized = normalizeDeck(source);
    expect(pack.words).toHaveLength(22);
    expect(pack.words.map(({ id }) => id)).toEqual(normalized.words.map(({ id }) => id));
    for (const word of pack.words) {
      expect(word.kind).toBe("error-marking");
      expect(word.id).toMatch(/^error-/);
      if (!word.shareCode) throw new Error(`Missing share code: ${word.id}`);
      expect(isShareCode(word.shareCode)).toBe(true);
      expect(ledger.en[word.shareCode]).toBe(word.id);
    }
  });

  it("pages from A1 to C2 without repeats before cycling to the first batch", () => {
    const first = page(0);
    const second = page(first.nextOffset);
    const third = page(second.nextOffset);
    const fourth = page(third.nextOffset);
    const all = [...first.entries, ...second.entries, ...third.entries, ...fourth.entries];
    expect(first.entries).toHaveLength(6);
    expect(first.total).toBe(22);
    expect(new Set(all.map(({ id }) => id)).size).toBe(22);
    expect(fourth.nextOffset).toBe(0);
    const ranks = all.map(({ level }) => CEFR_LEVELS.indexOf(level));
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
  });

  it("intersects level and category without falling back to unrelated lessons", () => {
    const filtered = page(0, { focus: "ielts-precision", level: "C1" });
    expect(filtered.entries).toHaveLength(2);
    expect(
      filtered.entries.every((word) => word.focus === "ielts-precision" && word.level === "C1"),
    ).toBe(true);
    expect(filtered.levelsByFocus["ielts-precision"]).toEqual(["B2", "C1", "C2"]);
    expect(page(0, { focus: "ielts-precision", level: "A1" }).total).toBe(0);
    expect(page(999, { focus: "ielts-precision" }).offset).toBe(0);
  });
});
