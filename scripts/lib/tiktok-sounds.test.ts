import { describe, expect, it } from "vitest";
import {
  isUnfitSound,
  isUsedSound,
  leastRecentlyUsed,
  MAX_PICKS,
  ROWS_PER_QUERY,
  type SoundUse,
  soundCandidates,
  UPBEAT_QUERIES,
} from "./tiktok-sounds";

const use = (title: string, artist: string, query: string, drafted = true): SoundUse => ({
  title,
  artist,
  query,
  row: 0,
  day: 5,
  code: "ABC",
  at: "2026-11-16T00:00:00.000Z",
  clip: "clip.mp4",
  drafted,
});

describe("soundCandidates", () => {
  it("starts on the first search's top row and walks its rows before the next search", () => {
    const list = soundCandidates({ used: [] });
    expect(list[0]).toEqual({ query: UPBEAT_QUERIES[0], row: 0 });
    expect(list.slice(0, ROWS_PER_QUERY).every((c) => c.query === UPBEAT_QUERIES[0])).toBe(true);
    expect(list[ROWS_PER_QUERY]).toEqual({ query: UPBEAT_QUERIES[1], row: 0 });
    expect(list).toHaveLength(MAX_PICKS);
  });

  it("rotates the first search per draft and starts a search below rows it already gave", () => {
    const used = UPBEAT_QUERIES.map((q) => use(`t-${q}`, "a", q));
    expect(soundCandidates({ used: used.slice(0, 1) })[0]!.query).toBe(UPBEAT_QUERIES[1]);
    expect(soundCandidates({ used })[0]).toEqual({ query: UPBEAT_QUERIES[0], row: 1 });
  });

  it("ignores --no-draft runs", () => {
    expect(soundCandidates({ used: [use("x", "a", "upbeat", false)] })[0]).toEqual({ query: UPBEAT_QUERIES[0], row: 0 });
  });

  it("walks only a forced search", () => {
    const list = soundCandidates({ used: [use("a", "b", "lofi")] }, "lofi");
    expect(list.every((c) => c.query === "lofi")).toBe(true);
    expect(list[0]!.row).toBe(1);
    expect(list).toHaveLength(ROWS_PER_QUERY);
  });
});

describe("isUsedSound", () => {
  it("matches title and artist case-blind across every draft, however old", () => {
    const used = [use("Upbeat Funk", "FASSounds", "upbeat"), ...Array.from({ length: 50 }, (_, i) => use(`n${i}`, "x", "upbeat"))];
    expect(isUsedSound({ used }, "upbeat funk ", "fassounds")).toBe(true);
  });

  it("matches on the title alone when the artist was not read", () => {
    const ledger = { used: [use("Upbeat Funk", "FASSounds", "upbeat")] };
    expect(isUsedSound(ledger, "Upbeat Funk", "")).toBe(true);
    expect(isUsedSound(ledger, "Funk it up", "")).toBe(false);
  });

  it("keeps the same title by another artist and ignores --no-draft runs", () => {
    const ledger = { used: [use("Upbeat Funk", "FASSounds", "upbeat"), use("Other", "A", "upbeat", false)] };
    expect(isUsedSound(ledger, "Upbeat Funk", "Someone Else")).toBe(false);
    expect(isUsedSound(ledger, "Other", "A")).toBe(false);
  });
});

describe("isUnfitSound", () => {
  it("refuses someone's original sound or a track TikTok cannot name", () => {
    expect(isUnfitSound("Unknown - original sound", "Unknown")).toBe(true);
    expect(isUnfitSound("original sound - someone", "someone")).toBe(true);
    expect(isUnfitSound("âm thanh gốc - ai đó", "ai đó")).toBe(true);
    expect(isUnfitSound("Energetic Sport Rock", "PocketBeats")).toBe(false);
    expect(isUnfitSound("Bring More Food", "AlexGuz")).toBe(false);
  });
});

describe("leastRecentlyUsed", () => {
  const at = (u: SoundUse, iso: string): SoundUse => ({ ...u, at: iso });
  it("repeats the track heard longest ago, never the latest one", () => {
    const ledger = {
      used: [
        at(use("Old", "a", "upbeat"), "2026-11-01T00:00:00.000Z"),
        at(use("Latest", "a", "upbeat"), "2026-11-28T00:00:00.000Z"),
        at(use("Middle", "a", "upbeat"), "2026-11-10T00:00:00.000Z"),
        at(use("Old", "a", "upbeat"), "2026-11-05T00:00:00.000Z"),
      ],
    };
    const tried = [
      { title: "Latest", artist: "a" },
      { title: "Old", artist: "a" },
      { title: "Middle", artist: "a" },
    ];
    expect(leastRecentlyUsed(ledger, tried)?.title).toBe("Old");
    expect(leastRecentlyUsed(ledger, [])).toBeNull();
  });

  it("counts a song that went on a live post (drafted true), not a --no-draft run", () => {
    const ledger = { used: [at(use("Live", "a", "upbeat"), "2026-11-28T00:00:00.000Z")] };
    expect(isUsedSound(ledger, "Live", "a")).toBe(true);
    expect(isUsedSound({ used: [use("Live", "a", "upbeat", false)] }, "Live", "a")).toBe(false);
  });
});

describe("soundCandidates order", () => {
  it("tries the searches with the fewest kept songs first", () => {
    const worn = UPBEAT_QUERIES.slice(0, 3).flatMap((q) => [use(`a-${q}`, "x", q), use(`b-${q}`, "x", q)]);
    const first = soundCandidates({ used: worn })[0]!;
    expect(UPBEAT_QUERIES.slice(0, 3)).not.toContain(first.query);
    expect(first.row).toBe(0);
  });
});
