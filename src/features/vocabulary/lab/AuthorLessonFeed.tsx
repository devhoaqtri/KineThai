import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Link } from "@tanstack/react-router";
import { motion, useMotionValue } from "framer-motion";
import { ChevronLeft, ChevronRight, RotateCcw, SkipBack } from "lucide-react";
import { getPalette } from "@/features/canvas";
import { TeacherPreview } from "@/features/teacher-lessons/TeacherPreview";
import { TEACHER_TEMPLATES } from "@/features/teacher-lessons/templates";
import "@/features/teacher-lessons/teacher-template-lab.css";
import { VocabularyProgress } from "../components/VocabularyProgress";
import { usePageAttention } from "../hooks/usePageAttention";
import { useVocabularyWindow } from "../hooks/useVocabularyWindow";
import type { ReadingPace } from "../types";
import { AUTHOR_TOPICS, type AuthorLessonFilter } from "./author-lesson-filters";
import { shuffleAuthorLessons, type AuthorLesson } from "./author-lessons";
import { previewTeacher } from "./preview-teacher";
import "./author-placement-preview.css";

const PACE = { slow: 1.3, normal: 1, fast: 0.78 };

export default function AuthorLessonFeed({
  filter,
  autoplay,
  suspended,
  reducedMotion,
  pace,
}: {
  filter: AuthorLessonFilter;
  autoplay: boolean;
  suspended: boolean;
  reducedMotion: boolean;
  pace?: ReadingPace;
}) {
  const [lessons] = useState(() => shuffleAuthorLessons(filter));
  const rows = useMemo(() => lessons.map(({ id }) => ({ occurrenceId: id })), [lessons]);
  const feed = useVocabularyWindow(rows, suspended ? 0 : 1);
  const touch = useRef<{ x: number; y: number; at: number; index: number } | null>(null);

  return (
    <div
      ref={feed.viewport}
      className="vocab-viewport vocab-author-feed"
      role="feed"
      aria-label={filter.topic === "all" ? "Teacher lessons" : `${AUTHOR_TOPICS[filter.topic]} lessons`}
      tabIndex={0}
      inert={suspended}
      onScroll={feed.onScroll}
      onKeyDown={feed.onKeyDown}
      onTouchStart={(event) => {
        const finger = event.touches[0];
        if (!finger || event.touches.length !== 1) {
          touch.current = null;
          return;
        }
        touch.current = {
          x: finger.clientX,
          y: finger.clientY,
          at: performance.now(),
          index: feed.touchStarted(),
        };
      }}
      onTouchCancel={() => {
        touch.current = null;
      }}
      onTouchEnd={(event) => {
        const start = touch.current;
        const finger = event.changedTouches[0];
        touch.current = null;
        if (!start || !finger || performance.now() - start.at > 700) return;
        const dy = finger.clientY - start.y;
        if (Math.abs(dy) < Math.max(52, Math.abs(finger.clientX - start.x) * 1.1)) return;
        feed.flick(start.index, dy < 0 ? 1 : -1, !reducedMotion);
      }}
    >
      {lessons.length === 0 && (
        <div className="vocab-empty">
          <h1>No lessons at this level</h1>
          <Link
            to="/teacher/$handle"
            params={{ handle: previewTeacher.handle }}
            search={{ teacherLevel: filter.level }}
            className="vocab-light-button"
          >
            Browse lesson topics
          </Link>
        </div>
      )}
      <div className="vocab-virtual-track" style={{ height: feed.virtualizer.getTotalSize() }}>
        {feed.virtualizer.getVirtualItems().map((item) => {
          const lesson = lessons[item.index]!;
          const current = item.index === feed.activeIndex;
          return (
            <article
              key={item.key}
              className="vocab-slot"
              data-current={current || undefined}
              aria-hidden={!current}
              aria-label={lesson.title}
              aria-posinset={item.index + 1}
              aria-setsize={lessons.length}
              style={{ height: feed.height, transform: `translateY(${item.start}px)` }}
            >
              <AuthorLessonCard
                lesson={lesson}
                current={current}
                autoplay={autoplay}
                suspended={suspended}
                reduced={reducedMotion}
                pace={pace}
              />
            </article>
          );
        })}
      </div>
    </div>
  );
}

export function AuthorLessonCard({
  lesson,
  current,
  autoplay,
  suspended,
  reduced,
  pace,
}: {
  lesson: AuthorLesson;
  current: boolean;
  autoplay: boolean;
  suspended: boolean;
  reduced: boolean;
  pace?: ReadingPace;
}) {
  const attended = usePageAttention();
  const playing = current && autoplay && !suspended && attended;
  const [scene, setScene] = useState({ index: 0, take: 0, finished: false, still: !autoplay });
  const { index, take, finished } = scene;
  const progress = useMotionValue(0);
  const total = lesson.pages.length;
  const page = lesson.pages[index]!;
  const palette = getPalette(TEACHER_TEMPLATES[page.template].palette);
  const atEnd = index === total - 1;
  const canReplay = atEnd && (finished || reduced || !autoplay);
  useLayoutEffect(() => {
    progress.set(0);
  }, [current, progress, take]);

  const openScene = (next: number) => {
    setScene((previous) => ({
      index: next,
      take: previous.take + 1,
      finished: false,
      still: !autoplay,
    }));
  };

  return (
    <div
      className="vocab-card vocab-author-feed-card"
      data-tone={palette?.tone}
      data-topic={lesson.topic}
      data-level={lesson.level}
      style={{
        background: palette?.background ?? "#102f38",
        "--vocab-ink": palette?.ink ?? "#fafafa",
        "--vocab-accent": palette?.accentA ?? "#ffdf75",
      } as CSSProperties}
    >
      {current && (
        <>
          <TeacherPreview
            page={page}
            surface="feed"
            label={`${AUTHOR_TOPICS[lesson.topic]} · ${lesson.level}`}
            index={index}
            total={total}
            animated={!reduced && !finished && (!scene.still || autoplay)}
            playing={playing && !finished}
            reduced={reduced}
            pace={PACE[pace ?? "normal"]}
            take={take}
            externalProgress={progress}
            onEnd={() => {
              setScene((previous) => {
                if (previous.take !== take || previous.index !== index || previous.finished) {
                  return previous;
                }
                return atEnd
                  ? { ...previous, finished: true }
                  : { index: index + 1, take: take + 1, finished: false, still: false };
              });
            }}
          />
          <VocabularyProgress
            pageKeys={lesson.pages.map(({ id }) => id)}
            page={index}
            label={`Scene ${index + 1} of ${total}`}
            complete={finished}
          >
            <motion.i style={{ scaleX: progress, animation: "none" }} />
          </VocabularyProgress>
          <div className="vocab-action-bar vocab-author-actions" role="group" aria-label="Lesson playback">
            <button
              type="button"
              className="vocab-reaction-button"
              aria-label="Previous scene"
              title="Previous scene"
              disabled={index === 0}
              onClick={() => openScene(index - 1)}
            >
              <ChevronLeft size={18} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="vocab-reaction-button"
              aria-label="Replay scene"
              title="Replay scene"
              onClick={() => openScene(index)}
            >
              <RotateCcw size={17} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="vocab-reaction-button"
              aria-label={canReplay ? "Replay lesson" : "Next scene"}
              title={canReplay ? "Replay lesson" : "Next scene"}
              disabled={atEnd && !canReplay}
              onClick={() => openScene(canReplay ? 0 : index + 1)}
            >
              {canReplay ? (
                <SkipBack size={17} aria-hidden="true" />
              ) : (
                <ChevronRight size={18} aria-hidden="true" />
              )}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
