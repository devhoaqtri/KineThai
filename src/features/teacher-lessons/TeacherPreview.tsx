import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";
import {
  motion,
  useAnimationFrame,
  useMotionValue,
  type MotionValue,
  type Transition,
} from "framer-motion";
import { ImageOff, Volume2 } from "lucide-react";
import { DEFAULT_CANVAS, getPalette, type CanvasSpec, type Entrance } from "@/features/canvas";
import { WordSequenceText } from "@/features/post-player/components/WordSequenceText";
import {
  EntranceClockContext,
  useEntranceClock,
  usePausableEntrance,
} from "@/features/post-player/hooks/usePausableEntrance";
import { ErrorMarkingAnswer } from "@/features/vocabulary/components/ErrorMarkingAnswer";
import { ErrorMarkingPage } from "@/features/vocabulary/components/ErrorMarkingPage";
import { SlotSpinPage } from "@/features/vocabulary/components/SlotSpinPage";
import { errorAnswerTiming } from "@/features/vocabulary/lib/content-types/error-answer-flip";
import { errorSceneTiming } from "@/features/vocabulary/lib/content-types/error-marking";
import type { ErrorStroke } from "@/features/vocabulary/lib/content-types/error-marking-schema";
import { getTuning } from "@/features/vocabulary/lib/content-types/tuning";
import { spinPageSeconds } from "@/features/vocabulary/lib/slot-reel";
import { encodeWordJoiners } from "@/features/vocabulary/lib/word-joiner";
import {
  familyForms,
  spinChoices,
  teacherPageIssue,
  TEACHER_TEMPLATES,
  type TeacherPageDraft,
} from "./templates";
import { TEACHER_CLUE_PHOTOS } from "./picture-clues";
import { useTeacherVoice } from "./useTeacherVoice";

const INSETS = { top: 45, bottom: 42 };
const GAP_BEATS = { answer: 1.1, underline: 1.24, note: 1.54 };
const GRAPHEMES =
  typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
    : null;
const lettersOf = (word: string) =>
  GRAPHEMES
    ? Array.from(GRAPHEMES.segment(word), ({ segment }) => segment)
    : Array.from(word.normalize());
const spinKind = (page: TeacherPageDraft) =>
  page.fields.look === "phrasal" ? "phrasal" : "collocation";

function correction(page: TeacherPageDraft) {
  const {
    before = "",
    after = "",
    wrong = "",
    right = "",
    reason = "",
    example = "",
  } = page.fields;
  const original = wrong.trim().split(/\s+/);
  const stroke: ErrorStroke = !wrong.trim()
    ? "caret"
    : !right.trim()
      ? "strike"
      : original.length === 2 &&
          original[0] !== original[1] &&
          /^[a-z]+ [a-z]+$/i.test(wrong.trim()) &&
          right.trim().replace(/\s+/g, " ") === `${original[1]} ${original[0]}`
        ? "swap"
        : "wave";
  const prefix = before && !before.endsWith(" ") ? before + " " : before;
  const postfix = after && !/^[\s,.!?;:]/.test(after) ? " " + after : after;
  return {
    phase: "explain" as const,
    before: prefix,
    after: postfix ? [{ text: postfix }] : [],
    edit: { wrong, right, stroke, explanationVi: reason, exampleEn: example },
    index: 0,
    total: 1,
  };
}

const translation = (page: TeacherPageDraft) => ({
  phase: "answer" as const,
  corrected: page.fields.text ?? "",
  translation: encodeWordJoiners(page.fields.translation ?? ""),
  accents: [],
});

export function teacherPageSeconds(page: TeacherPageDraft, reduced: boolean) {
  switch (page.template) {
    case "correction":
      return errorSceneTiming(correction(page)).duration;
    case "translation":
      return errorAnswerTiming(translation(page)).duration;
    case "spin":
      return spinPageSeconds(
        spinChoices(page.fields.options ?? "").length,
        reduced,
        getTuning(spinKind(page)).reel,
      );
    case "kinetic":
      return Math.max(4.6, (page.fields.text ?? "").trim().split(/\s+/).length * 0.32);
    case "compare":
      return 4.2;
    case "clue":
      return 5;
    case "gap": {
      const note = page.fields.note?.trim();
      const syllables = note ? note.split(/[\s_=]+/).length : 0;
      return Math.max(3.4, GAP_BEATS.note + 0.7 + syllables * 0.16);
    }
    case "spelling":
      return 2.8 + lettersOf(page.fields.word ?? "").length * 0.12;
    case "listen":
      return Math.max(3.5, (page.fields.text ?? "").trim().split(/\s+/).length * 0.22 + 1.1);
    case "family":
      return 3.5 + familyForms(page.fields.forms ?? "").length * 0.5;
    case "picture":
      return 5.1;
  }
}

type SceneMotion = { animated: boolean; reduced: boolean; pace: number };
type StudyProps = SceneMotion & { page: TeacherPageDraft; playing: boolean; width: number };
type TimedStudyProps = StudyProps & { onEnd: () => void; externalProgress?: MotionValue<number> };

function useFitStudyCopy(
  safe: RefObject<HTMLDivElement | null>,
  type: RefObject<HTMLDivElement | null>,
  page: TeacherPageDraft,
  width: number,
  ready = true,
) {
  useLayoutEffect(() => {
    const band = safe.current;
    const copy = type.current;
    if (!band || !copy || !ready) return;
    const fit = () => {
      for (let size = Math.min(56, width * 0.15); size >= 10; size -= 1) {
        copy.style.fontSize = `${size}px`;
        if (copy.scrollWidth <= band.clientWidth && copy.offsetHeight <= band.clientHeight) break;
      }
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(band);
    document.fonts.addEventListener("loadingdone", fit);
    return () => {
      observer.disconnect();
      document.fonts.removeEventListener("loadingdone", fit);
    };
  }, [page, width, safe, type, ready]);
}

function Arrive({
  animated,
  reduced,
  pace,
  delay,
  children,
  className = "",
  lang,
  accent,
}: SceneMotion & {
  delay: number;
  children: ReactNode;
  className?: string;
  lang?: string;
  accent?: "answer" | "note";
}) {
  const initial = reduced
    ? { opacity: 0 }
    : accent === "answer"
      ? { opacity: 0, y: 10, scale: 0.94 }
      : { opacity: 0, y: accent === "note" ? 6 : 8 };
  const target = reduced
    ? { opacity: 1 }
    : accent === "answer"
      ? { opacity: 1, y: 0, scale: 1 }
      : { opacity: 1, y: 0 };
  const transition: Transition =
    accent === "answer" && !reduced
      ? { type: "spring", delay: delay * pace, duration: 0.3 * pace, bounce: 0.18 }
      : {
          delay: delay * pace,
          duration: (reduced ? 0.16 : accent === "note" ? 0.21 : 0.32) * pace,
          ease: accent ? [0.18, 0.8, 0.28, 1] : "easeOut",
        };
  const controls = usePausableEntrance(target, transition, animated);
  return (
    <motion.span
      className={className}
      lang={lang}
      initial={animated ? initial : false}
      animate={animated ? controls : undefined}
    >
      {children}
    </motion.span>
  );
}

function GapUnderline({ animated, reduced, pace }: SceneMotion) {
  const controls = usePausableEntrance(
    reduced ? { opacity: 1 } : { scaleX: 1 },
    { delay: GAP_BEATS.underline * pace, duration: 0.18 * pace, ease: "easeOut" },
    animated,
  );
  return (
    <motion.i
      className="teacher-gap-underline"
      aria-hidden="true"
      initial={animated ? (reduced ? { opacity: 0 } : { scaleX: 0 }) : false}
      animate={animated ? controls : undefined}
    />
  );
}

function StudyScene({ page, playing, width, animated, reduced, pace }: StudyProps) {
  const safe = useRef<HTMLDivElement>(null);
  const type = useRef<HTMLDivElement>(null);
  const clock = useEntranceClock(!playing, page.id);
  const f = page.fields;
  const [, gapPunctuation = "", gapSuffix = ""] =
    (f.after ?? "").trim().match(/^([,.!?;:]*)(.*)$/s) ?? [];
  const motionProps = { animated, reduced, pace };
  useFitStudyCopy(safe, type, page, width);
  const line = (text: string | undefined) => encodeWordJoiners(text ?? "");
  return (
    <EntranceClockContext.Provider value={clock}>
      <div className="teacher-study-band" ref={safe}>
        <div className="teacher-study-copy" ref={type}>
          {page.template === "compare" && (
            <>
              <Arrive className="teacher-study-line" delay={0} {...motionProps}>
                {line(f.first)}
              </Arrive>
              <div className="teacher-study-rule" />
              <Arrive
                className="teacher-study-line teacher-study-accent"
                delay={0.62}
                {...motionProps}
              >
                {line(f.second)}
              </Arrive>
              {f.note && (
                <Arrive
                  className="teacher-study-note"
                  lang="vi"
                  accent="note"
                  delay={1.1}
                  {...motionProps}
                >
                  {line(f.note)}
                </Arrive>
              )}
            </>
          )}
          {page.template === "clue" && (
            <>
              <Arrive className="teacher-study-prompt" delay={0} {...motionProps}>
                {line(f.clue)}
              </Arrive>
              <Arrive
                className="teacher-study-line teacher-study-accent"
                delay={2.1}
                accent="answer"
                {...motionProps}
              >
                {line(f.answer)}
              </Arrive>
            </>
          )}
          {page.template === "gap" && (
            <>
              <div className="teacher-study-line">
                {line(f.before)}
                {f.before && " "}
                <span className="teacher-gap-tail">
                  <span className="teacher-gap-slot">
                    <Arrive
                      className="teacher-study-accent"
                      accent="answer"
                      delay={GAP_BEATS.answer}
                      {...motionProps}
                    >
                      {line(f.answer)}
                    </Arrive>
                    <GapUnderline {...motionProps} />
                  </span>
                  {gapPunctuation}
                </span>
                {gapSuffix && ` ${line(gapSuffix.trimStart())}`}
              </div>
              {f.note && (
                <Arrive
                  className="teacher-study-note"
                  lang="vi"
                  accent="note"
                  delay={GAP_BEATS.note}
                  {...motionProps}
                >
                  {line(f.note)}
                </Arrive>
              )}
            </>
          )}
          {page.template === "spelling" && (
            <>
              <div className="teacher-study-line teacher-spelling">
                {lettersOf(f.word ?? "").map((character, index) => (
                  <Arrive key={index} delay={index * 0.12} {...motionProps}>
                    {character}
                  </Arrive>
                ))}
              </div>
              {f.note && (
                <Arrive
                  className="teacher-study-note"
                  lang="vi"
                  accent="note"
                  delay={lettersOf(f.word ?? "").length * 0.12 + 0.16}
                  {...motionProps}
                >
                  {line(f.note)}
                </Arrive>
              )}
            </>
          )}
          {page.template === "family" && (
            <>
              <Arrive
                className="teacher-study-line teacher-study-accent"
                delay={0}
                {...motionProps}
              >
                {line(f.root)}
              </Arrive>
              <div className="teacher-study-rule" />
              <div className="teacher-family">
                {familyForms(f.forms ?? "").map(({ word, label }, index) => (
                  <Arrive
                    className="teacher-family-form"
                    key={word}
                    delay={0.65 + 0.48 * index}
                    {...motionProps}
                  >
                    <span>{line(word)}</span>
                    {label && <small>{line(label)}</small>}
                  </Arrive>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </EntranceClockContext.Provider>
  );
}

function ListenScene({
  page,
  playing,
  width,
  onEnd,
  animated,
  reduced,
  pace,
  externalProgress,
}: TimedStudyProps) {
  const safe = useRef<HTMLDivElement>(null);
  const copy = useRef<HTMLDivElement>(null);
  const { text = "", meaning = "", voice = "en-US" } = page.fields;
  const { status, speak } = useTeacherVoice({ text, accent: voice, playing, animated, pace });
  const [transcriptReady, setTranscriptReady] = useState(!animated);
  if (!transcriptReady && (status === "done" || status === "unavailable")) setTranscriptReady(true);
  const reveal = transcriptReady;
  const clock = useEntranceClock(!playing || !reveal, page.id);
  useFitStudyCopy(safe, copy, page, width, reveal);
  return (
    <EntranceClockContext.Provider value={clock}>
      <div className="teacher-listen-band" data-teacher-voice={status}>
        <div className="teacher-listen-audio">
          <button
            type="button"
            className="teacher-listen-speaker"
            aria-label="Play pronunciation"
            title="Play pronunciation"
            onClick={speak}
          >
            <Volume2 size={23} />
          </button>
          {status === "unavailable" && <span role="status">Device voice unavailable</span>}
        </div>
        <div className="teacher-media-copy-band" ref={safe}>
          {reveal && (
            <div className="teacher-study-copy" ref={copy} data-teacher-transcript>
              <ListenTranscript {...{ text, meaning, animated, playing, reduced, pace }} />
            </div>
          )}
        </div>
      </div>
      {animated && reveal && (
        <PreviewProgress
          seconds={teacherPageSeconds(page, reduced) * pace}
          playing={playing}
          onEnd={onEnd}
          externalProgress={externalProgress}
        />
      )}
    </EntranceClockContext.Provider>
  );
}

function ListenTranscript({
  text,
  meaning,
  animated,
  playing,
  reduced,
  pace,
}: SceneMotion & {
  text: string;
  meaning: string;
  playing: boolean;
}) {
  const [animateOnReveal] = useState(animated && playing);
  const motionProps = { animated: animateOnReveal, reduced, pace };
  return (
    <>
      <Arrive className="teacher-study-line" delay={0.18} {...motionProps}>
        <span lang="en">{encodeWordJoiners(text)}</span>
      </Arrive>
      {meaning && (
        <Arrive className="teacher-study-note" accent="note" delay={0.54} {...motionProps}>
          <span lang="vi">{encodeWordJoiners(meaning)}</span>
        </Arrive>
      )}
    </>
  );
}

function PictureScene({
  page,
  playing,
  width,
  onEnd,
  animated,
  reduced,
  pace,
  externalProgress,
}: TimedStudyProps) {
  const safe = useRef<HTMLDivElement>(null);
  const copy = useRef<HTMLDivElement>(null);
  const { photo, clue = "", answer = "" } = page.fields;
  const asset = TEACHER_CLUE_PHOTOS.find(({ id }) => id === photo);
  const [state, setState] = useState<"loading" | "ready" | "unavailable">("loading");
  const settled = !asset || state !== "loading";
  const clock = useEntranceClock(!playing || !settled, page.id);
  useFitStudyCopy(safe, copy, page, width);
  useEffect(() => {
    if (settled) return;
    const timeout = setTimeout(() => setState("unavailable"), 4000);
    return () => clearTimeout(timeout);
  }, [settled]);
  return (
    <EntranceClockContext.Provider value={clock}>
      <div className="teacher-picture-band">
        <div className="teacher-picture-frame">
          {!asset || state === "unavailable" ? (
            <span className="teacher-picture-unavailable" role="status">
              <ImageOff size={20} /> Image unavailable
            </span>
          ) : (
            <img
              src={asset.url}
              alt=""
              onLoad={() => setState("ready")}
              onError={() => setState("unavailable")}
            />
          )}
        </div>
        <div className="teacher-media-copy-band" ref={safe}>
          <div className="teacher-study-copy" ref={copy}>
            <span className="teacher-study-prompt">{encodeWordJoiners(clue)}</span>
            <Arrive
              className="teacher-study-line teacher-study-accent"
              delay={2.15}
              accent="answer"
              {...{ animated, reduced, pace }}
            >
              {encodeWordJoiners(answer)}
            </Arrive>
          </div>
        </div>
      </div>
      {animated && settled && (
        <PreviewProgress
          seconds={teacherPageSeconds(page, reduced) * pace}
          playing={playing}
          onEnd={onEnd}
          externalProgress={externalProgress}
        />
      )}
    </EntranceClockContext.Provider>
  );
}

function PreviewProgress({
  seconds,
  playing,
  onEnd,
  externalProgress,
}: {
  seconds: number;
  playing: boolean;
  onEnd: () => void;
  externalProgress?: MotionValue<number>;
}) {
  const clock = useEntranceClock(!playing, "page");
  const localProgress = useMotionValue(0);
  const progress = externalProgress ?? localProgress;
  const fired = useRef(false);
  useAnimationFrame(() => {
    if (!playing || fired.current) return;
    const value = Math.min(1, clock.getPlayed() / seconds);
    progress.set(value);
    if (value === 1) {
      fired.current = true;
      onEnd();
    }
  });
  return externalProgress ? null : (
    <div className="teacher-canvas-progress" aria-hidden="true">
      <motion.span style={{ scaleX: progress }} />
    </div>
  );
}

export function TeacherPreview({
  page,
  index,
  total,
  label,
  playing,
  animated,
  reduced,
  pace,
  take,
  onEnd,
  externalProgress,
  surface = "preview",
}: {
  page: TeacherPageDraft;
  index: number;
  total: number;
  label?: string;
  playing: boolean;
  take: number;
  onEnd: () => void;
  /** The feed can draw its own bar using the same clock that ends this scene. */
  externalProgress?: MotionValue<number>;
  surface?: "preview" | "feed";
} & SceneMotion) {
  const frame = useRef<HTMLDivElement>(null);
  const [{ width, height }, setSize] = useState({ width: 320, height: 569 });
  useLayoutEffect(() => {
    const canvas = frame.current;
    if (!canvas) return;
    const measure = () => setSize({ width: canvas.clientWidth, height: canvas.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);
  const template = TEACHER_TEMPLATES[page.template];
  const palette = getPalette(template.palette);
  const f = page.fields;
  const issue = teacherPageIssue(page);
  const mediaTimed = page.template === "listen" || page.template === "picture";
  const style = {
    "--vocab-ink": palette?.ink ?? "#fafafa",
    "--vocab-accent": palette?.accentA ?? "#ffdf75",
    "--vocab-accent-alt": palette?.accentB ?? "#91e4e0",
    "--vocab-button-ink": palette?.onAccent ?? "#171717",
    background: surface === "preview" ? (palette?.background ?? "#102f38") : undefined,
    fontFamily: `${palette?.font ?? "Inter"}, Inter, sans-serif`,
  } as CSSProperties;
  const spec: CanvasSpec = {
    ...DEFAULT_CANVAS,
    text: encodeWordJoiners(f.text ?? ""),
    font: palette?.font ?? "Inter",
    size: Math.min(72, width * 0.19),
    color: palette?.ink ?? "#fafafa",
    letterSpacing: 0,
    weight: 800,
    loop: "none",
    entrance: (f.entrance as Entrance | undefined) ?? "slide",
  };
  return (
    <div
      className={surface === "feed" ? "teacher-scene-surface" : "teacher-canvas"}
      ref={frame}
      style={style}
      data-teacher-template={page.template}
    >
      <div className="teacher-canvas-head">
        <span>{label ?? template.label}</span>
        {!externalProgress && <span>{index + 1} / {total}</span>}
      </div>
      <div className="teacher-canvas-scene" key={`${page.id}:${take}`}>
        {issue ? (
          <p className="teacher-canvas-empty">{issue}</p>
        ) : page.template === "listen" ? (
          <ListenScene {...{ page, playing, width, animated, reduced, pace, onEnd, externalProgress }} />
        ) : page.template === "picture" ? (
          <PictureScene {...{ page, playing, width, animated, reduced, pace, onEnd, externalProgress }} />
        ) : page.template === "kinetic" ? (
          <WordSequenceText
            spec={spec}
            playKey={take}
            revealed={!animated || reduced}
            paused={!playing}
            canvasWidth={width}
            background={palette?.background}
            fitInsets={INSETS}
            timeScale={pace}
            entrance={spec.entrance}
            dataEmphasis={f.emphasis?.trim() ? [f.emphasis.trim()] : []}
            emphasisPool={["color"]}
            accentColor={palette?.accentA}
          />
        ) : page.template === "correction" ? (
          <ErrorMarkingPage
            scene={correction(page)}
            spec={spec}
            briskExplanation
            playing={playing}
            reducedMotion={reduced}
            still={!animated}
            playKey={take}
            timeScale={pace}
            insets={INSETS}
          />
        ) : page.template === "translation" ? (
          <ErrorMarkingAnswer
            scene={translation(page)}
            spec={spec}
            playing={playing}
            reducedMotion={reduced}
            still={!animated}
            playKey={take}
            timeScale={pace}
            insets={INSETS}
          />
        ) : page.template === "spin" ? (
          <div className="teacher-reel-stage">
            <SlotSpinPage
              kind={spinKind(page)}
              before={f.before?.trim() ?? ""}
              after={f.after?.trim() ?? ""}
              options={spinChoices(f.options ?? "")}
              spec={spec}
              canvasWidth={width}
              budgetHeight={Math.max(100, height - INSETS.top - INSETS.bottom)}
              playing={playing}
              reducedMotion={reduced}
              still={!animated}
              playKey={take}
              timeScale={pace}
            />
          </div>
        ) : (
          <StudyScene {...{ page, playing, width, animated, reduced, pace }} />
        )}
        {animated && (issue || !mediaTimed) && (
          <PreviewProgress
            seconds={(issue ? 0.5 : teacherPageSeconds(page, reduced)) * pace}
            playing={playing}
            onEnd={onEnd}
            externalProgress={externalProgress}
          />
        )}
      </div>
    </div>
  );
}
