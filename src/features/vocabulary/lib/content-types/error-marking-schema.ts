import { z } from "zod";

export const ERROR_STROKES = ["double", "wave", "circle", "strike", "caret", "swap"] as const;
export type ErrorStroke = (typeof ERROR_STROKES)[number];

export const ERROR_FOCUSES = [
  "basic-grammar",
  "common-misconception",
  "look-alike",
  "natural-usage",
  "ielts-precision",
] as const;
export type ErrorFocus = (typeof ERROR_FOCUSES)[number];
export const ERROR_FOCUS_LABELS: Record<ErrorFocus, string> = {
  "basic-grammar": "Ngữ pháp cơ bản",
  "common-misconception": "Lỗi hay nhầm",
  "look-alike": "Từ dễ lẫn",
  "natural-usage": "Tiếng Anh tự nhiên",
  "ielts-precision": "IELTS Writing",
};

const fragment = z
  .string()
  .max(90)
  .regex(/^[^\r\n]*$/);
const editSchema = z.object({
  wrong: fragment,
  right: fragment,
  stroke: z.enum(ERROR_STROKES),
  explanationVi: z.string().trim().min(2).max(120),
  exampleEn: z.string().trim().min(2).max(80),
});

export type SentenceEdit = z.infer<typeof editSchema>;
export type SentencePart = { text: string } | SentenceEdit;

export const errorMarkingFields = {
  focus: z.enum(ERROR_FOCUSES),
  word: z
    .string()
    .trim()
    .min(2)
    .max(96)
    .regex(/^[\p{L}0-9][\p{L}0-9 ,.%!?'’;-]*[.!?]$/u),
  segments: z
    .array(z.union([z.object({ text: fragment.min(1) }), editSchema]))
    .min(2)
    .max(12),
};

export function joinSentence(segments: readonly SentencePart[], version: "wrong" | "right") {
  return segments
    .map((part) => ("text" in part ? part.text : part[version]))
    .join("")
    .trim();
}

export function errorMarkingErrors(card: { word: string; segments: SentencePart[] }, at: string) {
  const errors: string[] = [];
  const edits = card.segments.filter((part): part is SentenceEdit => "wrong" in part);
  const wrong = joinSentence(card.segments, "wrong");
  if (edits.length < 2 || edits.length > 4) errors.push(`${at}.segments: Expected 2–4 edits`);
  if (new Set(edits.map((edit) => edit.stroke)).size !== edits.length)
    errors.push(`${at}.segments: Every error needs a different stroke`);
  if (
    wrong === card.word ||
    !/[.!?]$/.test(wrong) ||
    wrong.split(/\s+/).length > 16 ||
    card.word.split(/\s+/).length > 16
  )
    errors.push(`${at}.segments: Expected distinct short sentences (up to 16 words)`);
  if (joinSentence(card.segments, "right").normalize("NFC").replaceAll("’", "'") !== card.word)
    errors.push(`${at}.segments: The edits must reconstruct the corrected sentence`);
  for (const edit of edits) {
    if (
      edit.wrong.trim() === edit.right.trim() ||
      (edit.stroke === "caret") !== !edit.wrong.trim() ||
      (edit.stroke === "strike") !== !edit.right.trim()
    )
      errors.push(
        `${at}.segments: Use a caret for insertion, a strike for deletion, and a changed phrase for replacement`,
      );
    if (edit.stroke === "swap") {
      const pair = edit.wrong.trim().split(/\s+/);
      if (
        pair.length !== 2 ||
        pair[0] === pair[1] ||
        pair.some((word) => !/^\p{L}+(?:['’-]\p{L}+)*$/u.test(word)) ||
        edit.right.trim().split(/\s+/).join(" ") !== `${pair[1]} ${pair[0]}`
      ) {
        errors.push(`${at}.segments: A swap must reverse exactly two distinct words`);
      }
    }
  }
  return errors;
}
