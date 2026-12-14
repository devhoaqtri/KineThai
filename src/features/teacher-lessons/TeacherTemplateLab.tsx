import { useEffect, useState } from "react";
import {
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  AudioLines,
  ChevronDown,
  Clapperboard,
  Copy,
  Headphones,
  Image,
  Lightbulb,
  Pause,
  Play,
  Plus,
  RotateCcw,
  ScanText,
  SpellCheck,
  TextCursorInput,
  Trash2,
  Type,
  Network,
  Waypoints,
} from "lucide-react";
import { getPalette } from "@/features/canvas";
import { usePageAttention } from "@/features/vocabulary/hooks/usePageAttention";
import "@/features/vocabulary/vocabulary.css";
import { TeacherPreview } from "./TeacherPreview";
import {
  makeTeacherPage,
  MAX_TEACHER_PAGES,
  parseTeacherDraft,
  teacherLessonIssue,
  teacherPageIssue,
  TEACHER_TEMPLATE_IDS,
  TEACHER_TEMPLATES,
  type TeacherLessonDraft,
  type TeacherTemplateId,
} from "./templates";
import "./teacher-template-lab.css";

const STORAGE = "kinetic.teacher-template-lab.v1";
const icons = {
  kinetic: AudioLines,
  compare: ArrowLeftRight,
  correction: SpellCheck,
  translation: Waypoints,
  spin: ScanText,
  clue: Lightbulb,
  gap: TextCursorInput,
  spelling: Type,
  listen: Headphones,
  family: Network,
  picture: Image,
};
const starter = (): TeacherLessonDraft => ({
  title: "Make a decision",
  pages: [
    makeTeacherPage("intro", "kinetic", {
      text: "Two choices. Which one will you take?",
      emphasis: "choices",
    }),
    makeTeacherPage("example", "compare", {
      first: "Think it over.",
      second: "Make a decision.",
      note: "Cân_nhắc các phương_án, rồi chọn một nhé.",
    }),
    makeTeacherPage("quiz", "spin"),
    makeTeacherPage("answer", "translation", {
      text: "We need to make a decision by Friday.",
      translation: "Chúng_ta cần đưa ra quyết_định trước thứ Sáu.",
    }),
  ],
});

export function TeacherTemplateLab() {
  const [lesson, setLesson] = useState(starter);
  const [loaded, setLoaded] = useState(false);
  const [selected, setSelected] = useState("intro");
  const [panel, setPanel] = useState<"templates" | "content">("templates");
  const [playing, setPlaying] = useState(false);
  const [animated, setAnimated] = useState(false);
  const [finished, setFinished] = useState(false);
  const [take, setTake] = useState(0);
  const [playAll, setPlayAll] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [pace, setPace] = useState(1);
  const [undo, setUndo] = useState<{ lesson: TeacherLessonDraft; page: string } | null>(null);
  const attended = usePageAttention();

  useEffect(() => {
    try {
      const saved = parseTeacherDraft(JSON.parse(localStorage.getItem(STORAGE) ?? "null"));
      if (saved) {
        setLesson(saved);
        setSelected(saved.pages[0]!.id);
      }
      setReduced(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    } catch {
      // A lab draft is disposable; an unreadable copy never blocks the starter.
    }
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (loaded) {
      try {
        localStorage.setItem(STORAGE, JSON.stringify(lesson));
      } catch {
        /* Keep editing in memory. */
      }
    }
  }, [lesson, loaded]);

  const index = Math.max(
    0,
    lesson.pages.findIndex((page) => page.id === selected),
  );
  const page = lesson.pages[index]!;
  const definition = TEACHER_TEMPLATES[page.template];
  const issue = teacherPageIssue(page);
  const lessonIssue = teacherLessonIssue(lesson);
  const atLimit = lesson.pages.length >= MAX_TEACHER_PAGES;

  const stop = () => {
    setPlaying(false);
    setAnimated(false);
    setPlayAll(false);
    setFinished(false);
    setTake((value) => value + 1);
  };
  const start = (all = false, id = page.id) => {
    setSelected(id);
    setAnimating();
    setPlayAll(all);
  };
  const setAnimating = () => {
    setTake((value) => value + 1);
    setAnimated(true);
    setPlaying(true);
    setFinished(false);
  };
  const choose = (id: string) => {
    stop();
    setSelected(id);
  };
  const snapshot = () => setUndo({ lesson, page: page.id });

  const setTemplate = (template: TeacherTemplateId) => {
    if (template === page.template) {
      start();
      return;
    }
    snapshot();
    setLesson({
      ...lesson,
      pages: lesson.pages.map((item) =>
        item.id === page.id ? makeTeacherPage(item.id, template) : item,
      ),
    });
    start();
  };
  const addPage = (duplicate = false) => {
    if (atLimit) return;
    snapshot();
    const id =
      globalThis.crypto?.randomUUID?.() ??
      `page-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const newPage = duplicate
      ? { ...page, id, fields: { ...page.fields } }
      : makeTeacherPage(id, "kinetic");
    setLesson({
      ...lesson,
      pages: [...lesson.pages.slice(0, index + 1), newPage, ...lesson.pages.slice(index + 1)],
    });
    choose(id);
    setPanel(duplicate ? "content" : "templates");
  };
  const move = (by: number) => {
    const swap = lesson.pages[index + by];
    if (!swap) return;
    snapshot();
    const pages = [...lesson.pages];
    [pages[index], pages[index + by]] = [swap, page];
    setLesson({ ...lesson, pages });
    stop();
  };
  const remove = () => {
    if (lesson.pages.length === 1) return;
    snapshot();
    const pages = lesson.pages.filter((item) => item.id !== page.id);
    setLesson({ ...lesson, pages });
    choose(pages[Math.min(index, pages.length - 1)]!.id);
  };
  const onEnd = () => {
    const next = playAll ? lesson.pages[index + 1] : undefined;
    if (next) {
      setSelected(next.id);
      setTake((value) => value + 1);
    } else {
      setPlaying(false);
      setFinished(true);
    }
  };

  const playButton = () => {
    if (playing) setPlaying(false);
    else if (animated && !finished) setPlaying(true);
    else start();
  };

  return (
    <main className="teacher-lab">
      <header className="teacher-lab-header">
        <Clapperboard size={22} aria-hidden="true" />
        <h1>Teacher Template Lab</h1>
        <button
          className="teacher-icon teacher-undo"
          type="button"
          disabled={!undo}
          aria-label="Undo page change"
          title="Undo page change"
          onClick={() => {
            if (!undo) return;
            setLesson(undo.lesson);
            choose(undo.page);
            setUndo(null);
          }}
        >
          <RotateCcw size={17} />
        </button>
      </header>
      <div className="teacher-lab-workspace">
        <section className="teacher-preview-column" aria-label="Lesson preview">
          <TeacherPreview
            {...{ page, index, take, animated, reduced, pace, onEnd }}
            playing={playing && attended}
            total={lesson.pages.length}
          />
          <div className="teacher-transport">
            <button
              type="button"
              className="teacher-icon"
              aria-label={playing ? "Pause" : "Play page"}
              title={playing ? "Pause" : "Play page"}
              onClick={playButton}
              disabled={!!issue && !playing}
            >
              {playing ? <Pause size={18} /> : <Play size={18} />}
            </button>
            <button
              type="button"
              className="teacher-icon"
              aria-label="Replay page"
              title="Replay page"
              onClick={() => start()}
              disabled={!!issue}
            >
              <RotateCcw size={16} />
            </button>
            <button
              type="button"
              className="teacher-command"
              onClick={() => start(true, lesson.pages[0]!.id)}
              disabled={!!lessonIssue}
              title={lessonIssue ?? "Play lesson"}
            >
              Play lesson
            </button>
          </div>
          <div className="teacher-preview-settings">
            <label>
              <span>Speed</span>
              <select
                value={pace}
                onChange={(e) => {
                  setPace(Number(e.target.value));
                  stop();
                }}
              >
                <option value={1.3}>Slow</option>
                <option value={1}>Normal</option>
                <option value={0.78}>Fast</option>
              </select>
            </label>
            <label className="teacher-checkbox">
              <input
                type="checkbox"
                checked={reduced}
                onChange={(e) => {
                  setReduced(e.target.checked);
                  stop();
                }}
              />
              Reduced motion
            </label>
          </div>
        </section>
        <section className="teacher-inspector" aria-label="Lesson editor">
          <label className="teacher-field">
            <span>Lesson title</span>
            <input
              className="teacher-lesson-title"
              value={lesson.title}
              maxLength={80}
              onChange={(e) => setLesson({ ...lesson, title: e.target.value })}
            />
          </label>
          <div className="teacher-page-heading">
            <h2>Pages</h2>
            <span>
              {lesson.pages.length} / {MAX_TEACHER_PAGES}
            </span>
          </div>
          <div className="teacher-page-list" aria-label="Lesson pages">
            {lesson.pages.map((item, i) => {
              const Icon = icons[item.template];
              return (
                <button
                  type="button"
                  key={item.id}
                  className="teacher-page"
                  aria-label={`Page ${i + 1}: ${TEACHER_TEMPLATES[item.template].label}`}
                  title={TEACHER_TEMPLATES[item.template].label}
                  aria-current={item.id === page.id ? "step" : undefined}
                  onClick={() => choose(item.id)}
                >
                  <Icon size={16} />
                  <span>{i + 1}</span>
                </button>
              );
            })}
            <button
              type="button"
              className="teacher-page teacher-page-add"
              title="Add page"
              aria-label="Add page"
              disabled={atLimit}
              onClick={() => addPage()}
            >
              <Plus size={19} />
            </button>
          </div>
          <div className="teacher-page-actions">
            <span>{definition.label}</span>
            <button
              className="teacher-icon"
              type="button"
              aria-label="Move page earlier"
              title="Move page earlier"
              disabled={index === 0}
              onClick={() => move(-1)}
            >
              <ArrowUp size={15} />
            </button>
            <button
              className="teacher-icon"
              type="button"
              aria-label="Move page later"
              title="Move page later"
              disabled={index === lesson.pages.length - 1}
              onClick={() => move(1)}
            >
              <ArrowDown size={15} />
            </button>
            <button
              className="teacher-icon"
              type="button"
              aria-label="Duplicate page"
              title="Duplicate page"
              disabled={atLimit}
              onClick={() => addPage(true)}
            >
              <Copy size={15} />
            </button>
            <button
              className="teacher-icon"
              type="button"
              aria-label="Remove page"
              title="Remove page"
              disabled={lesson.pages.length === 1}
              onClick={remove}
            >
              <Trash2 size={15} />
            </button>
          </div>
          <div className="teacher-panels" aria-label="Page inspector">
            <button
              type="button"
              aria-pressed={panel === "templates"}
              onClick={() => setPanel("templates")}
            >
              Templates
            </button>
            <button
              type="button"
              aria-pressed={panel === "content"}
              onClick={() => setPanel("content")}
            >
              Content
            </button>
          </div>
          {panel === "templates" ? (
            <div className="teacher-template-grid">
              {TEACHER_TEMPLATE_IDS.map((id) => {
                const template = TEACHER_TEMPLATES[id],
                  Icon = icons[id];
                const palette = getPalette(template.palette);
                return (
                  <button
                    type="button"
                    className="teacher-template-choice"
                    key={id}
                    aria-pressed={id === page.template}
                    onClick={() => setTemplate(id)}
                  >
                    <span
                      className="teacher-template-swatch"
                      style={{ background: palette?.background, color: palette?.ink }}
                    >
                      <Icon size={19} aria-hidden="true" />
                    </span>
                    <strong>{template.label}</strong>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="teacher-content-fields">
              {Object.entries(definition.fields).map(([key, field]) => {
                const props = {
                  value: page.fields[key] ?? "",
                  onChange: (
                    e: React.ChangeEvent<
                      HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
                    >,
                  ) => {
                    const value = e.target.value;
                    stop();
                    setLesson({
                      ...lesson,
                      pages: lesson.pages.map((item) =>
                        item.id === page.id
                          ? { ...item, fields: { ...item.fields, [key]: value } }
                          : item,
                      ),
                    });
                  },
                };
                return (
                  <label className="teacher-field" key={key}>
                    <span>{field.label}</span>
                    {field.choices ? (
                      <span className="teacher-field-select">
                        <select {...props}>
                          {field.choices.map(({ value, label }) => (
                            <option value={value} key={value}>
                              {label}
                            </option>
                          ))}
                        </select>
                        <ChevronDown size={16} aria-hidden="true" />
                      </span>
                    ) : field.lines ? (
                      <textarea {...props} maxLength={field.max} rows={field.lines} />
                    ) : (
                      <input {...props} maxLength={field.max} />
                    )}
                  </label>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
