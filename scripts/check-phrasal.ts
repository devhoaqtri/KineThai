/**
 * Guard for the phrasal-verb deck (content kind "phrasal", lib/content-types).
 *
 * normalizeDeck already refuses a card whose answer is not base + particle, an unknown or
 * repeated particle, a marked or missing base verb in the teaser, or the answer inside a
 * clue. This adds what only a whole shipped deck can show:
 *   - every phrasal card re-parses through normalizeDeck exactly as shipped;
 *   - every card has its own teaser (leadVi), a short meaning and a share code, so no page
 *     leans on the fallback teaser and the reveal panel never falls back to defVi;
 *   - the spin carries 4 to 8 options, the range the reel is laid out for;
 *   - a phrasal card only ships in an English pack (data/packs), the one deck with kinds.
 * And it warns (never fails) when fewer than two distractors make a real phrasal verb
 * with the base: the spin teaches most when the near misses exist.
 *
 * Usage: npm run check:phrasal
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { normalizeDeck } from "../src/features/vocabulary/lib/schema";
import { spinOptions } from "../src/features/vocabulary/lib/particles";

const DATA = join(dirname(fileURLToPath(import.meta.url)), "../src/features/vocabulary/data");

/**
 * Common phrasal verbs, for the near-miss warning only. Not a gate: a missing entry just
 * means a warning a person can read past.
 */
const KNOWN = new Set(
  `pass out|pass away|pass on|pass by|pass over|pass up|give up|give in|give back|give away|
  give out|give off|take off|take on|take up|take over|take after|take in|take out|take back|
  take down|get up|get over|get on|get off|get in|get along|get out|get by|get away|get back|
  get through|put off|put on|put up|put away|put out|put down|put up with|put forward|turn down|
  turn up|turn off|turn on|turn over|turn around|turn into|turn out|turn back|look after|look up|
  look into|look for|look out|look over|look forward to|look around|look back|look down on|
  look up to|come across|come up|come over|come along|come into|come out|come back|come in|
  come up with|come down|go on|go off|go out|go over|go up|go away|go back|go through|go down|
  go along|go ahead|break down|break up|break out|break in|break into|break off|break through|
  run out|run into|run away|run over|run up|run off|run out of|set up|set off|set out|set back|
  set in|set down|set aside|find out|carry on|carry out|carry off|carry over|carry away|
  carry through|bring up|bring in|bring back|bring out|bring down|bring about|call off|call on|
  call up|call back|call out|call in|check in|check out|check up|check on|check into|check off|
  fill in|fill out|fill up|fill on|figure out|figure in|figure on|show off|show up|show around|
  show in|show out|show through|calm down|hang out|hang up|hang on|hang around|hang back|
  hang about|hang over`
    .split("|")
    .map((item) => item.trim())
    .filter(Boolean),
);

let failures = 0;
const fail = (message: string) => {
  failures += 1;
  console.error(`FAIL ${message}`);
};
const warnings: string[] = [];

/** Every deck file under data/, with the folder it sits in. */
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
const byLevel = new Map<string, number>();
for (const file of deckFiles(DATA)) {
  const parsed = JSON.parse(readFileSync(file, "utf8")) as { words?: Record<string, unknown>[] };
  if (!Array.isArray(parsed.words)) continue;
  const phrasal = parsed.words.filter((word) => word.kind === "phrasal");
  if (!phrasal.length) continue;
  const where = relative(DATA, file);
  if (!/^packs\/en-[^/]+\.json$/.test(where)) {
    fail(`${where}: phrasal cards ship only in an English pack (data/packs/en-*.json)`);
  }
  try {
    normalizeDeck({ words: phrasal });
  } catch (error) {
    fail(`${where}: the phrasal cards no longer pass normalizeDeck:\n${(error as Error).message}`);
    continue;
  }
  for (const card of phrasal) {
    cards += 1;
    const id = String(card.id);
    const level = String(card.level ?? "none");
    byLevel.set(level, (byLevel.get(level) ?? 0) + 1);
    if (!String(card.leadVi ?? "").trim()) fail(`${where} ${id}: no teaser (leadVi)`);
    if (!String(card.meaningVi ?? "").trim()) fail(`${where} ${id}: no meaningVi`);
    if (!card.shareCode)
      fail(`${where} ${id}: no share code (npx tsx scripts/assign-share-codes.ts)`);
    const options = spinOptions({
      id,
      answer: String(card.particle),
      distractors: card.distractors as string[],
    });
    if (options.length < 4 || options.length > 8) {
      fail(`${where} ${id}: the spin has ${options.length} options, not 4 to 8`);
    }
    const base = String(card.base);
    const near = (card.distractors as string[]).filter((item) => KNOWN.has(`${base} ${item}`));
    if (near.length < 2) {
      warnings.push(`${id}: ${near.length} distractor(s) make a real phrasal verb with "${base}"`);
    }
  }
}

if (!cards) fail("no phrasal cards are shipped");
for (const line of warnings) console.warn(`warn ${line}`);
const levels = [...byLevel].map(([level, count]) => `${level} ${count}`).join(", ");
console.log(`${cards} phrasal cards checked (${levels}); ${warnings.length} near-miss warning(s)`);
if (failures) {
  console.error(`phrasal guard FAILED (${failures})`);
  process.exitCode = 1;
} else {
  console.log("OK — every phrasal card is complete and spins 4 to 8 options.");
}
