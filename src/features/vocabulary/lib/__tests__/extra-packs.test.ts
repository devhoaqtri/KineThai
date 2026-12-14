import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { packLevelCounts, parseCustomPack } from "../custom-pack";

// The packs in public/extra-packs are generator batches kept out of the main deck: a reader
// imports one from the library page. Each must go through the real importer, carry one level,
// and hold only words the main deck does not, so trying one never repeats the feed.
const DIR = resolve(process.cwd(), "public/extra-packs");
const PACKS = resolve(process.cwd(), "src/features/vocabulary/data/packs");
const EXPECTED = [
  { file: "tu-moi-a1.json", level: "A1", words: 108 },
  { file: "tu-moi-a2.json", level: "A2", words: 125 },
  { file: "tu-moi-b1-1.json", level: "B1", words: 121 },
  { file: "tu-moi-b1-2.json", level: "B1", words: 121 },
  { file: "tu-moi-b1-3.json", level: "B1", words: 119 },
  { file: "tu-moi-b1-4.json", level: "B1", words: 127 },
  { file: "tu-moi-b1-5.json", level: "B1", words: 127 },
  { file: "tu-moi-b2-1.json", level: "B2", words: 106 },
  { file: "tu-moi-b2-2.json", level: "B2", words: 106 },
  { file: "tu-moi-b2-3.json", level: "B2", words: 106 },
  { file: "tu-moi-b2-4.json", level: "B2", words: 106 },
  { file: "tu-moi-b2-5.json", level: "B2", words: 107 },
  { file: "tu-moi-b2-6.json", level: "B2", words: 107 },
  { file: "tu-moi-b2-7.json", level: "B2", words: 107 },
  { file: "tu-moi-b2-8.json", level: "B2", words: 107 },
  { file: "tu-moi-b2-9.json", level: "B2", words: 107 },
  { file: "tu-moi-b2-10.json", level: "B2", words: 107 },
  { file: "tu-moi-c1-1.json", level: "C1", words: 94 },
  { file: "tu-moi-c1-2.json", level: "C1", words: 94 },
  { file: "tu-moi-c1-3.json", level: "C1", words: 93 },
  { file: "tu-moi-c2-1.json", level: "C2", words: 81 },
  { file: "tu-moi-c2-2.json", level: "C2", words: 81 },
];

const mainDeck = new Set<string>();
for (const file of readdirSync(PACKS).filter((f) => /^en-.*\.json$/.test(f))) {
  for (const word of JSON.parse(readFileSync(resolve(PACKS, file), "utf8")).words as { word: string }[]) {
    mainDeck.add(word.word.toLowerCase());
  }
}

describe("extra packs", () => {
  const seen = new Map<string, string>();
  for (const { file, level, words } of EXPECTED) {
    it(`${file}: ${words} ${level} words, none in the main deck or another extra pack`, () => {
      const pack = parseCustomPack(readFileSync(resolve(DIR, file), "utf8"), file);
      expect(pack.catalog.count).toBe(words);
      expect(packLevelCounts(pack)).toEqual([{ level, count: words }]);
      expect(pack.catalog.words.filter((w) => mainDeck.has(w.word.toLowerCase())).map((w) => w.word)).toEqual([]);
      for (const w of pack.catalog.words) {
        expect(seen.get(w.word.toLowerCase()), `${w.word} is in two extra packs`).toBeUndefined();
        seen.set(w.word.toLowerCase(), file);
      }
    });
  }

  it("ships only the packs the library page lists", () => {
    expect(readdirSync(DIR).sort()).toEqual(EXPECTED.map((p) => p.file).sort());
  });
});
