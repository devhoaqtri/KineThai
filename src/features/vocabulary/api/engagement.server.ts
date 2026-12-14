/**
 * Global heart / bookmark totals for the public feed, shared by every reader of a deck.
 *
 * No database: the totals are files (engagement-ledger.ts over engagement-blobs.server.ts),
 * Supabase Storage on the hosted site and a gitignored folder in development. Only each
 * word's totals are kept, never who tapped (PrivacyPage says so).
 *
 * Word ids are unique only within one deck (`budget` is German and French), so the deck
 * comes from the Host like every other public route and each deck has its own ledger.
 *
 * Each server keeps a deck's totals in memory for TOTALS_TTL_MS; a write it accepts is
 * added to that copy at once, and other servers see it on their next refresh.
 *
 * The per-caller limit is applied to every public route in src/start.ts (RATE_LIMITS).
 *
 * Exports: engagementGetResponse, engagementPostResponse, resetEngagementCache,
 *   ENGAGEMENT_MAX_IDS
 * Depends on: zod, ./engagement-ledger, ./engagement-blobs.server, ./catalog.server,
 *   ../lib/target-language
 */

import { z } from "zod";
import { resolveTarget, type TargetLocale } from "../lib/target-language";
import { catalogFor, deckLocaleFor } from "./catalog.server";
import { engagementBlobStore } from "./engagement-blobs.server";
import {
  readEngagementTotals,
  writeDelta,
  type CountDelta,
  type EngagementCounts,
} from "./engagement-ledger";

/** Most word ids one GET may ask for, and most changes one POST may carry. */
export const ENGAGEMENT_MAX_IDS = 40;
/** How long one server trusts its copy of a deck's totals. */
const TOTALS_TTL_MS = 15_000;

const idSchema = z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/);
const postSchema = z.object({
  changes: z
    .array(
      z.object({
        id: idSchema,
        kind: z.enum(["heart", "bookmark"]),
        delta: z.union([z.literal(1), z.literal(-1)]),
      }),
    )
    .min(1)
    .max(ENGAGEMENT_MAX_IDS),
});

const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };

type DeckTotals = { counts: Record<string, EngagementCounts>; at: number };

const totalsByDeck = new Map<TargetLocale, DeckTotals>();
const loading = new Map<TargetLocale, Promise<DeckTotals>>();
const deckIds = new Map<TargetLocale, Set<string>>();

/** Forget every cached total (tests, and after a store swap). */
export function resetEngagementCache(): void {
  totalsByDeck.clear();
  loading.clear();
}

function deckOf(request: Request): TargetLocale {
  const host = request.headers.get("host") ?? new URL(request.url).host;
  return deckLocaleFor(resolveTarget(host));
}

function wordIdsOf(deck: TargetLocale): Set<string> {
  let ids = deckIds.get(deck);
  if (!ids) {
    // The FULL catalog: a blocked word keeps its hearts if it ever comes back.
    ids = new Set(catalogFor(deck).words.map((word) => word.id));
    deckIds.set(deck, ids);
  }
  return ids;
}

async function totalsFor(deck: TargetLocale, now = Date.now()): Promise<DeckTotals> {
  const cached = totalsByDeck.get(deck);
  if (cached && now - cached.at < TOTALS_TTL_MS) return cached;
  let pending = loading.get(deck);
  if (!pending) {
    pending = readEngagementTotals(engagementBlobStore(), deck, now)
      .then((counts) => {
        const fresh = { counts, at: Date.now() };
        totalsByDeck.set(deck, fresh);
        return fresh;
      })
      .finally(() => loading.delete(deck));
    loading.set(deck, pending);
  }
  try {
    return await pending;
  } catch (error) {
    // A stale copy beats no answer while the store is unreachable.
    if (cached) return cached;
    throw error;
  }
}

/**
 * GET /api/public/engagement?ids=a,b,c — totals for up to 40 words of this host's deck.
 * @param request Incoming GET. @returns JSON { counts: { id: { hearts, bookmarks } } }.
 */
export async function engagementGetResponse(request: Request): Promise<Response> {
  const idsRaw = new URL(request.url).searchParams.get("ids") ?? "";
  const ids = [...new Set(idsRaw.split(",").filter(Boolean))].slice(0, ENGAGEMENT_MAX_IDS);
  if (ids.length === 0 || ids.some((id) => !idSchema.safeParse(id).success)) {
    return Response.json(
      { code: "INVALID_REQUEST", error: "Valid word ids are required" },
      { status: 400, headers },
    );
  }
  let totals: DeckTotals;
  try {
    totals = await totalsFor(deckOf(request));
  } catch {
    return Response.json(
      { code: "UNAVAILABLE", error: "Totals are unavailable. Please retry." },
      { status: 503, headers },
    );
  }
  const counts: Record<string, EngagementCounts> = {};
  for (const id of ids) counts[id] = totals.counts[id] ?? { hearts: 0, bookmarks: 0 };
  return Response.json({ counts }, { headers });
}

/**
 * POST /api/public/engagement — { changes: [{ id, kind: heart|bookmark, delta: 1|-1 }] }.
 * Words not in this host's deck are skipped, not refused, so a batch holding a word from
 * an old deck still lands the rest.
 * @param request Incoming POST. @returns JSON { ok: true, accepted } or a refusal.
 */
export async function engagementPostResponse(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json(
      { code: "INVALID_REQUEST", error: "Body must be JSON" },
      { status: 400, headers },
    );
  }
  const parsed = postSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { code: "INVALID_REQUEST", error: "Invalid engagement request" },
      { status: 400, headers },
    );
  }

  const deck = deckOf(request);
  const known = wordIdsOf(deck);
  const delta: CountDelta = {};
  let accepted = 0;
  for (const change of parsed.data.changes) {
    if (!known.has(change.id)) continue;
    const pair = delta[change.id] ?? [0, 0];
    pair[change.kind === "heart" ? 0 : 1] += change.delta;
    delta[change.id] = pair;
    accepted++;
  }
  for (const [id, pair] of Object.entries(delta)) {
    if (pair[0] === 0 && pair[1] === 0) delete delta[id];
  }
  if (Object.keys(delta).length > 0) {
    try {
      await writeDelta(engagementBlobStore(), deck, delta);
    } catch {
      return Response.json(
        { code: "UNAVAILABLE", error: "Could not save. Please retry." },
        { status: 503, headers },
      );
    }
    // This server shows the tap at once; the others pick it up on their next refresh.
    const cached = totalsByDeck.get(deck);
    if (cached) {
      for (const [id, [hearts, bookmarks]] of Object.entries(delta)) {
        const current = cached.counts[id] ?? { hearts: 0, bookmarks: 0 };
        cached.counts[id] = {
          hearts: Math.max(0, current.hearts + hearts),
          bookmarks: Math.max(0, current.bookmarks + bookmarks),
        };
      }
    }
  }
  return Response.json({ ok: true, accepted }, { headers });
}
