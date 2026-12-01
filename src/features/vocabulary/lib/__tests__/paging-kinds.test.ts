import { describe, expect, it } from "vitest";
import { mixPattern, mixSlot, readCatalogPage } from "../paging";
import { PHRASAL_TUNING } from "../content-types/phrasal-tuning";

const MIX_EVERY = PHRASAL_TUNING.mixEvery;
const twoKinds = mixPattern([{ kind: "phrasal", every: MIX_EVERY }], "word");
import type { FeedRequest } from "../../types";
import type { VocabularyWord } from "../schema";
import { makeCatalog, makeWord } from "./helpers";

const request = (overrides: Partial<FeedRequest> = {}): FeedRequest => ({
  seed: "seed-01",
  position: 0,
  topic: "",
  level: "",
  difficulty: "",
  limit: 12,
  ...overrides,
});

const phrasal = (base: string, particle: string, level = "B1"): VocabularyWord =>
  makeWord({
    kind: "phrasal",
    id: `pv-${base}-${particle}`,
    word: `${base} ${particle}`,
    base,
    particle,
    distractors: ["on", "by", "up"],
    level,
  } as Partial<VocabularyWord>);

const words = ["alpha", "bravo", "delta", "echo", "golf", "hotel", "india"].map((word) =>
  makeWord({ word, level: "B1" }),
);
const cards = [phrasal("pass", "out"), phrasal("give", "up"), phrasal("look", "after", "B2")];
const catalog = makeCatalog([...words, ...cards]);
const kinds = (input: Partial<FeedRequest>) =>
  readCatalogPage(catalog, request(input)).entries.map((entry) => entry.word.kind ?? "word");

describe("kind filter", () => {
  it("a stream with no kind plays words only", () => {
    expect(new Set(kinds({}))).toEqual(new Set(["word"]));
    expect(readCatalogPage(catalog, request()).matching).toBe(words.length);
  });

  it("an explicit word stream is the same stream, card for card", () =>
    expect(readCatalogPage(catalog, request({ kind: "word" })).entries).toEqual(
      readCatalogPage(catalog, request()).entries,
    ));

  it("a phrasal stream plays phrasal cards only", () => {
    expect(new Set(kinds({ kind: "phrasal" }))).toEqual(new Set(["phrasal"]));
    expect(readCatalogPage(catalog, request({ kind: "phrasal" })).matching).toBe(cards.length);
  });

  it("sizes the difficulty picker by the stream's kind", () => {
    expect(readCatalogPage(catalog, request()).levelCounts).toEqual({ B1: words.length });
    expect(readCatalogPage(catalog, request({ kind: "phrasal" })).levelCounts).toEqual({
      B1: 2,
      B2: 1,
    });
    expect(readCatalogPage(catalog, request({ kind: "mix" })).levelCounts).toEqual({
      B1: words.length,
    });
  });

  it("filters a phrasal stream by level like any other", () =>
    expect(
      readCatalogPage(catalog, request({ kind: "phrasal", level: "B2" })).entries.map(
        (entry) => entry.word.id,
      )[0],
    ).toBe("pv-look-after"));
});

describe("mix", () => {
  it("puts a phrasal card in every MIX_EVERY-th slot", () => {
    const page = kinds({ kind: "mix", limit: 24 });
    page.forEach((kind, position) =>
      expect(kind).toBe((position + 1) % MIX_EVERY === 0 ? "phrasal" : "word"),
    );
  });

  it("counts each kind's slots in closed form", () => {
    expect(mixSlot(0, twoKinds)).toEqual({ kind: "word", position: 0 });
    expect(mixSlot(MIX_EVERY - 1, twoKinds)).toEqual({ kind: "phrasal", position: 0 });
    expect(mixSlot(MIX_EVERY, twoKinds)).toEqual({ kind: "word", position: MIX_EVERY - 1 });
    expect(mixSlot(2 * MIX_EVERY - 1, twoKinds)).toEqual({ kind: "phrasal", position: 1 });
    // Every word position is taken exactly once.
    const seen = new Set<number>();
    for (let position = 0; position < 600; position += 1) {
      const slot = mixSlot(position, twoKinds);
      if (slot.kind === "word") seen.add(slot.position);
    }
    expect(seen.size).toBe(600 - Math.floor(600 / MIX_EVERY));
    expect(Math.max(...seen)).toBe(seen.size - 1);
  });

  it("cuts the same cards whichever page boundary a position falls on", () => {
    const long = readCatalogPage(catalog, request({ kind: "mix", limit: 24 })).entries;
    const second = readCatalogPage(catalog, request({ kind: "mix", position: 12 })).entries;
    expect(second.map((entry) => entry.word.id)).toEqual(
      long.slice(12).map((entry) => entry.word.id),
    );
  });

  it("is the other kind alone when one kind has nothing under the filters", () =>
    expect(new Set(kinds({ kind: "mix", level: "B2" }))).toEqual(new Set(["phrasal"])));

  it("matches both kinds", () =>
    expect(readCatalogPage(catalog, request({ kind: "mix" })).matching).toBe(
      words.length + cards.length,
    ));
});

describe("mix of three kinds", () => {
  const collocation = (anchor: string, partner: string): VocabularyWord =>
    makeWord({
      kind: "collocation",
      id: `co-${partner}-${anchor}`,
      word: `${partner} ${anchor}`,
      anchor,
      partner,
      frame: `{partner} ${anchor}`,
      pattern: "adj-noun",
      distractors: ["big", "strong", "thick"],
      level: "B1",
    } as Partial<VocabularyWord>);
  // Its own revision: pools are cached per revision, and the fixture above shares one.
  const three = makeCatalog(
    [...words, ...cards, collocation("rain", "heavy"), collocation("coffee", "strong")],
    { revision: "b".repeat(24) },
  );

  it("spreads two kinds of the same share apart in each cycle", () => {
    const pattern = mixPattern(
      [
        { kind: "phrasal", every: 6 },
        { kind: "collocation", every: 6 },
      ],
      "word",
    );
    expect(pattern).toEqual(["word", "word", "collocation", "word", "word", "phrasal"]);
  });

  it("plays every kind that has cards, each in its own slots", () => {
    const page = readCatalogPage(three, request({ kind: "mix", limit: 12 })).entries.map(
      (entry) => entry.word.kind ?? "word",
    );
    expect(page).toEqual([
      "word",
      "word",
      "collocation",
      "word",
      "word",
      "phrasal",
      "word",
      "word",
      "collocation",
      "word",
      "word",
      "phrasal",
    ]);
    expect(readCatalogPage(three, request({ kind: "mix" })).matching).toBe(
      words.length + cards.length + 2,
    );
  });

  it("a collocation stream plays collocations only", () =>
    expect(
      new Set(
        readCatalogPage(three, request({ kind: "collocation" })).entries.map(
          (entry) => entry.word.kind,
        ),
      ),
    ).toEqual(new Set(["collocation"])));

  it("leaves a kind with no cards out of the mix, as before collocations existed", () =>
    expect(kinds({ kind: "mix", limit: 12 })).toEqual([
      "word",
      "word",
      "word",
      "word",
      "word",
      "phrasal",
      "word",
      "word",
      "word",
      "word",
      "word",
      "phrasal",
    ]));
});
