import type { ErrorMarkingCard } from "../schema";
import { paginateStages } from "../stages";
import { encodeWordJoiners, stripWordJoiners } from "../word-joiner";
import {
  ERROR_FOCUS_LABELS,
  joinSentence,
  type SentenceEdit,
  type SentencePart,
} from "./error-marking-schema";

export type ErrorMarkingScene =
  | { phase: "scan"; segments: SentencePart[] }
  | {
      phase: "explain";
      edit: SentenceEdit;
      before: string;
      after: string;
      index: number;
      total: number;
    };

export const EDIT_TIMING = {
  markAt: 0.42,
  markFor: 0.43,
  editAt: 1.05,
  editFor: 0.42,
  swapFor: 0.62,
  reasonAt: 1.8,
  exampleAt: 2.08,
};

const WORD_STEP = 0.105;
const MARK_BEAT = 0.65;
const MARK_STEP = 0.58;

/** Accent one changed word or value, with its exact location inside the corrected text. */
export function correctionAccent(edit: Pick<SentenceEdit, "right" | "wrong" | "stroke">) {
  const terms = (text: string) =>
    Array.from(text.matchAll(/\p{L}+(?:['’-]\p{L}+)*|\p{N}+(?:[.,]\p{N}+)*%?/gu), (match) => ({
      text: match[0],
      start: match.index,
    }));
  const corrected = terms(edit.right);
  if (edit.stroke === "swap") return corrected[0];
  const original = new Set(terms(edit.wrong).map(({ text }) => text.toLowerCase()));
  const changed = corrected.filter(({ text }) => !original.has(text.toLowerCase()));
  return (changed.length ? changed : corrected).reduce<(typeof corrected)[number] | undefined>(
    (best, term) => (!best || term.text.length > best.text.length ? term : best),
    undefined,
  );
}

export function explanationRuns(source: string): { text: string; quoted: boolean }[] {
  const text = encodeWordJoiners(source);
  const parts: { text: string; quoted: boolean }[] = [];
  let cursor = 0;
  // A quote can delimit a term; an apostrophe inside a word can't.
  for (const match of text.matchAll(
    /“([^”\n]+)”|"([^"\n]+)"|‘(.+?)’(?![\p{L}\p{N}])|(?<![\p{L}\p{N}])'(.+?)'(?![\p{L}\p{N}])/gu,
  )) {
    if (match.index > cursor) parts.push({ text: text.slice(cursor, match.index), quoted: false });
    parts.push({ text: match[1] ?? match[2] ?? match[3] ?? match[4]!, quoted: true });
    cursor = match.index + match[0].length;
  }
  if (cursor < text.length) parts.push({ text: text.slice(cursor), quoted: false });
  return parts;
}

export function errorSceneTiming(scene: ErrorMarkingScene): {
  duration: number;
  wordStep: number;
  firstMark: number;
  markStep: number;
} {
  const sentence = scene.phase === "scan" ? joinSentence(scene.segments, "wrong") : "";
  const firstMark = sentence.split(/\s+/).length * WORD_STEP + MARK_BEAT;
  const marks =
    scene.phase === "scan" ? scene.segments.filter((part) => "wrong" in part).length : 0;
  return {
    duration:
      scene.phase === "scan"
        ? firstMark + marks * MARK_STEP + 1.5
        : EDIT_TIMING.exampleAt +
          0.9 +
          (stripWordJoiners(scene.edit.explanationVi) + " " + scene.edit.exampleEn).split(/\s+/)
            .length *
            0.17,
    wordStep: WORD_STEP,
    firstMark,
    markStep: MARK_STEP,
  };
}

export function buildErrorMarkingStages(card: ErrorMarkingCard) {
  const refinement = card.focus === "natural-usage" || card.focus === "ielts-precision";
  const edits = card.segments.flatMap((part, position) =>
    "wrong" in part ? [{ edit: part, position }] : [],
  );
  const context = (parts: SentencePart[], side: "wrong" | "right") =>
    parts.map((part) => ("text" in part ? part.text : part[side])).join("");
  const wrong = joinSentence(card.segments, "wrong");
  return paginateStages([
    {
      id: "error-scan",
      label: `${card.level} · ${ERROR_FOCUS_LABELS[card.focus]}`,
      text: `${wrong} ${refinement ? "Gợi ý" : "Lỗi"}: ${edits.map(({ edit }) => edit.wrong.trim() || (refinement ? "thêm chi tiết" : "thiếu từ")).join("; ")}.`,
      lang: "en",
      render: "error-marking",
      errorScene: { phase: "scan", segments: card.segments },
    },
    ...edits.map(({ edit, position }, index) => ({
      id: `error-explain-${index + 1}`,
      label: `${refinement ? "Gợi ý" : "Lỗi"} ${index + 1}/${edits.length}`,
      text: `${edit.wrong.trim() || (refinement ? "Có thể thêm" : "Thiếu từ")} → ${edit.right.trim() || "Bỏ đi"}. ${explanationRuns(
        edit.explanationVi,
      )
        .map(({ text }) => text)
        .join("")} ${edit.exampleEn}`,
      lang: "vi" as const,
      render: "error-marking" as const,
      errorScene: {
        phase: "explain" as const,
        edit,
        before: context(card.segments.slice(0, position), "right"),
        after: context(card.segments.slice(position + 1), "wrong"),
        index,
        total: edits.length,
      },
    })),
    {
      id: "reveal",
      label: refinement ? "Câu đã tinh chỉnh" : "Câu đúng",
      text: card.word,
      lang: "en",
      reveal: true,
      dataEmphasis: edits.flatMap(({ edit }) => {
        const accent = correctionAccent(edit);
        return accent ? [accent.text] : [];
      }),
    },
  ]);
}
