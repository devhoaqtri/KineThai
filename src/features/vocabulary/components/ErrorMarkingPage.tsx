import {
  Fragment,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { motion, useAnimationFrame, useMotionValue } from "framer-motion";
import type { CanvasSpec } from "@/features/canvas";
import {
  EntranceClockContext,
  useEntranceClock,
  usePausableEntrance,
} from "@/features/post-player/hooks/usePausableEntrance";
import {
  EDIT_TIMING,
  correctionAccent,
  errorSceneTiming,
  explanationRuns,
  type ErrorMarkingScene,
} from "../lib/content-types/error-marking";
import type { ErrorStroke, SentenceEdit, SentencePart } from "../lib/content-types/error-marking-schema";
import { errorStrokePath } from "../lib/error-marking-strokes";
import "./error-marking.css";

type EditMotion = { animate: boolean; calm: boolean; scale: number };

function Arrive({
  children,
  delay,
  animate,
  calm,
  scale,
  brisk = false,
}: {
  children: ReactNode;
  delay: number;
  animate: boolean;
  calm: boolean;
  scale: number;
  brisk?: boolean;
}) {
  const controls = usePausableEntrance(
    { opacity: 1, y: 0 },
    {
      delay: delay * scale,
      duration: (brisk ? 0.2 : 0.26) * scale,
      ease: brisk ? [0.18, 0.8, 0.28, 1] : "easeOut",
    },
    animate,
  );
  return (
    <motion.span
      className="error-marking-word"
      initial={animate ? { opacity: 0, y: calm ? 0 : 7 } : false}
      animate={animate ? controls : undefined}
    >
      {children}
    </motion.span>
  );
}

function Stroke({
  stroke,
  delay,
  animate,
  calm,
  scale,
}: {
  stroke: ErrorStroke;
  delay: number;
  animate: boolean;
  calm: boolean;
  scale: number;
}) {
  const svg = useRef<SVGSVGElement>(null);
  const [path, setPath] = useState("");
  useLayoutEffect(() => {
    const element = svg.current;
    if (!element) return;
    const measure = () =>
      setPath(errorStrokePath(stroke, element.clientWidth, element.clientHeight));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [stroke]);
  const controls = usePausableEntrance(
    calm ? { opacity: 1 } : { opacity: 1, pathLength: 1 },
    { delay: delay * scale, duration: (calm ? 0.2 : EDIT_TIMING.markFor) * scale, ease: "easeOut" },
    animate,
  );
  return (
    <svg ref={svg} className="error-marking-stroke" data-stroke={stroke} aria-hidden="true">
      <motion.path
        d={path}
        initial={animate ? (calm ? { opacity: 0 } : { opacity: 0, pathLength: 0 }) : false}
        animate={animate ? controls : undefined}
      />
    </svg>
  );
}

function SwapCorrection({ edit, animate, calm, scale }: EditMotion & { edit: SentenceEdit }) {
  const pair = useRef<HTMLSpanElement>(null);
  const first = useRef<HTMLSpanElement>(null);
  const second = useRef<HTMLSpanElement>(null);
  const distances = useRef({ forward: 0, back: 0 });
  const leadX = useMotionValue(0);
  const trailX = useMotionValue(0);
  const leadY = useMotionValue("0em");
  const trailY = useMotionValue("0em");
  const clock = useContext(EntranceClockContext);
  const { markAt, editAt, swapFor } = EDIT_TIMING;
  const moving = animate && !calm;
  const text = moving ? edit.wrong : edit.right;
  const [left, right] = text.trim().split(/\s+/);
  const accentWord = correctionAccent(edit)?.text;
  const accent = useMotionValue("inherit");
  const fixedColor = moving ? accent : "var(--vocab-accent)";
  const arrowsOut = usePausableEntrance(
    { opacity: 0 },
    { delay: editAt * scale, duration: 0.18 * scale },
    moving,
  );
  const paint = () => {
    const raw = Math.max(0, Math.min(1, (clock.getPlayed() / scale - editAt) / swapFor));
    const progress = raw * raw * (3 - 2 * raw);
    const arc = 0.56 * Math.sin(Math.PI * progress);
    leadX.set(distances.current.forward * progress);
    trailX.set(-distances.current.back * progress);
    leadY.set(`${-arc}em`);
    trailY.set(`${arc}em`);
    accent.set(raw >= 1 ? "var(--vocab-accent)" : "inherit");
  };
  useLayoutEffect(() => {
    const frame = pair.current;
    const a = first.current;
    const b = second.current;
    if (!moving || !frame || !a || !b) return;
    const measure = () => {
      const gap = Number.parseFloat(getComputedStyle(frame).columnGap) || 0;
      distances.current = {
        forward: b.getBoundingClientRect().width + gap,
        back: a.getBoundingClientRect().width + gap,
      };
      paint();
    };
    const observer = new ResizeObserver(measure);
    observer.observe(a);
    observer.observe(b);
    measure();
    return () => observer.disconnect();
    // The clock object changes on pause, but its played-time getter always reads the same clock.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moving, scale]);
  useAnimationFrame(() => {
    if (moving && !clock.paused && clock.getPlayed() / scale <= editAt + swapFor + 0.5) paint();
  });
  return (
    <>
      {text.match(/^\s*/)?.[0]}
      <span ref={pair} className="error-marking-swap" data-swap>
        <motion.span
          ref={first}
          data-correction-accent={left === accentWord || undefined}
          style={{ x: leadX, y: leadY, color: left === accentWord ? fixedColor : undefined }}
        >
          {left}
        </motion.span>
        <motion.span
          ref={second}
          data-correction-accent={right === accentWord || undefined}
          style={{ x: trailX, y: trailY, color: right === accentWord ? fixedColor : undefined }}
        >
          {right}
        </motion.span>
        {moving && (
          <motion.span
            className="error-marking-swap-arrows"
            initial={{ opacity: 1 }}
            animate={arrowsOut}
          >
            <Stroke stroke="swap" delay={markAt} animate calm={false} scale={scale} />
          </motion.span>
        )}
      </span>
      {text.match(/\s*$/)?.[0]}
    </>
  );
}

function InlineCorrection({ edit, animate, calm, scale }: EditMotion & { edit: SentenceEdit }) {
  const { markAt, editAt, editFor } = EDIT_TIMING;
  const clock = useContext(EntranceClockContext);
  const oldText = useRef<HTMLSpanElement>(null);
  const newText = useRef<HTMLSpanElement>(null);
  const [sizes, setSizes] = useState({ from: 0, to: 0 });
  const width = useMotionValue(0);
  const wrong = edit.wrong.trim();
  const right = edit.right.trim();
  const oldOut = usePausableEntrance(
    { opacity: 0 },
    { delay: editAt * scale, duration: 0.2 * scale },
    animate,
  );
  const caretOut = usePausableEntrance(
    { opacity: 0 },
    { delay: (editAt + editFor * 0.85) * scale, duration: 0.16 * scale },
    animate && !wrong,
  );
  const newIn = usePausableEntrance(
    { opacity: 1, y: 0 },
    {
      delay: (editAt + editFor + (wrong ? 0.2 : 0) - 0.03) * scale,
      duration: 0.29 * scale,
      ease: "easeOut",
    },
    animate,
  );
  const paint = (from: number, to: number) => {
    const t = clock.getPlayed() / scale;
    // The old ink fades before the gap contracts. For insertion the gap opens
    // first, so the incoming word has room to slide in without touching its neighbours.
    const start = editAt + (wrong ? 0.2 : 0);
    const raw = animate ? Math.max(0, Math.min(1, (t - start) / editFor)) : 1;
    const progress = calm ? Number(raw > 0) : raw * raw * (3 - 2 * raw);
    width.set(from + (to - from) * progress);
  };
  useLayoutEffect(() => {
    const old = oldText.current;
    const next = newText.current;
    const measure = () =>
      setSizes({
        from: old?.getBoundingClientRect().width ?? 0,
        to: next?.getBoundingClientRect().width ?? 0,
      });
    const observer = new ResizeObserver(measure);
    if (old) observer.observe(old);
    if (next) observer.observe(next);
    measure();
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    paint(sizes.from, sizes.to);
    // Same page clock as the entrances; a paused resize still paints its current frame.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sizes, clock.paused]);
  useAnimationFrame(() => {
    if (animate && !clock.paused && clock.getPlayed() / scale < editAt + editFor + 0.5) {
      paint(sizes.from, sizes.to);
    }
  });
  const edges = (text: string) => [text.match(/^\s*/)?.[0], text.match(/\s*$/)?.[0]];
  const [oldLead, oldTail] = edges(edit.wrong);
  const accent = correctionAccent(edit);
  return (
    <motion.span className="error-marking-slot" style={{ width }}>
      {wrong && (
        <motion.span
          ref={oldText}
          className="error-marking-fragment"
          initial={{ opacity: animate ? 1 : 0 }}
          animate={animate ? oldOut : undefined}
        >
          {oldLead}
          <span className="error-marking-target">
            {wrong}
            {animate && (
              <Stroke stroke={edit.stroke} delay={markAt} animate calm={calm} scale={scale} />
            )}
          </span>
          {oldTail}
        </motion.span>
      )}
      {!wrong && animate && (
        <motion.span
          className="error-marking-target"
          data-insertion
          initial={{ opacity: 1 }}
          animate={caretOut}
        >
          <Stroke stroke="caret" delay={markAt} animate calm={calm} scale={scale} />
        </motion.span>
      )}
      {right && (
        <motion.span
          ref={newText}
          className="error-marking-fragment error-marking-right"
          initial={animate ? { opacity: 0, y: calm || wrong ? 0 : "0.45em" } : false}
          animate={animate ? newIn : undefined}
        >
          {accent ? (
            <>
              {edit.right.slice(0, accent.start)}
              <span className="error-marking-accent" data-correction-accent>
                {accent.text}
              </span>
              {edit.right.slice(accent.start + accent.text.length)}
            </>
          ) : (
            edit.right
          )}
        </motion.span>
      )}
    </motion.span>
  );
}

const linePieces = (text: string) => text.match(/\s+|\S+/g) ?? [];

type MarkedPiece = { text: string; stroke?: ErrorStroke; caret?: true };
type ContextPiece = string | MarkedPiece;
const isSpace = (piece: ContextPiece | null | undefined) =>
  typeof piece === "string" && /^\s+$/.test(piece);

function pendingPieces(parts: readonly SentencePart[]): ContextPiece[] {
  const pieces: ContextPiece[] = [];
  let caret = false;
  const push = (text: string, stroke?: ErrorStroke) => {
    if (!text) return;
    if (isSpace(text) || (!caret && !stroke)) {
      pieces.push(text);
    } else {
      pieces.push({ text, stroke, caret: caret || undefined });
      caret = false;
    }
  };
  for (const part of parts) {
    if ("text" in part) {
      for (const token of linePieces(part.text)) push(token);
    } else if (part.stroke === "caret") {
      push(part.wrong);
      caret = true;
    } else {
      push(part.wrong.match(/^\s*/)?.[0] ?? "");
      push(part.wrong.trim(), part.stroke);
      push(part.wrong.match(/\s*$/)?.[0] ?? "");
    }
  }
  if (caret) pieces.push({ text: "", caret: true });
  return pieces;
}

function CorrectionSentence({
  scene: { before, after, edit },
  ...motionProps
}: EditMotion & { scene: Extract<ErrorMarkingScene, { phase: "explain" }> }) {
  const measure = useRef<HTMLParagraphElement>(null);
  const [breaks, setBreaks] = useState<number[]>([]);
  const swap = edit.stroke === "swap";
  const hasSwap = swap || after.some((part) => "stroke" in part && part.stroke === "swap");
  const { pieces, attached } = useMemo(() => {
    const following = pendingPieces(after);
    const attached: ContextPiece[] = [];
    if (!edit.wrong.trim()) {
      // Keep the opening insertion gap on the same line as the word it precedes.
      const first = following.findIndex((piece) => !isSpace(piece));
      if (first >= 0) attached.push(...following.splice(0, first + 1));
    } else if (typeof following[0] === "string") {
      const punctuation = following[0].match(/^\p{P}+/u)?.[0];
      if (punctuation) {
        attached.push(punctuation);
        const rest = following[0].slice(punctuation.length);
        if (rest) following[0] = rest;
        else following.shift();
      }
    }
    return { pieces: [...linePieces(before), null, ...following], attached };
  }, [before, after, edit.wrong]);

  useLayoutEffect(() => {
    const ruler = measure.current;
    if (!ruler) return;
    const tokens = Array.from(ruler.querySelectorAll<HTMLElement>("[data-correction-piece]"));
    const plan = () => {
      const starts = [0];
      let top = tokens[0]?.offsetTop ?? 0;
      const halfLine = parseFloat(getComputedStyle(ruler).lineHeight) / 2;
      for (const token of tokens) {
        if (token.offsetTop - top > halfLine) {
          starts.push(Number(token.dataset.correctionPiece));
          top = token.offsetTop;
        }
      }
      setBreaks((prev) =>
        prev.length === starts.length && prev.every((start, index) => start === starts[index])
          ? prev
          : starts,
      );
    };
    plan();
    const observer = new ResizeObserver(plan);
    observer.observe(ruler);
    // A newly loaded font can move words between lines without changing the ruler's total height.
    for (const token of tokens) observer.observe(token);
    return () => observer.disconnect();
  }, [pieces]);

  const editIndex = pieces.indexOf(null);
  const starts = breaks.length ? breaks : [0];
  const next = starts.findIndex((start) => start > editIndex);
  const active = next < 0 ? starts.length - 1 : next - 1;
  const begin = starts[active] ?? 0;
  const end = starts[active + 1] ?? pieces.length;
  const left = pieces.slice(begin, editIndex);
  const right = pieces.slice(editIndex + 1, end);
  const lineEdit = left.some((piece) => !isSpace(piece))
    ? edit
    : { ...edit, wrong: edit.wrong.trimStart(), right: edit.right.trimStart() };

  const ink = (piece: ContextPiece | null, measuring = false) => {
    if (piece === null || typeof piece === "string") return piece;
    const mark = (stroke: ErrorStroke) =>
      !measuring && <Stroke {...motionProps} stroke={stroke} animate={false} delay={0} />;
    return (
      <>
        {piece.caret && (
          <span
            className="error-marking-target"
            data-insertion
            data-pending-mark={measuring ? undefined : "caret"}
          >
            {mark("caret")}
          </span>
        )}
        {piece.stroke ? (
          <span
            className="error-marking-target"
            data-swap={piece.stroke === "swap" || undefined}
            data-pending-mark={measuring ? undefined : piece.stroke}
          >
            {piece.text}
            {mark(piece.stroke)}
          </span>
        ) : (
          piece.text
        )}
      </>
    );
  };
  const renderLine = (
    line: (ContextPiece | null)[],
    trimStart: boolean,
    trimEnd: boolean,
    measuring = false,
  ) =>
    line.map((piece, index) =>
      ((trimStart && index === 0) || (trimEnd && index === line.length - 1)) && isSpace(piece)
        ? null
        : <Fragment key={index}>{ink(piece, measuring)}</Fragment>,
    );

  return (
    <div className="error-marking-correction" lang="en" data-swap={hasSwap || undefined}>
      {/* Only this ruler wraps. Its inline grid takes the larger of the old and new edits. */}
      <p ref={measure} className="error-marking-measure" aria-hidden="true">
        {pieces.map((piece, index) =>
          piece === null ? (
            <span key={index} className="error-marking-anchor" data-correction-piece={index}>
              <span className="error-marking-reservation">
                <span>{edit.wrong}</span>
                <span>{edit.right}</span>
              </span>
              {renderLine(attached, false, false, true)}
            </span>
          ) : typeof piece === "string" && isSpace(piece) ? (
            piece
          ) : (
            <span key={index} className="error-marking-anchor" data-correction-piece={index}>
              {ink(piece, true)}
            </span>
          ),
        )}
      </p>
      <p
        className="error-marking-lines"
        style={{ visibility: breaks.length ? undefined : "hidden" }}
      >
        {starts.slice(0, active).map((start, index) => (
          <span className="error-marking-line" key={start}>
            {renderLine(pieces.slice(start, starts[index + 1]), true, true)}
          </span>
        ))}
        <span className="error-marking-line">
          {renderLine(left, true, false)}
          {swap ? (
            <SwapCorrection edit={lineEdit} {...motionProps} />
          ) : (
            <InlineCorrection edit={lineEdit} {...motionProps} />
          )}
          {renderLine(attached, false, false)}
          {renderLine(right, false, true)}
        </span>
        {starts.slice(active + 1).map((start, index) => (
          <span className="error-marking-line" key={start}>
            {renderLine(pieces.slice(start, starts[active + index + 2]), true, true)}
          </span>
        ))}
      </p>
    </div>
  );
}

export function ErrorMarkingPage({
  scene,
  spec,
  playing,
  reducedMotion,
  still,
  playKey,
  timeScale,
  insets,
  briskExplanation,
}: {
  scene: ErrorMarkingScene;
  spec: CanvasSpec;
  playing: boolean;
  reducedMotion: boolean;
  still: boolean;
  playKey: number;
  timeScale: number;
  insets: { top: number; bottom: number };
  briskExplanation?: boolean;
}) {
  const [animate] = useState(playing && !still);
  const clock = useEntranceClock(!playing, String(playKey));
  const safe = useRef<HTMLDivElement>(null);
  const copy = useRef<HTMLDivElement>(null);
  const maxFont = Math.max(32, Math.min(58, spec.size * 0.86));

  useLayoutEffect(() => {
    const frame = safe.current;
    const inner = copy.current;
    if (!frame || !inner) return;
    const fit = () => {
      const ink = inner.querySelector<HTMLElement>(".error-marking-measure") ?? inner;
      let size = Math.min(maxFont, frame.clientWidth * 0.125);
      while (size > 10) {
        inner.style.fontSize = `${size}px`;
        if (ink.scrollWidth <= ink.clientWidth && inner.offsetHeight <= frame.clientHeight) break;
        size -= 1;
      }
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(frame);
    document.fonts.addEventListener("loadingdone", fit);
    return () => {
      observer.disconnect();
      document.fonts.removeEventListener("loadingdone", fit);
    };
  }, [maxFont, scene, spec.font, spec.weight]);

  const { wordStep, firstMark, markStep } = errorSceneTiming(scene);
  const arrive = { animate, calm: reducedMotion, scale: timeScale };
  let word = 0;
  let mark = 0;
  let pendingCarets: ReactNode[] = [];
  const words = (text: string) =>
    text.split(/(\s+)/).map((token, key) => {
      if (!token || /^\s+$/.test(token)) return token;
      const entrance = (
        <Arrive key={key} delay={word++ * wordStep} {...arrive}>
          {token}
        </Arrive>
      );
      if (!pendingCarets.length) return entrance;
      const carets = pendingCarets;
      pendingCarets = [];
      return (
        <span key={key} className="error-marking-anchor">
          {carets}
          {entrance}
        </span>
      );
    });
  const scan =
    scene.phase === "scan"
      ? scene.segments.map((part, index) => {
          if ("text" in part) return <Fragment key={index}>{words(part.text)}</Fragment>;
          const delay = firstMark + mark++ * markStep;
          const before = part.wrong.match(/^\s*/)?.[0];
          const after = part.wrong.trim() ? part.wrong.match(/\s*$/)?.[0] : "";
          if (part.stroke === "caret") {
            // Keep the zero-width mark with the next word even when that word starts a new line.
            pendingCarets.push(
              <span key={index} className="error-marking-target" data-insertion>
                <Stroke stroke={part.stroke} delay={delay} {...arrive} />
              </span>,
            );
            return before;
          }
          return (
            <Fragment key={index}>
              {before}
              <span
                className="error-marking-target"
                data-swap={part.stroke === "swap" || undefined}
              >
                {words(part.wrong.trim())}
                <Stroke stroke={part.stroke} delay={delay} {...arrive} />
              </span>
              {after}
            </Fragment>
          );
        })
      : null;
  return (
    <EntranceClockContext.Provider value={clock}>
      <div
        ref={safe}
        className="error-marking-safe"
        data-error-phase={scene.phase}
        style={{ top: insets.top, bottom: insets.bottom }}
      >
        <div
          ref={copy}
          className="error-marking-copy"
          style={{
            fontFamily: spec.font,
            fontWeight: spec.weight,
            fontSize: maxFont,
          }}
        >
          {scene.phase === "scan" ? (
            <p className="error-marking-sentence">
              {scan}
              {pendingCarets}
            </p>
          ) : (
            <>
              <CorrectionSentence scene={scene} {...arrive} />
              <p className="error-marking-reason" lang="vi">
                <Arrive delay={EDIT_TIMING.reasonAt} brisk={briskExplanation} {...arrive}>
                  {explanationRuns(scene.edit.explanationVi).map(({ text, quoted }, index) =>
                    quoted ? (
                      <span key={index} className="error-marking-term">
                        {text}
                      </span>
                    ) : (
                      text
                    ),
                  )}
                </Arrive>
              </p>
              <p className="error-marking-example" lang="en">
                <Arrive delay={EDIT_TIMING.exampleAt} {...arrive}>
                  {scene.edit.exampleEn}
                </Arrive>
              </p>
            </>
          )}
        </div>
      </div>
    </EntranceClockContext.Provider>
  );
}
