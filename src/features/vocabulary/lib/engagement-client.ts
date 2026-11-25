/**
 * Browser side of the global heart / bookmark totals (api/engagement.server.ts).
 *
 * Sending: this device's reactions stay in localStorage (reactions.ts). Separately it
 * remembers which of them the server has been told about, and a sync sends only the
 * difference. So a burst of on/off taps sends at most one change, a failed send is
 * simply sent again later, reactions made before the totals went global are counted
 * once, and the saved pages need no code of their own: every writer fires
 * REACTIONS_EVENT, and that is what wakes the sync.
 *
 * Showing: totals are fetched in batches and kept for COUNTS_TTL_MS. Each snapshot
 * remembers this device's own state when it arrived, and the shown number moves by
 * this device's changes since then, so a tap shows at once without waiting for the
 * server and is never counted twice. A word changed here within SETTLE_MS is not
 * refetched, because the servers may not all have it yet.
 *
 * Exports: startEngagementSync, syncEngagementNow, requestEngagementCounts,
 *   getEngagementDisplay, subscribeEngagement, ENGAGEMENT_REPORTED_KEY, EngagementCounts,
 *   resetEngagementClient
 * Depends on: ./reactions
 */

import { REACTIONS_EVENT, REACTIONS_KEY, readReactions } from "./reactions";

export type EngagementCounts = { hearts: number; bookmarks: number };

const ENDPOINT = "/api/public/engagement";
/** What the server has been told: word id → bit 1 heart, bit 2 bookmark. */
export const ENGAGEMENT_REPORTED_KEY = "kinetic.vocab.engagement-reported";
const HEART = 1;
const BOOKMARK = 2;
/** Most ids per request; matches ENGAGEMENT_MAX_IDS on the server. */
const MAX_IDS = 40;
/** Quiet time after a tap before the change is sent, so on/off bursts cancel out. */
const SEND_DELAY_MS = 1500;
/** Retry delay after a failed send, doubled up to RETRY_MAX_MS. */
const RETRY_MIN_MS = 5_000;
const RETRY_MAX_MS = 5 * 60_000;
/** A fetched snapshot is trusted this long. */
const COUNTS_TTL_MS = 60_000;
/** A word changed here is not refetched for this long (server copies refresh every 15 s). */
const SETTLE_MS = 45_000;
/** After a failed fetch, wait this long before asking for that word again. */
const FETCH_RETRY_MS = 15_000;
/** Ids queued within this window go out in one request. */
const BATCH_WINDOW_MS = 40;

type Snapshot = { counts: EngagementCounts; mine: number; at: number };

const snapshots = new Map<string, Snapshot>();
const failedAt = new Map<string, number>();
const changedAt = new Map<string, number>();
const listeners = new Set<() => void>();
const queued = new Set<string>();
const inFlight = new Set<string>();
let batchTimer: ReturnType<typeof setTimeout> | null = null;

let started = false;
let sendTimer: ReturnType<typeof setTimeout> | null = null;
let retryDelay = RETRY_MIN_MS;
let sending = false;
/** In-memory copy, so a browser refusing storage still does not resend forever. */
let reportedMemory: Record<string, number> | null = null;
/** This device's state per word at the last look, to spot which words just changed. */
let lastSeen: Record<string, number> = {};

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

/** This device's current reactions as bitmasks. */
function currentMasks(): Record<string, number> {
  const masks: Record<string, number> = {};
  for (const [id, entry] of Object.entries(readReactions())) {
    const mask = (entry.heart ? HEART : 0) | (entry.bookmark ? BOOKMARK : 0);
    if (mask) masks[id] = mask;
  }
  return masks;
}

function readReported(): Record<string, number> {
  if (reportedMemory) return reportedMemory;
  const out: Record<string, number> = {};
  try {
    const raw = storage()?.getItem(ENGAGEMENT_REPORTED_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed === "object") {
      for (const [id, value] of Object.entries(parsed as Record<string, unknown>)) {
        if (typeof value === "number" && value > 0) out[id] = value & (HEART | BOOKMARK);
      }
    }
  } catch {
    // Unreadable: start from nothing reported. The server clamps at zero, and a
    // device that lost this record resends its reactions once.
  }
  reportedMemory = out;
  return out;
}

function writeReported(next: Record<string, number>): void {
  reportedMemory = next;
  try {
    storage()?.setItem(ENGAGEMENT_REPORTED_KEY, JSON.stringify(next));
  } catch {
    // Kept in memory for this page's life.
  }
}

function notify(): void {
  for (const listener of listeners) listener();
}

type Change = { id: string; kind: "heart" | "bookmark"; delta: 1 | -1 };

function diff(current: Record<string, number>, reported: Record<string, number>): Change[] {
  const changes: Change[] = [];
  for (const id of new Set([...Object.keys(current), ...Object.keys(reported)])) {
    const now = current[id] ?? 0;
    const was = reported[id] ?? 0;
    for (const [bit, kind] of [
      [HEART, "heart"],
      [BOOKMARK, "bookmark"],
    ] as const) {
      if ((now & bit) !== (was & bit)) changes.push({ id, kind, delta: now & bit ? 1 : -1 });
    }
  }
  return changes;
}

/** Note which words this device just changed, so their snapshots are left to settle. */
function trackLocalChanges(): void {
  const current = currentMasks();
  const now = Date.now();
  for (const id of new Set([...Object.keys(current), ...Object.keys(lastSeen)])) {
    if ((current[id] ?? 0) !== (lastSeen[id] ?? 0)) changedAt.set(id, now);
  }
  lastSeen = current;
}

async function sendBatch(changes: Change[], keepalive: boolean): Promise<boolean> {
  try {
    const response = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ changes }),
      keepalive,
      credentials: "same-origin",
    });
    // A 400 will never succeed: count it as delivered so it is not resent forever.
    return response.ok || response.status === 400;
  } catch {
    return false;
  }
}

async function runSync(keepalive = false): Promise<void> {
  if (sending) return;
  sending = true;
  try {
    const current = currentMasks();
    const reported = { ...readReported() };
    const changes = diff(current, reported);
    if (changes.length === 0) {
      retryDelay = RETRY_MIN_MS;
      return;
    }
    let failed = false;
    for (let start = 0; start < changes.length; start += MAX_IDS) {
      const batch = changes.slice(start, start + MAX_IDS);
      if (!(await sendBatch(batch, keepalive))) {
        failed = true;
        break;
      }
      for (const change of batch) {
        const bit = change.kind === "heart" ? HEART : BOOKMARK;
        const next =
          change.delta === 1 ? (reported[change.id] ?? 0) | bit : (reported[change.id] ?? 0) & ~bit;
        if (next) reported[change.id] = next;
        else delete reported[change.id];
      }
      writeReported(reported);
    }
    if (failed) {
      scheduleSync(retryDelay);
      retryDelay = Math.min(RETRY_MAX_MS, retryDelay * 2);
    } else {
      retryDelay = RETRY_MIN_MS;
    }
  } finally {
    sending = false;
  }
}

function scheduleSync(delay = SEND_DELAY_MS): void {
  if (sendTimer) clearTimeout(sendTimer);
  sendTimer = setTimeout(() => {
    sendTimer = null;
    void runLocked();
  }, delay);
}

/** One tab at a time sends, so two open tabs never report the same tap twice. */
async function runLocked(keepalive = false): Promise<void> {
  const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
  if (locks?.request) {
    try {
      await locks.request("kinetic-engagement-sync", () => {
        // Another tab may have just reported; read its record fresh.
        reportedMemory = null;
        return runSync(keepalive);
      });
      return;
    } catch {
      // Fall through to an unlocked run.
    }
  }
  reportedMemory = null;
  await runSync(keepalive);
}

/** Send pending changes now (tests, and the page going away). */
export function syncEngagementNow(keepalive = false): Promise<void> {
  if (sendTimer) {
    clearTimeout(sendTimer);
    sendTimer = null;
  }
  return runLocked(keepalive);
}

/**
 * Start watching this device's reactions and reporting them. Safe to call from every
 * component that shows or edits reactions; only the first call does anything.
 */
export function startEngagementSync(): void {
  if (started || typeof window === "undefined") return;
  started = true;
  lastSeen = currentMasks();
  const onChange = () => {
    trackLocalChanges();
    notify();
    scheduleSync();
  };
  window.addEventListener(REACTIONS_EVENT, onChange);
  window.addEventListener("storage", (event) => {
    if (event.key === REACTIONS_KEY) onChange();
    if (event.key === ENGAGEMENT_REPORTED_KEY) reportedMemory = null;
  });
  window.addEventListener("online", () => scheduleSync(0));
  window.addEventListener("pagehide", () => {
    if (sendTimer) void syncEngagementNow(true);
  });
  // Anything left from an earlier visit, including reactions from before the totals
  // were global, goes out once the page has settled.
  scheduleSync(3000);
}

async function fetchBatch(ids: string[]): Promise<void> {
  for (const id of ids) inFlight.add(id);
  const mine = currentMasks();
  try {
    const response = await fetch(`${ENDPOINT}?ids=${ids.map(encodeURIComponent).join(",")}`, {
      credentials: "same-origin",
    });
    if (!response.ok) throw new Error(String(response.status));
    const body = (await response.json()) as { counts?: Record<string, Partial<EngagementCounts>> };
    const now = Date.now();
    for (const id of ids) {
      const raw = body.counts?.[id];
      if (!raw) continue;
      // A word changed here while the request was out: keep the older snapshot and its
      // correction rather than a total that may or may not hold the change.
      if (snapshots.has(id) && now - (changedAt.get(id) ?? 0) < SETTLE_MS) continue;
      snapshots.set(id, {
        counts: {
          hearts: Math.max(0, Number(raw.hearts) || 0),
          bookmarks: Math.max(0, Number(raw.bookmarks) || 0),
        },
        mine: mine[id] ?? 0,
        at: now,
      });
      failedAt.delete(id);
    }
  } catch {
    const now = Date.now();
    for (const id of ids) failedAt.set(id, now);
  } finally {
    for (const id of ids) inFlight.delete(id);
    notify();
  }
}

function flushQueue(): void {
  batchTimer = null;
  const ids = [...queued];
  queued.clear();
  for (let start = 0; start < ids.length; start += MAX_IDS) {
    void fetchBatch(ids.slice(start, start + MAX_IDS));
  }
}

/**
 * Ask for a word's global totals if the copy held here is missing or old.
 * @param wordId Word id in this host's deck.
 */
export function requestEngagementCounts(wordId: string): void {
  if (typeof window === "undefined" || !wordId) return;
  const now = Date.now();
  const snapshot = snapshots.get(wordId);
  if (snapshot && now - snapshot.at < COUNTS_TTL_MS) return;
  if (snapshot && now - (changedAt.get(wordId) ?? 0) < SETTLE_MS) return;
  if (now - (failedAt.get(wordId) ?? 0) < FETCH_RETRY_MS) return;
  if (inFlight.has(wordId) || queued.has(wordId)) return;
  queued.add(wordId);
  if (!batchTimer) batchTimer = setTimeout(flushQueue, BATCH_WINDOW_MS);
}

/**
 * The totals to show for a word: the fetched snapshot moved by this device's changes
 * since it arrived, never below this device's own reaction.
 * @returns Counts, or null while nothing has been fetched for the word.
 */
export function getEngagementDisplay(wordId: string): EngagementCounts | null {
  const snapshot = snapshots.get(wordId);
  if (!snapshot) return null;
  const now = currentMasks()[wordId] ?? 0;
  const shift = (bit: number) => (now & bit ? 1 : 0) - (snapshot.mine & bit ? 1 : 0);
  return {
    hearts: Math.max(now & HEART ? 1 : 0, snapshot.counts.hearts + shift(HEART)),
    bookmarks: Math.max(now & BOOKMARK ? 1 : 0, snapshot.counts.bookmarks + shift(BOOKMARK)),
  };
}

/** Be told when any snapshot or this device's reactions change. @returns Unsubscribe. */
export function subscribeEngagement(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Drop every in-memory piece of state (tests only). */
export function resetEngagementClient(): void {
  snapshots.clear();
  failedAt.clear();
  changedAt.clear();
  listeners.clear();
  queued.clear();
  inFlight.clear();
  if (batchTimer) clearTimeout(batchTimer);
  if (sendTimer) clearTimeout(sendTimer);
  batchTimer = null;
  sendTimer = null;
  started = false;
  sending = false;
  retryDelay = RETRY_MIN_MS;
  reportedMemory = null;
  lastSeen = {};
}
