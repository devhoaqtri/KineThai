/**
 * A quiz card's slot spin: the line's fixed words with a slot-machine reel where the asked-for
 * word goes (`pass [ out ]`, `[ make ] a decision`), the right word among the distractors.
 * The reel slows, ticks through its last lap at reading pace and comes to rest on `?`, never on
 * an answer. One component for every kind that spins; each kind's numbers and look come from
 * its own tuning file (lib/content-types/<kind>-tuning.ts).
 *
 * Motion rules (AGENTS.md):
 *  - The fixed words and the reel frame arrive through usePausableEntrance, under this page's
 *    own entrance clock, so an overlay or a pause holds them where they are.
 *  - The reel's position is a pure function of that clock's played time (lib/slot-reel): it
 *    freezes on pause, resumes from the same spot, restarts with the page, and a still export
 *    draws the rest frame exactly.
 *  - Reduced motion, or a page that arrives while nothing plays, shows the options as a still
 *    column that fades in, opacity only.
 *  - It never moves the card on: no callback, no animation-end handler. The page lasts what its
 *    playback clock gives it (content-types stageDurationMs) or until the reader taps.
 *
 * Exports: SlotSpinPage
 * Depends on: framer-motion, post-player entrance clock, ../lib/slot-reel, content-types tuning
 */
import { useLayoutEffect, useMemo, useState, type CSSProperties } from "react";
import { motion, useAnimationFrame, useMotionValue } from "framer-motion";
import {
  EntranceClockContext,
  useEntranceClock,
  usePausableEntrance,
} from "@/features/post-player/hooks/usePausableEntrance";
import type { CanvasSpec } from "@/features/canvas";
import {
  REEL_REST,
  reelCells,
  reelEndCell,
  reelOffset,
  reelSeconds,
  staticOptionDelay,
} from "../lib/slot-reel";
import { getTuning, type QuizKind, type SpinLook } from "../lib/content-types/tuning";

const ENTRANCE = { opacity: 1, y: 0 } as const;

/**
 * Font size that fits the fixed words and the widest option on one line in the band, and the
 * window's rows in its height, with the widest option's own width so the frame is drawn
 * around the real text rather than a character-count guess.
 * @returns Pixels, and the widest option in em
 */
function fitSpin(
  before: string,
  after: string,
  options: readonly string[],
  spec: Pick<CanvasSpec, "font" | "weight" | "size">,
  look: SpinLook,
  width: number,
  height: number | undefined,
): { size: number; widestEm: number } {
  const all = [...options, REEL_REST];
  const longest = Math.max(...all.map((item) => item.length), 1);
  let fixedEm = (before.length + after.length) * 0.56;
  let widestEm = longest * 0.56;
  if (typeof document !== "undefined") {
    const context = document.createElement("canvas").getContext("2d");
    if (context) {
      context.font = `${spec.weight} 100px ${spec.font}, sans-serif`;
      fixedEm = (context.measureText(before).width + context.measureText(after).width) / 100;
      widestEm = Math.max(...all.map((item) => context.measureText(item).width)) / 100;
    }
  }
  const gaps = (before ? look.gapEm : 0) + (after ? look.gapEm : 0);
  const byWidth = (width * 0.9) / (fixedEm + widestEm + gaps + 2 * look.framePadEm);
  const byHeight = height ? height / (look.windowRows * look.cellEm + 0.4) : Infinity;
  return {
    size: Math.max(18, Math.min(look.maxFontPx, spec.size * look.sizeScale, byWidth, byHeight)),
    widestEm,
  };
}

/** One element's entrance, held by the page clock. */
function Arrive({
  delay,
  enabled,
  y = 10,
  style,
  className,
  children,
}: {
  delay: number;
  enabled: boolean;
  y?: number;
  style?: CSSProperties;
  className?: string;
  children: React.ReactNode;
}) {
  const controls = usePausableEntrance(
    ENTRANCE,
    { duration: 0.38, ease: [0.22, 1, 0.36, 1], delay },
    enabled,
  );
  return (
    <motion.div
      className={className}
      style={style}
      initial={enabled ? { opacity: 0, y } : false}
      animate={enabled ? controls : undefined}
    >
      {children}
    </motion.div>
  );
}

export function SlotSpinPage({
  kind,
  before,
  after,
  options,
  spec,
  canvasWidth,
  budgetHeight,
  playing,
  reducedMotion,
  still,
  playKey,
  timeScale,
}: {
  /** Whose tuning draws the page. */
  kind: QuizKind;
  /** The fixed words before the slot ("pass", or "" when the slot opens the line). */
  before: string;
  /** The fixed words after the slot ("a decision", or ""). */
  after: string;
  options: readonly string[];
  /** The card's clue type: font, weight, colour and its clue size. */
  spec: CanvasSpec;
  canvasWidth: number;
  /** The clue band's vertical budget; the window is fitted inside it. */
  budgetHeight?: number;
  playing: boolean;
  reducedMotion: boolean;
  still: boolean;
  playKey: number;
  /** The reader's pace stretch; the reel runs this much slower. */
  timeScale: number;
}) {
  const { reel, look } = getTuning(kind);
  // Latched for the life of the page, like the clue text (VocabularyStage StageText): a
  // page that arrives with nothing playing is shown finished and stays that way.
  const [arrivedPlaying] = useState(playing && !still);
  const calm = reducedMotion || !arrivedPlaying;
  const clock = useEntranceClock(!playing, String(playKey));
  const { size, widestEm } = useMemo(
    () => fitSpin(before, after, options, spec, look, canvasWidth, budgetHeight),
    [before, after, options, spec, look, canvasWidth, budgetHeight],
  );
  const cell = size * look.cellEm;
  const cells = useMemo(() => reelCells(options, reel), [options, reel]);
  const end = reelEndCell(options.length, reel);
  const restOffset = -end * cell;
  // The window's rows above the focus row: the reel's top sits that many rows up.
  const above = Math.floor(look.windowRows / 2);
  const offset = useMotionValue(calm ? restOffset : 0);
  const place = () => {
    const seconds = clock.getPlayed() / Math.max(0.1, timeScale);
    offset.set(-reelOffset(seconds, options.length, reel) * cell);
  };
  // Any change of size or a pause lands the reel where the clock says, at once.
  useLayoutEffect(() => {
    if (calm) offset.set(restOffset);
    else place();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calm, cell, playing, restOffset]);
  const doneAt = reelSeconds(options.length, reel) * Math.max(0.1, timeScale);
  useAnimationFrame(() => {
    if (calm || !playing) return;
    if (clock.getPlayed() > doneAt + 0.1) return;
    place();
  });
  const animate = !calm;
  // The focus row is fully drawn a little inside its edges; the neighbours fade to
  // `neighbourOpacity` and then out. With three rows this is 22 / 36 / 64 / 78%.
  const fade = look.neighbourOpacity;
  const fullFrom = (above / look.windowRows) * 100 + 8 / 3;
  const fullTo = ((above + 1) / look.windowRows) * 100 - 8 / 3;
  const pct = (value: number) => `${Math.round(value * 100) / 100}%`;
  const mask = `linear-gradient(to bottom, transparent 0%, rgba(0,0,0,${fade}) ${pct(fullFrom - 14)}, #000 ${pct(fullFrom)}, #000 ${pct(fullTo)}, rgba(0,0,0,${fade}) ${pct(fullTo + 14)}, transparent 100%)`;
  const frameStyle: CSSProperties = {
    position: "relative",
    height: look.windowRows * cell,
    width: `${widestEm + 2 * look.framePadEm}em`,
    overflow: "hidden",
    // The neighbours fade towards the window's edges; the middle row is the one in focus.
    WebkitMaskImage: mask,
    maskImage: mask,
  };
  const fixed = (text: string, delay: number) =>
    text ? (
      <Arrive delay={delay} enabled={animate} y={0}>
        <span className="vocab-spin-fixed">{text}</span>
      </Arrive>
    ) : null;
  return (
    <EntranceClockContext.Provider value={clock}>
      <div
        className="vocab-spin"
        lang="en"
        data-kind={kind}
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          // The same resting height as a clue: a little above the band's middle.
          paddingBottom: "8%",
          gap: `${look.gapEm}em`,
          fontFamily: `${spec.font}, sans-serif`,
          fontWeight: spec.weight,
          fontSize: size,
          lineHeight: 1,
          color: spec.color,
          whiteSpace: "nowrap",
        }}
      >
        {fixed(before, 0)}
        {reducedMotion ? (
          <div className="vocab-spin-column" style={{ fontSize: "0.62em" }}>
            {[...options, REEL_REST].map((item, index) => (
              <Arrive
                key={`${item}-${index}`}
                delay={staticOptionDelay(index, reel)}
                enabled={arrivedPlaying}
                y={0}
                className="vocab-spin-option"
                style={{
                  lineHeight: 1.3,
                  ...(item === REEL_REST ? { color: "var(--vocab-accent)" } : {}),
                }}
              >
                {item}
              </Arrive>
            ))}
          </div>
        ) : (
          <Arrive
            delay={0.12}
            enabled={animate}
            className="vocab-spin-frame-wrap"
            style={{ position: "relative" }}
          >
            <div className="vocab-spin-frame" style={frameStyle} aria-hidden="true">
              <motion.div
                className="vocab-spin-reel"
                style={{
                  y: offset,
                  position: "absolute",
                  left: 0,
                  right: 0,
                  top: (above - 1) * cell,
                }}
              >
                {cells.map((item, index) => (
                  <div
                    key={index}
                    className="vocab-spin-cell"
                    data-rest={index === cells.length - 2 || undefined}
                    style={{
                      height: cell,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      color: index === cells.length - 2 ? "var(--vocab-accent)" : undefined,
                    }}
                  >
                    {item}
                  </div>
                ))}
              </motion.div>
            </div>
            {/* The slot: a rule above and below the row in focus, in the card's accent. */}
            <div
              className="vocab-spin-slot"
              aria-hidden="true"
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                top: above * cell,
                height: cell,
                borderTop: `${look.slotRuleEm}em solid var(--vocab-accent)`,
                borderBottom: `${look.slotRuleEm}em solid var(--vocab-accent)`,
                borderRadius: "0.12em",
                pointerEvents: "none",
              }}
            />
          </Arrive>
        )}
        {fixed(after, 0.06)}
      </div>
    </EntranceClockContext.Provider>
  );
}
