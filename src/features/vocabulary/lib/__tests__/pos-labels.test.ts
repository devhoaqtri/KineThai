import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { posLabelEn, posLabelVi } from "../i18n";

const PACKS = join(__dirname, "../../data/packs");

describe("part-of-speech labels", () => {
  it("name every word class a generator writes, in Vietnamese and in English", () => {
    for (const [code, vi, en] of [
      ["number", "số từ", "number"],
      ["num", "số từ", "number"],
      ["pronoun", "đại từ", "pronoun"],
      ["determiner", "từ hạn định", "determiner"],
      ["det", "từ hạn định", "determiner"],
      ["article", "mạo từ", "article"],
      ["interjection", "thán từ", "interjection"],
      ["auxiliary", "trợ động từ", "auxiliary verb"],
      ["modal", "động từ khiếm khuyết", "modal verb"],
      ["Determiner", "từ hạn định", "determiner"],
    ] as const) {
      expect(posLabelVi(code)).toBe(vi);
      expect(posLabelEn(code)).toBe(en);
    }
  });

  it("leave no part of speech in the shipped English deck as a raw code", () => {
    const codes = new Set<string>();
    for (const file of readdirSync(PACKS).filter((f) => /^en-.*\.json$/.test(f))) {
      for (const word of JSON.parse(readFileSync(join(PACKS, file), "utf8")).words as { pos?: string }[]) {
        if (word.pos) codes.add(word.pos);
      }
    }
    const unlabelled = [...codes].filter((code) => posLabelVi(code) === code);
    expect(unlabelled).toEqual([]);
  });
});
