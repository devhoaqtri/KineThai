import { describe, expect, it } from "vitest";
import {
  makeTeacherPage,
  MAX_TEACHER_PAGES,
  parseTeacherDraft,
  teacherPageIssue,
  TEACHER_TEMPLATE_IDS,
} from "../templates";

describe("teacher template contracts", () => {
  it("ships a valid, independently editable sample for every template", () => {
    expect(TEACHER_TEMPLATE_IDS).toHaveLength(11);
    for (const template of TEACHER_TEMPLATE_IDS) {
      const page = makeTeacherPage(template, template);
      expect(teacherPageIssue(page)).toBeNull();
      expect(parseTeacherDraft({ title: "A lesson", pages: [page] })?.pages).toEqual([page]);
      expect(makeTeacherPage("another", template).fields).not.toBe(page.fields);
    }
  });

  it("accepts one to seven pages, not duplicate IDs or unknown template versions", () => {
    const pages = Array.from({ length: MAX_TEACHER_PAGES }, (_, i) =>
      makeTeacherPage(String(i), "gap"),
    );
    expect(parseTeacherDraft({ title: "", pages })?.pages).toHaveLength(7);
    expect(parseTeacherDraft({ title: "", pages: [] })).toBeNull();
    expect(
      parseTeacherDraft({ title: "", pages: [...pages, makeTeacherPage("8", "gap")] }),
    ).toBeNull();
    expect(parseTeacherDraft({ title: "", pages: [pages[0], pages[0]] })).toBeNull();
    expect(parseTeacherDraft({ title: "", pages: [{ ...pages[0], version: 2 }] })).toBeNull();
    expect(parseTeacherDraft({ title: "", pages: [{ ...pages[0], template: "html" }] })).toBeNull();
  });

  it("allows an unfinished draft but refuses to play invalid template content", () => {
    const reel = makeTeacherPage("spin", "spin");
    reel.fields.options = "make\nmake\ndo";
    expect(parseTeacherDraft({ title: "", pages: [reel] })).not.toBeNull();
    expect(teacherPageIssue(reel)).toMatch(/different single-word/);
    const correction = makeTeacherPage("fix", "correction");
    correction.fields.right = correction.fields.wrong!;
    expect(teacherPageIssue(correction)).toMatch(/replacement/);
  });

  it("keeps the picture picker allowlisted and checks that word families teach distinct forms", () => {
    const picture = makeTeacherPage("picture", "picture");
    picture.fields.photo = "https://example.org/arbitrary-image.jpg";
    expect(parseTeacherDraft({ title: "", pages: [picture] })).toBeNull();
    const family = makeTeacherPage("family", "family");
    family.fields.forms = "decide | verb\ndecision | noun";
    expect(teacherPageIssue(family)).toMatch(/distinct forms/);
  });
});
