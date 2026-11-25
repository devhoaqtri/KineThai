import { describe, expect, it } from "vitest";
import {
  COMPACT_AFTER_MS,
  PRUNE_AFTER_MS,
  readEngagementTotals,
  writeDelta,
  type BlobStore,
} from "../engagement-ledger";

/** An in-memory store whose operations can be interleaved and made to fail. */
function memoryStore() {
  const files = new Map<string, string>();
  const failing = new Set<string>();
  const store: BlobStore = {
    async read(path) {
      if (failing.has(path)) throw new Error("unreachable");
      return files.get(path) ?? null;
    },
    async write(path, body) {
      files.set(path, body);
    },
    async list(dir) {
      const prefix = `${dir}/`;
      return [...files.keys()]
        .filter((path) => path.startsWith(prefix) && !path.slice(prefix.length).includes("/"))
        .map((path) => path.slice(prefix.length));
    },
    async remove(paths) {
      for (const path of paths) files.delete(path);
    },
  };
  return { store, files, failing };
}

const T0 = 1_800_000_000_000;

describe("engagement ledger", () => {
  it("sums deltas written by different servers at the same moment", async () => {
    const { store } = memoryStore();
    await Promise.all([
      writeDelta(store, "en", { a: [1, 0] }, T0),
      writeDelta(store, "en", { a: [1, 1] }, T0),
      writeDelta(store, "en", { b: [0, 1] }, T0),
    ]);
    expect(await readEngagementTotals(store, "en", T0 + 1000)).toEqual({
      a: { hearts: 2, bookmarks: 1 },
      b: { hearts: 0, bookmarks: 1 },
    });
  });

  it("keeps decks apart", async () => {
    const { store } = memoryStore();
    await writeDelta(store, "de", { budget: [1, 0] }, T0);
    await writeDelta(store, "fr", { budget: [0, 1] }, T0);
    expect(await readEngagementTotals(store, "de", T0)).toEqual({
      budget: { hearts: 1, bookmarks: 0 },
    });
    expect(await readEngagementTotals(store, "en", T0)).toEqual({});
  });

  it("folds only settled deltas into totals and keeps the same answer", async () => {
    const { store, files } = memoryStore();
    await writeDelta(store, "en", { a: [1, 0] }, T0);
    await writeDelta(store, "en", { a: [1, 0] }, T0 + COMPACT_AFTER_MS);
    const now = T0 + COMPACT_AFTER_MS + 10;
    expect(await readEngagementTotals(store, "en", now)).toEqual({
      a: { hearts: 2, bookmarks: 0 },
    });
    const totals = JSON.parse(files.get("en/totals.json")!);
    // Only the first delta was old enough.
    expect(totals.counts).toEqual({ a: [1, 0] });
    expect(totals.through.startsWith(String(T0))).toBe(true);
    // Reading again over the new totals gives the same sum.
    expect(await readEngagementTotals(store, "en", now)).toEqual({
      a: { hearts: 2, bookmarks: 0 },
    });
  });

  it("prunes folded deltas only long after they were written", async () => {
    const { store, files } = memoryStore();
    await writeDelta(store, "en", { a: [1, 0] }, T0);
    await readEngagementTotals(store, "en", T0 + COMPACT_AFTER_MS * 2);
    expect([...files.keys()].filter((k) => k.includes("deltas"))).toHaveLength(1);
    await writeDelta(store, "en", { a: [1, 0] }, T0 + PRUNE_AFTER_MS);
    const later = T0 + PRUNE_AFTER_MS + COMPACT_AFTER_MS * 2;
    expect(await readEngagementTotals(store, "en", later)).toEqual({
      a: { hearts: 2, bookmarks: 0 },
    });
    expect([...files.keys()].filter((k) => k.includes("deltas"))).toHaveLength(1);
    expect(await readEngagementTotals(store, "en", later)).toEqual({
      a: { hearts: 2, bookmarks: 0 },
    });
  });

  it("never folds past a delta it could not read", async () => {
    const { store, files, failing } = memoryStore();
    const first = await writeDelta(store, "en", { a: [1, 0] }, T0);
    await writeDelta(store, "en", { a: [1, 0] }, T0 + 1);
    failing.add(`en/deltas/${first}`);
    const now = T0 + COMPACT_AFTER_MS * 2;
    expect(await readEngagementTotals(store, "en", now)).toEqual({
      a: { hearts: 1, bookmarks: 0 },
    });
    expect(files.has("en/totals.json")).toBe(false);
    failing.clear();
    expect(await readEngagementTotals(store, "en", now)).toEqual({
      a: { hearts: 2, bookmarks: 0 },
    });
  });

  it("fails the read when totals cannot be read, instead of folding from nothing", async () => {
    const { store, files, failing } = memoryStore();
    await writeDelta(store, "en", { a: [5, 0] }, T0);
    await readEngagementTotals(store, "en", T0 + COMPACT_AFTER_MS * 2);
    const before = files.get("en/totals.json");
    failing.add("en/totals.json");
    await expect(readEngagementTotals(store, "en", T0 + PRUNE_AFTER_MS * 2)).rejects.toThrow();
    expect(files.get("en/totals.json")).toBe(before);
  });

  it("stays right when a slower compactor writes an older totals file last", async () => {
    const { store, files } = memoryStore();
    await writeDelta(store, "en", { a: [1, 0] }, T0);
    await readEngagementTotals(store, "en", T0 + COMPACT_AFTER_MS + 1);
    const older = files.get("en/totals.json")!;
    await writeDelta(store, "en", { a: [1, 0] }, T0 + 5);
    await readEngagementTotals(store, "en", T0 + COMPACT_AFTER_MS + 10);
    // The slow one lands last, with a `through` before the second delta.
    files.set("en/totals.json", older);
    expect(await readEngagementTotals(store, "en", T0 + COMPACT_AFTER_MS + 20)).toEqual({
      a: { hearts: 2, bookmarks: 0 },
    });
  });

  it("clamps totals at zero", async () => {
    const { store } = memoryStore();
    await writeDelta(store, "en", { a: [-1, 0], b: [2, -3] }, T0);
    expect(await readEngagementTotals(store, "en", T0)).toEqual({
      b: { hearts: 2, bookmarks: 0 },
    });
  });
});
