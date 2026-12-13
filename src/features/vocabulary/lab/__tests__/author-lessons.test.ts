import { describe, expect, it } from "vitest";
import {
  MAX_TEACHER_PAGES,
  MIN_TEACHER_PAGES,
  parseTeacherDraft,
  teacherLessonIssue,
  TEACHER_TEMPLATE_IDS,
} from "@/features/teacher-lessons/templates";
import { CEFR_LEVELS } from "../../lib/schema";
import {
  AUTHOR_LESSONS,
  matchingAuthorLessons,
  shuffleAuthorLessons,
} from "../author-lessons";
import { AUTHOR_TOPICS, authorLevelSearch, authorTopicSearch } from "../author-lesson-filters";

describe("author lesson samples", () => {
  it("accepts only supported lesson topics and difficulty levels from links", () => {
    expect(authorTopicSearch.parse("conversation")).toBe("conversation");
    expect(authorLevelSearch.parse("A1")).toBe("A1");
    expect(authorTopicSearch.parse("unrelated")).toBeUndefined();
    expect(authorLevelSearch.parse("C3")).toBeUndefined();
  });
  it("gives every difficulty and template a valid playable sample", () => {
    expect(new Set(AUTHOR_LESSONS.map(({ level }) => level))).toEqual(new Set(CEFR_LEVELS));
    expect(new Set(AUTHOR_LESSONS.map(({ topic }) => topic))).toEqual(
      new Set(Object.keys(AUTHOR_TOPICS)),
    );
    expect(new Set(AUTHOR_LESSONS.flatMap(({ pages }) => pages.map(({ template }) => template)))).toEqual(
      new Set(TEACHER_TEMPLATE_IDS),
    );
    expect(new Set(AUTHOR_LESSONS.map(({ id }) => id)).size).toBe(AUTHOR_LESSONS.length);
    const counts = AUTHOR_LESSONS.map(({ pages }) => pages.length);
    expect(Math.min(...counts)).toBe(MIN_TEACHER_PAGES);
    expect(Math.max(...counts)).toBe(MAX_TEACHER_PAGES);
    for (const lesson of AUTHOR_LESSONS) {
      expect(parseTeacherDraft(lesson), lesson.title).not.toBeNull();
      expect(teacherLessonIssue(lesson), lesson.title).toBeNull();
      expect(new Set(lesson.pages.map(({ fields }) => JSON.stringify(fields))).size).toBe(lesson.pages.length);
    }
  });

  it("shuffles each eligible lesson once, without widening the filters", () => {
    const filter = { topic: "grammar", level: "All" } as const;
    const pool = matchingAuthorLessons(filter);
    expect(pool.length).toBeGreaterThan(1);
    const shuffled = shuffleAuthorLessons(filter, () => 0);
    expect(shuffled).not.toEqual(pool);
    expect(shuffled).toHaveLength(pool.length);
    expect(new Set(shuffled)).toEqual(new Set(pool));
    expect(shuffleAuthorLessons({ topic: "grammar", level: "C2" })).toEqual([]);
    expect(shuffleAuthorLessons({ topic: "all", level: "B1" }).every((l) => l.level === "B1")).toBe(
      true,
    );
  });

  it("keeps the teaching notes short and in Vietnamese", () => {
    for (const lesson of AUTHOR_LESSONS) {
      for (const { fields } of lesson.pages) {
        const note = fields.note || fields.reason;
        if (!note) continue;
        expect(note.normalize("NFD"), lesson.title).toMatch(/\p{Mark}/u);
        expect(note.split(/\s+/).length, lesson.title).toBeLessThanOrEqual(16);
      }
    }
  });
});
