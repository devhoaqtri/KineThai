/** The collocation kind: deck validation, its pages, and its tuning kept apart from phrasal's. */
import { describe, expect, it } from "vitest";
import { buildCardStages, cardCoda, CONTENT_KINDS, FEED_KINDS } from "../content-types";
import { normalizeDeck, type CollocationCard } from "../schema";
import { collocationTeaserFallback, splitFrame } from "../content-types/collocation-schema";
import {
  baseTuning,
  getTuning,
  mergeTuning,
  mixWeights,
  setTuningOverride,
} from "../content-types/tuning";
import { PHRASAL_TUNING } from "../content-types/phrasal-tuning";
import { COLLOCATION_TUNING } from "../content-types/collocation-tuning";

const deckCard = (overrides: Record<string, unknown> = {}) => ({
  kind: "collocation",
  id: "co-make-a-decision",
  word: "make a decision",
  anchor: "decision",
  partner: "make",
  frame: "{partner} a decision",
  pattern: "verb-noun",
  distractors: ["do", "take", "have", "get"],
  meaningVi: "đưa ra quyết_định",
  leadVi: "Động từ nào đi với decision | để nói /quyết_định/?",
  defVi: "Chọn một hướng | sau khi đã /cân_nhắc/ | kỹ_càng.",
  anticipateVi: "Hai lời mời | đến cùng lúc, | lòng thì /phân_vân/?",
  usage: [
    { en: "I need to _____ by Friday.", fill: "make a decision", vi: "Mình cần quyết_định." },
  ],
  level: "B1",
  ...overrides,
});
const compile = (...cards: Record<string, unknown>[]) => normalizeDeck({ words: cards }).words;
const card = (overrides: Record<string, unknown> = {}) =>
  compile(deckCard(overrides))[0] as CollocationCard;
const refuses = (overrides: Record<string, unknown>, message: RegExp) =>
  expect(() => compile(deckCard(overrides))).toThrow(message);

describe("collocation kind", () => {
  it("is a content kind the feed can ask for", () => {
    expect(CONTENT_KINDS).toContain("collocation");
    expect(FEED_KINDS).toContain("collocation");
  });

  it("compiles with its own fields and keeps its kind", () =>
    expect(card()).toMatchObject({
      kind: "collocation",
      anchor: "decision",
      partner: "make",
      frame: "{partner} a decision",
      pattern: "verb-noun",
    }));

  it("refuses a frame without exactly one slot", () => {
    refuses({ frame: "make a decision" }, /exactly once \(found 0\)/);
    refuses({ frame: "{partner} {partner} decision" }, /exactly once \(found 2\)/);
  });
  it("refuses a frame that does not name the anchor", () =>
    refuses({ frame: "{partner} a choice", word: "make a choice" }, /Names the anchor/));
  it("refuses an answer that is not the frame filled", () =>
    refuses({ word: "make the decision" }, /is not the frame filled/));
  it("refuses a partner or distractor of more than one word", () => {
    refuses({ distractors: ["do", "take", "make up"] }, /One word/);
  });
  it("refuses the partner among the distractors, and repeats", () => {
    refuses({ distractors: ["do", "make", "take"] }, /cannot be a distractor/);
    refuses({ distractors: ["do", "take", "do"] }, /Duplicate distractor/);
  });
  it("refuses a marked or missing anchor in the teaser", () => {
    refuses({ leadVi: "Động từ nào đi với /decision/ nhỉ?" }, /never marked/);
    refuses({ leadVi: "Động từ nào để nói /quyết_định/?" }, /exactly once/);
  });
  it("refuses the answer, or the pair, inside a clue", () => {
    refuses({ defVi: "Giống make a decision vậy." }, /defVi: Contains the English answer/);
    refuses(
      { anticipateVi: "Có phải make decision?" },
      /anticipateVi: Contains the English answer/,
    );
  });
  it("leaves the partner alone in Vietnamese (do = because)", () =>
    expect(card({ defVi: "Chọn một hướng | do đã /cân_nhắc/ | kỹ_càng." }).defVi).toContain("do"));
  it("refuses an unknown pattern", () => refuses({ pattern: "noun-noun" }, /pattern/));
});

describe("collocation pages", () => {
  const stages = buildCardStages(card(), "detective");

  it("plays teaser, definition, spin, anticipation, then the answer", () =>
    expect(stages.map((stage) => stage.id)).toEqual([
      "teaser-0",
      "definition-0",
      "spin-0",
      "anticipation-0",
      "reveal",
    ]));

  it("lights the anchor on the teaser with the collocation tuning's variant", () =>
    expect(stages[0]!.secondaryEmphasis).toEqual({
      phrase: "decision",
      variant: COLLOCATION_TUNING.teaserVariant,
    }));

  it("puts the slot where the frame puts it", () => {
    expect(stages[2]!.spin).toMatchObject({ kind: "collocation", before: "", after: "a decision" });
    const after = buildCardStages(
      card({
        id: "co-work-hard",
        word: "work hard",
        anchor: "work",
        partner: "hard",
        frame: "work {partner}",
        pattern: "verb-adv",
        distractors: ["hardly", "strongly", "heavily"],
        leadVi: "Trạng từ nào đi với work | để nói /chăm_chỉ/?",
      }),
      "detective",
    );
    expect(after[2]!.spin).toMatchObject({ before: "work", after: "" });
  });

  it("spins the partner among every distractor and never shows the answer early", () => {
    expect([...stages[2]!.spin!.options].sort()).toEqual(["do", "get", "have", "make", "take"]);
    for (const stage of stages.slice(0, -1)) expect(stage.text).not.toMatch(/make a decision/i);
  });

  it("reveals the phrase with its partner lit", () =>
    expect(stages.at(-1)).toMatchObject({ text: "make a decision", dataEmphasis: ["make"] }));

  it("ends on its answer, with no spelling page, while phrasal verbs spell", () => {
    expect(cardCoda(card())).toBe("none");
    expect(cardCoda({ kind: "phrasal" })).toBe("spelling");
    expect(cardCoda({})).toBe("spelling");
  });

  it("falls back to a teaser that names the word class asked for", () => {
    expect(
      collocationTeaserFallback({ anchor: "rain", pattern: "adj-noun", meaningVi: "mưa_to" }),
    ).toBe("Tính từ nào đi với rain | để nói /mưa_to/?");
    expect(splitFrame("{partner} a decision")).toEqual({ before: "", after: "a decision" });
  });
});

describe("tuning, one file per kind", () => {
  it("keeps each kind's own values", () => {
    expect(baseTuning("phrasal")).toBe(PHRASAL_TUNING);
    expect(baseTuning("collocation")).toBe(COLLOCATION_TUNING);
    expect(COLLOCATION_TUNING.coda).toBe("none");
  });

  it("lays an override over one kind and never the other", () => {
    setTuningOverride("collocation", { reel: { holdS: 0.9 }, labels: { spin: "Thử" } });
    try {
      expect(getTuning("collocation").reel.holdS).toBe(0.9);
      expect(getTuning("collocation").labels.spin).toBe("Thử");
      expect(getTuning("collocation").reel.laps).toBe(COLLOCATION_TUNING.reel.laps);
      expect(getTuning("phrasal")).toEqual(PHRASAL_TUNING);
    } finally {
      setTuningOverride("collocation", null);
    }
    expect(getTuning("collocation")).toEqual(COLLOCATION_TUNING);
  });

  it("merges section by section", () =>
    expect(mergeTuning(PHRASAL_TUNING, { look: { maxFontPx: 50 } }).look).toEqual({
      ...PHRASAL_TUNING.look,
      maxFontPx: 50,
    }));

  it("gives the mix each kind's own share", () =>
    expect(mixWeights()).toEqual([
      { kind: "phrasal", every: PHRASAL_TUNING.mixEvery },
      { kind: "collocation", every: COLLOCATION_TUNING.mixEvery },
    ]));
});
