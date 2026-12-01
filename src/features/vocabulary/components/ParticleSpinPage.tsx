/**
 * The phrasal-verb card's particle spin: the base verb beside a slot-machine reel of
 * particles (the right one among the distractors) that slows, ticks through the last lap at
 * reading pace and comes to rest on `?`, never on an answer.
 *
 * Motion rules (AGENTS.md):
 *  - The base verb and the reel frame arrive through usePausableEntrance, under this page's
 *    own entrance clock, so an overlay or a pause holds them where they are.
 *  - The reel's position is a pure function of that clock's played time (lib/particle-reel):
 *    it freezes on pause, resumes from the same spot, restarts with the page, and a still
 *    export draws the rest frame exactly.
 *  - Reduced motion, or a page that arrives while nothing plays, shows the options as a still
 *    column that fades in, opacity only.
 *  - It never moves the card on: no callback, no animation-end handler. The page lasts what
 *    its playback clock gives it (content-types stageDurationMs) or until the reader taps.
 *
 * Exports: ParticleSpinPage
 * Depends on: framer-motion, post-player entrance clock, ../lib/particle-reel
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
} from "../lib/particle-reel";

/** Row height of a reel cell, in em of the reel's font size. */
const CELL_EM = 1.32;
/** Rows visible through the window: the option in focus and one either side. */
const WINDOW_ROWS = 3;
/** Space between the base verb and the reel, in em. */
const GAP_EM = 0.38;
/** The frame's inner padding on each side of the widest option, in em. */
const FRAME_PAD_EM = 0.42;
/** Never drawn larger than this, whatever the room. */
const MAX_FONT_PX = 72;

const ENTRANCE = { opacity: 1, y: 0 } as const;

/**
 * Font size that fits the base verb and the widest option side by side in the band, and
 * the three-row window in its height, with the widest option's own width so the frame is
 * drawn around the real text rather than a character-count guess.
 * @returns Pixels, and the widest option in em
 */
function fitSpin(
  base: string,
  options: readonly string[],
  spec: Pick<CanvasSpec, "font" | "weight" | "size">,
  width: number,
  height: number | undefined,
): { size: number; widestEm: number } {
  const longest = Math.max(...[...options, REEL_REST].map((item) => item.length), 1);
  let baseEm = base.length * 0.56;
  let widestEm = longest * 0.56;
  if (typeof document !== "undefined") {
    const context = document.createElement("canvas").getContext("2d");
    if (context) {
      context.font = `${spec.weight} 100px ${spec.font}, sans-serif`;
      baseEm = context.measureText(base).width / 100;
      widestEm =
        Math.max(...[...options, REEL_REST].map((item) => context.measureText(item).width)) / 100;
    }
  }
  const byWidth = (width * 0.9) / (baseEm + widestEm + GAP_EM + 2 * FRAME_PAD_EM);
  const byHeight = height ? height / (WINDOW_ROWS * CELL_EM + 0.4) : Infinity;
  return {
    size: Math.max(18, Math.min(MAX_FONT_PX, spec.size * 1.2, byWidth, byHeight)),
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

export function ParticleSpinPage({
  base,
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
  base: string;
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
  // Latched for the life of the page, like the clue text (VocabularyStage StageText): a
  // page that arrives with nothing playing is shown finished and stays that way.
  const [arrivedPlaying] = useState(playing && !still);
  const calm = reducedMotion || !arrivedPlaying;
  const clock = useEntranceClock(!playing, String(playKey));
  const { size, widestEm } = useMemo(
    () => fitSpin(base, options, spec, canvasWidth, budgetHeight),
    [base, options, spec, canvasWidth, budgetHeight],
  );
  const cell = size * CELL_EM;
  const cells = useMemo(() => reelCells(options), [options]);
  const end = reelEndCell(options.length);
  const restOffset = -end * cell;
  const offset = useMotionValue(calm ? restOffset : 0);
  const place = () => {
    const seconds = clock.getPlayed() / Math.max(0.1, timeScale);
    offset.set(-reelOffset(seconds, options.length) * cell);
  };
  // Any change of size or a pause lands the reel where the clock says, at once.
  useLayoutEffect(() => {
    if (calm) offset.set(restOffset);
    else place();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calm, cell, playing, restOffset]);
  const doneAt = reelSeconds(options.length) * Math.max(0.1, timeScale);
  useAnimationFrame(() => {
    if (calm || !playing) return;
    if (clock.getPlayed() > doneAt + 0.1) return;
    place();
  });
  const animate = !calm;
  const ink = spec.color;
  const frameStyle: CSSProperties = {
    position: "relative",
    height: WINDOW_ROWS * cell,
    width: `${widestEm + 2 * FRAME_PAD_EM}em`,
    overflow: "hidden",
    // The neighbours fade towards the window's edges; the middle row is the one in focus.
    WebkitMaskImage:
      "linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.42) 22%, #000 36%, #000 64%, rgba(0,0,0,0.42) 78%, transparent 100%)",
    maskImage:
      "linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.42) 22%, #000 36%, #000 64%, rgba(0,0,0,0.42) 78%, transparent 100%)",
  };
  return (
    <EntranceClockContext.Provider value={clock}>
      <div
        className="vocab-spin"
        lang="en"
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          // The same resting height as a clue: a little above the band's middle.
          paddingBottom: "8%",
          gap: `${GAP_EM}em`,
          fontFamily: `${spec.font}, sans-serif`,
          fontWeight: spec.weight,
          fontSize: size,
          lineHeight: 1,
          color: ink,
        }}
      >
        <Arrive delay={0} enabled={animate} y={0}>
          <span className="vocab-spin-base">{base}</span>
        </Arrive>
        {reducedMotion ? (
          <div className="vocab-spin-column" style={{ fontSize: "0.62em" }}>
            {[...options, REEL_REST].map((item, index) => (
              <Arrive
                key={`${item}-${index}`}
                delay={staticOptionDelay(index)}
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
                style={{ y: offset, position: "absolute", left: 0, right: 0, top: 0 }}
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
                top: cell,
                height: cell,
                borderTop: "0.06em solid var(--vocab-accent)",
                borderBottom: "0.06em solid var(--vocab-accent)",
                borderRadius: "0.12em",
                pointerEvents: "none",
              }}
            />
          </Arrive>
        )}
      </div>
    </EntranceClockContext.Provider>
  );
}
