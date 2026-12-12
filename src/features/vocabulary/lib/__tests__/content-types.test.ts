/**
 * The content-type registry and the phrasal-verb kind: deck validation, the page sequence,
 * and the pieces a new kind must bring (AGENTS.md, docs/content-types.md).
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  CONTENT_KINDS,
  CONTENT_TYPES,
  FEED_KINDS,
  buildCardStages,
  cardClueTexts,
  countsForLevelProgress,
  kindOf,
  stageDurationMs,
} from "../content-types";
import { mergeCatalogs, normalizeDeck, type PhrasalCard, type VocabularyWord } from "../schema";
import { PARTICLES, spinOptions } from "../particles";
import { gateHighlight } from "../highlight-gate";
import { makeCatalog, makeWord } from "./helpers";

/** A valid phrasal card as a deck writes it. */
const deckCard = (overrides: Record<string, unknown> = {}) => ({
  kind: "phrasal",
  id: "pv-pass-out",
  word: "pass out",
  base: "pass",
  particle: "out",
  distractors: ["on", "by", "over", "away", "up"],
  meaningVi: "ngất_xỉu",
  leadVi: "Cụm nào đi với pass | mang nghĩa /ngất_xỉu/?",
  defVi: "Bất_tỉnh | trong chốc_lát | vì mệt, nóng hay /sợ_hãi/.",
  anticipateVi: "Đứng giữa trưa | nắng 38 độ | mà quên /uống_nước/?",
  usage: [{ en: "He _____ in the heat.", vi: "Anh ấy ngất_xỉu vì nóng.", fill: "passed out" }],
  level: "B1",
  ...overrides,
});
const compile = (...cards: Record<string, unknown>[]) => normalizeDeck({ words: cards }).words;
const phrasal = (overrides: Record<string, unknown> = {}) =>
  compile(deckCard(overrides))[0] as PhrasalCard;

describe("the registry", () => {
  it("has an entry for every kind, but keeps the error-marking pilot out of the feed", () => {
    expect(Object.keys(CONTENT_TYPES).sort()).toEqual([...CONTENT_KINDS].sort());
    expect(FEED_KINDS).toEqual(["word", "phrasal", "collocation", "mix"]);
    for (const kind of CONTENT_KINDS) expect(CONTENT_TYPES[kind].kind).toBe(kind);
  });

  it("draws every page renderer a kind emits", () => {
    // A render id with no branch in VocabularyStage would fall back to plain text.
    const stage = readFileSync(
      fileURLToPath(new URL("../../components/VocabularyStage.tsx", import.meta.url)),
      "utf8",
    );
    for (const kind of CONTENT_KINDS) {
      for (const render of CONTENT_TYPES[kind].renders) {
        expect(stage).toContain(`stage.render === "${render}"`);
      }
    }
  });

  it("reads a card with no kind as a word", () => {
    expect(kindOf(makeWord())).toBe("word");
    expect(countsForLevelProgress(makeWord())).toBe(true);
    expect(countsForLevelProgress(phrasal())).toBe(false);
  });

  it("builds a word's pages exactly as before", () => {
    const word = makeWord({
      word: "agree",
      leadVi: "Hai bên /bắt_tay/.",
      anticipateVi: "Gật đầu?",
    });
    expect(buildCardStages(word, "detective").map((stage) => stage.id)).toEqual([
      "lead-0",
      "definition-0",
      "letters-0",
      "anticipation-0",
      "reveal",
    ]);
  });
});

describe("normalizeDeck — phrasal cards", () => {
  it("compiles a phrasal card with its own fields and keeps its kind", () => {
    const card = phrasal();
    expect(card).toMatchObject({
      kind: "phrasal",
      word: "pass out",
      base: "pass",
      particle: "out",
      distractors: ["on", "by", "over", "away", "up"],
    });
  });

  it("drops `kind` from a word, so word decks compile as they always have", () => {
    const [word] = compile({ kind: "word", id: "agree", word: "agree", defVi: "đồng ý" });
    expect(word).not.toHaveProperty("kind");
  });

  it("folds the phrasal grammar keys into word.grammar", () => {
    expect(phrasal({ separable: null, transitive: "không" }).grammar).toEqual({
      transitive: "không",
    });
  });

  const refuses = (overrides: Record<string, unknown>, message: RegExp) =>
    expect(() => compile(deckCard(overrides))).toThrow(message);

  it("refuses an answer that is not base + particle", () =>
    refuses({ word: "pass away" }, /not base \+ particle/));
  it("refuses an unknown particle", () =>
    refuses({ particle: "ot", word: "pass ot" }, /Unknown particle "ot"/));
  it("refuses an unknown distractor", () =>
    refuses({ distractors: ["on", "by", "zz"] }, /distractors\.2: Unknown particle/));
  it("refuses the right particle among the distractors", () =>
    refuses({ distractors: ["on", "out", "by"] }, /cannot be a distractor/));
  it("refuses a repeated distractor", () =>
    refuses({ distractors: ["on", "by", "on"] }, /Duplicate distractor/));
  it("refuses fewer than three distractors", () =>
    refuses({ distractors: ["on", "by"] }, /distractors/));
  it("refuses a teaser that marks the base verb", () =>
    refuses({ leadVi: "Cụm nào đi với /pass/ mang nghĩa ngất?" }, /never marked/));
  it("refuses a teaser without the base verb", () =>
    refuses({ leadVi: "Cụm nào mang nghĩa /ngất_xỉu/?" }, /exactly once/));
  it("refuses the answer inside a clue", () => {
    refuses({ defVi: "Giống pass out vậy." }, /defVi: Contains the English answer/);
    refuses({ anticipateVi: "Có phải pass out?" }, /anticipateVi: Contains the English answer/);
  });
  it("leaves Vietnamese that happens to spell a particle alone (in = print)", () =>
    expect(phrasal({ defVi: "Ngất đi, | như máy in | tắt /đột_ngột/." }).defVi).toContain("in"));

  it("dedupes headwords within a kind only", () => {
    // `look after` may be a vocabulary entry and a phrasal card at once.
    const cards = compile(
      { id: "look-after", word: "look after", defVi: "chăm sóc" },
      deckCard({
        id: "pv-look-after",
        word: "look after",
        base: "look",
        particle: "after",
        leadVi: "Cụm nào đi với look?",
      }),
    );
    expect(cards).toHaveLength(2);
    expect(() => compile(deckCard(), deckCard({ id: "pv-pass-out-2" }))).toThrow(
      /Duplicate word pass out/,
    );
    const merged = mergeCatalogs(makeCatalog([cards[0]!]), makeCatalog([cards[1]!]));
    expect(merged.words).toHaveLength(2);
  });
});

describe("phrasal pages", () => {
  const stages = buildCardStages(phrasal(), "detective");

  it("plays teaser, definition, spin, anticipation, then the answer", () =>
    expect(stages.map((stage) => stage.id)).toEqual([
      "teaser-0",
      "definition-0",
      "spin-0",
      "anticipation-0",
      "reveal",
    ]));

  it("has no letters page and no usage page", () =>
    expect(stages.some((stage) => /^(letters|usage)/.test(stage.id))).toBe(false));

  it("lights the base verb on the teaser, whatever the gate does", () => {
    const teaser = stages[0]!;
    expect(teaser.text).toContain("pass");
    expect(teaser.secondaryEmphasis).toEqual({ phrase: "pass", variant: "underline" });
    // The teaser's own mark is gated like any clue page.
    expect(teaser.dataEmphasis).toEqual(gateHighlight(teaser.text, ["ngất xỉu"], ["ngất xỉu"]));
  });

  it("spins the right particle among every distractor, in a stable order", () => {
    const spin = stages[2]!;
    expect(spin.render).toBe("slot-spin");
    expect(spin.spin).toMatchObject({ kind: "phrasal", before: "pass", after: "" });
    expect([...(spin.spin?.options ?? [])].sort()).toEqual(
      ["out", "on", "by", "over", "away", "up"].sort(),
    );
    expect(buildCardStages(phrasal(), "speed")[2]!.spin?.options).toEqual(spin.spin?.options);
    expect(spin.spin?.options[0]).not.toBe("out");
  });

  it("never shows the answer before the reveal", () => {
    for (const stage of stages.slice(0, -1)) expect(stage.text).not.toMatch(/pass out/i);
  });

  it("reveals the phrase with its particle lit", () => {
    const reveal = stages.at(-1)!;
    expect(reveal).toMatchObject({ text: "pass out", reveal: true, dataEmphasis: ["out"] });
  });

  it("falls back to a teaser built from the meaning", () => {
    const teaser = buildCardStages(phrasal({ leadVi: "" }), "detective")[0]!;
    expect(teaser.text).toBe("Cụm nào đi với pass mang nghĩa ngất xỉu?");
  });

  it("times the spin by its own animation, and text pages by their words", () => {
    expect(stageDurationMs(stages[2]!, false)).toBeGreaterThan(4000);
    expect(stageDurationMs(stages[2]!, true)).toBeGreaterThan(2000);
    expect(stageDurationMs(stages[0]!, false)).toBeUndefined();
  });

  it("gives the deck checks the teaser as a clue field", () =>
    expect(cardClueTexts(phrasal()).map((entry) => entry.field)).toEqual([
      "leadVi",
      "defVi",
      "anticipateVi",
    ]));
});

describe("spinOptions", () => {
  it("never opens on the right particle, for any id", () => {
    for (let index = 0; index < 200; index += 1) {
      const options = spinOptions({
        id: `pv-${index}`,
        answer: "out",
        distractors: ["on", "by", "up"],
      });
      expect(options[0]).not.toBe("out");
      expect(options).toHaveLength(4);
    }
  });
  it("draws only real particles", () => expect(new Set(PARTICLES).size).toBe(PARTICLES.length));
});

/** Keep the fixture's type honest: a phrasal card is a VocabularyWord. */
const _typed: VocabularyWord = phrasal();
void _typed;
