import { useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  easeIn,
  easeOut,
  motion,
  useAnimationFrame,
  useMotionValue,
  useTransform,
  type MotionValue,
} from "framer-motion";
import type { CanvasSpec } from "@/features/canvas";
import { getWordAnchorKey } from "@/features/kinetic-text";
import { useEntranceClock } from "@/features/post-player/hooks/usePausableEntrance";
import {
  answerFlipTokens,
  errorAnswerTiming,
  planBackTurns,
  type ErrorMarkingAnswerScene,
} from "../lib/content-types/error-answer-flip";
import "./error-marking.css";
import "./error-answer-flip.css";

function FlipSyllable({
  text,
  back,
  clock,
  start,
  duration,
  calm,
}: {
  text: string;
  back: boolean;
  clock: MotionValue<number>;
  start: number;
  duration: number;
  calm: boolean;
}) {
  const interval = [start, start + duration];
  const opacity = useTransform(clock, interval, back ? [0, 1] : [1, 0]);
  const rotateY = useTransform(clock, interval, back ? [90, 0] : [0, -90], {
    ease: back ? easeOut : easeIn,
  });
  return (
    <span className="error-answer-unit" data-error-flip-unit>
      <motion.span
        data-error-flip-syllable
        style={{ opacity, rotateY: calm ? 0 : rotateY, transformPerspective: 480 }}
      >
        {text}
      </motion.span>
    </span>
  );
}

export function ErrorMarkingAnswer({
  scene,
  spec,
  playing,
  reducedMotion,
  still,
  playKey,
  timeScale,
  insets,
}: {
  scene: ErrorMarkingAnswerScene;
  spec: CanvasSpec;
  playing: boolean;
  reducedMotion: boolean;
  still: boolean;
  playKey: number;
  timeScale: number;
  insets: { top: number; bottom: number };
}) {
  const safe = useRef<HTMLDivElement>(null);
  const english = useRef<HTMLParagraphElement>(null);
  const vietnamese = useRef<HTMLParagraphElement>(null);
  const timing = useMemo(() => errorAnswerTiming(scene), [scene]);
  const { flipAt, flipStep, flipFor, frontEnd, end } = timing;
  const [backTurns, setBackTurns] = useState<number[]>([]);
  const clock = useEntranceClock(!playing || still, String(playKey));
  const time = useMotionValue(0);
  useAnimationFrame(() => {
    if (!clock.paused && time.get() < end) time.set(Math.min(end, clock.getPlayed() / timeScale));
  });
  useLayoutEffect(() => {
    const band = safe.current;
    if (!band) return;
    const fit = () => {
      for (const text of [english.current, vietnamese.current]) {
        if (!text) continue;
        for (let size = spec.size; size >= 10; size -= 1) {
          text.style.fontSize = `${size}px`;
          if (text.scrollWidth <= text.clientWidth && text.offsetHeight <= band.clientHeight) break;
        }
      }
      if (!english.current || !vietnamese.current) return;
      // Measure the stationary wrappers, not the glyphs that are turning inside them.
      const bounds = (face: HTMLElement) =>
        Array.from(face.querySelectorAll("[data-error-flip-unit]"), (unit) =>
          unit.getBoundingClientRect(),
        );
      const starts = planBackTurns(bounds(english.current), bounds(vietnamese.current), timing);
      setBackTurns((old) =>
        old.length === starts.length && old.every((start, i) => start === starts[i]) ? old : starts,
      );
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(band);
    document.fonts.addEventListener("loadingdone", fit);
    return () => {
      observer.disconnect();
      document.fonts.removeEventListener("loadingdone", fit);
    };
  }, [timing, spec.font, spec.size, spec.weight, still]);

  const accents = new Set(scene.accents.map(getWordAnchorKey));
  const style = { fontFamily: spec.font, fontWeight: spec.weight, fontSize: spec.size };
  const line = (lang: "en" | "vi") => {
    const back = lang === "vi";
    let order = 0;
    return answerFlipTokens(back ? scene.translation : scene.corrected, lang).map(
      (token, index) => {
        if (!token.parts.length) return token.text;
        const accented = !back && accents.has(getWordAnchorKey(token.text));
        return (
          <span key={index} className={accented ? "error-marking-accent" : undefined}>
            {still
              ? token.text
              : token.parts.map((part, i) => {
                  if (!/\S/u.test(part)) return part;
                  const slot = order++;
                  return (
                    <FlipSyllable
                      key={i}
                      text={part}
                      back={back}
                      clock={time}
                      start={
                        back
                          ? (backTurns[slot] ?? frontEnd + slot * flipStep)
                          : flipAt + slot * flipStep
                      }
                      duration={flipFor}
                      calm={reducedMotion}
                    />
                  );
                })}
          </span>
        );
      },
    );
  };
  return (
    <div
      ref={safe}
      className="error-marking-safe"
      data-error-phase="answer"
      style={{ top: insets.top, bottom: insets.bottom }}
    >
      <div className="error-answer-face">
        <p ref={english} className="error-answer-copy" lang="en" style={style}>
          {line("en")}
        </p>
      </div>
      {!still && (
        <div className="error-answer-face">
          <p ref={vietnamese} className="error-answer-copy" lang="vi" style={style}>
            {line("vi")}
          </p>
        </div>
      )}
    </div>
  );
}
