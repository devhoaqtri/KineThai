/**
 * Recheck generated Chinese and Korean vocabulary packs before or after import.
 *
 * The language entry points live beside their authoring batches:
 *   npx tsx docs/Batches/CHN/recheck-generated.ts [packs...]
 *   npx tsx docs/Batches/KOR/recheck-generated.ts [packs...]
 *
 * This checker deliberately separates deterministic errors from semantic review flags.
 * A script can prove shape, joins, marks, duplicates and level metadata; it can only point
 * an agent at a possibly sensitive scene or a word whose naturalness needs a native review.
 *
 * Exports: runGeneratedPackRecheck
 * Depends on: crawler-ko, crawler-zh, schema
 */

import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { fromKoCrawler, isKoCrawlerCards } from "../../src/features/vocabulary/lib/crawler-ko.ts";
import { fromZhCrawler, isZhCrawlerBatch } from "../../src/features/vocabulary/lib/crawler-zh.ts";
import { normalizeDeck } from "../../src/features/vocabulary/lib/schema.ts";

type Locale = "zh" | "ko";
type Severity = "error" | "warning" | "review";
type Card = Record<string, unknown>;

type Issue = {
  severity: Severity;
  code: string;
  file: string;
  word?: string;
  level?: string;
  index?: number;
  field?: string;
  message: string;
};

type CheckedCard = {
  file: string;
  index: number;
  word: string;
  level: string;
  source: "authoring" | "compiled";
  issueCodes: string[];
  status: "pass" | "review" | "fail";
};

type LoadedFile = {
  absolute: string;
  display: string;
  raw: unknown;
  source: "authoring" | "compiled";
};

type CardContext = {
  file: LoadedFile;
  card: Card;
  index: number;
  level: string;
  result: CheckedCard;
};

type Options = {
  compiled: boolean;
  format: "human" | "json";
  paths: string[];
  reportPath?: string;
  strict: boolean;
};

type CheckerConfig = {
  locale: Locale;
  authoringDir: string;
  compiledDir: string;
  authoringPattern: RegExp;
  rulesVersion: string;
};

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "../..");

const COMMON_REQUIRED = [
  "word",
  "pos",
  "ipa",
  "meaningVi",
  "defVi",
  "leadVi",
  "anticipateVi",
] as const;
const CLUE_FIELDS = ["defVi", "leadVi", "anticipateVi"] as const;
const VI_FIELDS = ["meaningVi", "defVi", "leadVi", "anticipateVi"] as const;
const ZH_SOURCE_KEYS = [
  "word",
  "pos",
  "ipa",
  "meaningVi",
  "defVi",
  "leadVi",
  "anticipateVi",
  "usageEn",
  "usageVi",
  "topics",
  "exams",
  "emphasisVi",
  "toneNoteVi",
  "measureWord",
  "traditional",
  "hanViet",
  "separable",
  "governs",
  "reduplication",
  "collocations",
  "contrast",
] as const;
const ZH_POS = new Set([
  "noun",
  "verb",
  "adj",
  "adv",
  "measure",
  "pronoun",
  "numeral",
  "prep",
  "conj",
  "particle",
  "idiom",
  "phrase",
]);
const ZH_FUNCTION_WORDS = new Set(["了", "着", "过", "的", "得", "地", "吗", "呢", "吧"]);
const KO_CONJUGATING = new Set(["동사", "형용사"]);
const KO_IRREGULAR = new Set(["", "ㅂ", "ㄷ", "ㅅ", "ㅎ", "르", "ㄹ", "으"]);
const ZH_LEVEL = new Map([
  ["HSK1", 1],
  ["HSK2", 2],
  ["HSK3", 3],
  ["HSK4", 4],
  ["HSK5", 5],
  ["HSK6", 6],
  ["HSK7", 7],
  ["HSK8", 7],
  ["HSK9", 7],
]);

const ZH_S1_TERMS = [
  "宗教",
  "佛教",
  "上帝",
  "教堂",
  "寺庙",
  "和尚",
  "祈祷",
  "烧香",
  "迷信",
  "鬼",
  "天堂",
  "地狱",
  "政府",
  "共产党",
  "主席",
  "选举",
  "投票",
  "政策",
  "抗议",
  "革命",
  "边境",
  "领土",
  "主权",
  "移民",
  "签证",
  "护照",
  "难民",
  "自私",
  "贪心",
  "小气",
  "警察",
  "监狱",
  "法院",
  "法官",
  "律师",
  "罚款",
  "小偷",
  "诈骗",
  "腐败",
  "犯罪",
  "葬礼",
  "坟",
  "自杀",
  "杀人",
  "抑郁",
  "精神病",
  "心理治疗",
  "战争",
  "士兵",
  "武器",
  "暴力",
  "裸体",
  "怀孕",
  "流产",
  "毒品",
  "啤酒",
  "白酒",
  "抽烟",
  "赌博",
  "种族",
  "歧视",
  "癌症",
  "疫情",
  "残疾",
  "离婚",
  "丑闻",
  "悲剧",
] as const;
const KO_S1_TERMS = [
  "종교",
  "교회",
  "절",
  "부처",
  "기도",
  "귀신",
  "미신",
  "정부",
  "대통령",
  "선거",
  "투표",
  "정책",
  "시위",
  "혁명",
  "국경",
  "영토",
  "이민",
  "비자",
  "여권",
  "난민",
  "이기적",
  "욕심",
  "경찰",
  "감옥",
  "법원",
  "판사",
  "변호사",
  "도둑",
  "사기",
  "부패",
  "범죄",
  "장례식",
  "무덤",
  "자살",
  "살인",
  "우울증",
  "정신병",
  "전쟁",
  "군인",
  "무기",
  "폭력",
  "임신",
  "낙태",
  "마약",
  "맥주",
  "담배",
  "도박",
  "인종",
  "차별",
  "암",
  "전염병",
  "장애",
  "이혼",
  "스캔들",
  "비극",
] as const;
const VI_S1_TERMS = [
  "tôn giáo",
  "cầu nguyện",
  "mê tín",
  "thiên đường",
  "địa ngục",
  "chính phủ",
  "bầu cử",
  "bỏ phiếu",
  "chính sách",
  "biên giới",
  "lãnh thổ",
  "di cư",
  "nhập cư",
  "hộ chiếu",
  "thị thực",
  "tị nạn",
  "ích kỷ",
  "tham lam",
  "keo kiệt",
  "cảnh sát",
  "nhà tù",
  "tòa án",
  "thẩm phán",
  "luật sư",
  "trộm",
  "lừa đảo",
  "tham nhũng",
  "đám tang",
  "ngôi mộ",
  "tự sát",
  "trầm cảm",
  "tâm thần",
  "chiến tranh",
  "vũ khí",
  "bạo lực",
  "mang thai",
  "phá thai",
  "ma túy",
  "rượu",
  "bia",
  "hút thuốc",
  "cờ bạc",
  "chủng tộc",
  "kỳ thị",
  "ung thư",
  "dịch bệnh",
  "khuyết tật",
  "ly hôn",
  "bê bối",
  "bi kịch",
] as const;

function parseArgs(argv: string[]): Options {
  const options: Options = { compiled: false, format: "human", paths: [], strict: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]!;
    if (arg === "--strict") options.strict = true;
    else if (arg === "--compiled") options.compiled = true;
    else if (arg === "--json") options.format = "json";
    else if (arg === "--report") {
      const value = argv[index + 1];
      if (!value) throw new Error("--report needs a JSON output path");
      options.reportPath = value;
      index += 1;
    } else if (arg === "--help" || arg === "-h") {
      console.log(
        "Usage: recheck-generated.ts [pack.json ...] [--compiled] [--strict] [--json] [--report report.json]",
      );
      process.exit(0);
    } else if (arg.startsWith("-")) throw new Error(`Unknown option: ${arg}`);
    else options.paths.push(arg);
  }
  return options;
}

function listJson(dir: string, pattern: RegExp): string[] {
  return readdirSync(dir)
    .filter((name) => pattern.test(name))
    .map((name) => join(dir, name))
    .sort((left, right) => left.localeCompare(right, "en", { numeric: true }));
}

function displayPath(path: string): string {
  const local = relative(repoRoot, path);
  return local.startsWith("..") ? path : local;
}

function loadFiles(config: CheckerConfig, options: Options, issues: Issue[]): LoadedFile[] {
  let paths = options.paths.map((path) => (isAbsolute(path) ? path : resolve(process.cwd(), path)));
  if (!paths.length) {
    const authored = listJson(config.authoringDir, config.authoringPattern);
    paths =
      options.compiled || !authored.length ? listJson(config.compiledDir, /\.json$/) : authored;
  }
  const loaded: LoadedFile[] = [];
  for (const absolute of paths) {
    try {
      if (!statSync(absolute).isFile()) throw new Error("not a file");
      const raw = JSON.parse(readFileSync(absolute, "utf8")) as unknown;
      const source = isZhCrawlerBatch(raw) || isKoCrawlerCards(raw) ? "authoring" : "compiled";
      loaded.push({ absolute, display: displayPath(absolute), raw, source });
    } catch (error) {
      issues.push({
        severity: "error",
        code: "file-read",
        file: displayPath(absolute),
        message: error instanceof Error ? error.message : "could not read JSON",
      });
    }
  }
  return loaded;
}

function text(card: Card, key: string): string {
  return typeof card[key] === "string" ? (card[key] as string).trim() : "";
}

function issue(
  issues: Issue[],
  context: CardContext,
  severity: Severity,
  code: string,
  message: string,
  field?: string,
): void {
  const found: Issue = {
    severity,
    code,
    file: context.file.display,
    word: text(context.card, "word") || undefined,
    level: context.level || undefined,
    index: context.index,
    field,
    message,
  };
  issues.push(found);
  context.result.issueCodes.push(code);
}

function count(text: string, needle: string): number {
  return text.split(needle).length - 1;
}

function visibleMarks(value: string): string[] {
  return [...value.matchAll(/\/([^/]+)\//g)].map((match) => match[1]!.trim());
}

function plainMark(value: string): string {
  return value
    .replace(/[_=]/g, " ")
    .replace(/\|/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLocaleLowerCase("vi");
}

function normalizedVi(value: string): string {
  return value
    .normalize("NFC")
    .replace(/[\/_=|]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLocaleLowerCase("vi");
}

function nestedStrings(card: Card): { field: string; value: string }[] {
  const found: { field: string; value: string }[] = [];
  const walk = (value: unknown, field: string): void => {
    if (typeof value === "string") found.push({ field, value });
    else if (Array.isArray(value)) value.forEach((item, index) => walk(item, `${field}[${index}]`));
    else if (value && typeof value === "object")
      Object.entries(value as Record<string, unknown>).forEach(([key, item]) =>
        walk(item, field ? `${field}.${key}` : key),
      );
  };
  walk(card, "");
  return found;
}

function usageOf(card: Card): { en: string; vi: string; fill: string } {
  const usage = Array.isArray(card.usage) ? card.usage[0] : null;
  if (usage && typeof usage === "object") {
    const row = usage as Record<string, unknown>;
    return {
      en: typeof row.en === "string" ? row.en.trim() : "",
      vi: typeof row.vi === "string" ? row.vi.trim() : "",
      fill: typeof row.fill === "string" ? row.fill.trim() : "",
    };
  }
  return { en: text(card, "usageEn"), vi: text(card, "usageVi"), fill: text(card, "blankKo") };
}

function checkCommon(context: CardContext, locale: Locale, issues: Issue[]): void {
  const { card, file } = context;
  for (const field of COMMON_REQUIRED) {
    if (!text(card, field))
      issue(issues, context, "error", "required-field", `${field} is empty`, field);
  }
  const word = text(card, "word");
  if (word && word !== word.normalize("NFC"))
    issue(issues, context, "error", "unicode-nfc", "headword is not NFC-normalized", "word");
  if (/\p{Cc}|\p{Cf}/u.test(word))
    issue(
      issues,
      context,
      "error",
      "invisible-character",
      "headword contains a control or format character",
      "word",
    );

  const usage = usageOf(card);
  const gaps = count(usage.en, "_____");
  if (gaps !== 1)
    issue(
      issues,
      context,
      "error",
      "answer-gap",
      `example has ${gaps} five-underscore gaps; expected exactly one`,
      file.source === "authoring" ? "usageEn" : "usage[0].en",
    );
  const withoutGap = usage.en.replace("_____", "");
  const wrongRuns = withoutGap.match(/_{2,}/g) ?? [];
  if (wrongRuns.length)
    issue(
      issues,
      context,
      "error",
      "answer-gap-width",
      "example contains an underscore run that is not exactly five characters",
      file.source === "authoring" ? "usageEn" : "usage[0].en",
    );
  if (word && usage.en.includes(word))
    issue(
      issues,
      context,
      "review",
      "answer-leak-review",
      "the complete headword also appears outside the gap; verify that this is an intentional homograph",
      file.source === "authoring" ? "usageEn" : "usage[0].en",
    );
  if (!usage.vi)
    issue(
      issues,
      context,
      "error",
      "usage-translation",
      "Vietnamese example translation is empty",
      file.source === "authoring" ? "usageVi" : "usage[0].vi",
    );

  for (const field of CLUE_FIELDS) {
    const value = text(card, field);
    const marks = visibleMarks(value);
    const slashCount = count(value, "/");
    if (slashCount % 2)
      issue(issues, context, "error", "highlight-slash", "highlight has an unmatched slash", field);
    if (marks.length > 1)
      issue(issues, context, "error", "highlight-count", "clue has more than one highlight", field);
    if (!marks.length)
      issue(
        issues,
        context,
        file.source === "authoring" ? "error" : "warning",
        "highlight-missing",
        "generated clue has no authored highlight",
        field,
      );
    for (const mark of marks) {
      if (!mark || /\s/.test(mark))
        issue(
          issues,
          context,
          "error",
          "highlight-shape",
          "highlight must be one joined word or one pivot syllable",
          field,
        );
    }
  }

  const emphasis = card.emphasisVi;
  if (file.source === "authoring") {
    if (!Array.isArray(emphasis) || emphasis.length !== 3)
      issue(
        issues,
        context,
        "error",
        "emphasis-count",
        "emphasisVi must contain exactly three entries",
        "emphasisVi",
      );
    else {
      CLUE_FIELDS.forEach((field, index) => {
        const mark = visibleMarks(text(card, field))[0];
        const listed = typeof emphasis[index] === "string" ? emphasis[index] : "";
        if (mark && plainMark(mark) !== plainMark(listed))
          issue(
            issues,
            context,
            "error",
            "emphasis-mismatch",
            `emphasisVi[${index}] does not repeat ${field}'s mark`,
            "emphasisVi",
          );
      });
    }
  }

  for (const field of VI_FIELDS) {
    const value = text(card, field);
    const leaked =
      locale === "zh"
        ? /\p{Script=Han}/u.test(value)
        : /[\p{Script=Hangul}\p{Script=Han}]/u.test(value);
    if (leaked)
      issue(
        issues,
        context,
        "error",
        "target-script-in-vietnamese",
        `${field} contains ${locale === "zh" ? "Han" : "Korean/Han"} text`,
        field,
      );
    const unmarked = value.replaceAll("/", "");
    if (/(^|[^\p{L}\p{N}])[_=]|[_=]($|[^\p{L}\p{N}])|[_=]{2,}/u.test(unmarked))
      issue(
        issues,
        context,
        "error",
        "malformed-join",
        `${field} has a dangling or repeated join marker`,
        field,
      );
  }
}

function checkS1(context: CardContext, locale: Locale, issues: Issue[]): void {
  const targetTerms = locale === "zh" ? ZH_S1_TERMS : KO_S1_TERMS;
  const seen = new Set<string>();
  const koreanSuffix =
    /^(?:은|는|이|가|을|를|의|에|에서|에게|으로|로|와|과|도|만|부터|까지|이다|입니다|이었다|였다|하다|해요|합니다|했다|하는|한|할)$/u;
  for (const { field, value } of nestedStrings(context.card)) {
    if (/^(ipa|id|shareCode|initial|hanViet\.reading)/.test(field)) continue;
    for (const term of targetTerms) {
      const targetMatch =
        locale === "zh"
          ? value.includes(term)
          : [...value.matchAll(/\p{Script=Hangul}+/gu)].some((match) => {
              const token = match[0];
              return (
                token === term ||
                (token.startsWith(term) && koreanSuffix.test(token.slice(term.length)))
              );
            });
      if (!targetMatch) continue;
      const key = `target:${term}`;
      if (seen.has(key)) continue;
      seen.add(key);
      issue(
        issues,
        context,
        "review",
        `${locale}-s1-target-review`,
        `possible S1 term “${term}” needs sense and scene review`,
        field,
      );
    }
    const normalized = normalizedVi(value);
    for (const term of VI_S1_TERMS) {
      const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (!new RegExp(`(?:^|\\s)${escaped}(?:$|\\s)`, "u").test(normalized)) continue;
      const key = `vi:${term}`;
      if (seen.has(key)) continue;
      seen.add(key);
      issue(
        issues,
        context,
        "review",
        `${locale}-s1-vi-review`,
        `possible Vietnamese S1 term “${term}” needs context review`,
        field,
      );
    }
  }
}

function loadChineseLevels(compiledDir: string): Map<string, number> {
  const levels = new Map<string, number>();
  for (const path of listJson(compiledDir, /\.json$/)) {
    const raw = JSON.parse(readFileSync(path, "utf8")) as { words?: Card[] };
    for (const card of raw.words ?? []) {
      const word = text(card, "word");
      const level = ZH_LEVEL.get(text(card, "level"));
      if (!word || !level) continue;
      levels.set(word, Math.min(levels.get(word) ?? level, level));
    }
  }
  return levels;
}

function chineseTokens(example: string): string[] {
  return [...example.matchAll(/\p{Script=Han}(?:_\p{Script=Han})*|\p{Script=Han}/gu)].map((match) =>
    match[0].replaceAll("_", ""),
  );
}

function checkChinese(
  context: CardContext,
  issues: Issue[],
  levelMap: Map<string, number>,
  exclusions: Set<string>,
): void {
  const { card, file, level } = context;
  const word = text(card, "word");
  if (word && !/^\p{Script=Han}+$/u.test(word))
    issue(
      issues,
      context,
      "error",
      "zh-headword-script",
      "Chinese headword must contain Han characters only",
      "word",
    );
  if (!ZH_LEVEL.has(level))
    issue(issues, context, "error", "zh-level", `invalid Chinese level “${level}”`, "level");
  if (exclusions.has(word))
    issue(
      issues,
      context,
      "error",
      "zh-excluded-generated",
      "headword also appears in sensitive-exclusions.json",
      "word",
    );

  const pinyin = text(card, "ipa");
  if (/\d/.test(pinyin) || !/^[\p{Script=Latin}\p{M}\s'’.-]+$/u.test(pinyin))
    issue(
      issues,
      context,
      "error",
      "zh-pinyin",
      "pinyin must use Latin letters and tone marks, never tone digits",
      "ipa",
    );

  if (file.source === "authoring") {
    const keys = Object.keys(card);
    for (const key of ZH_SOURCE_KEYS) {
      if (!keys.includes(key))
        issue(issues, context, "error", "zh-source-key", `missing Chinese source key ${key}`, key);
    }
    for (const key of keys) {
      if (!(ZH_SOURCE_KEYS as readonly string[]).includes(key))
        issue(
          issues,
          context,
          "error",
          "zh-source-extra-key",
          `unexpected Chinese source key ${key}`,
          key,
        );
    }
    if (!ZH_POS.has(text(card, "pos")))
      issue(
        issues,
        context,
        "error",
        "zh-pos",
        `unsupported Chinese part of speech “${text(card, "pos")}”`,
        "pos",
      );
    if (!Array.isArray(card.exams) || card.exams.length)
      issue(issues, context, "error", "zh-exams", "Chinese exams must be an empty array", "exams");
  }

  const usage = usageOf(card).en;
  if (/\s/.test(usage))
    issue(
      issues,
      context,
      "error",
      "zh-example-space",
      "Chinese example must not contain spaces",
      file.source === "authoring" ? "usageEn" : "usage[0].en",
    );
  if (/[\/=|]/.test(usage))
    issue(
      issues,
      context,
      "error",
      "zh-example-marker",
      "Chinese example may use only single underscores as word joins",
      file.source === "authoring" ? "usageEn" : "usage[0].en",
    );
  if (/[,.!?]/.test(usage))
    issue(
      issues,
      context,
      "warning",
      "zh-punctuation",
      "Chinese example uses ASCII punctuation instead of full-width punctuation",
      file.source === "authoring" ? "usageEn" : "usage[0].en",
    );
  const visibleLength = Array.from(usage.replace(/_+/g, "")).filter((char) =>
    /[\p{L}\p{N}]/u.test(char),
  ).length;
  if (visibleLength > 20)
    issue(
      issues,
      context,
      "error",
      "zh-example-length",
      `Chinese example has ${visibleLength} characters; maximum is 20`,
      file.source === "authoring" ? "usageEn" : "usage[0].en",
    );

  const ceiling = ZH_LEVEL.get(level);
  if (ceiling) {
    for (const token of chineseTokens(usage)) {
      if (ZH_FUNCTION_WORDS.has(token)) continue;
      if (/^[一二两三四五六七八九十百千万零〇]+$/u.test(token)) continue;
      const tokenLevel = levelMap.get(token);
      if (tokenLevel && tokenLevel > ceiling)
        issue(
          issues,
          context,
          "error",
          "zh-level-ceiling",
          `example word ${token} is HSK${tokenLevel}, above ${level}`,
          file.source === "authoring" ? "usageEn" : "usage[0].en",
        );
      else if (token.length > 1 && !tokenLevel)
        issue(
          issues,
          context,
          "review",
          "zh-level-unknown",
          `joined example word ${token} is not in the compiled HSK index`,
          file.source === "authoring" ? "usageEn" : "usage[0].en",
        );
    }
  }

  if (file.source !== "authoring") return;
  const measure = card.measureWord;
  if (measure && typeof measure === "object") {
    const value = measure as Record<string, unknown>;
    const mw = typeof value.mw === "string" ? value.mw : "";
    const example = typeof value.example === "string" ? value.example : "";
    if (text(card, "pos") !== "noun")
      issue(
        issues,
        context,
        "error",
        "zh-measure-pos",
        "measureWord is present on a non-noun",
        "measureWord",
      );
    if (!mw || !example.includes(mw) || !example.includes(word))
      issue(
        issues,
        context,
        "error",
        "zh-measure-example",
        "measureWord.example must contain both the measure word and headword",
        "measureWord",
      );
  }
  const collocations = card.collocations;
  if (collocations !== null && collocations !== undefined) {
    if (!Array.isArray(collocations) || collocations.length < 1 || collocations.length > 4)
      issue(
        issues,
        context,
        "error",
        "zh-collocation-count",
        "collocations must be null or contain 1–4 rows",
        "collocations",
      );
    else
      collocations.forEach((row, index) => {
        const pair = row && typeof row === "object" ? (row as Record<string, unknown>) : {};
        const zh = typeof pair.zh === "string" ? pair.zh.trim() : "";
        const vi = typeof pair.vi === "string" ? pair.vi.trim() : "";
        const length = Array.from(zh).filter((char) => /\p{Script=Han}/u.test(char)).length;
        if (!zh.includes(word) || length < 2 || length > 8 || !vi)
          issue(
            issues,
            context,
            "error",
            "zh-collocation-shape",
            `collocations[${index}] must contain the headword, 2–8 Han characters and a Vietnamese gloss`,
            `collocations[${index}]`,
          );
      });
  }
  const separable = card.separable;
  if (separable && typeof separable === "object") {
    const split = String((separable as Record<string, unknown>).split ?? "");
    let cursor = 0;
    const ordered = Array.from(word).every((char) => {
      const at = split.indexOf(char, cursor);
      if (at < 0) return false;
      cursor = at + char.length;
      return true;
    });
    if (!new Set(["verb", "phrase"]).has(text(card, "pos")) || !ordered)
      issue(
        issues,
        context,
        "error",
        "zh-separable",
        "separable split must be a verb example containing the headword characters in order",
        "separable",
      );
  }
}

function checkKorean(context: CardContext, issues: Issue[]): void {
  const { card, file, level } = context;
  const word = text(card, "word");
  if (word && !/\p{Script=Hangul}/u.test(word))
    issue(
      issues,
      context,
      "error",
      "ko-headword-script",
      "Korean headword must contain Hangul",
      "word",
    );
  if (!/^TOPIK[1-6]$/.test(level))
    issue(issues, context, "error", "ko-level", `invalid Korean level “${level}”`, "level");
  const usage = usageOf(card);
  if (usage.en && !/\p{Script=Hangul}/u.test(usage.en))
    issue(
      issues,
      context,
      "error",
      "ko-example-script",
      "Korean example must contain Hangul",
      file.source === "authoring" ? "usageEn" : "usage[0].en",
    );
  if (/[\/_=|]/.test(usage.en.replace("_____", "")))
    issue(
      issues,
      context,
      "error",
      "ko-example-marker",
      "Korean example cannot contain layout or highlight markers",
      file.source === "authoring" ? "usageEn" : "usage[0].en",
    );
  if (usage.fill && !/\p{Script=Hangul}/u.test(usage.fill))
    issue(
      issues,
      context,
      "error",
      "ko-fill-script",
      "Korean inflected fill must contain Hangul",
      file.source === "authoring" ? "blankKo" : "usage[0].fill",
    );

  if (file.source === "authoring") {
    const classKo = text(card, "classKo");
    if (!classKo)
      issue(
        issues,
        context,
        "error",
        "ko-class",
        "classKo is required in a Korean crawler card",
        "classKo",
      );
    if (KO_CONJUGATING.has(classKo)) {
      if (!word.endsWith("다"))
        issue(
          issues,
          context,
          "error",
          "ko-dictionary-form",
          `${classKo} headword must use the -다 dictionary form`,
          "word",
        );
      for (const field of ["politeKo", "banmalKo", "formalKo"])
        if (!text(card, field))
          issue(
            issues,
            context,
            "error",
            "ko-conjugation",
            `${field} is required for ${classKo}`,
            field,
          );
    }
    const irregular = text(card, "irregularKo");
    if (!KO_IRREGULAR.has(irregular))
      issue(
        issues,
        context,
        "error",
        "ko-irregular",
        `unknown irregularKo value “${irregular}”`,
        "irregularKo",
      );
    const pron = text(card, "pronKo");
    if (pron && !/^\[[^\]]+\]$/.test(pron))
      issue(
        issues,
        context,
        "warning",
        "ko-pronunciation",
        "pronKo should be enclosed in square brackets",
        "pronKo",
      );
    if (!usage.fill)
      issue(
        issues,
        context,
        "error",
        "ko-blank-fill",
        "blankKo is required so the example can restore the inflected answer",
        "blankKo",
      );
  } else {
    const chars = Array.from(word).filter((char) => /\p{Script=Hangul}/u.test(char)).length;
    if (typeof card.chars === "number" && card.chars !== chars)
      issue(
        issues,
        context,
        "error",
        "ko-char-count",
        `chars is ${String(card.chars)}, expected ${chars} Hangul blocks`,
        "chars",
      );
    if (typeof card.initial === "string" && card.initial !== Array.from(word)[0])
      issue(
        issues,
        context,
        "error",
        "ko-initial",
        "initial does not match the first headword block",
        "initial",
      );
  }
}

function cardsFrom(file: LoadedFile, locale: Locale, issues: Issue[]): CardContext[] {
  const contexts: CardContext[] = [];
  if (locale === "zh" && isZhCrawlerBatch(file.raw)) {
    for (const [level, cards] of Object.entries(file.raw))
      cards.forEach((card, index) => {
        const result: CheckedCard = {
          file: file.display,
          index,
          word: text(card, "word"),
          level,
          source: "authoring",
          issueCodes: [],
          status: "pass",
        };
        contexts.push({ file, card, index, level, result });
      });
    try {
      normalizeDeck(fromZhCrawler(file.raw));
    } catch (error) {
      issues.push({
        severity: "error",
        code: "schema",
        file: file.display,
        message: error instanceof Error ? error.message : "Chinese pack does not normalize",
      });
    }
    return contexts;
  }
  if (locale === "ko" && isKoCrawlerCards(file.raw)) {
    const match = /(?:^|[^a-z0-9])k([1-6])\d{2}(?=[^a-z0-9]|$)/i.exec(basename(file.absolute));
    if (!match) {
      issues.push({
        severity: "error",
        code: "ko-filename",
        file: file.display,
        message: "Korean authoring pack needs a K101-style filename",
      });
      return contexts;
    }
    const level = `TOPIK${match[1]}`;
    file.raw.forEach((card, index) => {
      const result: CheckedCard = {
        file: file.display,
        index,
        word: text(card, "word"),
        level,
        source: "authoring",
        issueCodes: [],
        status: "pass",
      };
      contexts.push({ file, card, index, level, result });
    });
    try {
      const converted = fromKoCrawler([{ name: basename(file.absolute), cards: file.raw }]);
      normalizeDeck({ meta: converted.meta, words: converted.words });
    } catch (error) {
      issues.push({
        severity: "error",
        code: "schema",
        file: file.display,
        message: error instanceof Error ? error.message : "Korean pack does not normalize",
      });
    }
    return contexts;
  }
  if (
    file.raw &&
    typeof file.raw === "object" &&
    Array.isArray((file.raw as { words?: unknown }).words)
  ) {
    const words = (file.raw as { words: Card[] }).words;
    try {
      normalizeDeck(file.raw);
    } catch (error) {
      issues.push({
        severity: "error",
        code: "schema",
        file: file.display,
        message: error instanceof Error ? error.message : "compiled pack does not normalize",
      });
    }
    words.forEach((card, index) => {
      const level = text(card, "level");
      const result: CheckedCard = {
        file: file.display,
        index,
        word: text(card, "word"),
        level,
        source: "compiled",
        issueCodes: [],
        status: "pass",
      };
      contexts.push({ file, card, index, level, result });
    });
    return contexts;
  }
  issues.push({
    severity: "error",
    code: "pack-shape",
    file: file.display,
    message: `not a recognized ${locale === "zh" ? "Chinese" : "Korean"} authoring or compiled pack`,
  });
  return contexts;
}

function checkFileLevel(context: CardContext, locale: Locale, issues: Issue[]): void {
  const name = basename(context.file.absolute).toLowerCase();
  if (context.file.source !== "compiled") return;
  if (locale === "ko") {
    const match = /^topik-([1-6])\.json$/.exec(name);
    if (match && context.level !== `TOPIK${match[1]}`)
      issue(
        issues,
        context,
        "error",
        "ko-file-level",
        `${context.level} card is stored in ${name}`,
        "level",
      );
  } else {
    const match = /^hsk(\d)(?:-9)?-/.exec(name);
    if (match && ZH_LEVEL.get(context.level) !== Number(match[1]))
      issue(
        issues,
        context,
        "error",
        "zh-file-level",
        `${context.level} card is stored in ${name}`,
        "level",
      );
  }
}

function exclusionSet(config: CheckerConfig): Set<string> {
  if (config.locale !== "zh") return new Set();
  const path = join(config.authoringDir, "sensitive-exclusions.json");
  try {
    const raw = JSON.parse(readFileSync(path, "utf8")) as unknown;
    const rows = Array.isArray(raw) ? raw : [];
    return new Set(
      rows.flatMap((row) =>
        row && typeof row === "object" && typeof (row as { word?: unknown }).word === "string"
          ? [(row as { word: string }).word]
          : [],
      ),
    );
  } catch {
    return new Set();
  }
}

function printHuman(report: ReturnType<typeof buildReport>): void {
  console.log(
    `${report.locale.toUpperCase()} generated-pack recheck (${report.rulesVersion}): ` +
      `${report.summary.cards} cards in ${report.summary.files} files — ` +
      `${report.summary.errors} errors, ${report.summary.warnings} warnings, ${report.summary.review} review flags.`,
  );
  const limit = 250;
  for (const found of report.issues.slice(0, limit)) {
    const at = [
      found.file,
      found.word && `${found.word}${found.level ? `/${found.level}` : ""}`,
      found.field,
    ]
      .filter(Boolean)
      .join(":");
    console.log(`${found.severity.toUpperCase()} ${found.code} ${at} — ${found.message}`);
  }
  if (report.issues.length > limit)
    console.log(
      `… ${report.issues.length - limit} more findings omitted; use --report <file.json> for the complete per-word report.`,
    );
  if (!report.issues.length) console.log("Every generated word passed the automated checks.");
}

function buildReport(
  config: CheckerConfig,
  files: LoadedFile[],
  cards: CheckedCard[],
  issues: Issue[],
) {
  const errors = issues.filter((found) => found.severity === "error").length;
  const warnings = issues.filter((found) => found.severity === "warning").length;
  const review = issues.filter((found) => found.severity === "review").length;
  return {
    schemaVersion: 1,
    locale: config.locale,
    rulesVersion: config.rulesVersion,
    generatedAt: new Date().toISOString(),
    summary: { files: files.length, cards: cards.length, errors, warnings, review },
    files: files.map((file) => ({ path: file.display, source: file.source })),
    cards,
    issues,
  };
}

export function runGeneratedPackRecheck(config: CheckerConfig, argv = process.argv.slice(2)): void {
  const options = parseArgs(argv);
  const issues: Issue[] = [];
  const files = loadFiles(config, options, issues);
  const contexts = files.flatMap((file) => cardsFrom(file, config.locale, issues));
  const levels =
    config.locale === "zh" ? loadChineseLevels(config.compiledDir) : new Map<string, number>();
  const exclusions = exclusionSet(config);
  const words = new Map<string, CardContext>();
  const ids = new Map<string, CardContext>();

  for (const context of contexts) {
    checkCommon(context, config.locale, issues);
    checkFileLevel(context, config.locale, issues);
    checkS1(context, config.locale, issues);
    if (config.locale === "zh") checkChinese(context, issues, levels, exclusions);
    else checkKorean(context, issues);

    const word = text(context.card, "word").normalize("NFC");
    const previous = words.get(word);
    if (word && previous)
      issue(
        issues,
        context,
        "error",
        "duplicate-headword",
        `headword already appears in ${previous.file.display} at index ${previous.index}`,
        "word",
      );
    else if (word) words.set(word, context);
    const id = text(context.card, "id");
    const previousId = ids.get(id);
    if (id && previousId)
      issue(
        issues,
        context,
        "error",
        "duplicate-id",
        `id already appears on ${text(previousId.card, "word")}`,
        "id",
      );
    else if (id) ids.set(id, context);
  }

  for (const context of contexts) {
    const own = issues.filter(
      (found) =>
        found.file === context.file.display &&
        found.index === context.index &&
        found.word === (text(context.card, "word") || undefined),
    );
    context.result.issueCodes = [...new Set(own.map((found) => found.code))];
    context.result.status = own.some((found) => found.severity === "error")
      ? "fail"
      : own.length
        ? "review"
        : "pass";
  }

  const report = buildReport(
    config,
    files,
    contexts.map((context) => context.result),
    issues,
  );
  if (options.reportPath) {
    const path = isAbsolute(options.reportPath)
      ? options.reportPath
      : resolve(process.cwd(), options.reportPath);
    writeFileSync(path, `${JSON.stringify(report, null, 2)}\n`);
  }
  if (options.format === "json") console.log(JSON.stringify(report, null, 2));
  else printHuman(report);

  const failed =
    report.summary.errors > 0 ||
    (options.strict && report.summary.warnings + report.summary.review > 0);
  if (failed) process.exitCode = 1;
}

export function defaultCheckerConfig(locale: Locale): CheckerConfig {
  if (locale === "zh")
    return {
      locale,
      authoringDir: join(repoRoot, "docs/Batches/CHN"),
      compiledDir: join(repoRoot, "src/features/vocabulary/data/zh"),
      authoringPattern: /^hsk(?:[1-6]|7-9)-v43-\d+\.json$/i,
      rulesVersion: "v4.3-zh",
    };
  return {
    locale,
    authoringDir: join(repoRoot, "docs/Batches/KOR"),
    compiledDir: join(repoRoot, "src/features/vocabulary/data/ko"),
    authoringPattern: /^(?:K[1-6]\d{2}|topik-[1-6])\.json$/i,
    rulesVersion: "v1-ko",
  };
}
