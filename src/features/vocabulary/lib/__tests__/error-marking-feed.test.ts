import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { widenFilters } from "../feed-fallback";
import { readCatalogPage } from "../paging";
import type { FeedRequest } from "../../types";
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
const page = (position: number, filters: Partial<FeedRequest> = {}) =>
  readCatalogPage(pack, {
    seed: "error-marking-test",
    kind: "error-marking",
    topic: "",
    level: "",
    difficulty: "",
    limit: 22,
    position,
    ...filters,
  });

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
    const first = page(0, { limit: 12 });
    const second = page(first.nextPosition!, { limit: 12 });
    const all = [...first.entries, ...second.entries];
    expect(first.matching).toBe(22);
    expect(new Set(all.slice(0, 22).map(({ word }) => word.id)).size).toBe(22);
    expect(all[22]?.word.id).toBe(all[0]?.word.id);
    expect(all[22]?.cycle).toBe(1);
    const ranks = all
      .slice(0, 22)
      .map(({ word }) => CEFR_LEVELS.findIndex((level) => level === word.level));
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
  });

  it("intersects level and category without falling back to unrelated lessons", () => {
    const filters = {
      kind: "error-marking",
      topic: "ielts-precision",
      level: "C1",
      difficulty: "",
    } as const;
    const filtered = page(0, filters);
    expect(filtered.matching).toBe(2);
    expect(
      filtered.entries.every(
        ({ word }) =>
          word.kind === "error-marking" && word.focus === "ielts-precision" && word.level === "C1",
      ),
    ).toBe(true);
    expect(filtered.levels).toEqual(["B2", "C1", "C2"]);
    expect(page(0, { ...filters, level: "A1" }).matching).toBe(0);
    expect(widenFilters(filters)).toEqual([]);
    expect(page(0, { kind: "mix" }).matching).toBe(0);
  });
});
