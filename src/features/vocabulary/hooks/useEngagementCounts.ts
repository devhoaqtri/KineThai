/**
 * Global heart / bookmark totals for one word, as shown under the card's buttons.
 *
 * Exports: useEngagementCounts
 * Depends on: React, ../lib/engagement-client
 */

import { useEffect, useState } from "react";
import {
  getEngagementDisplay,
  requestEngagementCounts,
  startEngagementSync,
  subscribeEngagement,
  type EngagementCounts,
} from "../lib/engagement-client";

function same(a: EngagementCounts | null, b: EngagementCounts | null): boolean {
  return a === b || (!!a && !!b && a.hearts === b.hearts && a.bookmarks === b.bookmarks);
}

/**
 * Every reader's totals for the word, with this device's own taps already in them.
 * @param wordId Word id in this host's deck.
 * @param enabled False keeps it from fetching (a still export slide, for instance).
 * @param refreshKey Changing it asks again once the held copy is old (the card passes
 *   its `active` flag, so a word coming back on screen refreshes).
 * @returns Counts, or null until the first answer arrives (or when disabled).
 */
export function useEngagementCounts(
  wordId: string,
  enabled: boolean,
  refreshKey?: unknown,
): EngagementCounts | null {
  const [counts, setCounts] = useState<EngagementCounts | null>(() =>
    enabled ? getEngagementDisplay(wordId) : null,
  );

  useEffect(() => {
    if (!enabled) {
      setCounts(null);
      return;
    }
    startEngagementSync();
    const read = () =>
      setCounts((previous) => {
        const next = getEngagementDisplay(wordId);
        return same(previous, next) ? previous : next;
      });
    read();
    const unsubscribe = subscribeEngagement(read);
    requestEngagementCounts(wordId);
    return unsubscribe;
  }, [wordId, enabled, refreshKey]);

  return counts;
}
