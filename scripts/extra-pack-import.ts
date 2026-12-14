/**
 * Turns WordCrawler batches (English words, Vietnamese clues) into extra packs in
 * public/extra-packs: the "Gói bổ sung" row a reader imports from the library page.
 * The steps and the review they still need are in docs/vocabulary-pack-import.md.
 *
 *   npx tsx scripts/extra-pack-import.ts --level C2 ~/Downloads/WordCrawler-C202.json ~/Downloads/WordCrawler-C203.json
 *       dry run: prints what is dropped, every anticipation opening that repeats one already
 *       used, the Rule 9 digits it would write and the number hits a person must decide.
 *   … --fixes path/to/fixes.json
 *       applies hand fixes first: { "<word>": "<new anticipateVi>" } or
 *       { "<word>": { "<field>": "<new text>", … } }. A `/mark/` must stay exactly as it was.
 *   … --write
 *       refuses while an opening still repeats or a fix moved a mark; otherwise writes the
 *       parts and adds them to ImportPackPanel's EXTRA_PACKS and extra-packs.test's EXPECTED.
 *
 * A level that already has packs keeps them: the new words go into new parts after the last.
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import {
  applyDigits,
  classifyField,
  isNumberCard,
  plainWords,
} from "../src/features/vocabulary/lib/worded-numbers";

type Card = Record<string, unknown> & { word: string; anticipateVi?: string };

const ROOT = process.cwd();
const PACK_DIR = resolve(ROOT, "public/extra-packs");
const DECK_DIR = resolve(ROOT, "src/features/vocabulary/data/packs");
const PANEL = resolve(ROOT, "src/features/vocabulary/components/ImportPackPanel.tsx");
const TEST = resolve(ROOT, "src/features/vocabulary/lib/__tests__/extra-packs.test.ts");
const TEXT_FIELDS = ["meaningVi", "defVi", "leadVi", "anticipateVi", "usageVi"] as const;
/** Parts stay at or under this many words, split evenly (C1's 281 words made 94 + 94 + 93). */
const MAX_PART = 120;
const LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"];

const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(name);
  if (i < 0) return undefined;
  const value = args[i + 1];
  args.splice(i, 2);
  return value;
};
const level = flag("--level")?.toUpperCase();
const fixesPath = flag("--fixes");
const write = args.includes("--write");
const files = args.filter((a) => a !== "--write");
if (!level || !LEVELS.includes(level) || files.length === 0) {
  console.error("usage: npx tsx scripts/extra-pack-import.ts --level <A1…C2> <batch.json…> [--fixes f.json] [--write]");
  process.exit(2);
}

const tokens = (s: string) => s.replace(/[/|]/g, "").split(/\s+/).filter(Boolean);
/** The first two words, the reader's cue that a new word has begun; no two cards may share one. */
const opening = (s: string) => tokens(s).slice(0, 2).join(" ").toLowerCase().replace(/^[,.?!]+|[,.?!]+$/g, "");
const marks = (s: string) => s.match(/\/[^/]+\//g) ?? [];
const readJson = (path: string) => JSON.parse(readFileSync(path, "utf8"));

// What the reader may already have: the main deck and every extra pack.
const known = new Map<string, string>();
const usedOpenings = new Map<string, string>();
for (const file of readdirSync(DECK_DIR).filter((f) => /^en-.*\.json$/.test(f))) {
  for (const w of readJson(resolve(DECK_DIR, file)).words as Card[]) {
    known.set(w.word.toLowerCase(), "main deck");
    if (w.anticipateVi) usedOpenings.set(opening(w.anticipateVi), `main deck "${w.word}"`);
  }
}
const existingParts: string[] = [];
for (const file of readdirSync(PACK_DIR).filter((f) => f.endsWith(".json"))) {
  for (const w of readJson(resolve(PACK_DIR, file)).words as Card[]) {
    known.set(w.word.toLowerCase(), file);
    if (w.anticipateVi) usedOpenings.set(opening(w.anticipateVi), `${file} "${w.word}"`);
  }
  if (file.startsWith(`tu-moi-${level.toLowerCase()}`)) existingParts.push(file);
}

// 1. Dedupe and stamp the level.
const cards: (Card & { _batch: string })[] = [];
const seen = new Set<string>();
for (const path of files) {
  const batch = basename(path).replace(/^WordCrawler-|\.json$/g, "");
  const raw = readJson(path);
  const words: Card[] = Array.isArray(raw) ? raw : raw.words;
  for (const w of words) {
    const key = w.word.toLowerCase();
    const where = known.get(key) ?? (seen.has(key) ? "earlier in this import" : undefined);
    if (where) {
      console.log(`drop ${batch} ${w.word}: already in ${where}`);
      continue;
    }
    seen.add(key);
    cards.push({ ...w, level, _batch: batch });
  }
}
console.log(`${cards.length} new word(s) at ${level}\n`);

// 2. Hand fixes. A fix may reword a line but never move what the line highlights.
const problems: string[] = [];
const fixes: Record<string, string | Record<string, string>> = fixesPath ? readJson(fixesPath) : {};
for (const w of cards) {
  const fix = fixes[w.word];
  if (fix === undefined) continue;
  const fields = typeof fix === "string" ? { anticipateVi: fix } : fix;
  for (const [field, text] of Object.entries(fields)) {
    const before = String(w[field] ?? "");
    if (marks(before).join() !== marks(text).join()) problems.push(`${w.word}.${field}: mark changed → ${text}`);
    w[field] = text;
  }
}
for (const word of Object.keys(fixes)) if (!seen.has(word.toLowerCase())) console.log(`fix for "${word}" matches no new word`);

// 3. Openings: none may repeat one the reader has seen, or another in this import.
const batchOpenings = new Map<string, string>();
for (const w of cards) {
  if (!w.anticipateVi) continue;
  const o = opening(w.anticipateVi);
  const clash = usedOpenings.get(o) ?? batchOpenings.get(o);
  if (clash) problems.push(`${w.word}: opening "${o}" already in ${clash} — ${w.anticipateVi}`);
  batchOpenings.set(o, `this import "${w.word}"`);
}

// 4. Rule 9: counts, times, ages, prices and measures in digits. `number` verdicts are
// written; `unsure` ones are a person's call (fix the field, or leave a word that means
// something else), so they are listed and never block.
let written = 0;
const unsure: string[] = [];
for (const w of cards) {
  const meaning = String(w.meaningVi ?? "");
  const card = { meaning: plainWords(meaning), numberCard: isNumberCard(meaning) };
  for (const field of TEXT_FIELDS) {
    const text = w[field];
    if (typeof text !== "string") continue;
    const hits = classifyField(`extra/${level.toLowerCase()}.json`, w.word, field, text, card as never);
    const out = applyDigits(text, hits);
    if (out !== text) {
      written += 1;
      console.log(`digits ${w.word}.${field}: ${text}\n    → ${out}`);
      w[field] = out;
    }
    for (const h of hits) if (h.verdict === "unsure") unsure.push(`${w.word}.${field} [${h.words}] ${h.reason}: ${out}`);
  }
}
console.log(`\n${written} field(s) put in digits`);
if (unsure.length) {
  console.log(`${unsure.length} number hit(s) to decide by hand (fix in --fixes, or leave a word that means something else):`);
  for (const u of unsure) console.log(`  ? ${u}`);
}
if (problems.length) {
  console.log(`\n${problems.length} problem(s):`);
  for (const p of problems) console.log(`  ✗ ${p}`);
}
if (!write) {
  console.log("\ndry run: nothing written (add --write once there are no problems)");
  process.exit(problems.length ? 1 : 0);
}
if (problems.length) {
  console.error("\nnot writing while problems remain");
  process.exit(1);
}

// 5. Split evenly in batch order, numbered after the level's existing parts.
const partCount = Math.ceil(cards.length / MAX_PART);
const lv = level.toLowerCase();
const firstIndex = existingParts.length + 1;
const numbered = partCount > 1 || existingParts.length > 0;
if (existingParts.includes(`tu-moi-${lv}.json`)) {
  console.error(`tu-moi-${lv}.json is unnumbered; rename it tu-moi-${lv}-1.json (panel and test too) before adding parts`);
  process.exit(1);
}
const panelLines: string[] = [];
const testLines: string[] = [];
let start = 0;
for (let p = 0; p < partCount; p += 1) {
  const size = Math.floor(cards.length / partCount) + (p < cards.length % partCount ? 1 : 0);
  const part = cards.slice(start, start + size);
  start += size;
  const n = firstIndex + p;
  const file = numbered ? `tu-moi-${lv}-${n}.json` : `tu-moi-${lv}.json`;
  const name = numbered ? `Từ mới ${level} · phần ${n} (gói bổ sung)` : `Từ mới ${level} (gói bổ sung)`;
  const source = `WordCrawler ${[...new Set(part.map((w) => w._batch))].join(", ")}`;
  const words = part.map(({ _batch, ...w }) => w);
  writeFileSync(resolve(PACK_DIR, file), `${JSON.stringify({ name, meta: { name, source }, words }, null, 1)}\n`);
  console.log(`wrote ${file}: ${words.length} words from ${source}`);
  panelLines.push(`  { file: "${file}", label: "Từ mới · ${level}${numbered ? ` (${n})` : ""}", words: ${words.length} },`);
  testLines.push(`  { file: "${file}", level: "${level}", words: ${words.length} },`);
}

/** Adds the new rows after the last `tu-moi-` row of a list, keeping levels in order. */
function register(path: string, lines: string[]) {
  const source = readFileSync(path, "utf8").split("\n");
  const rows = source.flatMap((line, i) => (/^\s+\{ file: "tu-moi-/.test(line) ? [i] : []));
  if (rows.length === 0) throw new Error(`no tu-moi rows in ${path}`);
  const rank = (line: string) => LEVELS.indexOf(line.match(/tu-moi-([abc][12])/)?.[1]?.toUpperCase() ?? "");
  const after = rows.filter((i) => rank(source[i]!) <= LEVELS.indexOf(level!)).at(-1) ?? rows[0]! - 1;
  source.splice(after + 1, 0, ...lines);
  writeFileSync(path, source.join("\n"));
}
register(PANEL, panelLines);
register(TEST, testLines);
console.log("added to ImportPackPanel EXTRA_PACKS and extra-packs.test EXPECTED; run npx vitest run src/features/vocabulary/lib/__tests__/extra-packs.test.ts");
