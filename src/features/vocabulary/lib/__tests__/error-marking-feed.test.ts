import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildErrorMarkingStages } from "../content-types/error-marking";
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
const secondBatch = compiled("-02");
const pack = mergeCatalogs(pilot, firstBatch, secondBatch);
const total = 147;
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
    expect(secondBatch.words).toHaveLength(65);
    expect(pack.words).toHaveLength(total);
    for (const [compiledPack, source] of [
      [pilot, "pilot"],
      [firstBatch, "01"],
      [secondBatch, "02"],
    ] as const) {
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

  it("covers all 125 primary patterns exactly once across the two tracked batches", () => {
    const patterns = batch("patterns") as Record<string, Record<string, string>>;
    const sources = ["01", "02"].map(
      (name) => batch(name).words as { id: string; focus: string; pattern: string }[],
    );
    expect(Object.keys(patterns)).toEqual([...ERROR_FOCUSES]);
    expect(Object.values(patterns).map((group) => Object.keys(group).length)).toEqual([
      35, 25, 20, 25, 20,
    ]);
    expect(Object.values(patterns).flatMap(Object.keys)).toHaveLength(125);
    expect(sources.flat().map(({ pattern }) => pattern).sort()).toEqual(
      Object.values(patterns).flatMap(Object.keys).sort(),
    );
    expect(sources.map((words) => ERROR_FOCUSES.map((focus) =>
      words.filter((word) => word.focus === focus).length,
    ))).toEqual([[18, 12, 9, 12, 9], [17, 13, 11, 13, 11]]);
    for (const word of sources.flat()) expect(patterns[word.focus]?.[word.pattern]).toBeTruthy();
  });

  it("keeps the second batch distinct and uses every proofreader mark", () => {
    const marks = secondBatch.words.flatMap((card) =>
      card.kind === "error-marking"
        ? card.segments.flatMap((part) => ("stroke" in part ? [part.stroke] : []))
        : [],
    );
    expect(new Set(marks)).toEqual(new Set(ERROR_STROKES));
    const originals = pack.words.flatMap((word) =>
      word.kind === "error-marking" ? [joinSentence(word.segments, "wrong").toLowerCase()] : [],
    );
    expect(new Set(originals).size).toBe(total);
  });

  it("presents conversational and IELTS refinements as suggestions", () => {
    const refinements = secondBatch.words.filter((card) =>
      card.kind === "error-marking" &&
      (card.focus === "natural-usage" || card.focus === "ielts-precision"),
    );
    expect(refinements).toHaveLength(24);
    for (const card of refinements) {
      if (card.kind !== "error-marking") throw new Error("Expected a proofreader card");
      const stages = buildErrorMarkingStages(card);
      expect(stages[0]?.text).toContain("Gợi ý:");
      const explanations = stages.filter((stage) => stage.id.startsWith("error-explain-"));
      expect(explanations.length).toBeGreaterThanOrEqual(2);
      for (const stage of explanations) expect(stage.label).toMatch(/^Gợi ý /);
      expect(stages.at(-1)?.label).toBe("Câu đã tinh chỉnh");
    }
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
    expect(filtered.matching).toBe(13);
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
