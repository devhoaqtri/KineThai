import { describe, expect, it } from "vitest";
import { ERROR_MARKING_MOCK } from "../../lab/error-marking-mock";
import { buildCardStages, cardCoda, isFeedKind, stageDurationMs } from "../content-types";
import { ERROR_FOCUSES, joinSentence } from "../content-types/error-marking-schema";
import { errorLabCards } from "../../lab/lab-decks";
import {
  EDIT_TIMING,
  errorSceneTiming,
  explanationRuns,
  correctionAccent,
} from "../content-types/error-marking";
import { CEFR_LEVELS, normalizeDeck } from "../schema";

const mock = ERROR_MARKING_MOCK[0]!;
const compile = (overrides = {}) => normalizeDeck({ words: [{ ...mock, ...overrides }] });

describe("error-marking pilot", () => {
  it("accents one meaningful word or value per correction", () => {
    expect(correctionAccent({ wrong: "have", right: "has", stroke: "wave" })?.text).toBe("has");
    expect(
      correctionAccent({ wrong: "cause", right: "are associated with", stroke: "circle" }),
    ).toEqual({
      text: "associated",
      start: 4,
    });
    expect(correctionAccent({ wrong: "", right: " by 30%", stroke: "caret" })?.text).toBe("30%");
    expect(correctionAccent({ wrong: "was she", right: "she was", stroke: "swap" })?.text).toBe(
      "she",
    );
    expect(correctionAccent({ wrong: "to", right: "", stroke: "strike" })).toBeUndefined();
    const chairs = errorLabCards().find(({ id }) => id === "lab-error-two-chairs")!;
    expect(buildCardStages(chairs, "detective").at(-1)?.dataEmphasis).toEqual(["are", "chairs"]);
    const survey = errorLabCards().find(({ id }) => id === "lab-error-survey-claims")!;
    expect(buildCardStages(survey, "detective").at(-1)?.dataEmphasis).toEqual([
      "suggests",
      "associated",
    ]);
  });
  it("accents quoted phrases without showing delimiters or losing word joins", () => {
    expect(explanationRuns('Đổi “doesn’t” thành "does not", nghĩa là ‘không_thể’.')).toEqual([
      { text: "Đổi ", quoted: false },
      { text: "doesn’t", quoted: true },
      { text: " thành ", quoted: false },
      { text: "does not", quoted: true },
      { text: ", nghĩa là ", quoted: false },
      { text: "không\u00a0thể", quoted: true },
      { text: ".", quoted: false },
    ]);
    expect(
      explanationRuns("Keep don't and ‘don’t’ and 'doesn't'.").map(({ text, quoted }) => [
        text,
        quoted,
      ]),
    ).toEqual([
      ["Keep don't and ", false],
      ["don’t", true],
      [" and ", false],
      ["doesn't", true],
      [".", false],
    ]);
    expect(explanationRuns("Unpaired “quote stays readable.")).toEqual([
      { text: "Unpaired “quote stays readable.", quoted: false },
    ]);
  });

  it("reconstructs both sentences and keeps each edit on its own page", () => {
    const [card] = compile().words;
    if (card?.kind !== "error-marking") throw new Error("Expected an error-marking card");
    expect(joinSentence(card.segments, "wrong")).toBe(
      "He don't enjoys playing football in weekends.",
    );
    expect(joinSentence(card.segments, "right")).toBe(card.word);
    const [scan, ...rest] = buildCardStages(card, "detective");
    expect(scan?.errorScene).toMatchObject({ phase: "scan", segments: card.segments });
    expect(rest.slice(0, 3).map((page) => page.errorScene)).toMatchObject([
      { phase: "explain", index: 0, edit: { wrong: "don't", right: "doesn't", stroke: "double" } },
      { phase: "explain", index: 1, edit: { wrong: "enjoys", right: "enjoy", stroke: "wave" } },
      { phase: "explain", index: 2, edit: { wrong: "in", right: "on", stroke: "circle" } },
    ]);
    expect(rest.slice(0, 3).map(({ errorScene }) =>
      errorScene?.phase === "explain"
        ? errorScene.after.flatMap((part) => ("stroke" in part ? [part.stroke] : []))
        : null,
    )).toEqual([["wave", "circle"], ["circle"], []]);
    expect(rest.at(-1)).toMatchObject({ reveal: true, text: card.word });
    expect(cardCoda(card)).toBe("none");
    expect(isFeedKind(card.kind)).toBe(true);
  });

  it("holds the scan through the last stroke and allots time for the explanations", () => {
    const [scan, first] = buildCardStages(compile().words[0]!, "detective");
    const timing = errorSceneTiming(scan!.errorScene!);
    expect(timing.firstMark).toBeGreaterThan(8 * timing.wordStep);
    expect(timing.duration).toBeGreaterThan(timing.firstMark + 3 * timing.markStep);
    expect(stageDurationMs(first!, false)).toBeGreaterThan(4000);
    expect(stageDurationMs(first!, true)).toBe(stageDurationMs(first!, false));
  });

  it("rejects a contradictory corrected sentence or reused stroke", () => {
    expect(() => compile({ word: "He doesn't play football." })).toThrow("reconstruct");
    const segments = mock.segments.map((part) =>
      part.wrong === "in" ? { ...part, stroke: "wave" } : part,
    );
    expect(() => compile({ segments })).toThrow("different stroke");
  });

  it("edits the sentence in order, retaining earlier fixes on each explanation page", () => {
    const { words } = normalizeDeck({ words: ERROR_MARKING_MOCK });
    const card = words.find((item) => item.id === "lab-error-teacher-swim")!;
    const edits = buildCardStages(card, "detective").flatMap(({ errorScene }) =>
      errorScene?.phase === "explain" ? [errorScene] : [],
    );
    expect(
      edits.map(({ before, after, edit }) => {
        const pending = after.map((part) => ("text" in part ? part.text : part.wrong)).join("");
        return [before + edit.wrong + pending, before + edit.right + pending];
      }),
    ).toEqual([
      ["She is teacher and can to swim.", "She is a teacher and can to swim."],
      ["She is a teacher and can to swim.", "She is a teacher and can swim."],
    ]);
    expect(EDIT_TIMING.editAt).toBeGreaterThan(EDIT_TIMING.markAt + EDIT_TIMING.markFor);
    expect(EDIT_TIMING.reasonAt).toBeGreaterThan(EDIT_TIMING.editAt + EDIT_TIMING.editFor);
  });

  it.each([
    ["lab-error-teacher-swim", "She is teacher and can to swim.", ["caret", "strike"]],
    ["lab-error-monday-plan", "We discussed about the plan in Monday.", ["strike", "circle"]],
    ["lab-error-two-chairs", "There two chair by the door.", ["caret", "double"]],
    ["lab-error-why-she-was", "I wonder why was she late in Monday.", ["swap", "circle"]],
  ] as const)("plays the authored strokes and fixes for %s", (id, wrong, strokes) => {
    const { words } = normalizeDeck({ words: ERROR_MARKING_MOCK });
    const card = words.find((word) => word.id === id);
    if (card?.kind !== "error-marking") throw new Error("Expected an error-marking card");
    expect(joinSentence(card.segments, "wrong")).toBe(wrong);
    const stages = buildCardStages(card, "detective");
    const edits = stages.flatMap(({ errorScene }) =>
      errorScene?.phase === "explain" ? [errorScene.edit] : [],
    );
    expect(edits.map(({ stroke }) => stroke)).toEqual(strokes);
    for (const { stroke, wrong: before, right: after } of edits) {
      if (stroke === "caret") expect(before).toBe("");
      if (stroke === "strike") expect(after).toBe("");
    }
    expect(stages.at(-1)?.text).toBe(card.word);
    expect(stages.every(({ text }) => !text.includes("_"))).toBe(true);
  });

  it("allows swap arrows only for the same two words in reverse order", () => {
    const card = ERROR_MARKING_MOCK.find(({ id }) => id === "lab-error-why-she-was")!;
    const segments = card.segments.map((part) =>
      part.stroke === "swap" ? { ...part, right: "she is" } : part,
    );
    expect(() =>
      normalizeDeck({
        words: [
          {
            ...card,
            word: "I wonder why she is late on Monday.",
            segments,
          },
        ],
      }),
    ).toThrow("reverse exactly two distinct words");
    expect(EDIT_TIMING.reasonAt).toBeGreaterThan(EDIT_TIMING.editAt + EDIT_TIMING.swapFor);
  });

  it("requires a teaching focus and a CEFR level", () => {
    expect(() => compile({ focus: undefined })).toThrow("focus");
    expect(() => compile({ level: "HSK3" })).toThrow("level");
    expect(() => compile({ level: undefined })).toThrow("level");
  });

  it("filters the lab by skill and level independently", () => {
    expect(new Set(errorLabCards().map((card) => card.focus))).toEqual(new Set(ERROR_FOCUSES));
    expect(errorLabCards({ focus: "basic-grammar", level: "A1" }).map(({ id }) => id)).toEqual([
      "lab-error-two-chairs",
      "lab-error-two-cats",
    ]);
    expect(errorLabCards({ level: "B1" }).map(({ focus }) => focus)).toContain("look-alike");
    expect(errorLabCards({ focus: "ielts-precision", level: "A1" })).toEqual([]);
  });

  it.each([
    ["basic-grammar", ["A1", "A1", "A2", "A2", "A2"]],
    ["common-misconception", ["B1", "B1", "B1", "B2"]],
    ["look-alike", ["B1", "B1", "B2"]],
    ["natural-usage", ["B1", "B2", "B2", "C1", "C2"]],
    ["ielts-precision", ["B2", "B2", "C1", "C1", "C2"]],
  ] as const)("orders %s examples by difficulty", (focus, levels) => {
    expect(errorLabCards({ focus }).map((card) => card.level)).toEqual(levels);
  });

  it("plays every example in increasing CEFR order without a filter", () => {
    const ranks = errorLabCards().map((card) => CEFR_LEVELS.indexOf(card.level));
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
  });

  it.each(["natural-usage", "ielts-precision"] as const)("presents %s as a suggestion", (focus) => {
    const [card] = errorLabCards({ focus });
    const stages = buildCardStages(card!, "detective");
    expect(stages[0]!.text).toContain("Gợi ý:");
    expect(stages[1]!.label).toBe("Gợi ý 1/2");
    expect(stages.at(-1)?.label).toBe("Câu đã tinh chỉnh");
  });
});
