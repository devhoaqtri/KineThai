/**
 * Global heart / bookmark totals kept as plain files, no database.
 *
 * Every accepted tap batch becomes its own small delta file with a unique, time-ordered
 * name, so two servers writing at once can never overwrite each other's taps. A reader
 * sums one compacted totals file plus the deltas written after it; now and then a reader
 * folds the settled deltas into a new totals file and, much later, deletes them.
 *
 * Layout under a blob store, per deck:
 *   <deck>/totals.json                  { v: 1, through: "<delta name>", counts: { id: [h, b] } }
 *   <deck>/deltas/<13-digit ms>-<rand>.json   { id: [dh, db] }
 *
 * Why it stays right without locks:
 * - totals.json always equals the sum of every delta named at or before its `through`.
 * - A reader LISTS the deltas first and reads totals.json second. Anything pruned in
 *   between is at or before the newer totals' `through`, so it is counted exactly once.
 * - Only deltas older than COMPACT_AFTER_MS are folded in, so a delta still being
 *   uploaded (named when its upload began) cannot be skipped by a `through` past it.
 * - Two compactors racing may write in either order; an older `through` simply leaves
 *   more deltas to add on top, and deltas are deleted only PRUNE_AFTER_MS after they
 *   were written, long after any compactor could still hold a base older than them.
 *
 * Exports: BlobStore, EngagementCounts, CountDelta, ENGAGEMENT_DELTA_PREFIX,
 *   deltaName, writeDelta, readEngagementTotals, COMPACT_AFTER_MS, PRUNE_AFTER_MS
 * Depends on: none (pure over a BlobStore; the stores live in engagement-blobs.server)
 */

/** Minimal file store: Supabase Storage on the hosted site, a folder in development. */
export interface BlobStore {
  /** The file's text, or null when it does not exist. */
  read(path: string): Promise<string | null>;
  /** Create or replace the file. */
  write(path: string, body: string): Promise<void>;
  /** Base names (not full paths) of the files directly under `dir`, in any order. */
  list(dir: string): Promise<string[]>;
  /** Delete the given full paths; missing ones are not an error. */
  remove(paths: string[]): Promise<void>;
}

export type EngagementCounts = { hearts: number; bookmarks: number };

/** Per-word change carried by one delta file: [hearts, bookmarks]. */
export type CountDelta = Record<string, [number, number]>;

type TotalsFile = { v: 1; through: string; counts: Record<string, [number, number]> };

export const ENGAGEMENT_DELTA_PREFIX = "deltas";
/** A delta this old has certainly finished uploading and may be folded into totals. */
export const COMPACT_AFTER_MS = 60_000;
/** A folded delta is deleted only this long after it was written. */
export const PRUNE_AFTER_MS = 60 * 60_000;
/** Stop listing past this many pending deltas in one read; compaction drains the rest. */
const MAX_PENDING_DELTAS = 2000;
/** Deltas downloaded at once. */
const DOWNLOAD_CONCURRENCY = 16;
const COUNT_CAP = 1_000_000_000;

const DELTA_NAME = /^(\d{13})-[0-9a-z]{4,16}\.json$/;

function totalsPath(deck: string): string {
  return `${deck}/totals.json`;
}

function deltaDir(deck: string): string {
  return `${deck}/${ENGAGEMENT_DELTA_PREFIX}`;
}

function randomSuffix(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(36).padStart(2, "0"))
    .join("")
    .slice(0, 10);
}

/**
 * A delta file name that sorts by the time its upload began.
 * @param now Epoch ms. @returns `<13-digit ms>-<random>.json`.
 */
export function deltaName(now: number): string {
  return `${String(Math.max(0, Math.floor(now))).padStart(13, "0")}-${randomSuffix()}.json`;
}

function deltaTime(name: string): number | null {
  const match = DELTA_NAME.exec(name);
  return match ? Number(match[1]) : null;
}

function toInt(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(-COUNT_CAP, Math.min(COUNT_CAP, Math.trunc(value)))
    : 0;
}

/** Parse a `{ id: [h, b] }` map, dropping anything malformed. */
function parsePairs(value: unknown): Record<string, [number, number]> {
  const out: Record<string, [number, number]> = {};
  if (!value || typeof value !== "object") return out;
  for (const [id, pair] of Object.entries(value as Record<string, unknown>)) {
    if (!Array.isArray(pair)) continue;
    const hearts = toInt(pair[0]);
    const bookmarks = toInt(pair[1]);
    if (hearts !== 0 || bookmarks !== 0) out[id] = [hearts, bookmarks];
  }
  return out;
}

function parseTotals(raw: string | null): TotalsFile {
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Partial<TotalsFile>;
      if (parsed && parsed.v === 1 && typeof parsed.through === "string") {
        return { v: 1, through: parsed.through, counts: parsePairs(parsed.counts) };
      }
    } catch {
      // A torn or foreign file reads as empty; the deltas still carry every tap until
      // they are pruned, and a fresh compaction rewrites the file.
    }
  }
  return { v: 1, through: "", counts: {} };
}

function addInto(target: Record<string, [number, number]>, delta: CountDelta): void {
  for (const [id, [hearts, bookmarks]] of Object.entries(delta)) {
    const current = target[id] ?? [0, 0];
    target[id] = [current[0] + hearts, current[1] + bookmarks];
  }
}

async function mapLimited<T, R>(
  items: T[],
  limit: number,
  run: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await run(items[index]);
    }
  });
  await Promise.all(workers);
  return results;
}

/**
 * Write one batch of changes as its own delta file. Never overwrites another write.
 * @param store Blob store. @param deck Deck locale. @param delta Non-empty change map.
 * @param now Epoch ms, used for the name. @returns The delta's base name.
 */
export async function writeDelta(
  store: BlobStore,
  deck: string,
  delta: CountDelta,
  now: number = Date.now(),
): Promise<string> {
  const name = deltaName(now);
  await store.write(`${deltaDir(deck)}/${name}`, JSON.stringify(delta));
  return name;
}

/**
 * Current totals for a deck: totals.json plus every delta written after it, clamped at
 * zero. Folds settled deltas into a new totals.json and prunes long-folded ones while
 * it is there; a failure in that upkeep never fails the read.
 * @param store Blob store. @param deck Deck locale. @param now Epoch ms.
 * @returns Map of word id → counts (only words with a non-zero total).
 */
export async function readEngagementTotals(
  store: BlobStore,
  deck: string,
  now: number = Date.now(),
): Promise<Record<string, EngagementCounts>> {
  // List BEFORE reading totals: see the module comment for why the order matters.
  const listed = (await store.list(deltaDir(deck)))
    .filter((name) => deltaTime(name) !== null)
    .sort();
  const totals = parseTotals(await store.read(totalsPath(deck)));

  const pending = listed.filter((name) => name > totals.through).slice(0, MAX_PENDING_DELTAS);
  // null = could not be read this time: not counted, and folding stops before it so
  // `through` never passes a delta whose taps are not in the new totals.
  const deltas = await mapLimited(pending, DOWNLOAD_CONCURRENCY, async (name) => {
    let raw: string | null;
    try {
      raw = await store.read(`${deltaDir(deck)}/${name}`);
    } catch {
      return null;
    }
    try {
      return raw ? parsePairs(JSON.parse(raw)) : {};
    } catch {
      return {}; // A malformed delta carries no taps; folding past it loses nothing.
    }
  });

  const summed: Record<string, [number, number]> = { ...totals.counts };
  const folded: Record<string, [number, number]> = { ...totals.counts };
  let through = totals.through;
  const settledBefore = now - COMPACT_AFTER_MS;
  // Fold only an unbroken run of settled deltas from the start, so `through` never
  // skips past one that is still unsettled.
  let folding = true;
  pending.forEach((name, index) => {
    const delta = deltas[index];
    if (delta) addInto(summed, delta);
    if (folding && delta && (deltaTime(name) ?? Infinity) < settledBefore) {
      addInto(folded, delta);
      through = name;
    } else {
      folding = false;
    }
  });

  if (through !== totals.through) {
    try {
      const counts: Record<string, [number, number]> = {};
      for (const [id, pair] of Object.entries(folded)) {
        if (pair[0] !== 0 || pair[1] !== 0) counts[id] = pair;
      }
      const next: TotalsFile = { v: 1, through, counts };
      await store.write(totalsPath(deck), JSON.stringify(next));
      const pruneBefore = now - PRUNE_AFTER_MS;
      const stale = listed.filter(
        (name) => name <= through && (deltaTime(name) ?? Infinity) < pruneBefore,
      );
      if (stale.length > 0) await store.remove(stale.map((name) => `${deltaDir(deck)}/${name}`));
    } catch {
      // Upkeep only; the next read tries again.
    }
  }

  const out: Record<string, EngagementCounts> = {};
  for (const [id, [hearts, bookmarks]] of Object.entries(summed)) {
    const clamped = { hearts: Math.max(0, hearts), bookmarks: Math.max(0, bookmarks) };
    if (clamped.hearts > 0 || clamped.bookmarks > 0) out[id] = clamped;
  }
  return out;
}
