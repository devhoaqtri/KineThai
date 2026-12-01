/** The lab's mock phrasal cards keep every rule a shipped phrasal deck keeps. */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { normalizeDeck } from "../lib/schema";
import { buildCardStages } from "../lib/content-types";
import { classifyField, FIELDS } from "../../../../scripts/lib/highlight-scan";
import { PHRASAL_MOCK } from "./phrasal-mock";

const deck = normalizeDeck({ words: PHRASAL_MOCK });

describe("phrasal mock", () => {
  it("is twenty cards that pass normalizeDeck", () => expect(deck.words).toHaveLength(20));

  it("repeats no card of the shipped pilot pack", () => {
    const pilot = JSON.parse(
      readFileSync(
        fileURLToPath(new URL("../data/packs/en-phrasal.json", import.meta.url)),
        "utf8",
      ),
    ) as { words: { word: string }[] };
    const shipped = new Set(pilot.words.map((card) => card.word));
    expect(deck.words.filter((card) => shipped.has(card.word))).toEqual([]);
  });

  it("lights a mark on every teaser, definition and anticipation page", () => {
    const dark = deck.words.flatMap((card) =>
      buildCardStages(card, "detective")
        .filter((stage) => /^(teaser|definition|anticipation)-/.test(stage.id))
        .filter((stage) => !stage.dataEmphasis?.length)
        .map((stage) => `${card.id} ${stage.id}: ${stage.text}`),
    );
    expect(dark).toEqual([]);
  });

  it("carries no missing or weak mark", () => {
    const weak = PHRASAL_MOCK.flatMap((card) =>
      FIELDS.filter((field) => classifyField(card[field]) !== "ok").map(
        (field) => `${card.id}.${field}: ${card[field]} (${classifyField(card[field])})`,
      ),
    );
    expect(weak).toEqual([]);
  });
});
