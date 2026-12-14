/** Pure deterministic paging over any compiled catalog; shared by the server endpoint and browser-imported packs. A stream plays one content kind, or the mix that interleaves them on a fixed schedule. Exports: MAX_POSITION, readCatalogPage, mixPattern, mixSlot. Depends on: schema, content-types/kinds, difficulty, hanzi, random, syllables. */
import type { Catalog, VocabularyLevel } from "./schema";
import { kindOf, type ContentKind, type FeedKind } from "./content-types/kinds";
import { mixWeights } from "./content-types/tuning";
import { ERROR_FOCUSES } from "./content-types/error-marking-schema";
import { CEFR_LEVELS } from "./schema";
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

function matchesTopic(word: Catalog["words"][number], topic: string): boolean {
  if (!topic) return true;
  if (word.kind === "error-marking") return word.focus === topic;
  return word.topics?.includes(topic) ?? word.topic === topic;
}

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
    if (!matchesTopic(word, topic)) return;
    // A word with no CEFR level cannot belong to any band, so a filtered stream
    // excludes it while an unfiltered one still offers it.
    if (allowed && !(word.level && allowed.has(word.level))) return;
    matches.push(index);
  });
  if (kind === "error-marking") {
    const rank = (index: number) => {
      const word = catalog.words[index];
      return word?.kind === "error-marking" ? CEFR_LEVELS.indexOf(word.level) : -1;
    };
    matches.sort((a, b) => rank(a) - rank(b));
  }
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
    if (!matchesTopic(word, topic)) continue;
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

/** @returns Greatest common divisor. @pure true */
function gcd(a: number, b: number): number {
  return b ? gcd(b, a % b) : a;
}

/** Longest mix cycle; spacings whose common multiple is longer are laid out within it. */
const MAX_MIX_CYCLE = 120;

/**
 * One cycle of a mixed stream: which kind each slot plays. The filler kind (words, when any
 * match) takes every slot the others leave. Each other kind takes one slot in every `every`,
 * at the end of its span, shifted by its place in the list so two kinds of the same spacing
 * land apart (words, collocation, words, words, words, phrasal for two kinds every 6); a slot
 * already taken passes to the next free one.
 * @param kinds - the kinds that join, with their spacing (lib/content-types/tuning mixWeights)
 * @param filler - the kind that fills the rest
 * @returns The cycle's slot kinds
 * @pure true
 */
export function mixPattern(
  kinds: readonly { kind: ContentKind; every: number }[],
  filler: ContentKind,
): ContentKind[] {
  if (!kinds.length) return [filler];
  const span = Math.min(
    MAX_MIX_CYCLE,
    kinds.reduce((cycle, { every }) => (cycle * every) / gcd(cycle, every), 1),
  );
  const pattern: ContentKind[] = Array.from({ length: span }, () => filler);
  kinds.forEach(({ kind, every }, order) => {
    const phase = Math.floor((order * every) / kinds.length);
    const count = Math.max(1, Math.round(span / every));
    for (let lap = 0; lap < count; lap += 1) {
      let at = (((lap * every + every - 1 - phase) % span) + span) % span;
      for (let tries = 0; pattern[at] !== filler && tries < span; tries += 1) at = (at + 1) % span;
      if (pattern[at] === filler) pattern[at] = kind;
    }
  });
  return pattern;
}

/**
 * Where a position of a `mix` stream lands: the cycle's kind for that slot, and the position
 * within that kind's own shuffled sub-stream (how many of its slots came before). Closed form,
 * so any page of the stream can be cut on its own.
 * @param position - absolute stream position
 * @param pattern - the stream's cycle (mixPattern)
 * @returns The slot's kind and its position within that kind's sub-stream
 * @pure true
 */
export function mixSlot(
  position: number,
  pattern: readonly ContentKind[],
): { kind: ContentKind; position: number } {
  const span = pattern.length;
  const at = position % span;
  const kind = pattern[at]!;
  let perCycle = 0;
  let before = 0;
  pattern.forEach((slot, index) => {
    if (slot !== kind) return;
    perCycle += 1;
    if (index < at) before += 1;
  });
  return { kind, position: Math.floor(position / span) * perCycle + before };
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
    word: catalog.words[
      pool[kind === "error-marking" ? at % pool.length : indexAt(pool.length, key, at)]
    ],
  });
  let matching: number;
  let slotAt: ((absolute: number) => { cycle: number; word: Catalog["words"][number] }) | null;
  if (kind === "mix") {
    // Every kind that has cards under these filters joins: words fill, each quiz kind takes
    // its tuned share. With one kind left, the mix is just that kind.
    const pools = new Map<ContentKind, Uint32Array>();
    for (const each of ["word" as ContentKind, ...mixWeights().map((weight) => weight.kind)]) {
      const pool = matchingPool(catalog, topic, level, difficulty, each);
      if (pool.length) pools.set(each, pool);
    }
    matching = [...pools.values()].reduce((sum, pool) => sum + pool.length, 0);
    const filler = [...pools.keys()][0];
    const pattern = filler
      ? mixPattern(
          mixWeights().filter((weight) => weight.kind !== filler && pools.has(weight.kind)),
          filler,
        )
      : [];
    slotAt = filler
      ? (absolute) => {
          const slot = mixSlot(absolute, pattern);
          return pick(pools.get(slot.kind)!, `${streamKey}:${slot.kind}`, slot.position);
        }
      : null;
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
    topics: kind === "error-marking" ? [...ERROR_FOCUSES] : catalog.topics,
    levels:
      kind === "error-marking"
        ? CEFR_LEVELS.filter((item) => (tally.counts[item] ?? 0) > 0)
        : catalog.levels,
  };
}
