import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ERROR_FOCUSES, ERROR_STROKES, joinSentence } from "../content-types/error-marking-schema";
import { widenFilters } from "../feed-fallback";
import { readCatalogPage } from "../paging";
import type { FeedRequest } from "../../types";
import { CEFR_LEVELS, mergeCatalogs, normalizeDeck, type Catalog } from "../schema";
import { isShareCode } from "../share-code";

const read = (url: URL) => JSON.parse(readFileSync(url, "utf8"));
const batch = (name: string) =>
  read(new URL(`../../../../../docs/Batches/en/error-marking-${name}.json`, import.meta.url));
const compiled = (suffix: string): Catalog =>
  read(new URL(`../../data/packs/en-error-marking${suffix}.json`, import.meta.url));
const pilot = compiled("");
const firstBatch = compiled("-01");
const pack = mergeCatalogs(pilot, firstBatch);
const total = 82;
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
    limit: 12,
    position,
    ...filters,
  });

describe("dedicated error-marking feed", () => {
  it("publishes the validated practice deck with English share codes", () => {
    expect(pilot.words).toHaveLength(22);
    expect(firstBatch.words).toHaveLength(60);
    expect(pack.words).toHaveLength(total);
    for (const [compiledPack, source] of [[pilot, "pilot"], [firstBatch, "01"]] as const) {
      expect(compiledPack.words.map(({ shareCode: _code, ...word }) => word)).toEqual(
        normalizeDeck(batch(source)).words,
      );
    }
    for (const word of pack.words) {
      expect(word.kind).toBe("error-marking");
      expect(word.id).toMatch(/^error-/);
      if (!word.shareCode) throw new Error(`Missing share code: ${word.id}`);
      expect(isShareCode(word.shareCode)).toBe(true);
      expect(ledger.en[word.shareCode]).toBe(word.id);
    }
  });

  it("maps 125 distinct patterns and covers 60 of them across all categories and marks", () => {
    const patterns = batch("patterns") as Record<string, Record<string, string>>;
    const first = batch("01") as { words: { id: string; focus: string; pattern: string }[] };
    expect(Object.keys(patterns)).toEqual([...ERROR_FOCUSES]);
    expect(Object.values(patterns).map((group) => Object.keys(group).length)).toEqual([
      35, 25, 20, 25, 20,
    ]);
    expect(new Set(Object.values(patterns).flatMap(Object.keys)).size).toBe(125);
    expect(new Set(first.words.map(({ pattern }) => pattern)).size).toBe(60);
    expect(ERROR_FOCUSES.map((focus) => first.words.filter((word) => word.focus === focus).length))
      .toEqual([18, 12, 9, 12, 9]);
    for (const word of first.words) expect(patterns[word.focus]?.[word.pattern]).toBeTruthy();

    const cards = firstBatch.words.filter((word) => word.kind === "error-marking");
    const marks = cards.flatMap(({ segments }) =>
      segments.flatMap((part) => ("stroke" in part ? [part.stroke] : [])),
    );
    expect(new Set(marks)).toEqual(new Set(ERROR_STROKES));
    const originals = pack.words.flatMap((word) =>
      word.kind === "error-marking" ? [joinSentence(word.segments, "wrong").toLowerCase()] : [],
    );
    expect(new Set(originals).size).toBe(total);
  });

  it("pages from A1 to C2 without repeats before cycling to the first batch", () => {
    let next = page(0);
    expect(next.matching).toBe(total);
    const all = [...next.entries];
    for (let loaded = all.length; loaded <= total; loaded += 12) {
      next = page(next.nextPosition!);
      all.push(...next.entries);
    }
    expect(new Set(all.slice(0, total).map(({ word }) => word.id)).size).toBe(total);
    expect(all[total]?.word.id).toBe(all[0]?.word.id);
    expect(all[total]?.cycle).toBe(1);
    const ranks = all
      .slice(0, total)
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
    expect(filtered.matching).toBe(7);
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
