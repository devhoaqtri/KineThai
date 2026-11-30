/**
 * Which moment of a clip TikTok's Post screen shows as its cover, judged from pixels.
 *
 * TikTok's cover editor is a filmstrip with a draggable box, and where the box stops is not
 * where the cover ends up every time: post 32 (“mechanical”, 2026-11-27) went up with the
 * empty wash from 2 s in although the box reported the hint page (35%), on both tries. The
 * old check only asked whether the card changed from TikTok's default first frame, which
 * the wash also passes. So the card is now compared against frames taken from the clip
 * every half second, through the same crop, and the cover is right only when the hint frame
 * matches it about as well as the best frame does: any frame of the hint page passes, the
 * wash or another page does not.
 *
 * The card (resource id l1g) shows the clip scaled to its width and cut to its height
 * around the middle, with TikTok's "Preview" label over its top and the "Edit cover"
 * button over its foot; those parts are left out.
 *
 * Exports: cardRegion, screenSignature, clipSignatures, judgeCover, imageSignature,
 *   wholeClipSignatures, nearestMoment, SIGNATURE_SIZE
 * Depends on: ffmpeg and ffprobe on the PATH
 */
import { spawnSync } from "node:child_process";

/** Signatures are SIGNATURE_SIZE × SIGNATURE_SIZE grey pixels. */
export const SIGNATURE_SIZE = 24;
const BYTES = SIGNATURE_SIZE * SIGNATURE_SIZE;
/** Rows under the card's top left out: the badge and TikTok's "Preview" label. */
const SKIP_TOP = 60;

export type Box = [number, number, number, number];

/**
 * The part of the cover card that shows only the clip.
 * @param card - the card's bounds on screen
 * @param editCover - the bounds of its "Edit cover" button
 * @pure true
 */
export function cardRegion(card: Box, editCover: Box): Box {
  return [card[0], card[1] + SKIP_TOP, card[2], Math.min(card[3], editCover[1] - 4)];
}

function shrink(args: string[], input?: Buffer): Buffer | null {
  const run = spawnSync("ffmpeg", ["-v", "error", ...args], { input, maxBuffer: 64 * 1024 * 1024 });
  return run.status === 0 && run.stdout?.length ? run.stdout : null;
}

/**
 * A region of a screenshot as a grey signature.
 * @param png - the screenshot
 * @param region - from cardRegion
 */
export function screenSignature(png: Buffer, [x1, y1, x2, y2]: Box): Buffer | null {
  const out = shrink(
    ["-f", "png_pipe", "-i", "pipe:0", "-vf", `crop=${x2 - x1}:${y2 - y1}:${x1}:${y1},scale=${SIGNATURE_SIZE}:${SIGNATURE_SIZE},format=gray`, "-f", "rawvideo", "-"],
    png,
  );
  return out?.length === BYTES ? out : null;
}

function clipSize(clip: string): { w: number; h: number } {
  const run = spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", clip], {
    encoding: "utf8",
  });
  const [w, h] = run.stdout.trim().split(",").map(Number);
  if (!w || !h) throw new Error(`ffprobe could not read the size of ${clip}`);
  return { w, h };
}

/**
 * The clip every `stepSec`, cut the way the card shows it, as signatures.
 * @param clip - the mp4
 * @param card - the card's bounds on screen
 * @param region - the part compared (cardRegion)
 */
export function clipSignatures(clip: string, card: Box, region: Box, stepSec = 0.5): { sec: number; sig: Buffer }[] {
  const { w, h } = clipSize(clip);
  const scale = (card[2] - card[0]) / w;
  const top = (h - (card[3] - card[1]) / scale) / 2;
  const y = Math.max(0, Math.round(top + (region[1] - card[1]) / scale));
  const height = Math.min(h - y, Math.round((region[3] - region[1]) / scale));
  const out = shrink([
    "-i",
    clip,
    "-vf",
    `fps=${1 / stepSec},crop=${w}:${height}:0:${y},scale=${SIGNATURE_SIZE}:${SIGNATURE_SIZE},format=gray`,
    "-f",
    "rawvideo",
    "-",
  ]);
  if (!out) throw new Error(`ffmpeg could not read frames from ${clip}`);
  const frames: { sec: number; sig: Buffer }[] = [];
  for (let i = 0; (i + 1) * BYTES <= out.length; i += 1) frames.push({ sec: i * stepSec, sig: out.subarray(i * BYTES, (i + 1) * BYTES) });
  return frames;
}

/** A whole picture (JPEG or PNG bytes) as a grey signature, or null if ffmpeg cannot read it. */
export function imageSignature(image: Buffer): Buffer | null {
  const out = shrink(["-f", "image2pipe", "-i", "pipe:0", "-vf", `scale=${SIGNATURE_SIZE}:${SIGNATURE_SIZE},format=gray`, "-f", "rawvideo", "-"], image);
  return out?.length === BYTES ? out : null;
}

/** The whole clip every `stepSec`, as signatures. */
export function wholeClipSignatures(clip: string, stepSec = 0.5): { sec: number; sig: Buffer }[] {
  const out = shrink(["-i", clip, "-vf", `fps=${1 / stepSec},scale=${SIGNATURE_SIZE}:${SIGNATURE_SIZE},format=gray`, "-f", "rawvideo", "-"]);
  if (!out) throw new Error(`ffmpeg could not read frames from ${clip}`);
  const frames: { sec: number; sig: Buffer }[] = [];
  for (let i = 0; (i + 1) * BYTES <= out.length; i += 1) frames.push({ sec: i * stepSec, sig: out.subarray(i * BYTES, (i + 1) * BYTES) });
  return frames;
}

/**
 * The clip moment a picture looks most like.
 * @returns its time and how far the picture is from it (0–255; a frame of the clip ~0–8)
 * @pure true
 */
export function nearestMoment(picture: Buffer, frames: { sec: number; sig: Buffer }[]): { sec: number; diff: number } {
  let best = { sec: 0, diff: Infinity };
  for (const frame of frames) {
    const d = diff(picture, frame.sig);
    if (d < best.diff) best = { sec: frame.sec, diff: d };
  }
  return best;
}

/** Mean absolute brightness difference of two signatures (0–255). @pure true */
function diff(a: Buffer, b: Buffer): number {
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) sum += Math.abs(a[i]! - b[i]!);
  return sum / a.length;
}

export interface CoverJudgement {
  /** The clip moment the card looks most like. */
  bestSec: number;
  bestDiff: number;
  /** How far the card is from the frames around the wanted moment (the nearest of them). */
  targetDiff: number;
  ok: boolean;
}

/**
 * Whether the card shows the wanted moment: the frames within half a second of it must
 * match about as well as the best frame anywhere in the clip.
 * @param card - the card's signature
 * @param frames - clipSignatures of the clip
 * @param targetSec - the wanted moment (the hint page)
 * @pure true
 */
export function judgeCover(card: Buffer, frames: { sec: number; sig: Buffer }[], targetSec: number): CoverJudgement {
  let best = { sec: 0, d: Infinity };
  let target = Infinity;
  for (const frame of frames) {
    const d = diff(card, frame.sig);
    if (d < best.d) best = { sec: frame.sec, d };
    if (Math.abs(frame.sec - targetSec) <= 0.5) target = Math.min(target, d);
  }
  return { bestSec: best.sec, bestDiff: best.d, targetDiff: target, ok: target <= best.d + Math.max(2, best.d * 0.25) };
}
