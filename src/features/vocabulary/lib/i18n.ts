/**
 * Vietnamese display names for the vocabulary feed's option sheet.
 *
 * The stored identifiers are the contract — topic slugs come from the catalog, and theme
 * and style ids come from the palette collection and the motion presets — so only the
 * LABELS are translated here. The source strings stay English in their own modules
 * because the admin surfaces (export studio, template manager) still read them, and a
 * palette added by an admin has no entry in this map: every lookup takes the source
 * label as a fallback rather than rendering a blank or an id.
 *
 * Exports: TOPIC_LABELS_VI, THEME_LABELS_VI, STYLE_LABELS_VI, DOUYIN_STYLE_LABELS_VI,
 *   POS_LABELS_VI, POS_LABELS_EN, POS_LABELS_BY_LOCALE, topicLabelVi, themeLabelVi,
 *   styleLabelVi, douyinStyleLabelVi, posLabelVi, posLabelEn, posLabelFor
 * Depends on: ./target-language (type)
 */
import type { TargetLocale } from "./target-language";

/** Catalog topic slug → the name shown in the "Chủ đề" picker. */
export const TOPIC_LABELS_VI: Record<string, string> = {
  attention: "Chú ý",
  character: "Tính cách",
  communication: "Giao tiếp",
  daily: "Đời thường",
  emotion: "Cảm xúc",
  thinking: "Suy nghĩ",
  time: "Thời gian",
  work: "Công việc",
};

/** Palette id → a Vietnamese name for the colour story it tells. */
export const THEME_LABELS_VI: Record<string, string> = {
  "midnight-magenta": "Đêm tím hồng",
  "deep-lagoon": "Vịnh nước sâu",
  "forest-ember": "Rừng than hồng",
  "indigo-dusk": "Chàm hoàng hôn",
  "olive-brass": "Ô liu đồng",
  "plum-orchid": "Mận tím lan",
  "slate-cyan": "Xám xanh lơ",
  "obsidian-lime": "Đen obsidian chanh",
  "teal-sunrise": "Cổ vịt bình minh",
  "cobalt-flare": "Cobalt rực",
  "rose-quartz": "Thạch anh hồng",
  "morning-mint": "Bạc hà sớm",
  "azure-linen": "Lam vải lanh",
  "paper-amber": "Giấy hổ phách",
  "apple-frost": "Táo sương",
  "apple-sand": "Táo cát",
  "apple-graphite": "Táo chì",
  "apple-twilight": "Táo chạng vạng",
  "obsidian-vault": "Hầm obsidian",
  "phantom-rose": "Hồng ảo ảnh",
  "ink-wash": "Thủy mặc",
  "midnight-ember": "Đêm lửa tàn",
  "vermillion-jade": "Son ngọc bích",
  "ink-bamboo": "Mực trúc",
  "lotus-gold": "Sen vàng",
  "indigo-porcelain": "Sứ chàm",
  // Douyin dialect (hoa.* only): the Chinese-version pool's own color stories.
  "douyin-neon": "Neon Douyin",
  "guochao-red": "Đỏ quốc triều",
  "neon-night": "Đêm neon",
  "jade-mist": "Sương ngọc bích",
  "ink-gold": "Vàng ánh mực",
  // Eastern artifact palettes (also hoa.* only): deeper cultural color stories.
  "ink-landscape": "Tranh thủy mặc",
  "celadon-blue": "Men ngọc xanh",
  "cinnabar-gold": "Chu sa vàng",
  "porcelain-blue": "Sứ Thanh hoa",
  "plum-blossom": "Mai hoa",
  // Chinese New Year (xuân / Tết) palettes — crimson, temple gold, rice-paper cream.
  "spring-crimson": "Đỏ xuân",
  "hongbao-gold": "Lì xì vàng",
  "lantern-paper-cut": "Đèn lồng giấy",
};

/** Narrative style id → the Vietnamese name of that reveal. */
export const STYLE_LABELS_VI: Record<string, string> = {
  detective: "Thám tử",
  speed: "Tốc độ",
  confession: "Tự sự",
  minimal: "Tối giản",
};

/**
 * The same four style ids under the Douyin dialect wear different motion and
 * different names: mainland short-video grammar instead of the default reveal styles.
 */
export const DOUYIN_STYLE_LABELS_VI: Record<string, string> = {
  detective: "Hồi hộp",
  speed: "Giật theo nhịp",
  confession: "Cảm xúc",
  minimal: "Quốc phong",
};

/**
 * Catalog part-of-speech code → Vietnamese grammar label. The deck stores these as the
 * English abbreviations ("adj", "verb", "noun"), which read as jargon on a Vietnamese
 * page, and the admin can add a code this map has never seen — hence the fallback.
 */
export const POS_LABELS_VI: Record<string, string> = {
  adj: "tính từ",
  adjective: "tính từ",
  adv: "trạng từ",
  adverb: "trạng từ",
  noun: "danh từ",
  v: "động từ",
  verb: "động từ",
  prep: "giới từ",
  preposition: "giới từ",
  conj: "liên từ",
  conjunction: "liên từ",
  pron: "đại từ",
  pronoun: "đại từ",
  phrase: "cụm từ",
  // Word classes the generators started writing with the A1 function words and numbers
  // (WordCrawler A101, 2026-12-03): with them, a card no longer shows its raw code.
  num: "số từ",
  number: "số từ",
  numeral: "số từ",
  det: "từ hạn định",
  determiner: "từ hạn định",
  article: "mạo từ",
  interj: "thán từ",
  interjection: "thán từ",
  exclamation: "thán từ",
  aux: "trợ động từ",
  auxiliary: "trợ động từ",
  modal: "động từ khiếm khuyết",
};

/**
 * Catalog part-of-speech code → full English grammar label ("adj" → "adjective").
 */
export const POS_LABELS_EN: Record<string, string> = {
  adj: "adjective",
  adjective: "adjective",
  adv: "adverb",
  adverb: "adverb",
  noun: "noun",
  v: "verb",
  verb: "verb",
  prep: "preposition",
  preposition: "preposition",
  conj: "conjunction",
  conjunction: "conjunction",
  pron: "pronoun",
  pronoun: "pronoun",
  phrase: "phrase",
  num: "number",
  number: "number",
  numeral: "number",
  det: "determiner",
  determiner: "determiner",
  article: "article",
  interj: "interjection",
  interjection: "interjection",
  exclamation: "interjection",
  aux: "auxiliary verb",
  auxiliary: "auxiliary verb",
  modal: "modal verb",
};

const POS_CANONICAL: Record<string, string> = {
  adjective: "adj",
  adverb: "adv",
  v: "verb",
  preposition: "prep",
  conjunction: "conj",
  pronoun: "pron",
  number: "num",
  numeral: "num",
  determiner: "det",
  interjection: "interj",
  exclamation: "interj",
  auxiliary: "aux",
};

/**
 * Native part-of-speech names for every non-English target deck, keyed by canonical code.
 */
export const POS_LABELS_BY_LOCALE: Record<
  Exclude<TargetLocale, "en">,
  Record<string, string>
> = {
  ko: {
    adj: "형용사",
    adv: "부사",
    noun: "명사",
    verb: "동사",
    prep: "전치사",
    conj: "접속사",
    pron: "대명사",
    phrase: "표현",
    num: "수사",
    det: "관형사",
    article: "관사",
    interj: "감탄사",
    aux: "보조동사",
    modal: "법조동사",
  },
  zh: {
    adj: "形容词",
    adv: "副词",
    noun: "名词",
    verb: "动词",
    prep: "介词",
    conj: "连词",
    pron: "代词",
    phrase: "短语",
    num: "数词",
    det: "限定词",
    article: "冠词",
    interj: "叹词",
    aux: "助动词",
    modal: "情态动词",
  },
  ja: {
    adj: "形容詞",
    adv: "副詞",
    noun: "名詞",
    verb: "動詞",
    prep: "前置詞",
    conj: "接続詞",
    pron: "代名詞",
    phrase: "表現",
    num: "数詞",
    det: "限定詞",
    article: "冠詞",
    interj: "感動詞",
    aux: "助動詞",
    modal: "法助動詞",
  },
  fr: {
    adj: "adjectif",
    adv: "adverbe",
    noun: "nom",
    verb: "verbe",
    prep: "préposition",
    conj: "conjonction",
    pron: "pronom",
    phrase: "locution",
    num: "numéral",
    det: "déterminant",
    article: "article",
    interj: "interjection",
    aux: "auxiliaire",
    modal: "modal",
  },
  de: {
    adj: "Adjektiv",
    adv: "Adverb",
    noun: "Nomen",
    verb: "Verb",
    prep: "Präposition",
    conj: "Konjunktion",
    pron: "Pronomen",
    phrase: "Wendung",
    num: "Numerale",
    det: "Artikelwort",
    article: "Artikel",
    interj: "Interjektion",
    aux: "Hilfsverb",
    modal: "Modalverb",
  },
  es: {
    adj: "adjetivo",
    adv: "adverbio",
    noun: "sustantivo",
    verb: "verbo",
    prep: "preposición",
    conj: "conjunción",
    pron: "pronombre",
    phrase: "locución",
    num: "numeral",
    det: "determinante",
    article: "artículo",
    interj: "interjección",
    aux: "auxiliar",
    modal: "modal",
  },
};

/**
 * Topic name in Vietnamese, falling back to the slug itself.
 * @param topic - Catalog topic slug
 * @returns Display name
 */
export function topicLabelVi(topic: string): string {
  return TOPIC_LABELS_VI[topic] ?? topic;
}

/**
 * Theme name in Vietnamese, falling back to the palette's own label so a newly added
 * palette is never rendered as an id.
 * @param id - Palette id
 * @param fallback - Label from the palette collection
 * @returns Display name
 */
export function themeLabelVi(id: string, fallback: string): string {
  return THEME_LABELS_VI[id] ?? fallback;
}

/**
 * Reveal name in Vietnamese, falling back to the preset's own label.
 * @param id - Narrative style id
 * @param fallback - Label from the style presets
 * @returns Display name
 */
export function styleLabelVi(id: string, fallback: string): string {
  return STYLE_LABELS_VI[id] ?? fallback;
}

/**
 * Reveal name in Vietnamese for the Douyin dialect, falling back to the preset's
 * own label.
 * @param id - Narrative style id
 * @param fallback - Label from the Douyin style presets
 * @returns Display name
 */
export function douyinStyleLabelVi(id: string, fallback: string): string {
  return DOUYIN_STYLE_LABELS_VI[id] ?? fallback;
}

/**
 * Part-of-speech label in Vietnamese, falling back to the stored code so an unknown
 * code still shows something rather than nothing.
 * @param pos - Catalog part-of-speech code
 * @returns Display label
 */
export function posLabelVi(pos: string): string {
  return POS_LABELS_VI[pos.toLowerCase()] ?? pos;
}

/**
 * Full English part-of-speech label, falling back to the stored code when unknown.
 * @param pos - Catalog part-of-speech code
 * @returns Display label
 */
export function posLabelEn(pos: string): string {
  return POS_LABELS_EN[pos.toLowerCase()] ?? pos;
}

/**
 * Native part-of-speech label for a deck's target language, falling back to English
 * (then the raw code) when unknown.
 * @param pos - Catalog part-of-speech code
 * @param locale - Target deck locale
 * @returns Display label in that language
 */
export function posLabelFor(pos: string, locale: TargetLocale): string {
  if (locale === "en") return posLabelEn(pos);
  const lower = pos.toLowerCase();
  const canonical = POS_CANONICAL[lower] ?? lower;
  return POS_LABELS_BY_LOCALE[locale]?.[canonical] ?? posLabelEn(pos);
}
