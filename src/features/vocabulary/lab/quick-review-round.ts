import type { ViewHistory } from "../lib/history";
import type { RecallWord } from "../lib/recall-words";

export const QUICK_REVIEW_SIZE = 7;

export type QuickReviewWord = Pick<RecallWord, "word" | "meaning"> & {
  id: string;
  fromHistory: boolean;
};

type ReviewSample = Pick<QuickReviewWord, "id" | "word" | "meaning">;

/** Sample without replacement, using demo words only for empty seats. */
export function makeQuickReviewRound(
  history: ViewHistory,
  copies: Record<string, RecallWord>,
  samples: readonly ReviewSample[] = [],
  random = Math.random,
): QuickReviewWord[] {
  const picked: QuickReviewWord[] = [];
  const words = new Set<string>();
  const ids = new Set<string>();
  const draw = (pool: ReviewSample[], fromHistory: boolean) => {
    for (let i = pool.length - 1; i >= 0 && picked.length < QUICK_REVIEW_SIZE; i--) {
      const at = Math.floor(random() * (i + 1));
      const entry = pool[at]!;
      pool[at] = pool[i]!;
      const word = entry.word.trim();
      const key = word.normalize("NFC").toLowerCase().replace(/\s+/g, " ");
      if (!word || !entry.meaning.trim() || words.has(key) || ids.has(entry.id)) continue;
      words.add(key);
      ids.add(entry.id);
      picked.push({ id: entry.id, word, meaning: entry.meaning, fromHistory });
    }
  };
  draw(
    Object.entries(copies)
      .filter(([id, copy]) => {
        if (!history[id]?.length) return false;
        if (copy.kind) return copy.kind === "word";
        // Copies saved before kind was stored still carry the shipped pack prefixes.
        return !/^(?:lab-)?(?:error-|pv-|co-)/.test(id);
      })
      .map(([id, { word, meaning }]) => ({ id, word, meaning })),
    true,
  );
  draw([...samples], false);
  return picked;
}
