/**
 * Keep the Korean review decks beside their checker identical to the files readers receive.
 *
 * Usage: npm run check:generated:ko:parity
 * Depends on: docs/Batches/KOR/topik-*.json, src/features/vocabulary/data/ko/topik-*.json
 */

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
let failures = 0;

for (let level = 1; level <= 6; level += 1) {
  const name = `topik-${level}.json`;
  const review = readFileSync(resolve(root, "docs/Batches/KOR", name), "utf8");
  const served = readFileSync(resolve(root, "src/features/vocabulary/data/ko", name), "utf8");
  if (review === served) {
    console.log(`OK — ${name} review copy matches the served deck`);
    continue;
  }
  failures += 1;
  console.error(`FAIL — ${name} differs between docs/Batches/KOR and served data`);
}

if (failures) {
  console.error(`\n${failures} Korean review deck${failures === 1 ? "" : "s"} drifted.`);
  process.exitCode = 1;
} else {
  console.log("\nAll six Korean review decks match their served copies.");
}
