/**
 * Render one word to an MP4, headlessly, with no browser automation dependency.
 *
 * Two modes, because they capture different things:
 *
 *   showcase a whole promo clip from /showcase: opening badge, the word in the app's own
 *           chrome, end card. The PAGE owns the sequence; this only waits on its contract.
 *           Prefer this to feed mode for anything being posted.
 *   feed    the real /feed page as a visitor sees it — toolbar, action bar,
 *           progress, all of it — at a phone-sized viewport, for one whole word. This is
 *           what a promo clip wants: the app, not a cutout of it.
 *   export  the stripped /export/$code frame, chrome removed to the preset's clear zone.
 *           Addressable by share code, for when one specific word is wanted.
 *
 * Everything after this — uploading to a Page, pushing a TikTok draft, scheduling — is
 * routine once a good file exists.
 *
 * It drives the installed Chrome over the DevTools protocol and captures with
 * Page.startScreencast, rather than the screen-capture path Export Studio uses. That
 * matters: getDisplayMedia wants a permission prompt and a visible tab, which is exactly
 * what an unattended job cannot give it. Screencast asks the browser for the frames it is
 * already compositing, so there is nothing to approve.
 *
 * Deliberately dependency-free: Node's own WebSocket talks CDP (./lib/cdp), and ffmpeg
 * (already on this machine) assembles the frames. Nothing is added to the app's tree for a tool that
 * belongs in the poster repo eventually.
 *
 * It records in REAL TIME, like Export Studio: a 30-second word takes 30 seconds. Frames
 * arrive irregularly, so each one's own timestamp drives its duration in the concat list
 * and ffmpeg resamples to a constant rate — otherwise the clip drifts out of time with
 * the animation it is supposed to be showing.
 *
 * Usage:
 *   npx tsx scripts/render-export-clip.ts                  # one word off the live feed
 *   npx tsx scripts/render-export-clip.ts --mode export T22
 *
 *     --mode <feed|export>  what to record (default: feed)
 *     --base <url>          app origin (default: http://localhost:5195; the routes exist only
 *                           on the dev server, and hoa.localhost:5195 records the Chinese deck)
 *     --out <path>          output file
 *     --fps <n>             output frame rate (default: 30)
 *     --max <seconds>       give up if the word never finishes (default: 120)
 *     --keep-frames <dir>   copy the captured PNG frames there for colour checks
 *     --time-scale <0..1>   how fast the page's clock runs during the take (default: 0.25);
 *                           1 records in real time, as before 2026-11-16
 *     --gamma <n>  --vibrance <n>  --saturation <n>  --contrast <n>
 *                           the colour grade (defaults: 1.12, 0.3, 1, 1); 1, 0, 1, 1
 *                           encodes the browser's pixels untouched
 *   showcase mode:
 *     --intro-style <pop|drop|stamp|slide|flip>  pin the opening (default: picked per take)
 *     --outro-style <light|dark|glass|rise>      pin the end card (default: picked per take)
 *     --frame <9x16|4x5>    the layout (default: 9x16). 4x5 is the TikTok lab's upload: the
 *                           clip on a 4:5 canvas between fading black bands, recorded at the
 *                           lab's own 432×768 CSS viewport (×2.5 = 1080×1920)
 *     --look <aurora|glass|mint|sunrise>  4x5: the opening question's look (default: aurora)
 *     --fade-from <%>  --fade-to <%>      4x5: where each band's black lifts and is gone,
 *                                         % of the band (defaults: 35, 100)
 *   feed mode:
 *     --css <w>x<h>         CSS viewport, phone-sized (default: 405x720)
 *     --side <px>           left/right inset clear of a platform's crop (default: 25)
 *     --controls <keep|hide>  the top transport controls (default: keep)
 *     --intro <on|off>      the opening badge (default: on)
 *     --badge <text>        what the badge says (default: "Từ gì mà ...")
 *     --outro <on|off>      the anh.chayla.app end card (default: on)
 *     --preset <id>         whose safe area the title corner follows (default: tiktok-clear)
 *     --scale <n>           device pixel ratio (default: 2.667 — 405×720 → 1080×1920)
 *   export mode:
 *     --preset <id>         export preset (default: tiktok-clear)
 *   export and showcase modes:
 *     --dialect <default|douyin>  the palette pool (default: the page's own)
 */
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import { getExportPreset } from "../src/features/vocabulary/lib/export-presets";
import { SHOWCASE_CONTRACT } from "../src/features/vocabulary/lib/showcase-contract";
import { BADGE_ROTATION } from "../src/features/vocabulary/lib/badge-variants";
import { addressLocale, siteAddress } from "../src/features/vocabulary/lib/target-language";
import { difficultyChoiceKey } from "../src/features/vocabulary/lib/difficulty-choice";
import { DIFFICULTY_ALL } from "../src/features/vocabulary/lib/difficulty";
import { launchChrome, type Cdp, type ChromeSession } from "./lib/cdp";

/** The frame a preset asks for, read from the app's own table rather than hardcoded. */
function presetSize(id: string): { width: number; height: number } {
  const found = getExportPreset(id);
  return { width: found.width, height: found.height };
}

/** The word on screen, by its position in the stream; 0 when none is. */
const ACTIVE_POSITION = `(() => {
  const mid = innerHeight / 2;
  for (const card of document.querySelectorAll('.vocab-card')) {
    const r = card.getBoundingClientRect();
    if (r.top <= mid && r.bottom >= mid) return Number(card.getAttribute('aria-posinset')) || 0;
  }
  return 0;
})()`;

// ── Arguments ───────────────────────────────────────────────────────────────────────────
const argv = process.argv.slice(2);
function flag(name: string, fallback: string): string {
  const at = argv.indexOf(`--${name}`);
  return at !== -1 && argv[at + 1] ? argv[at + 1]! : fallback;
}
const code = argv.find(
  (a) => !a.startsWith("--") && argv[argv.indexOf(a) - 1]?.startsWith("--") !== true,
);
const mode = flag("mode", "feed");
if (mode !== "feed" && mode !== "export" && mode !== "showcase") {
  console.error(`--mode must be "showcase", "feed" or "export" (got "${mode}")`);
  process.exit(1);
}
if (mode === "export" && !code) {
  console.error("export mode needs a share code: --mode export <code>");
  process.exit(1);
}
const preset = flag("preset", "tiktok-clear");
const base = flag("base", "http://localhost:5195");
// The end card names the address of the deck being recorded (hoa.localhost → hoa.chayla.app).
const target = addressLocale(new URL(base).host);
const address = siteAddress(target);
// Export and showcase modes only; the feed takes its dialect from the reader's own choice.
const dialect = flag("dialect", "");
const fps = Number(flag("fps", "30"));
const maxSeconds = Number(flag("max", "120"));
// A take that runs out of time is the word cut off part-way (2026-11-17: "ceiling" stopped on
// its fourth clue, before the answer, and went into the calendar as a finished clip). Callers
// that publish (tiktok.ts render) pass this, last, so such a take fails instead of encoding.
const requireFinish = argv.includes("--require-finish");
// Frame-exact motion. Chrome's screencast hands back what the compositor drew, as fast as
// PNGs at 1080×1920 can be encoded and acknowledged: 23-28 a second here, so a 30 fps file
// repeated every fourth to sixth frame at irregular moments and the motion stuttered. The
// page's clock is therefore slowed by this factor for the take (JS time, timers and
// animation frames inside the page; CSS and Web Animations through DevTools' timeline
// rate), the capture sees ~100 frames per second of PAGE time, and each 1/fps slot of the
// output takes the captured frame nearest its exact time (within ~5 ms at 0.25). Pausing
// and stepping the clock instead was rejected: a paused animation never fires its end
// events, and the scenes advance on them. A take lasts 1/timeScale times longer.
const timeScale = Number(flag("time-scale", "0.25"));
if (!(timeScale > 0 && timeScale <= 1)) {
  console.error(`--time-scale must be in (0, 1] (got "${flag("time-scale", "")}")`);
  process.exit(1);
}
/** Real milliseconds to wait for `ms` of the page's (slowed) time to pass. */
const pageMs = (ms: number) => ms / timeScale;
/** Runs first in every document of the take: the page's JS clock, slowed by timeScale. */
const SLOW_CLOCK = `(() => {
  const S = ${timeScale};
  if (S === 1) return;
  const perfNow = performance.now.bind(performance);
  const dateNow = Date.now.bind(Date);
  const p0 = perfNow();
  const d0 = dateNow();
  const slowed = (t) => p0 + (t - p0) * S;
  performance.now = () => slowed(perfNow());
  Date.now = () => d0 + (dateNow() - d0) * S;
  const st = window.setTimeout.bind(window);
  const si = window.setInterval.bind(window);
  window.setTimeout = (fn, ms, ...rest) => st(fn, (Number(ms) || 0) / S, ...rest);
  window.setInterval = (fn, ms, ...rest) => si(fn, (Number(ms) || 0) / S, ...rest);
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => raf((t) => cb(slowed(t)));
})();`;
// A phone-shaped CSS viewport scaled up to the output size, so the app lays itself out the
// way it does on a phone — the layout a viewer recognises — rather than the desktop one it
// would choose at a literal 1080px wide.
// Showcase mode's layout. 4x5 is recorded at the TikTok lab's own frame, so the file is
// what the lab shows.
const showcaseFrame = flag("frame", "9x16");
if (showcaseFrame !== "9x16" && showcaseFrame !== "4x5") {
  console.error(`--frame must be "9x16" or "4x5" (got "${showcaseFrame}")`);
  process.exit(1);
}
const framed = mode === "showcase" && showcaseFrame === "4x5";
const [cssWidth, cssHeight] = flag("css", framed ? "432x768" : "405x720")
  .split("x")
  .map(Number);
// How far in from the top and bottom edges the app's own bars are pushed, in CSS pixels.
// Defaults are roughly TikTok's overlay zones at a 405×720 viewport (~8% and ~15%); pass
// 0,0 to record the app exactly as it sits on a phone.
const [insetTop, insetBottom] = flag("inset", "56,64").split(",").map(Number);
// THE margin for the recorded frame, in CSS pixels, and the only horizontal knob there is.
// Every edge-anchored thing in the recording resolves to exactly this - title, gear, text,
// progress row, button row - so one number moves the whole scene together. It used to be an
// offset added to four different per-element bases, which is why "make the inset smaller"
// kept cutting whichever element was shallowest.
//
// 25 is a judgement call, not a derived number. What a platform actually crops has never
// been measured on a real phone here - see docs/export-recording-layout-handoff.md.
const insetSide = Number(flag("side", "25"));
// Whether the transport controls (play, sound, shuffle) stay in the recorded top bar.
// Kept by default: they are part of what the app looks like. `--controls hide` drops them,
// which is worth a look when a platform's own chrome is already crowding that edge.
const hideControls = flag("controls", "keep") === "hide";
// The end card: blur, an address bar typing anh.chayla.app, Enter, an empty page. It plays
// after the word and is captured in the SAME take, so there is no second encode to match.
// The duration is the stylesheet's --outro-dur; the two have to agree, so it is asserted
// against the live value rather than trusted (check below).
const withIntro = flag("intro", "on") !== "off";
// The badge's words. A flag rather than a constant because it is the one thing in the
// scene a caller is likely to want to change per clip.
const DEFAULT_BADGE = "Từ gì mà ...";
const introText = flag("badge", DEFAULT_BADGE);
const withOutro = flag("outro", "on") !== "off";
const OUTRO_MS = 4600;
// Showcase mode: pin the opening / end-card look. Unset, the page picks a pair per take.
function styleFlag<T extends string>(name: string, allowed: readonly T[]): T | undefined {
  const value = flag(name, "");
  if (!value) return undefined;
  if (!(allowed as readonly string[]).includes(value)) {
    console.error(`--${name} must be one of ${allowed.join(", ")} (got "${value}")`);
    process.exit(1);
  }
  return value as T;
}
const introStyle = styleFlag("intro-style", SHOWCASE_CONTRACT.introVariants);
const outroStyle = styleFlag("outro-style", SHOWCASE_CONTRACT.outroVariants);
// Showcase mode, 4x5 layout: the opening question's look and the band fades.
const showcaseLook = styleFlag("look", BADGE_ROTATION);
const fadeFrom = flag("fade-from", "");
const fadeTo = flag("fade-to", "");
// The clip's colour grade, tuned against what an Apple player shows (QuickTime, iPhone,
// and the TikTok / Instagram / Facebook apps after their re-encode, which tag BT.709).
// AVFoundation decodes a BT.709 clip with a ~1.96 gamma, not the ~2.2 the page was drawn
// for, so a straight encode comes back with lifted midtones and ~8% less saturation: the
// pale look next to the live feed. A 1.12 gamma on the frames cancels that lift (Apple's
// decode of a frame then lands within ~1.5 levels of the browser's pixels), vibrance
// lifts the pastel backdrops most and leaves already-strong accents near alone: about
// +20-25% saturation over the page on a pastel card, a few % on a deep one. Measured with
// an AVFoundation frame grab against --keep-frames PNGs; see the commits for the numbers.
// --saturation and --contrast run ffmpeg's eq, which goes through YUV before the BT.709
// conversion and hits harder than its number suggests: 1.08 took a pastel card to +80%
// (too much); 1.03-1.04 is the range to try for a little more.
const gamma = Number(flag("gamma", "1.12"));
const vibrance = Number(flag("vibrance", "0.3"));
const saturation = Number(flag("saturation", "1"));
const contrast = Number(flag("contrast", "1"));
// Keep the captured PNGs (the browser's own pixels) in this folder instead of deleting
// them, so a clip's colour can be compared against what the page actually drew.
const keepFrames = flag("keep-frames", "");
// The safe area comes from the EXPORT preset rather than from numbers invented here, so
// the frame the feed is recorded into and the frame Export Studio draws agree by
// construction. The margins are fractions of the frame, so they carry to any capture size.
const safeOf = getExportPreset(flag("preset", "tiktok-clear")).safe;
const safeTopPx = Math.round(safeOf.top * cssHeight);
const safeRightPx = Math.round(safeOf.right * cssWidth);
const scale = Number(flag("scale", String(1080 / cssWidth)));
const out = resolve(
  flag("out", mode === "feed" ? "./feed-clip.mp4" : `./export-${code ?? "clip"}.mp4`),
);

/**
 * One tap at a point, as a touch rather than a click.
 * @param cdp - the connected client
 * @param x - CSS pixels from the left of the viewport
 * @param y - CSS pixels from the top
 */
async function tap(cdp: Cdp, x: number, y: number): Promise<void> {
  const point = [{ x: Math.round(x), y: Math.round(y) }];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: point });
  await sleep(60);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

// ── Run ─────────────────────────────────────────────────────────────────────────────────
const frames = mkdtempSync(join(tmpdir(), "chayla-frames-"));
let chrome: ChromeSession | null = null;

async function main() {
  // The frame size is the preset's, read from the page once it loads; the window is sized
  // to it so screencast frames come out at exactly the output resolution.
  chrome = await launchChrome([
    "--mute-audio",
    // Forced at the BROWSER, not through Emulation.setDeviceMetricsOverride. Screencast
    // hands back frames sized in CSS pixels, so an emulated scale factor leaves them at
    // the viewport's logical size and ffmpeg upscales — 1080×1920 in the container,
    // 405×720 of real detail. Forcing the device scale factor makes the surface itself
    // that many pixels, which is what screencast then captures.
    // Both phone-shaped modes need the forced factor; only export mode draws at the
    // frame's literal pixel size and wants 1.
    `--force-device-scale-factor=${mode === "export" ? 1 : scale}`,
    `--window-size=${mode === "export" ? "1080,1920" : `${cssWidth},${cssHeight}`}`,
    // The card plays on its own; nothing should wait for a gesture that will never come.
    "--autoplay-policy=no-user-gesture-required",
  ]);
  const { cdp } = chrome;
  // The slowed clock goes in before any page script runs, and CSS / Web Animations follow
  // the document timeline's rate, which DevTools sets (again once the page has loaded).
  await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: SLOW_CLOCK });
  const slowAnimations = async () => {
    await cdp.send("Animation.enable");
    await cdp.send("Animation.setPlaybackRate", { playbackRate: timeScale });
  };
  await slowAnimations();

  // ── Set the stage, per mode ───────────────────────────────────────────────────────────
  let width: number;
  let height: number;
  let url: string;
  /** Resolves when the thing being recorded has finished; polled below. */
  let isFinished: () => Promise<boolean>;
  /** Feed mode: the card this take is of, needed again by the outro after the loop ends. */
  let recordedPosition = 0;
  let describe: () => Promise<string>;

  if (mode === "showcase") {
    width = Math.round(cssWidth * scale);
    height = Math.round(cssHeight * scale);
    const query = new URLSearchParams();
    // JSON-quoted, as the router writes a string search value: a bare `957` (or `1E3`)
    // would be read back as a number, and the route would refuse it.
    if (code) query.set("code", JSON.stringify(code));
    if (introText !== DEFAULT_BADGE) query.set("badge", introText);
    if (introStyle) query.set("intro", introStyle);
    if (outroStyle) query.set("outro", outroStyle);
    if (dialect) query.set("dialect", dialect);
    if (framed) {
      query.set("frame", "4x5");
      if (showcaseLook) query.set("look", showcaseLook);
      if (fadeFrom) query.set("fadeFrom", fadeFrom);
      if (fadeTo) query.set("fadeTo", fadeTo);
    }
    url = `${base}/showcase${query.size ? `?${query}` : ""}`;
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: cssWidth,
      height: cssHeight,
      deviceScaleFactor: 0,
      mobile: true,
    });
    await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  } else if (mode === "feed") {
    width = Math.round(cssWidth * scale);
    height = Math.round(cssHeight * scale);
    // Phone metrics, not a 1080px-wide desktop window. `mobile` makes the app lay out the
    // way it does on a phone; the scale factor is what turns that into output pixels.
    // deviceScaleFactor 0 means "keep what the browser already has" — the forced factor
    // above. Passing `scale` here instead would emulate it a second time, and the frames
    // would come back logical again.
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: cssWidth,
      height: cssHeight,
      deviceScaleFactor: 0,
      mobile: true,
    });
    await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
    // Push the app's own chrome clear of the platform's. TikTok puts a search row across
    // the top and a caption, action rail and nav across the bottom; a toolbar 12px from
    // the edge sits underneath them. These two variables move the app's bars inward —
    // the bottom one is the shell's existing contract, so the meaning panel's cap and the
    // clue band's foot follow it without anything else being told.
    // A STYLESHEET, not a property set on the root. --vocab-chrome-inset is declared on
    // .vocabulary-shell itself, and a declaration on the element beats a value inherited
    // from an ancestor — so setting it on <html> moves the toolbar and leaves the bottom
    // exactly where it was. A rule targeting the shell wins, and survives re-renders.
    //
    // The vocab-recording class is set unconditionally, NOT alongside the insets: what it
    // hides is chrome that no recording wants, and `--inset 0,0 --side 0` asks for the
    // reader's geometry, not for the drawer handle back.
    await cdp.send("Page.addScriptToEvaluateOnNewDocument", {
      source: `(() => {
        const css = ':root{--vocab-chrome-head:${insetTop}px;--vocab-chrome-side:${insetSide}px'
          + ';--vocab-safe-top:${safeTopPx}px;--vocab-safe-right:${safeRightPx}px}'
          // A .vocab-recording-scoped selector, not a bare .vocabulary-shell: the app declares
          // this variable on the shell itself, at the same specificity, and the app's
          // stylesheet is appended AFTER this one - so the plain selector tied and lost on
          // source order, silently. The bottom chrome sat at its reader default of 44px
          // while this script reported it had been moved to ${insetBottom}.
          + '.vocab-recording .vocabulary-shell{--vocab-chrome-inset:${insetBottom}px}';
        // EVERYTHING waits for the document. This runs before the parser has built <html>,
        // so document.documentElement is null here; touching it threw, which silently
        // skipped the flag while the stylesheet — already deferred — went in regardless.
        // That is why the insets worked and the hidden chrome did not.
        const apply = () => {
          const style = document.createElement('style');
          style.textContent = css;
          document.head.appendChild(style);
          // The flag, not the rules. What 'recording' hides is decided in vocabulary.css,
          // beside the elements it names, so renaming one cannot leave a dead selector here.
          //
          // Re-applied on every class mutation: the app renders <html> itself with no
          // className, so hydration resets the attribute. classList.add is a no-op when the
          // class is already present, so the observer cannot retrigger itself.
          const flag = () => document.documentElement.classList.add(...${JSON.stringify(
            hideControls ? ["vocab-recording", "vocab-hide-controls"] : ["vocab-recording"],
          )});
          flag();
          new MutationObserver(flag).observe(document.documentElement, {
            attributes: true,
            attributeFilter: ['class'],
          });
        };
        if (document.head && document.documentElement) apply();
        else document.addEventListener('DOMContentLoaded', apply, { once: true });
      })();`,
    });
    // Skip the difficulty onboarding. It is a first-visit screen, and a clip that opens on
    // it is showing the reader a form rather than the thing being advertised. Written
    // before any app script runs, so the feed never renders the onboarding at all. The key
    // is the deck locale's slot, matching what the app reads on boot.
    await cdp.send("Page.addScriptToEvaluateOnNewDocument", {
      source: `try { localStorage.setItem(${JSON.stringify(difficultyChoiceKey(target))}, ${JSON.stringify(DIFFICULTY_ALL)}); } catch {}`,
    });
    url = `${base}/feed`;
  } else {
    const size = presetSize(preset);
    width = size.width;
    height = size.height;
    // The card measures its own box and lays out from what it first saw, so it has to
    // arrive at the final size rather than be resized into it.
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: false,
    });
    url =
      `${base}/export/${code}?preset=${encodeURIComponent(preset)}` +
      (dialect ? `&dialect=${encodeURIComponent(dialect)}` : "");
  }

  console.log(`→ ${url}`);
  await cdp.send("Page.navigate", { url });

  if (mode === "feed") {
    // Wait for a card to be on screen. A fresh load starts the first word at its first
    // page, so recording from here gives a clean beginning with nothing to trim.
    let position = 0;
    for (let attempt = 0; attempt < 150; attempt += 1) {
      position = (await cdp.evaluate<number>(ACTIVE_POSITION)) ?? 0;
      if (position > 0) break;
      await sleep(200);
    }
    if (!position) throw new Error("the feed never put a word on screen");
    // Paused HERE, the moment a card exists, rather than when the intro is injected a
    // second later: by then the first page's words have already finished arriving, and the
    // badge would clear onto text that is just sitting there. Pausing this early leaves the
    // entrance almost entirely unplayed, so it runs after the badge, which is the point of
    // having an intro at all.
    if (withIntro) {
      await cdp.evaluate(
        `document.querySelector('.vocab-player-controls .vocab-icon-button')?.click()`,
      );
    }
    const startedOn = position;
    recordedPosition = position;
    console.log(`  feed at ${cssWidth}×${cssHeight} ×${scale.toFixed(2)} → ${width}×${height}`);
    // One whole word: finished when the feed has moved on to the next one.
    isFinished = async () =>
      ((await cdp.evaluate<number>(ACTIVE_POSITION)) ?? startedOn) !== startedOn;
    // Named by position, not by headword. Reading the answer off the page during the take
    // is possible but was not worth the fuss here: a caller that needs the word can ask
    // the feed API for the word at this position, and export mode reports it outright.
    describe = async () => `position ${startedOn}`;
  } else if (mode === "showcase") {
    // Nothing is driven from out here. The page owns the sequence; this waits on the
    // contract, says go, and stops when it says it is done.
    let phase = "";
    for (let attempt = 0; attempt < 150; attempt += 1) {
      phase = (await cdp.evaluate<string>("document.body.dataset.showcasePhase || ''")) ?? "";
      if (phase === "ready" || phase === "missing") break;
      await sleep(200);
    }
    if (phase === "missing") throw new Error("the showcase had no word to show");
    if (phase !== "ready") throw new Error(`showcase never became ready (phase: "${phase}")`);
    const shown = await cdp.evaluate<string>("document.body.dataset.showcaseWord || ''");
    const looks = await cdp.evaluate<string>(
      "`${document.body.dataset.showcaseIntro} / ${document.body.dataset.showcaseOutro}`",
    );
    console.log(`  showcase "${shown}" (${looks}) at ${width}x${height}`);
    isFinished = async () =>
      (await cdp.evaluate<string>("document.body.dataset.showcasePhase || ''")) === "done";
    describe = async () => shown || "showcase";
  } else {
    let phase = "";
    for (let attempt = 0; attempt < 150; attempt += 1) {
      phase = (await cdp.evaluate<string>("document.body.dataset.exportPhase || ''")) ?? "";
      if (phase === "ready" || phase === "missing") break;
      await sleep(200);
    }
    if (phase === "missing") throw new Error(`No word has the share code "${code}"`);
    if (phase !== "ready") throw new Error(`page never became ready (phase: "${phase || "none"}")`);
    const reported = (await cdp.evaluate<string>("document.body.dataset.exportSize || ''")) ?? "";
    const word = await cdp.evaluate<string>("document.body.dataset.exportWord || ''");
    if (reported !== `${width}x${height}`) {
      throw new Error(
        `preset "${preset}" is ${width}×${height} here but the page reported ${reported}`,
      );
    }
    console.log(`  word "${word}" at ${width}×${height}`);
    isFinished = async () =>
      (await cdp.evaluate<string>("document.body.dataset.exportPhase || ''")) === "done";
    describe = async () => word;
  }

  await slowAnimations();
  // Let whatever just mounted settle before the first frame is kept.
  await sleep(pageMs(400));

  const captured: { file: string; atMs: number }[] = [];
  const startedAt = Date.now();
  cdp.on("Page.screencastFrame", (params) => {
    const sessionId = params.sessionId as number;
    const data = params.data as string;
    const file = join(frames, `f${String(captured.length).padStart(5, "0")}.png`);
    writeFileSync(file, Buffer.from(data, "base64"));
    captured.push({ file, atMs: Date.now() - startedAt });
    // Chrome stops sending until each frame is acknowledged. A late answer is not a failure:
    // the next frame (or the end-of-word deadline) says whether the take went on, whereas an
    // unhandled rejection here killed the whole run and left its Chrome behind.
    cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
  });

  await cdp.send("Page.startScreencast", {
    format: "png",
    everyNthFrame: 1,
    maxWidth: width,
    maxHeight: height,
  });
  // Export mode holds its card still until cued, so that it is not already part-way
  // through an entrance by the time frames are flowing. The feed needs no cue: it plays
  // on its own, which is the whole point of recording it.
  if (mode === "export") {
    await cdp.evaluate(`window.dispatchEvent(new Event("vocab-export-start"))`);
  }
  if (mode === "showcase") {
    await cdp.evaluate(
      `window.dispatchEvent(new Event(${JSON.stringify(SHOWCASE_CONTRACT.startEvent)}))`,
    );
  }

  // The intro goes in AFTER the screencast is running, so its first frame is captured, and
  // playback is paused for its length: the first clue's entrance is supposed to play once
  // the badge has gone, not behind it.
  if (mode === "feed" && withIntro) {
    const introMs = await cdp.evaluate<number>(`(() => {
      const el = document.createElement('div');
      el.className = 'vocab-intro';
      const veil = document.createElement('div');
      veil.className = 'vocab-intro-veil';
      const ring = document.createElement('div');
      ring.className = 'vocab-intro-ring';
      // Eighteen identical spans; every value that shapes the burst is in the stylesheet's
      // nth-child rules, so the throw can be redesigned without touching this script.
      const burst = document.createElement('div');
      burst.className = 'vocab-intro-confetti';
      for (let i = 0; i < 18; i += 1) burst.appendChild(document.createElement('i'));
      const badge = document.createElement('div');
      badge.className = 'vocab-intro-badge';
      // textContent, not innerHTML: the badge's words come from a command line.
      badge.textContent = ${JSON.stringify(introText)};
      el.append(veil, ring, burst, badge);
      document.body.appendChild(el);
      const raw = getComputedStyle(el).getPropertyValue('--intro-dur').trim();
      const n = parseFloat(raw);
      if (!isFinite(n)) return 0;
      return /ms\s*$/.test(raw) ? n : n * 1000;
    })()`);
    if (!introMs) throw new Error("the intro scene has no --intro-dur; is vocabulary.css loaded?");
    console.log(`  + intro (${introMs}ms) "${introText}"`);

    // Beat 3, in two halves.
    //
    // The first clue's entrance has already played, behind the blur, within a second of the
    // card mounting - pausing cannot win that race, and nothing in the app exposes a replay.
    // Page navigation by tap does: forward then back remounts page one, and a remount is a
    // fresh entrance. (Each touch moves TWO pages, not one - the card's handler answers both
    // pointerup and touchend - but the round trip still lands back on page one, which is all
    // this needs.)
    //
    // It happens HERE, while the badge is still up and every piece of chrome is still
    // hidden, because the page indicator and the stage label are NOT inside the stage: do
    // this after they have slid in and a viewer watches the label flick to a later page and
    // back, which is exactly the flash this ordering removes.
    await sleep(pageMs(1700));
    const card = await cdp.evaluate<{ y: number } | null>(`(() => {
      const mid = innerHeight / 2;
      const c = [...document.querySelectorAll('.vocab-card')].find(el => {
        const b = el.getBoundingClientRect(); return b.top <= mid && b.bottom >= mid; });
      if (!c) return null;
      const b = c.getBoundingClientRect();
      return { y: b.top + b.height * 0.42 };
    })()`);
    if (card) {
      // Past 65% of the width is the forward zone, under 35% the back one.
      await tap(cdp, cssWidth * 0.86, card.y);
      await sleep(pageMs(140));
      await tap(cdp, cssWidth * 0.14, card.y);
      await sleep(pageMs(80));
      // A tap resumes playback on its way through, so the fresh entrance has just started.
      // Freeze it immediately: the second half of the beat is letting the page finish
      // assembling, and the clue is supposed to arrive after that, not under it.
      await cdp.evaluate(
        `document.querySelector('.vocab-player-controls .vocab-icon-button')?.click()`,
      );
    }

    // The assembly plays out; the clue is held at the first frame of its entrance.
    await sleep(pageMs(Math.max(0, introMs - 1920)));
    // Scene first, then play: the stage is dark while the intro is in the document, so
    // starting playback before removing it would run the first words where nobody can see
    // them - the whole fault this beat exists to fix.
    await cdp.evaluate(`document.querySelector('.vocab-intro')?.remove()`);
    await cdp.evaluate(
      `document.querySelector('.vocab-player-controls .vocab-icon-button')?.click()`,
    );
  }

  const deadline = Date.now() + pageMs(maxSeconds * 1000);
  let hintFirstAtMs: number | null = null;
  let hintLastAtMs: number | null = null;
  // When the answer first shows (the card's stage turns "reveal"), so a platform that picks
  // its own cover frame can be checked against it: YouTube's Shorts feed showed post 27's
  // answer, “brick”, from a frame it chose itself (2026-11-30).
  let revealFirstAtMs: number | null = null;
  for (;;) {
    if (await isFinished()) break;
    if (mode === "showcase") {
      const card = await cdp.evaluate<{ hint: boolean; stage: string | null }>(
        `(() => { const c = document.querySelector('.vocab-card'); return { hint: !!c?.textContent?.toLowerCase().includes('bắt đầu bằng'), stage: c?.getAttribute('data-stage') ?? null }; })()`,
      );
      const now = Date.now() - startedAt;
      if (card.hint) {
        if (hintFirstAtMs === null) hintFirstAtMs = now;
        hintLastAtMs = now;
      }
      if (revealFirstAtMs === null && (card.stage === "reveal" || card.stage === "spelling")) revealFirstAtMs = now;
    }
    if (Date.now() > deadline) {
      if (requireFinish) {
        // Stop the frames first: an ack left in flight when Chrome closes rejects 20s later.
        await cdp.send("Page.stopScreencast").catch(() => {});
        throw new Error(`the word never finished within ${maxSeconds}s; the take is cut short`);
      }
      console.warn(`! never finished within ${maxSeconds}s; using what was captured`);
      break;
    }
    await sleep(250);
  }
  // The outro rides the end of the same take. The feed has already moved to the next word
  // by the time `isFinished` is true, so the first thing this does is stop playback —
  // otherwise the blurred backdrop keeps animating behind an end card that is supposed to
  // be settling. The markup is injected here but every class it uses is defined in
  // vocabulary.css, so the scene can be redesigned without touching this script.
  if (mode === "feed" && withOutro) {
    const declared = await cdp.evaluate<number>(`(() => {
      document.querySelector('.vocab-player-controls .vocab-icon-button')?.click();
      // Back to the word that was just recorded. The feed has already advanced by now, and
      // the end card is meant to settle onto the gradient the clip OPENED on, so that the
      // loop closes on the same colours instead of cutting to another word's palette.
      document.querySelector('.vocab-card[aria-posinset="${recordedPosition}"]')
        ?.scrollIntoView({ block: 'center' });
      const el = document.createElement('div');
      el.className = 'vocab-outro';
      el.innerHTML =
        '<div class="vocab-outro-veil"></div>' +
        '<div class="vocab-outro-bar">' +
          '<span class="vocab-outro-lock"></span>' +
          '<span class="vocab-outro-url">${address}</span>' +
          '<span class="vocab-outro-caret"></span>' +
        '</div>';
      document.body.appendChild(el);
      // Read the duration back off the scene itself, so a re-timed stylesheet cannot leave
      // this script cutting the end card off part-way through. The unit has to be read as
      // well as the number: Chrome hands this back canonicalised to SECONDS ('4.6s') even
      // though the stylesheet says 4600ms, and a bare parseFloat turns 4.6 seconds into
      // 4.6 milliseconds — an end card cut off entirely, by a check meant to prevent that.
      const raw = getComputedStyle(el).getPropertyValue('--outro-dur').trim();
      const n = parseFloat(raw);
      if (!isFinite(n)) return 0;
      return /ms\s*$/.test(raw) ? n : n * 1000;
    })()`);
    if (!declared) {
      throw new Error("the outro scene has no --outro-dur; is vocabulary.css loaded?");
    }
    if (Math.abs(declared - OUTRO_MS) > 1) {
      throw new Error(
        `the outro is ${declared}ms in the stylesheet but this script waits ${OUTRO_MS}ms`,
      );
    }
    console.log(`  + outro (${declared}ms)`);
    // A beat past the end, so the last held frame is the empty page and not a cut.
    await sleep(pageMs(declared + 250));
  }

  const subject = await describe();
  await cdp.send("Page.stopScreencast");
  await sleep(200);

  if (captured.length < 2) throw new Error(`captured ${captured.length} frames; nothing to encode`);

  // Measure what Chrome actually handed back, which is not always what was asked for: a
  // screencast of a scaled viewport can arrive at the CSS size rather than the device-pixel
  // one, and ffmpeg would then quietly UPSCALE it to the output size. Asking for the scale
  // is not the same as getting it, so the check is on the result, and it refuses rather
  // than warns - a clip that says 1080x1920 and holds 405x720 of detail looks soft with
  // nothing in the file to say why, and that one shipped before anyone noticed.
  const probe = spawnSync(
    "ffprobe",
    ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height",
     "-of", "csv=p=0", captured[0]!.file],
    { encoding: "utf8" },
  );
  const [grabbedWidth, grabbedHeight] = (probe.stdout ?? "").trim().split(",").map(Number);
  if (grabbedWidth && grabbedHeight) {
    if (grabbedWidth < width || grabbedHeight < height) {
      throw new Error(
        `frames came back at ${grabbedWidth}x${grabbedHeight}, short of the ${width}x${height} asked for; ` +
          "encoding them would upscale. Check --force-device-scale-factor reached the browser.",
      );
    }
    console.log(`  frames captured at ${grabbedWidth}x${grabbedHeight} (native)`);
  }
  // Page time of each captured frame: how long the (slowed) clip had been playing.
  const pageAt = captured.map((frame) => (frame.atMs - captured[0]!.atMs) * timeScale);
  const seconds = pageAt[pageAt.length - 1]! / 1000;
  const captureRate = captured.length / seconds;
  console.log(
    `  ${captured.length} frames over ${seconds.toFixed(1)}s of page time (${captureRate.toFixed(1)}/s` +
      (timeScale < 1 ? `, page clock ×${timeScale}` : "") + ")",
  );
  if (captureRate < fps * 1.5) {
    console.warn(
      `! only ${captureRate.toFixed(1)} captured frames per second of page time for ${fps} fps; ` +
        "some output frames will repeat. Lower --time-scale.",
    );
  }

  // One frame per output slot: the captured frame nearest the slot's exact time. Every slot
  // then shows its own moment, evenly spaced, rather than whatever arrived last.
  const slots = Math.floor((seconds * fps) + 1e-6) + 1;
  const chosen: string[] = [];
  let at = 0;
  for (let k = 0; k < slots; k += 1) {
    const want = (k * 1000) / fps;
    while (at + 1 < pageAt.length && Math.abs(pageAt[at + 1]! - want) <= Math.abs(pageAt[at]! - want)) at += 1;
    chosen.push(captured[at]!.file);
  }
  const distinct = chosen.filter((file, k) => k === 0 || file !== chosen[k - 1]).length;
  console.log(`  ${slots} output frames at ${fps} fps, ${distinct} distinct (${((distinct / slots) * 100).toFixed(1)}%)`);
  const list = chosen.map((file) => `file '${file}'\nduration ${(1 / fps).toFixed(6)}`).join("\n");
  const listFile = join(frames, "frames.txt");
  // The concat demuxer ignores the last entry's duration unless the file is repeated.
  writeFileSync(listFile, `${list}\nfile '${chosen[chosen.length - 1]!}'\n`);

  console.log("→ encoding");
  const ffmpeg = spawnSync(
    "ffmpeg",
    [
      "-y",
      "-f",
      "concat",
      "-safe",
      "0",
      "-i",
      listFile,
      // A silent track. The picture is the whole point, but an upload with no audio stream
      // at all is the odd one out in a platform's ingest pipeline, and a muted track costs
      // a few kilobytes.
      "-f",
      "lavfi",
      "-i",
      "anullsrc=channel_layout=stereo:sample_rate=48000",
      "-shortest",
      "-vf",
      // Frames arrive as lossless sRGB PNGs (full-range RGB24). Grade them in RGB (the
      // gamma and vibrance above), convert to BT.709 TV-range YUV420p, and stamp the frames
      // themselves BT.709 with setparams. The -color_* options below are not enough on
      // their own: ffmpeg 8+ takes the stream's tags from the frames, and an untagged PNG
      // left the primaries and transfer "unknown" in every clip shipped before this.
      [
        `fps=${fps}`,
        `lutrgb=r=gammaval(${gamma}):g=gammaval(${gamma}):b=gammaval(${gamma})`,
        `vibrance=intensity=${vibrance}`,
        // Left out at 1/1, so the default grade never takes eq's YUV round trip.
        ...(saturation !== 1 || contrast !== 1 ? [`eq=saturation=${saturation}:contrast=${contrast}`] : []),
        `scale=${width}:${height}:flags=lanczos:out_color_matrix=bt709:out_range=tv`,
        "format=yuv420p",
        "setparams=range=tv:colorspace=bt709:color_primaries=bt709:color_trc=bt709",
      ].join(","),
      "-c:v",
      "libx264",
      "-preset",
      "medium",
      "-crf",
      "17",
      // Spelled out rather than left to be guessed at the other end.
      "-pix_fmt",
      "yuv420p",
      "-color_range",
      "tv",
      "-colorspace",
      "bt709",
      "-color_primaries",
      "bt709",
      "-color_trc",
      "bt709",
      "-profile:v",
      "high",
      "-level",
      "4.0",
      "-c:a",
      "aac",
      "-b:a",
      "128k",
      "-movflags",
      "+faststart",
      out,
    ],
    { stdio: ["ignore", "ignore", "pipe"] },
  );
  if (ffmpeg.status !== 0)
    throw new Error(`ffmpeg failed:\n${ffmpeg.stderr?.toString().slice(-1500)}`);
  const firstMs = captured[0]!.atMs;
  const lastMs = captured[captured.length - 1]!.atMs;
  const totalMs = Math.max(1, lastMs - firstMs);
  const hintFraction =
    hintFirstAtMs !== null && hintLastAtMs !== null
      ? Math.min(0.85, Math.max(0.15, ((hintFirstAtMs + hintLastAtMs) / 2 - firstMs) / totalMs))
      : undefined;
  // Polled every 250 ms of page time, so this may be up to that late; checks allow for it.
  const revealFraction =
    revealFirstAtMs !== null ? Math.min(1, Math.max(0, (revealFirstAtMs - firstMs) / totalMs)) : null;
  if (code || hintFraction !== undefined) {
    writeFileSync(
      `${out}.meta.json`,
      JSON.stringify({ shareCode: code ?? null, hintFraction: hintFraction ?? null, revealFraction }, null, 2),
    );
  }
  console.log(`✓ ${subject} → ${out}`);
}

main()
  .catch((error) => {
    console.error(`\n✗ ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await chrome?.close();
    if (keepFrames) {
      cpSync(frames, resolve(keepFrames), { recursive: true });
      console.log(`  frames kept in ${resolve(keepFrames)}`);
    }
    try {
      rmSync(frames, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 });
    } catch {
      console.warn(`! left behind ${frames}`);
    }
  });
