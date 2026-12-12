/**
 * The content kinds a deck card can be, and the feed's choice among them. A leaf module, so
 * the schema, the paging, the endpoint and the UI can all name a kind without pulling in a
 * kind's stage builder or page components (those live in ./index).
 *
 * A card with no `kind` is a vocabulary word: every deck compiled before kinds existed,
 * every reader-imported pack and every test fixture keeps meaning what it meant.
 *
 * Exports: CONTENT_KINDS, ContentKind, FEED_KINDS, FeedKind, DEFAULT_FEED_KIND, kindOf,
 *   isFeedKind
 * Depends on: none (leaf module)
 */

/** Every kind a card can be. A new kind is added here first, then registered in ./index. */
export const CONTENT_KINDS = ["word", "phrasal", "collocation", "error-marking"] as const;
export type ContentKind = (typeof CONTENT_KINDS)[number];

/** What a stream can ask for: one kind, or the mix that interleaves them (lib/paging). */
// Error marking has a dedicated feed and never joins the regular vocabulary stream.
export const FEED_KINDS = ["word", "phrasal", "collocation", "mix"] as const;
export type FeedKind = (typeof FEED_KINDS)[number];

/**
 * The stream a reader gets without choosing. Words only: the launch feed is the
 * vocabulary quiz, and a phrasal card appears only to a reader who asks for one.
 */
export const DEFAULT_FEED_KIND: FeedKind = "word";

/** @returns The card's kind; a card that names none is a word. @pure true */
export function kindOf(card: { kind?: ContentKind }): ContentKind {
  return card.kind ?? "word";
}

/** @returns Whether a value is a kind a stream may ask for. @pure true */
export function isFeedKind(value: unknown): value is FeedKind {
  return typeof value === "string" && (FEED_KINDS as readonly string[]).includes(value);
}
