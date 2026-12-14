import { TEACHER_CLUE_PHOTOS } from "./picture-clues";

export const MIN_TEACHER_PAGES = 4;
export const MAX_TEACHER_PAGES = 8;

type Field = {
  label: string;
  sample: string;
  max: number;
  optional?: boolean;
  lines?: number;
  choices?: readonly { value: string; label: string }[];
};

const template = (
  label: string,
  summary: string,
  palette: string,
  fields: Record<string, Field>,
) => ({ label, summary, palette, version: 1 as const, fields });

// The version identifies a content contract, not a DB column or a style revision.
export const TEACHER_TEMPLATES = {
  kinetic: template("Kinetic Text", "Words enter in sequence", "deep-lagoon", {
    text: { label: "Text", sample: "Small steps make big changes.", max: 120, lines: 2 },
    emphasis: { label: "Emphasis", sample: "changes", max: 36, optional: true },
    entrance: {
      label: "Entrance",
      sample: "slide",
      max: 10,
      choices: [
        { value: "slide", label: "Slide" },
        { value: "fade", label: "Fade" },
        { value: "scale", label: "Scale" },
        { value: "blur", label: "Soft focus" },
      ],
    },
  }),
  compare: template("Compare", "Two expressions in contrast", "morning-mint", {
    first: { label: "First expression", sample: "Borrow a book", max: 50 },
    second: { label: "Second expression", sample: "Lend a book", max: 50 },
    note: {
      label: "Short note",
      sample: "Borrow là mượn của ai, lend là cho ai mượn.",
      max: 116,
      lines: 2,
      optional: true,
    },
  }),
  correction: template("Correction", "One mark, one in-place fix", "plum-orchid", {
    before: { label: "Before the edit", sample: "She arrived ", max: 45, optional: true },
    wrong: { label: "Marked text", sample: "to", max: 30, optional: true },
    right: { label: "Replacement", sample: "at", max: 30, optional: true },
    after: { label: "After the edit", sample: " the station early.", max: 45, optional: true },
    reason: {
      label: "Explanation",
      sample: "Dùng at khi đến một nơi cụ_thể như nhà_ga.",
      max: 120,
      lines: 2,
    },
    example: { label: "Another example", sample: "We arrived at the airport early.", max: 80 },
  }),
  translation: template("Translation Flip", "English turns into Vietnamese", "midnight-magenta", {
    text: { label: "English sentence", sample: "The library opens at eight.", max: 110, lines: 2 },
    translation: {
      label: "Vietnamese rendering",
      sample: "Thư_viện mở cửa lúc 8 giờ.",
      max: 140,
      lines: 2,
    },
  }),
  spin: template("Slot Spin", "A phrase reel lands on ?", "cobalt-flare", {
    before: { label: "Before the slot", sample: "", max: 28, optional: true },
    after: { label: "After the slot", sample: "a decision", max: 28, optional: true },
    options: { label: "Options, one per line", sample: "make\ndo\ntake\nhave", max: 110, lines: 4 },
    look: {
      label: "Reel style",
      sample: "collocation",
      max: 14,
      choices: [
        { value: "collocation", label: "Collocation" },
        { value: "phrasal", label: "Phrasal verb" },
      ],
    },
  }),
  clue: template("Clue Reveal", "Read a clue, then see the answer", "teal-sunrise", {
    clue: { label: "Clue", sample: "A book that tells you what words mean.", max: 105, lines: 2 },
    answer: { label: "Answer", sample: "dictionary", max: 40 },
  }),
  gap: template("Fill the Gap", "A blank fills in place", "forest-ember", {
    before: { label: "Before the gap", sample: "It depends", max: 50, optional: true },
    answer: { label: "Missing text", sample: "on", max: 24 },
    after: { label: "After the gap", sample: "the weather.", max: 50, optional: true },
    note: { label: "Short note", sample: "Nhớ cả cụm depend on nhé.", max: 96, optional: true },
  }),
  spelling: template("Spelling Build", "Letters arrive one at a time", "rose-quartz", {
    word: { label: "Word", sample: "necessary", max: 24 },
    note: { label: "Spelling note", sample: "Nhớ 1 chữ c, 2 chữ s nhé.", max: 96, optional: true },
  }),
  listen: template("Listen and Reveal", "Hear a phrase before reading it", "slate-cyan", {
    text: {
      label: "Spoken line",
      sample: "Could you save me a seat?",
      max: 110,
      lines: 2,
    },
    meaning: {
      label: "Vietnamese meaning",
      sample: "Bạn giữ chỗ giúp mình được không?",
      max: 120,
      optional: true,
      lines: 2,
    },
    voice: {
      label: "Voice accent",
      sample: "en-US",
      max: 5,
      choices: [
        { value: "en-US", label: "American English" },
        { value: "en-GB", label: "British English" },
      ],
    },
  }),
  family: template("Word Family", "Forms build from one root", "olive-brass", {
    root: { label: "Base word", sample: "decide", max: 30 },
    forms: {
      label: "Related forms, one word | label per line",
      sample: "decision | danh_từ\ndecisive | tính_từ\nindecisive | tính_từ",
      max: 164,
      lines: 4,
    },
  }),
  picture: template("Picture Clue", "See the image, then the answer", "indigo-dusk", {
    photo: {
      label: "Picture",
      sample: "road",
      max: 20,
      choices: TEACHER_CLUE_PHOTOS.map(({ id, label }) => ({ value: id, label })),
    },
    clue: {
      label: "Clue",
      sample: "A line of peaks stretching into the distance.",
      max: 95,
      lines: 2,
    },
    answer: { label: "Answer", sample: "mountain range", max: 42 },
  }),
};

export type TeacherTemplateId = keyof typeof TEACHER_TEMPLATES;
export const TEACHER_TEMPLATE_IDS = Object.keys(TEACHER_TEMPLATES) as TeacherTemplateId[];
export type TeacherPageDraft = {
  id: string;
  template: TeacherTemplateId;
  version: 1;
  fields: Record<string, string>;
};

export type TeacherLessonDraft = { title: string; pages: TeacherPageDraft[] };

/** Drafts can start with one scene. A lesson needs a complete playable sequence. */
export function teacherLessonIssue(lesson: TeacherLessonDraft): string | null {
  if (lesson.pages.length < MIN_TEACHER_PAGES || lesson.pages.length > MAX_TEACHER_PAGES) {
    return `Use ${MIN_TEACHER_PAGES} to ${MAX_TEACHER_PAGES} scenes.`;
  }
  for (const [index, page] of lesson.pages.entries()) {
    const issue = teacherPageIssue(page);
    if (issue) return `Scene ${index + 1}: ${issue}`;
  }
  return null;
}

export function makeTeacherPage(
  id: string,
  template: TeacherTemplateId,
  fields: Record<string, string> = {},
): TeacherPageDraft {
  const definition = TEACHER_TEMPLATES[template];
  return {
    id,
    template,
    version: definition.version,
    fields: {
      ...Object.fromEntries(
        Object.entries(definition.fields).map(([key, field]) => [key, field.sample]),
      ),
      ...fields,
    },
  };
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value && typeof value === "object" && !Array.isArray(value));

/** Rehydrate only known template versions; allow incomplete text in private drafts. */
export function parseTeacherDraft(value: unknown): TeacherLessonDraft | null {
  if (
    !isRecord(value) ||
    typeof value.title !== "string" ||
    !Array.isArray(value.pages) ||
    value.title.length > 80 ||
    value.pages.length < 1 ||
    value.pages.length > MAX_TEACHER_PAGES
  )
    return null;
  const ids = new Set<string>();
  const pages: TeacherPageDraft[] = [];
  for (const page of value.pages as unknown[]) {
    if (
      !isRecord(page) ||
      typeof page.id !== "string" ||
      !page.id ||
      page.id.length > 80 ||
      ids.has(page.id) ||
      !TEACHER_TEMPLATE_IDS.includes(page.template as TeacherTemplateId) ||
      page.version !== 1 ||
      !isRecord(page.fields)
    )
      return null;
    const fields: Record<string, string> = {};
    const template = page.template as TeacherTemplateId;
    for (const [key, def] of Object.entries(TEACHER_TEMPLATES[template].fields)) {
      const field = page.fields[key];
      if (
        typeof field !== "string" ||
        field.length > def.max ||
        (def.choices && !def.choices.some(({ value }) => value === field))
      )
        return null;
      fields[key] = field;
    }
    ids.add(page.id);
    pages.push({ id: page.id, template, version: 1, fields });
  }
  return { title: value.title, pages };
}

export const spinChoices = (options: string) =>
  options
    .split("\n")
    .map((option) => option.trim())
    .filter(Boolean);

export const familyForms = (forms: string) =>
  forms
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [word = "", label = "", ...rest] = line.split("|").map((part) => part.trim());
      return {
        word,
        label,
        valid: rest.length === 0 && word.length > 0 && word.length <= 30 && label.length <= 22,
      };
    });

export function teacherPageIssue({ template, fields }: TeacherPageDraft): string | null {
  for (const [key, field] of Object.entries(TEACHER_TEMPLATES[template].fields)) {
    if (!field.optional && !fields[key]?.trim()) return `Add ${field.label.toLowerCase()}.`;
  }
  if (template === "spin") {
    const options = spinChoices(fields.options!);
    if (
      options.length < 3 ||
      options.length > 6 ||
      new Set(options.map((option) => option.toLowerCase())).size !== options.length ||
      options.some((option) => /\s/.test(option) || option.length > 24)
    )
      return "Use 3–6 different single-word options.";
  }
  if (template === "correction" && fields.wrong?.trim() === fields.right?.trim())
    return "Add a replacement, insertion, or deletion.";
  if (template === "family") {
    const forms = familyForms(fields.forms ?? "");
    const names = [fields.root ?? "", ...forms.map(({ word }) => word)].map((word) =>
      word.trim().toLowerCase(),
    );
    if (
      forms.length < 2 ||
      forms.length > 4 ||
      forms.some(({ valid }) => !valid) ||
      new Set(names).size !== names.length
    )
      return "Use 2–4 distinct forms, one per line.";
  }
  return null;
}
