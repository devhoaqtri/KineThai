/** Pure deterministic paging over any compiled catalog; shared by the server endpoint and browser-imported packs. A stream plays one content kind, or the mix that interleaves them on a fixed schedule. Exports: MAX_POSITION, readCatalogPage, mixSlot. Depends on: schema, content-types/kinds, difficulty, hanzi, random, syllables. */
import type { Catalog, VocabularyLevel } from "./schema";
import { MIX_EVERY, kindOf, type ContentKind, type FeedKind } from "./content-types/kinds";
import { LEVEL_SAMPLE_PRIORITY, difficultyLevels } from "./difficulty";
import { getHanCharCount, isHanAnswer } from "./hanzi";
import { randomGenerator } from "./random";
import { countSyllables } from "./syllables";
import type { FeedPage, FeedRequest } from "../types";

/** @returns The list starting from its middle, wrapping round. @pure true */
function fromMiddle<T>(list: readonly T[]): T[] {
  const middle = Math.floor(list.length / 2);
  return [...list.slice(middle), ...list.slice(0, middle)];
}

export const MAX_POSITION = 1_000_000_000_000;
const pools = new Map<string, Uint32Array>();
const orders = new Map<string, Uint32Array>();

function remember(cache: Map<string, Uint32Array>, key: string, value: Uint32Array, cap: number) {
  cache.delete(key);
  cache.set(key, value);
  while (cache.size > cap) cache.delete(cache.keys().next().value!);
  return value;
}

/**
 * Resolve the level filters into one admitted set.
 * @param level Exact CEFR level, or "" for any
 * @param difficulty Difficulty track id, or "" for any
 * @returns The admitted levels, or null when no level filter applies
 * @pure true
 */
function allowedLevels(catalog: Catalog, level: string, difficulty: string): Set<string> | null {
  // The catalog's own levels decide which tracks can be served at all — the same rule the
  // picker greys rows by, so a track shown at 0 streams nothing even if asked for by URL.
  const band = difficultyLevels(difficulty, catalog.levels);
  if (!level) return band ? new Set<string>(band) : null;
  if (!band) return new Set<string>([level]);
  // Both given: intersect, so an exact level outside the chosen track's band
  // admits nothing rather than silently ignoring one of the two filters.
  return band.includes(level as VocabularyLevel) ? new Set<string>([level]) : new Set<string>();
}

function matchingPool(
  catalog: Catalog,
  topic: string,
  level: string,
  difficulty: string,
  kind: ContentKind,
): Uint32Array {
  // Revision in the key: each locale deck has its own word indices.
  const key = `${catalog.revision}:${topic}:${level}:${difficulty}:${kind}`;
  const existing = pools.get(key);
  if (existing) return remember(pools, key, existing, 64);
  const allowed = allowedLevels(catalog, level, difficulty);
  const matches: number[] = [];
  catalog.words.forEach((word, index) => {
    // One kind per pool: a word stream never meets a phrasal card, and the reverse.
    if (kindOf(word) !== kind) return;
    // A word carries several usage domains; the legacy single `topic` is the fallback
    // for a deck compiled before the axis became multi-valued.
    if (topic && !(word.topics?.includes(topic) ?? word.topic === topic)) return;
    // A word with no CEFR level cannot belong to any band, so a filtered stream
    // excludes it while an unfiltered one still offers it.
    if (allowed && !(word.level && allowed.has(word.level))) return;
    matches.push(index);
  });
  return remember(pools, key, Uint32Array.from(matches), 64);
}

/** Sample words kept per level: enough for every track that shares a top level. */
const LEVEL_SAMPLES = 4;

/** @param word Deck word. @returns Whether it begins with an a, ignoring accents. @pure true */
function startsWithA(word: string): boolean {
  return /^a/i.test(word.normalize("NFD"));
}
const levelTallies = new Map<
  string,
  {
    counts: Partial<Record<VocabularyLevel, number>>;
    samples: FeedPage["levelSamples"];
    total: number;
  }
>();

/**
 * Count the catalog's words per CEFR level under one topic. This is what sizes the
 * difficulty picker, and it is taken with the SAME topic test `matchingPool` uses, so a
 * track's figure is by construction the number of words choosing it will stream.
 *
 * Sample selection per level: two-syllable words come first, because a one-syllable word
 * is too often a particle (的, 把) to say anything about a level. Among any words, those
 * starting with "a" lead (priority words named in LEVEL_SAMPLE_PRIORITY, then catalog
 * order), then the other priority words and finally catalog order. This ensures the
 * onboarding picker always shows a learner-appropriate representative word rather than the
 * first word the base catalog happens to carry for that level. A level short of
 * two-syllable words fills up from the rest.
 * @param topic Topic slug, or "" for every topic
 * @returns Per-level counts plus the topic's full size (unlevelled words included)
 */
function levelTally(catalog: Catalog, topic: string, kind: ContentKind) {
  const key = `${catalog.revision}:${topic}:${kind}`;
  const cached = levelTallies.get(key);
  if (cached) return cached;
  const counts: Partial<Record<VocabularyLevel, number>> = {};
  const samples: FeedPage["levelSamples"] = {};
  let total = 0;
  // Index every matching word per level so the priority pass can look up by name.
  const byLevel = new Map<VocabularyLevel, typeof catalog.words>();
  for (const word of catalog.words) {
    if (kindOf(word) !== kind) continue;
    if (topic && !(word.topics?.includes(topic) ?? word.topic === topic)) continue;
    total += 1;
    if (!word.level) continue;
    counts[word.level] = (counts[word.level] ?? 0) + 1;
    if (!byLevel.has(word.level)) byLevel.set(word.level, []);
    byLevel.get(word.level)!.push(word);
  }
  for (const [level, words] of byLevel) {
    const priority = LEVEL_SAMPLE_PRIORITY[level] ?? [];
    const picked: FeedPage["levelSamples"][VocabularyLevel] = [];
    const already = new Set<string>();
    const take = (w: (typeof words)[number]) => {
      if (picked.length >= LEVEL_SAMPLES || already.has(w.word)) return;
      picked.push({ word: w.word, defVi: w.defVi.replace(/\//g, "") });
      already.add(w.word);
    };
    const named = priority.flatMap((name) => words.filter((x) => x.word === name));
    // Words starting with "a" go first so every rung's sample shares an initial; a level
    // without enough of them (or a non-Latin deck) falls back to the old order.
    const pass = (keep: (word: (typeof words)[number]) => boolean) => {
      for (const w of named) if (startsWithA(w.word) && keep(w)) take(w);
      for (const w of words) if (startsWithA(w.word) && keep(w)) take(w);
      for (const w of named) if (keep(w)) take(w);
      for (const w of words) if (keep(w)) take(w);
    };
    const han = words.filter((w) => isHanAnswer(w.word));
    const ofLength = (size: number) =>
      fromMiddle(han.filter((w) => getHanCharCount(w.word) === size));
    const [three, two] = [ofLength(3), ofLength(2)];
    for (let index = 0; index < Math.max(three.length, two.length); index += 1) {
      for (const w of [three[index], two[index]]) if (w) take(w);
    }
    pass((w) => countSyllables(w) === 2);
    pass(() => true);
    samples[level] = picked;
  }
  const tally = { counts, samples, total };
  if (levelTallies.size > 32) levelTallies.clear();
  levelTallies.set(key, tally);
  return tally;
}

function rawOrder(size: number, seed: string, cycle: number): Uint32Array {
  // With two words a fixed alternating order is the only way to avoid adjacent repeats.
  const orderCycle = size <= 2 ? 0 : cycle;
  const key = `${seed}:${size}:${orderCycle}`;
  const cached = orders.get(key);
  if (cached) return remember(orders, key, cached, 32);
  const order = Uint32Array.from({ length: size }, (_, index) => index);
  const random = randomGenerator(key);
  for (let index = size - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [order[index], order[other]] = [order[other], order[index]];
  }
  return remember(orders, key, order, 32);
}

function indexAt(size: number, seed: string, position: number): number {
  const cycle = Math.floor(position / size);
  let offset = position % size;
  const order = rawOrder(size, seed, cycle);
  // For n >= 3, swapping only the first two leaves the last element unchanged.
  // Thus the previous RAW last element is sufficient; no recursive cycle walk is needed.
  if (size >= 3 && cycle > 0 && offset < 2) {
    const previous = rawOrder(size, seed, cycle - 1);
    if (order[0] === previous[size - 1]) offset = 1 - offset;
  }
  return order[offset];
}

/**
 * Where a position of a `mix` stream lands: every MIX_EVERY-th card is a phrasal verb, the
 * rest are words, and each kind is read in its own shuffled order by how many of its slots
 * came before. Closed form, so any page of the stream can be cut on its own.
 * @param position - absolute stream position
 * @returns The slot's kind and its position within that kind's sub-stream
 * @pure true
 */
export function mixSlot(position: number): { kind: ContentKind; position: number } {
  if ((position + 1) % MIX_EVERY === 0) {
    return { kind: "phrasal", position: Math.floor(position / MIX_EVERY) };
  }
  return { kind: "word", position: position - Math.floor((position + 1) / MIX_EVERY) };
}

/** Read a deterministic page without writes or external services. @param input Validated cursor/filters. @returns Page plus catalog metadata. */
export function readCatalogPage(catalog: Catalog, input: FeedRequest): FeedPage {
  const { seed, position, topic, level, difficulty, limit } = input;
  const kind: FeedKind = input.kind ?? "word";
  // The difficulty picker is sized by the kind the stream plays; a mix is sized by its words.
  const tally = levelTally(catalog, topic, kind === "mix" ? "word" : kind);
  // A word stream keeps the key it always had, so its order and occurrence ids are unchanged.
  const streamKey = `${catalog.revision}:${seed}:${topic}:${level}:${difficulty}${
    kind === "word" ? "" : `:${kind}`
  }`;
  const pick = (pool: Uint32Array, key: string, at: number) => ({
    cycle: Math.floor(at / pool.length),
    word: catalog.words[pool[indexAt(pool.length, key, at)]],
  });
  let matching: number;
  let slotAt: ((absolute: number) => { cycle: number; word: Catalog["words"][number] }) | null;
  if (kind === "mix") {
    const words = matchingPool(catalog, topic, level, difficulty, "word");
    const phrasal = matchingPool(catalog, topic, level, difficulty, "phrasal");
    matching = words.length + phrasal.length;
    // With one kind empty under these filters, the mix is just the other kind.
    slotAt =
      !words.length && !phrasal.length
        ? null
        : !phrasal.length || !words.length
          ? (absolute) =>
              pick(
                words.length ? words : phrasal,
                `${streamKey}:${words.length ? "word" : "phrasal"}`,
                absolute,
              )
          : (absolute) => {
              const slot = mixSlot(absolute);
              return pick(
                slot.kind === "word" ? words : phrasal,
                `${streamKey}:${slot.kind}`,
                slot.position,
              );
            };
  } else {
    const pool = matchingPool(catalog, topic, level, difficulty, kind);
    matching = pool.length;
    slotAt = pool.length ? (absolute) => pick(pool, streamKey, absolute) : null;
  }
  const entries = slotAt
    ? Array.from({ length: limit }, (_, offset) => {
        const absolute = position + offset;
        return {
          occurrenceId: `${streamKey}:${absolute}`,
          position: absolute,
          ...slotAt(absolute),
        };
      })
    : [];
  return {
    entries,
    seed,
    revision: catalog.revision,
    position,
    previousPosition: position > 0 && matching ? Math.max(0, position - limit) : null,
    nextPosition: matching && position + limit <= MAX_POSITION ? position + limit : null,
    total: catalog.count,
    matching,
    levelCounts: tally.counts,
    levelSamples: tally.samples,
    topicTotal: tally.total,
    name: catalog.name,
    topics: catalog.topics,
    levels: catalog.levels,
  };
}
