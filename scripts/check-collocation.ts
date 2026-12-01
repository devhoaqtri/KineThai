/**
 * Guard for the collocation deck (content kind "collocation", lib/content-types). The
 * collocation sibling of check-phrasal.ts, kept separate so each kind's deck is held to its
 * own rules.
 *
 * normalizeDeck already refuses a frame without exactly one slot or one anchor, an answer
 * that is not the frame filled, a partner or distractor of more than one word, a repeated
 * distractor or the partner among them, a marked or missing anchor in the teaser, and the
 * answer inside a clue. This adds what only a whole shipped deck can show:
 *   - every collocation card re-parses through normalizeDeck exactly as shipped;
 *   - every card has its own teaser (leadVi), a short meaning and a share code;
 *   - the spin carries 4 to 8 options;
 *   - a collocation card only ships in an English pack (data/packs).
 * And it warns (never fails) when fewer than two distractors come from the pattern's pool of
 * usual suspects (content-types/collocation-schema PARTNER_POOLS): the near misses should be
 * the words a learner reaches for.
 *
 * No collocation deck ships yet (the pilot follows tuning in /content-lab), so an empty deck
 * passes and says so.
 *
 * Usage: npm run check:collocation
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { normalizeDeck } from "../src/features/vocabulary/lib/schema";
import { spinOptions } from "../src/features/vocabulary/lib/particles";
import {
  PARTNER_POOLS,
  type CollocationPattern,
} from "../src/features/vocabulary/lib/content-types/collocation-schema";

const DATA = join(dirname(fileURLToPath(import.meta.url)), "../src/features/vocabulary/data");

let failures = 0;
const fail = (message: string) => {
  failures += 1;
  console.error(`FAIL ${message}`);
};
const warnings: string[] = [];

/** Every deck file under data/. */
function deckFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? deckFiles(join(dir, entry.name))
      : entry.name.endsWith(".json")
        ? [join(dir, entry.name)]
        : [],
  );
}

let cards = 0;
const byPattern = new Map<string, number>();
for (const file of deckFiles(DATA)) {
  const parsed = JSON.parse(readFileSync(file, "utf8")) as { words?: Record<string, unknown>[] };
  if (!Array.isArray(parsed.words)) continue;
  const found = parsed.words.filter((word) => word.kind === "collocation");
  if (!found.length) continue;
  const where = relative(DATA, file);
  if (!/^packs\/en-[^/]+\.json$/.test(where)) {
    fail(`${where}: collocation cards ship only in an English pack (data/packs/en-*.json)`);
  }
  try {
    normalizeDeck({ words: found });
  } catch (error) {
    fail(
      `${where}: the collocation cards no longer pass normalizeDeck:\n${(error as Error).message}`,
    );
    continue;
  }
  for (const card of found) {
    cards += 1;
    const id = String(card.id);
    const pattern = card.pattern as CollocationPattern;
    byPattern.set(pattern, (byPattern.get(pattern) ?? 0) + 1);
    if (!String(card.leadVi ?? "").trim()) fail(`${where} ${id}: no teaser (leadVi)`);
    if (!String(card.meaningVi ?? "").trim()) fail(`${where} ${id}: no meaningVi`);
    if (!card.shareCode)
      fail(`${where} ${id}: no share code (npx tsx scripts/assign-share-codes.ts)`);
    const distractors = card.distractors as string[];
    const options = spinOptions({ id, answer: String(card.partner), distractors });
    if (options.length < 4 || options.length > 8) {
      fail(`${where} ${id}: the spin has ${options.length} options, not 4 to 8`);
    }
    const pool = new Set(PARTNER_POOLS[pattern] ?? []);
    const near = distractors.filter((item) => pool.has(item));
    if (near.length < 2) {
      warnings.push(`${id}: ${near.length} distractor(s) from the ${pattern} pool`);
    }
  }
}

for (const line of warnings) console.warn(`warn ${line}`);
const patterns = [...byPattern].map(([pattern, count]) => `${pattern} ${count}`).join(", ");
console.log(
  cards
    ? `${cards} collocation cards checked (${patterns}); ${warnings.length} pool warning(s)`
    : "No collocation cards are shipped yet; nothing to check.",
);
if (failures) {
  console.error(`collocation guard FAILED (${failures})`);
  process.exitCode = 1;
} else if (cards) {
  console.log("OK — every collocation card is complete and spins 4 to 8 options.");
}
