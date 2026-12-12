import { z } from "zod";
import { ERROR_FOCUSES } from "./content-types/error-marking-schema";
import { CEFR_LEVELS, type Catalog, type ErrorMarkingCard } from "./schema";

export const errorFeedSearch = z.object({
  focus: z.enum(ERROR_FOCUSES).optional().catch(undefined),
  level: z.enum(CEFR_LEVELS).optional().catch(undefined),
});
export type ErrorFeedFilters = z.infer<typeof errorFeedSearch>;
export const errorFeedRequest = errorFeedSearch.extend({
  offset: z.number().int().min(0).max(1_000_000),
});

const PAGE_SIZE = 6;

/** Pure selection over the same served (report-filtered) catalog as the word feed. */
export function readErrorMarkingFeed(catalog: Catalog, request: z.infer<typeof errorFeedRequest>) {
  const cards = catalog.words.filter(
    (word): word is ErrorMarkingCard => word.kind === "error-marking",
  );
  const levelsByFocus = Object.fromEntries(
    ERROR_FOCUSES.map((focus) => [
      focus,
      CEFR_LEVELS.filter((level) =>
        cards.some((card) => card.focus === focus && card.level === level),
      ),
    ]),
  );
  const levels = CEFR_LEVELS.filter((level) => cards.some((card) => card.level === level));
  const matches = cards
    .filter(
      (card) =>
        (!request.focus || card.focus === request.focus) &&
        (!request.level || card.level === request.level),
    )
    .sort((a, b) => CEFR_LEVELS.indexOf(a.level) - CEFR_LEVELS.indexOf(b.level));
  const offset = request.offset < matches.length ? request.offset : 0;
  const end = Math.min(offset + PAGE_SIZE, matches.length);
  return {
    entries: matches.slice(offset, end),
    total: matches.length,
    offset,
    nextOffset: end < matches.length ? end : 0,
    levels,
    levelsByFocus,
  };
}
