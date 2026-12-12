/** Every lab mock deck keeps every rule a shipped deck of its kind keeps. */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { normalizeDeck } from "../lib/schema";
import { buildCardStages } from "../lib/content-types";
import { classifyField, FIELDS } from "../../../../scripts/lib/highlight-scan";
import { PHRASAL_MOCK } from "./phrasal-mock";
import { COLLOCATION_MOCK } from "./collocation-mock";
import { LAB_KINDS, labCards } from "./lab-decks";

const MOCKS = { phrasal: PHRASAL_MOCK, collocation: COLLOCATION_MOCK };

describe.each(Object.entries(MOCKS))("%s mock", (kind, mock) => {
  const deck = normalizeDeck({ words: mock });

  it("is twenty cards of its kind that pass normalizeDeck", () => {
    expect(deck.words).toHaveLength(20);
    expect(deck.words.every((card) => card.kind === kind)).toBe(true);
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
    const weak = (mock as Record<string, unknown>[]).flatMap((card) =>
      FIELDS.filter((field) => classifyField(String(card[field])) !== "ok").map(
        (field) => `${String(card.id)}.${field}: ${String(card[field])}`,
      ),
    );
    expect(weak).toEqual([]);
  });

  it("spins every card", () => {
    for (const card of deck.words) {
      const spin = buildCardStages(card, "detective").find((stage) => stage.spin);
      expect(spin?.spin?.kind).toBe(kind);
      expect(spin!.spin!.options.length).toBeGreaterThanOrEqual(4);
    }
  });
});

describe("lab decks", () => {
  it("has a deck for every lab kind", () => {
    for (const kind of LAB_KINDS)
      expect(labCards(kind).length).toBe(kind === "error-marking" ? 22 : 20);
  });

  it.each([
    ["phrasal", "en-phrasal.json"],
    ["collocation", "en-collocation.json"],
  ] as const)("repeats no %s card from its shipped pilot", (kind, file) => {
    const pilot = JSON.parse(
      readFileSync(fileURLToPath(new URL(`../data/packs/${file}`, import.meta.url)), "utf8"),
    ) as { words: { word: string }[] };
    const shipped = new Set(pilot.words.map((card) => card.word));
    expect(labCards(kind).filter((card) => shipped.has(card.word))).toEqual([]);
  });
});
