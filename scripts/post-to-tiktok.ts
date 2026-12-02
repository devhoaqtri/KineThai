/**
 * Hand a rendered clip to the TikTok app running in the Android emulator.
 *
 * This is the second half of the posting path. `render-export-clip.ts` makes the MP4;
 * this puts it in front of TikTok's own upload flow, so the post is composed by the real
 * app rather than by an API. It stops at the editor: you review and tap Post yourself,
 * which is the draft-and-publish arrangement this was built for.
 *
 * Why the indirection — three things that look like they should be simpler but are not:
 *
 *   file:// URIs are refused. Anything targeting Android 7+ gets a FileUriExposedException
 *   when handed a raw path, so the clip has to be referenced by its MediaStore id. Pushing
 *   the file is therefore only step one; it also has to be INDEXED before it can be shared.
 *
 *   The index is not synchronous. MediaProvider notices new files in /sdcard/Movies on its
 *   own, but on its own schedule, so the id is polled for rather than assumed.
 *
 *   TikTok's share activity is not a fixed name. It moves between app versions, so it is
 *   resolved at run time from the intent filters the installed build actually declares.
 *   Hardcoding the component is what breaks silently after an app update.
 *
 * Unattended runs (scripts/tiktok-auto.ts) lean on two more rules: every step the draft
 * needs either happens or the script exits non-zero, and the caption goes in over the
 * emulator's gRPC clipboard (lib/emulator-clipboard), which needs no window focus, no
 * Accessibility grant and keeps every Vietnamese diacritic. Nothing incomplete is saved:
 * right before Drafts, verifyBeforeSave reads the Post screen against a checklist (song on
 * the clip, cover changed from TikTok's first-frame default, location named, the whole
 * caption, audience everyone, Drafts reachable) and stops the run, unsaved, on any miss;
 * tiktok.ts then tries the whole draft once more. A --no-<step> flag drops that step from
 * the checklist. TikTok is force-stopped first, so a screen left open by an earlier run or
 * by hand cannot steer the taps.
 *
 * Usage:
 *   npx tsx scripts/post-to-tiktok.ts <clip.mp4>
 *
 *     --avd <name>       emulator to use (default: TikTokPoster)
 *     --serial <id>      adb target, when more than one device is attached
 *     --boot             start the emulator first if nothing is attached
 *     --keep             leave the pushed file on the device afterwards
 *     --code <id>        share code for auto-caption (default: from .meta.json or filename)
 *     --caption <text>   override description text (use --no-caption to leave blank)
 *     --location <name>  location to select (default: "Quán chay Lá"; --no-location to skip)
 *     --cover-at <0..1>  filmstrip fraction for Edit cover (default: .meta.json or 0.42)
 *     --no-cover         skip picking a cover frame
 *     --no-draft         stop on the Post screen instead of saving to Drafts
 *     --publish          tap Post instead of Drafts: the clip goes live on the account.
 *                        Proved by the profile's newest video being minutes old with this
 *                        caption's hashtags; a run that finds it already there posts nothing
 *                        again (exit 0), so a retry never doubles a post
 *     --sound <query>    search TikTok's sounds for this instead of the upbeat rotation
 *     --no-sound         leave the clip without a song
 *     --day <n>          the calendar day, recorded with the song (tiktok.ts passes it)
 *     --sound-ledger <path>  ledger of used songs (default: scripts/data/tiktok-sounds.json)
 *
 * The song: in the editor, before Next, the clip gets an upbeat track from TikTok's own
 * library (lib/tiktok-sounds: a rotating list of upbeat searches; a track already on any
 * earlier draft, by title and artist, is skipped for the next candidate, and only when every
 * candidate is taken is one repeated, with a warning; ledger in scripts/data/tiktok-sounds.json). The clip's own silent
 * track goes to 0 and the song to 80%. A song that cannot be added fails the pre-save
 * checklist, so the draft is not saved without one.
 */
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, openSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { setEmulatorClipboard } from "./lib/emulator-clipboard";
import { MAX_HASHTAGS, TIKTOK_UNSETTLED_EXIT } from "./lib/tiktok-calendar";
import { cardRegion, clipSignatures, judgeCover, screenSignature, type Box } from "./lib/cover-match";
import {
  isUnfitSound,
  isUsedSound,
  leastRecentlyUsed,
  loadSoundLedger,
  recordSoundUse,
  soundCandidates,
} from "./lib/tiktok-sounds";

const TIKTOK_PACKAGES = [
  "com.zhiliaoapp.musically", // TikTok, most regions
  "com.ss.android.ugc.trill", // TikTok, some regions
];
/** Scanned by MediaProvider, so a file landing here gets indexed without a manual scan. */
const DEVICE_DIR = "/sdcard/Movies";
const DEFAULT_LOCATION = "Quán chay Lá";
/** How far the cover is pulled back from the hint page's middle, as a share of the strip. */
const COVER_REWIND = 0.03;
/** Days a pushed clip stays in /sdcard/Movies, so the draft made from it can still read it. */
const CLIP_KEEP_DAYS = 7;
const DEFAULT_HASHTAGS = "#tienganh #hoctienganh #tuvungtienganh #englishvocabulary #anhchayla ";

const argv = process.argv.slice(2);
function flag(name: string, fallback: string): string {
  const at = argv.indexOf(`--${name}`);
  return at !== -1 && argv[at + 1] ? argv[at + 1]! : fallback;
}
const has = (name: string) => argv.includes(`--${name}`);

const clip = argv.find((a) => !a.startsWith("--") && a.endsWith(".mp4"));
const avd = flag("avd", "TikTokPoster");
/** The adb target: --serial, else the emulator running `avd` once pinAvdDevice finds it. */
let serial = flag("serial", "");
const explicitCode = flag("code", "");
const explicitCaption = flag("caption", "");
const locationQuery = flag("location", DEFAULT_LOCATION);
const coverAtFlag = flag("cover-at", "");
const soundQuery = flag("sound", "");
const dayFlag = flag("day", "");
/** Post the clip instead of saving it as a draft (see --publish above). */
const publishing = has("publish");
/** Set the moment Post is tapped: a failure after it may have posted (TIKTOK_UNSETTLED_EXIT). */
let postTapped = false;
const SOUND_LEDGER = resolve(
  flag("sound-ledger", "") || join(dirname(new URL(import.meta.url).pathname), "data", "tiktok-sounds.json"),
);

/** adb, with the serial pinned when one was asked for. */
function adb(args: string[], opts: { quiet?: boolean } = {}) {
  const full = serial ? ["-s", serial, ...args] : args;
  const run = spawnSync("adb", full, { encoding: "utf8" });
  if (!opts.quiet && run.status !== 0) {
    throw new Error(`adb ${args.join(" ")} failed:\n${(run.stderr || run.stdout || "").trim()}`);
  }
  return (run.stdout ?? "").trim();
}

/** The device's answer with the carriage returns adb's shell leaves behind stripped. */
function shell(command: string): string {
  return adb(["shell", command], { quiet: true }).replace(/\r/g, "").trim();
}

/** A device command that gives up after `ms` (one hung for minutes on 2026-12-01). */
function shellWithin(command: string, ms: number): { ok: boolean; out: string } {
  const run = spawnSync("adb", [...(serial ? ["-s", serial] : []), "shell", command], { encoding: "utf8", timeout: ms });
  return { ok: run.status === 0, out: (run.stdout ?? "").replace(/\r/g, "").trim() };
}

/** Whether the emulator itself reaches TikTok (the Mac reaching it says nothing about that). */
function deviceOnline(): boolean {
  const ping = shellWithin("ping -c 1 -W 3 www.tiktok.com", 10_000);
  return ping.ok && / 1 received/.test(ping.out);
}

/**
 * Make sure the emulator has internet before driving TikTok, repairing it if it can. After the
 * Mac slept, the emulator kept running with no network (2026-12-01): TikTok showed "Something
 * went wrong", found no songs and no location, and could not shorten the caption's link, and
 * the run failed and retried into the same dead connection. Restarting the emulator's Wi-Fi,
 * then airplane mode, brings it back; if neither does, the run stops before sending anything.
 * @throws when the emulator stays offline
 */
async function ensureOnline(): Promise<void> {
  if (deviceOnline()) return;
  const repairs: [string, string[]][] = [
    ["restarting the emulator's Wi-Fi", ["svc wifi disable", "svc wifi enable"]],
    ["switching the emulator's airplane mode off and on", ["cmd connectivity airplane-mode enable", "cmd connectivity airplane-mode disable"]],
  ];
  for (const [what, [off, on]] of repairs) {
    console.log(`→ the emulator has no internet; ${what}`);
    shellWithin(off, 20_000);
    await sleep(3000);
    shellWithin(on, 20_000);
    for (let i = 0; i < 10; i += 1) {
      await sleep(3000);
      if (deviceOnline()) {
        console.log("  ✓ the emulator is online again");
        return;
      }
    }
  }
  throw new Error("the emulator has no internet and could not be brought back; nothing was sent (try again once the Mac is online)");
}

function attachedDevices(): string[] {
  return adb(["devices"], { quiet: true })
    .split("\n")
    .slice(1)
    .filter((line) => line.includes("\tdevice"))
    .map((line) => line.split("\t")[0]!);
}

/**
 * Point adb at the emulator running this AVD. Another tool can have a second emulator up at
 * the same time (2026-11-21: a TestDevice started by another session), and then every bare
 * adb call fails with "more than one device"; asking each emulator its AVD name finds ours.
 * A lone device that is not an emulator (a phone on USB) is used as before.
 * @returns Whether a device is pinned
 */
function pinAvdDevice(): boolean {
  if (serial) return true;
  const devices = attachedDevices();
  for (const device of devices.filter((d) => d.startsWith("emulator-"))) {
    const run = spawnSync("adb", ["-s", device, "emu", "avd", "name"], { encoding: "utf8" });
    if ((run.stdout ?? "").split(/\r?\n/)[0]?.trim() === avd) {
      serial = device;
      return true;
    }
  }
  if (devices.length === 1 && !devices[0]!.startsWith("emulator-")) {
    serial = devices[0]!;
    return true;
  }
  return false;
}

/** Where the emulator's own output goes; the first place to look when a boot fails. */
const BOOT_LOG = "/tmp/emulator-boot.log";

/**
 * The SDK that can boot this AVD: one with an emulator binary AND the system image the
 * AVD names. This machine has two SDKs (Homebrew's, which the shell's ANDROID_HOME points
 * at, and Android Studio's), and the TikTok AVD's Play Store image is only in one of them.
 * Trusting ANDROID_HOME booted it against the other, where it died at once.
 * @returns the SDK root
 * @throws when no candidate has both, naming every root it checked
 */
function sdkForAvd(): string {
  const config = join(homedir(), ".android", "avd", `${avd}.avd`, "config.ini");
  if (!existsSync(config)) throw new Error(`no AVD named ${avd} (looked for ${config})`);
  const sysdir = /^image\.sysdir\.1\s*=\s*(.+)$/m.exec(readFileSync(config, "utf8"))?.[1]?.trim();
  const roots = [
    process.env.ANDROID_SDK_ROOT,
    process.env.ANDROID_HOME,
    join(homedir(), "Library", "Android", "sdk"),
  ].filter((root, at, all): root is string => !!root && all.indexOf(root) === at);
  const found = roots.find(
    (root) =>
      existsSync(join(root, "emulator", "emulator")) &&
      (!sysdir || existsSync(join(root, sysdir))),
  );
  if (found) return found;
  throw new Error(
    `no Android SDK here has both an emulator and ${avd}'s system image (${sysdir}).\n` +
      `  checked: ${roots.join(", ")}`,
  );
}

/** Emulator processes already running this AVD (the qemu process carries `-avd <name>`). */
function emulatorPidsForAvd(): number[] {
  const run = spawnSync("pgrep", ["-f", `qemu-system.* -avd ${avd}( |$)`], { encoding: "utf8" });
  return (run.stdout ?? "")
    .split("\n")
    .map((line) => Number(line.trim()))
    .filter((pid) => pid > 0 && pid !== process.pid);
}

/**
 * Wait for the pinned emulator to report a finished boot.
 * @param seconds - how long to wait
 * @param exited - reads the spawned emulator's exit code, null while it runs
 * @returns whether it booted
 */
async function waitForBoot(seconds: number, exited: () => number | null = () => null): Promise<boolean> {
  for (let waited = 0; waited < seconds; waited += 2) {
    if (exited() !== null) {
      const tail = readFileSync(BOOT_LOG, "utf8").trim().split("\n").slice(-4).join("\n  ");
      throw new Error(`the emulator exited (code ${exited()}) before booting:\n  ${tail}`);
    }
    if (pinAvdDevice() && shell("getprop sys.boot_completed") === "1") return true;
    await sleep(2000);
  }
  return false;
}

async function bootEmulator() {
  // One already starting is waited for, never joined by a second: on 2026-11-23 a boot that
  // passed its 6 minutes was left running, the retry started another on the same AVD, which
  // died at once ("Running multiple emulators with the same AVD"), and so did every later post.
  const leftover = emulatorPidsForAvd();
  if (leftover.length) {
    console.log(`→ ${avd} is already starting (pid ${leftover.join(", ")}); waiting for it`);
    if (await waitForBoot(360)) return;
    console.log(`  it did not finish booting; stopping it to start afresh`);
    for (const pid of leftover) {
      try {
        process.kill(pid, "SIGTERM");
      } catch {
        // already gone
      }
    }
    for (let i = 0; i < 30 && emulatorPidsForAvd().length; i += 1) await sleep(1000);
    for (const pid of emulatorPidsForAvd()) {
      try {
        process.kill(pid, "SIGKILL");
      } catch {
        // already gone
      }
    }
  }
  const sdk = sdkForAvd();
  console.log(`→ booting ${avd} (SDK ${sdk})`);
  const log = openSync(BOOT_LOG, "w");
  // Always cold-boot without quick-boot snapshots: resumed snapshots regularly freeze offline
  // after macOS sleep or an unclean shutdown, wedging unattended draft runs.
  const emulator = spawn(
    join(sdk, "emulator", "emulator"),
    ["-avd", avd, "-no-snapshot-load", "-no-snapshot-save"],
    {
    detached: true,
    stdio: ["ignore", log, log],
    // The emulator finds the system image through these, not through its own path.
    env: { ...process.env, ANDROID_SDK_ROOT: sdk, ANDROID_HOME: sdk },
  });
  let exited: number | null = null;
  emulator.on("exit", (code) => (exited = code ?? 1));
  emulator.unref();
  // Polled rather than `adb wait-for-device`, which waits forever on an emulator that has
  // already died: the boot log says why, and this says so instead of hanging. A boot that
  // is still going when this gives up is left running: the next try waits for it.
  if (await waitForBoot(360, () => exited)) return;
  throw new Error(`${avd} did not finish booting in 6 minutes; see ${BOOT_LOG}`);
}

/** How long TikTok is left alone after a post is live, before it is stopped (freeDeviceSpace). */
const POST_SETTLE_MS = 90_000;

/** Free space on the device's /data, in KB. */
function dataFreeKb(): number {
  return Number(shell("df -k /data").split("\n").pop()?.trim().split(/\s+/)[3] ?? 0);
}

/**
 * Give the device its space back after a post or a views reading: TikTok stopped, every app
 * cache emptied (`pm trim-caches`: TikTok keeps every video it plays there, so swiping
 * through the profile filled /data), and the clips pushed to DEVICE_DIR deleted (a deleted
 * file leaves MediaStore by itself). Logins and settings are app data, which a trim leaves.
 *
 * Trimming once cost drafts: TikTok keeps a draft's song in its cache and drops a draft whose
 * song is gone (2026-11-16). Nothing waits in Drafts since direct posting (2026-11-27), so
 * this runs only after the post is live, never while one is being made.
 * @param pkg - TikTok's package
 */
async function freeDeviceSpace(pkg: string, opts: { afterPost?: boolean } = {}): Promise<void> {
  const before = dataFreeKb();
  // The pushed clips go first: a post TikTok tries again from its own records finds no file.
  const clips = shell(`ls ${DEVICE_DIR}`)
    .split("\n")
    .map((f) => f.trim())
    .filter((f) => f.endsWith(".mp4"));
  for (const clip of clips) shell(`rm -f '${DEVICE_DIR}/${clip.replace(/'/g, "")}'`);
  if (opts.afterPost) {
    // TikTok goes on working on a post after it shows on the profile. Stopped at once, then
    // opened again a minute later by the views reader, it posted post 43 a second time
    // (2026-12-02). So it is left to finish first.
    console.log(`→ letting TikTok finish the post (${POST_SETTLE_MS / 1000} s) before clearing its cache`);
    await sleep(POST_SETTLE_MS);
  }
  shell(`am force-stop ${pkg}`);
  shell("pm trim-caches 999G");
  const after = dataFreeKb();
  console.log(
    `→ freed ${Math.max(0, Math.round((after - before) / 1024))} MB (TikTok's cache, ${clips.length} pushed clip(s)); ` +
      `/data has ${(after / 1_048_576).toFixed(1)} GB free`,
  );
}

/**
 * The MediaStore id for a pushed file, once MediaProvider has noticed it.
 * @param name - the file's name on the device
 * @returns the content:// URI, or null if it never showed up
 */
async function waitForMediaUri(name: string): Promise<string | null> {
  // The quoting survives two hops: Node's argv and the device's own shell.
  const where = `_display_name='${name.replace(/'/g, "")}'`;
  for (let i = 0; i < 30; i += 1) {
    const row = shell(
      `content query --uri content://media/external/video/media` +
        ` --projection _id --where "${where}"`,
    );
    const found = row.match(/_id=(\d+)/);
    if (found) return `content://media/external/video/media/${found[1]}`;
    await sleep(1000);
  }
  return null;
}

/** The installed TikTok package, or null when none of the known ones are present. */
function findTikTok(): string | null {
  const installed = shell("pm list packages");
  return TIKTOK_PACKAGES.find((p) => installed.includes(`package:${p}`)) ?? null;
}

/**
 * The component that actually handles a shared video in the installed TikTok build,
 * read from its intent filters rather than hardcoded.
 * @param pkg - TikTok's package name
 * @returns a `package/activity` component, or null to fall back to the system chooser
 */
function findShareActivity(pkg: string): string | null {
  const listed = shell(
    `cmd package query-activities --brief -a android.intent.action.SEND -t video/mp4`,
  );
  const line = listed.split("\n").find((l) => l.includes(`${pkg}/`));
  return line?.trim().match(/([\w.]+\/[\w.$]+)/)?.[1] ?? null;
}

/** The package of the activity on screen, or "" when it cannot be read. */
function foregroundPackage(): string {
  const line = shell("dumpsys activity activities")
    .split("\n")
    .find((l) => l.includes("topResumedActivity") || l.includes("mResumedActivity"));
  return line?.match(/ u\d+ ([\w.]+)\//)?.[1] ?? "";
}

/**
 * Whether a package reaches the front and stays there for three seconds. Reaching it is
 * not enough: a share screen that cannot read the clip opens for a moment and closes.
 * @param pkg - the package to wait for
 */
async function waitForForeground(pkg: string): Promise<boolean> {
  let held = 0;
  for (let i = 0; i < 40; i += 1) {
    if (foregroundPackage() === pkg) {
      held += 1;
      if (held >= 6) return true;
    } else {
      // A flicker while TikTok hands the share from one screen to the next is not a
      // failure (2026-11-16: the editor opened while this had already given up); only a
      // TikTok that never holds the front for 3 s is.
      held = 0;
    }
    await sleep(500);
  }
  return false;
}

interface UiNode {
  text: string;
  desc: string;
  id: string;
  clickable: boolean;
  bounds: [number, number, number, number];
  cx: number;
  cy: number;
}

function decodeXmlEntities(s: string): string {
  // uiautomator writes emoji and newlines as numeric references (&#129300; &#10;); left
  // encoded, a caption read back never matches the one pasted. &amp; goes last, so an
  // escaped "&amp;#10;" stays the literal text it was.
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number(dec)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&");
}

/** Whether the last dumpUi failed: true while a video plays, see waitForNode. */
let lastDumpFailed = false;

/** The no-idle screen reader (scripts/android/KDump.java, built by build-kdump.sh). */
const KDUMP_LOCAL = join(dirname(new URL(import.meta.url).pathname), "android", "kdump.dex");
const KDUMP_DEVICE = "/data/local/tmp/kdump.dex";
const KDUMP_COMMAND = `CLASSPATH=/system/framework/uiautomator.jar:${KDUMP_DEVICE} app_process /system/bin KDump`;
/** Whether the reader is on the device: only a success is kept, a miss is checked again. */
let kdumpOnDevice = false;
let kdumpWarned = false;

/**
 * Put the committed reader on the device unless the same build is already there.
 * @returns whether it can be run
 */
function ensureKdump(): boolean {
  if (kdumpOnDevice) return true;
  if (!existsSync(KDUMP_LOCAL)) return false;
  const want = createHash("md5").update(readFileSync(KDUMP_LOCAL)).digest("hex");
  const have = () => shell(`md5sum ${KDUMP_DEVICE} 2>/dev/null`).split(/\s+/)[0];
  if (have() !== want) adb(["push", KDUMP_LOCAL, KDUMP_DEVICE], { quiet: true });
  kdumpOnDevice = have() === want;
  if (!kdumpOnDevice && !kdumpWarned) {
    kdumpWarned = true;
    console.log("  ! the screen reader could not be put on the device; using uiautomator");
  }
  return kdumpOnDevice;
}

/**
 * The screen's UI tree, or [] when it cannot be read.
 *
 * Read by KDump, which takes the tree at once. `uiautomator dump` first waits for a second
 * with no accessibility events, and TikTok's playing videos never leave one: every dump of
 * the feed, a video or the sound sheet's preview failed ("could not get idle state"), so
 * runs crawled (2026-11-24: 20–30 s a dump for 4 h) and the script had to tap videos to
 * pause them. uiautomator stays as the fallback, its file removed first because reading
 * the previous dump in its place once had the script look at a screen long gone.
 */
function dumpUi(): UiNode[] {
  let xml = "";
  if (ensureKdump()) {
    const out = adb(["shell", KDUMP_COMMAND], { quiet: true });
    if (out.includes("<hierarchy")) xml = out;
  }
  if (!xml) {
    const out = shell("rm -f /sdcard/window_dump.xml; uiautomator dump /sdcard/window_dump.xml 2>&1");
    lastDumpFailed = !out.includes("dumped to");
    if (lastDumpFailed) return [];
    xml = shell("cat /sdcard/window_dump.xml");
  }
  lastDumpFailed = false;
  const nodes: UiNode[] = [];
  const nodeRe = /<node\s+([^>]+?)\/?\s*>/g;
  let m: RegExpExecArray | null;
  while ((m = nodeRe.exec(xml)) !== null) {
    const attrs = m[1]!;
    const attr = (name: string) => {
      const am = new RegExp(`${name}="([^"]*)"`).exec(attrs);
      return am ? decodeXmlEntities(am[1]!) : "";
    };
    const bMatch = /\[(\d+),(\d+)\]\[(\d+),(\d+)\]/.exec(attr("bounds"));
    if (!bMatch) continue;
    const x1 = Number(bMatch[1]);
    const y1 = Number(bMatch[2]);
    const x2 = Number(bMatch[3]);
    const y2 = Number(bMatch[4]);
    nodes.push({
      text: attr("text"),
      desc: attr("content-desc"),
      id: attr("resource-id"),
      clickable: attr("clickable") === "true",
      bounds: [x1, y1, x2, y2],
      cx: Math.round((x1 + x2) / 2),
      cy: Math.round((y1 + y2) / 2),
    });
  }
  return nodes;
}

/**
 * Poll the screen until a node matches.
 *
 * Two things stand in the way on their own, and are cleared here: Android's "isn't
 * responding" dialog (TikTok stalls on a cold start; Wait lets it finish), and a playing
 * feed video, which makes every dump fail. With `pauseFeed`, a run of failed dumps gets one
 * tap in the middle of the screen, which pauses the feed's video; only waits that expect
 * TikTok's home feed ask for it, since the same tap elsewhere would press something.
 */
async function waitForNode(
  predicate: (n: UiNode) => boolean,
  timeoutMs = 15_000,
  opts: { pauseFeed?: boolean } = {},
): Promise<UiNode | null> {
  const deadline = Date.now() + timeoutMs;
  let failedDumps = 0;
  let paused = false;
  while (Date.now() < deadline) {
    const ui = dumpUi();
    const found = ui.find(predicate);
    if (found) return found;
    // Android's own permission prompts (TikTok asks for contacts after a fresh start) take
    // the screen until answered: always the privacy-keeping answer.
    const deny = ui.find((n) => /:id\/permission_deny(_and_dont_ask_again)?_button$/.test(n.id));
    if (deny) {
      console.log("  declining an Android permission prompt");
      tapNode(deny);
    }
    if (ui.some((n) => /isn.t responding/i.test(n.text))) {
      const wait = ui.find((n) => n.text === "Wait");
      if (wait) {
        console.log("  TikTok isn't responding; waiting for it");
        tapNode(wait);
      }
    }
    failedDumps = lastDumpFailed ? failedDumps + 1 : 0;
    if (opts.pauseFeed && !paused && failedDumps >= 2) {
      tapPoint(540, 1100);
      paused = true;
    }
    await sleep(800);
  }
  return null;
}

/**
 * The screen's UI tree for a decision, retried until a dump succeeds. A failed dump means
 * "cannot tell", never "nothing there": reading it as the latter once had the script press
 * Back on the Post screen and walk out of the share flow.
 * @throws when no dump succeeds within the timeout
 */
async function readScreen(timeoutMs = 15_000): Promise<UiNode[]> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const ui = dumpUi();
    if (!lastDumpFailed) return ui;
    if (Date.now() > deadline) throw new Error("the screen could not be read (uiautomator never went idle)");
    await sleep(800);
  }
}

/**
 * Where the Profile tab sits on this AVD (1080×2400), for when the home feed's video keeps
 * every dump from reading the tab bar. Only used there, and the profile is checked after.
 */
const PROFILE_TAB = { x: 972, y: 2272 };

function tapPoint(x: number, y: number) {
  adb(["shell", "input", "tap", String(Math.round(x)), String(Math.round(y))]);
}

/** Whether the on-screen keyboard is up, as the input method service reports it. */
function keyboardShown(): boolean {
  return /mInputShown=true/.test(shell("dumpsys input_method"));
}

/**
 * Whether the keyboard would take a tap at (x, y): the keyboard window's touchable region, as
 * the window manager reports it. "Shown" alone is not enough: Gboard's floating mode is a
 * narrow strip at the side that leaves the Post button free, yet reads as shown, and the
 * check that asked only that held post 41 back on 2026-12-01.
 */
function keyboardCovers(x: number, y: number): boolean {
  if (!keyboardShown()) return false;
  const windows = shell("dumpsys window windows");
  const at = windows.search(/Window\{[^}]*InputMethod\}:/);
  if (at === -1) return true; // shown but unreadable: assume the worst
  const region = /touchable region=SkRegion\(([^\n]*)\)/.exec(windows.slice(at, at + 4000))?.[1];
  if (!region) return true;
  return [...region.matchAll(/\((\d+),(\d+),(\d+),(\d+)\)/g)].some(
    ([, l, t, r, b]) => x >= Number(l) && x < Number(r) && y >= Number(t) && y < Number(b),
  );
}

/**
 * A 24×24 grey thumbnail of one screen region, for telling whether what it shows changed.
 * uiautomator cannot see images (a cover is only pixels), so the screen is grabbed and
 * ffmpeg shrinks the region.
 * @param region - [x1, y1, x2, y2] in screen pixels
 * @returns 576 brightness bytes, or null when the grab failed
 */
function regionSignature([x1, y1, x2, y2]: [number, number, number, number]): Buffer | null {
  const png = spawnSync("adb", [...(serial ? ["-s", serial] : []), "exec-out", "screencap", "-p"], {
    maxBuffer: 64 * 1024 * 1024,
  });
  if (png.status !== 0 || !png.stdout?.length) return null;
  const w = Math.max(2, x2 - x1);
  const h = Math.max(2, y2 - y1);
  const out = spawnSync(
    "ffmpeg",
    ["-v", "error", "-f", "png_pipe", "-i", "pipe:0", "-vf", `crop=${w}:${h}:${x1}:${y1},scale=24:24,format=gray`, "-f", "rawvideo", "-"],
    { input: png.stdout, maxBuffer: 1024 * 1024 },
  );
  return out.status === 0 && out.stdout.length === 576 ? out.stdout : null;
}

/** Mean brightness difference of two signatures (0–255); Infinity when either is missing. */
function signatureDiff(a: Buffer | null, b: Buffer | null): number {
  if (!a || !b) return Infinity;
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) sum += Math.abs(a[i]! - b[i]!);
  return sum / a.length;
}

/** Above this, a region is taken to show a different picture (same picture: ~0–2). */
const PICTURE_CHANGED = 6;

function tapNode(node: UiNode) {
  tapPoint(node.cx, node.cy);
}

interface ClipMeta {
  shareCode?: string | null;
  hintFraction?: number | null;
}

function readClipMeta(mp4Path: string): ClipMeta {
  const metaPath = `${mp4Path}.meta.json`;
  if (!existsSync(metaPath)) return {};
  try {
    return JSON.parse(readFileSync(metaPath, "utf8")) as ClipMeta;
  } catch {
    return {};
  }
}

function inferShareCode(mp4Path: string, meta: ClipMeta): string | null {
  if (explicitCode) return explicitCode.toUpperCase();
  if (meta.shareCode) return meta.shareCode.toUpperCase();
  const stem = basename(mp4Path, ".mp4");
  const match = /^([A-Za-z0-9]{2,6})(?:-|$)/.exec(stem);
  return match ? match[1]!.toUpperCase() : null;
}

function buildAutoCaption(shareCode: string | null): string {
  let levelTag = "";
  if (shareCode) {
    const packsDir = resolve(dirname(new URL(import.meta.url).pathname), "../src/features/vocabulary/data/packs");
    if (existsSync(packsDir)) {
      for (const file of readdirSync(packsDir)) {
        if (!file.endsWith(".json")) continue;
        try {
          const pack = JSON.parse(readFileSync(join(packsDir, file), "utf8")) as {
            words?: Array<{ shareCode?: string; level?: string }>;
          };
          const hit = pack.words?.find((w) => w.shareCode?.toUpperCase() === shareCode);
          if (hit?.level) {
            levelTag = ` #${hit.level.toLowerCase()}`;
            break;
          }
        } catch {
          // ignore malformed pack file
        }
      }
    }
  }
  return (
    `Từ gì mà ...\nHọc thêm mỗi ngày tại https://anh.chayla.app\n\n` +
    `#hoctienganh #tuvungtienganh #tienganhmoingay #englishvocabulary${levelTag}`
  );
}

/** The emulator's console port, from the adb serial (`emulator-5554` → 5554). */
function consolePort(): number {
  const target = serial || attachedDevices()[0] || "";
  const port = /^emulator-(\d+)$/.exec(target)?.[1];
  if (!port) throw new Error(`${target || "the device"} is not an emulator; the caption is pasted over its gRPC clipboard`);
  return Number(port);
}

/** Whitespace-folded, so a caption reads the same however the field wraps or trims it. */
const folded = (text: string) => text.normalize("NFC").replace(/\s+/g, " ").trim();

/**
 * Paste the caption into the focused description field and check it landed.
 * @throws when the field does not end up holding the caption's opening
 */
async function pasteCaption(text: string) {
  // A caption ending in a hashtag leaves TikTok mid-tag: its suggestion list stays open and
  // the Back that hides the keyboard drops the tag. A trailing space closes it.
  await setEmulatorClipboard(consolePort(), /\s$/.test(text) ? text : `${text} `);
  // TikTok can pre-fill the field: with some songs it put its own hashtag first
  // ("#Fortima", 2026-11-16), and at 5 hashtags it then cut the caption's last one. The
  // field is emptied (select all, delete) so it holds the caption and nothing else.
  adb(["shell", "input", "keycombination", "113", "29"]); // CTRL+A
  adb(["shell", "input", "keyevent", "67"]); // DEL
  await sleep(400);
  adb(["shell", "input", "keyevent", "279"]); // KEYCODE_PASTE
  // The description field echoes what it holds; its opening is enough to prove the paste,
  // and TikTok may turn the hashtags into chips that read differently.
  const opening = folded(text).slice(0, 24);
  const landed = await waitForNode((n) => folded(n.text).includes(opening), 15_000);
  if (!landed) throw new Error("the caption did not reach TikTok's description field");
  reportDroppedWords(text, landed.text, "after the paste");
}

/** Warn about any word of the caption the description field no longer holds. */
function reportDroppedWords(caption: string, field: string, when: string) {
  const held = new Set(folded(field).split(" "));
  const dropped = folded(caption).split(" ").filter((word) => !held.has(word));
  if (dropped.length) warnings.push(`TikTok's description lost ${dropped.join(" ")} ${when}`);
}

/** Sends the share intent once more, set once it has been sent the first time. */
let shareAgain: () => void = () => {};

/** What went wrong without spoiling the draft: printed at the end, never a failure. */
const warnings: string[] = [];

/** What each step proved, read by verifyBeforeSave. */
const checks = { cover: false };

/**
 * Whether the Post screen's cover card shows the clip at `targetSec` (lib/cover-match): the
 * card is compared with the clip's frames, and the hint page must match as well as any.
 * @returns true or false, or null when it cannot be judged (no card on screen, no frames)
 */
let clipFrames: { clip: string; card: string; frames: ReturnType<typeof clipSignatures> } | null = null;
async function coverShows(clip: string, targetSec: number): Promise<boolean | null> {
  const ui = await readScreen();
  const card = ui.find((n) => n.id.endsWith(":id/l1g"))?.bounds as Box | undefined;
  const edit = ui.find((n) => n.text === "Edit cover")?.bounds as Box | undefined;
  if (!card || !edit) return null;
  const region = cardRegion(card, edit);
  const png = spawnSync("adb", [...(serial ? ["-s", serial] : []), "exec-out", "screencap", "-p"], { maxBuffer: 64 * 1024 * 1024 });
  const sig = png.status === 0 && png.stdout?.length ? screenSignature(png.stdout, region) : null;
  if (!sig) return null;
  try {
    const key = String(card);
    if (clipFrames?.clip !== clip || clipFrames.card !== key) clipFrames = { clip, card: key, frames: clipSignatures(clip, card, region) };
  } catch (error) {
    console.warn(`  ! ${(error as Error).message}`);
    return null;
  }
  const judged = judgeCover(sig, clipFrames.frames, targetSec);
  console.log(
    `  cover looks like ${judged.bestSec.toFixed(1)}s of the clip (wanted ${targetSec.toFixed(1)}s): ${judged.ok ? "the hint page" : "another moment"}`,
  );
  return judged.ok;
}

/**
 * Pick the cover frame in TikTok's cover editor and prove it took: the Post screen's card
 * must show the clip's hint page (coverShows). Asking only whether it changed from TikTok's
 * default first frame let the empty wash 2 s in through, and post 32 (“mechanical”) went up
 * with it on 2026-11-27. The strip's thumbnails load after the strip itself, and a drag on
 * a strip still loading moved nothing while Save went through, so the drag waits for them,
 * is slow, and is checked on the editor's big preview too.
 * @param coverAt - where on the strip, 0..1
 * @param clip - the clip on the device, as a local file, for the frame comparison
 * @param settleMs - how long the editor is left after the drag before Save
 * @returns whether the Post screen now shows the chosen cover
 */
async function setCover(coverAt: number, clip: string, settleMs: number): Promise<boolean> {
  const editCover = (await readScreen()).find((n) => n.text === "Edit cover");
  if (!editCover) {
    console.warn("  ! no Edit cover button");
    return false;
  }
  // The preview card sits above its Edit cover button.
  const [ex1, ey1, ex2] = editCover.bounds;
  const postPreview: [number, number, number, number] = [ex1, Math.max(0, ey1 - 290), ex2, ey1 - 10];
  const before = regionSignature(postPreview);
  console.log(`→ setting cover frame (${Math.round(coverAt * 100)}%)`);
  tapNode(editCover);
  const strip = await waitForNode((n) => n.id.endsWith(":id/e3b"), 20_000);
  const save = await waitForNode((n) => n.text === "Save", 5_000);
  if (!strip || !save) {
    console.warn("  ! the cover editor had no filmstrip or Save button");
    if (!(await readScreen()).some((n) => n.text === "Edit cover" || n.id.endsWith(":id/hb2"))) {
      const cancel = (await readScreen()).find((n) => n.text === "Cancel");
      if (cancel) tapNode(cancel);
      else adb(["shell", "input", "keyevent", "4"]);
    }
    await waitForNode((n) => n.text === "Edit cover" || n.id.endsWith(":id/hb2"), 10_000);
    return false;
  }
  // Thumbnails: the strip's own frames, there once the clip is decoded.
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    const frames = (await readScreen()).filter((n) => n.id.endsWith(":id/mn8"));
    if (frames.length >= 5) break;
    await sleep(500);
  }
  await sleep(800);
  // The selector is the one strip-high box with no id; its LEFT edge is where the cover
  // sits in the clip, linearly over the strip's width (measured 2026-11-16: left at 150,
  // 250, 350, 450 px showed 10%, 22%, 34%, 45% of a 46 s clip). A drag puts that edge
  // about where the finger stops, but only when it starts on the box: a touch elsewhere on
  // the strip jumps the box there, which once sent a retry back to the plain first frame.
  const [x1, , x2] = strip.bounds;
  const selector = async () =>
    (await readScreen()).find((n) => {
      const [bx1, by1, bx2, by2] = n.bounds;
      return !n.id && !n.text && by1 === strip.bounds[1] && by2 === strip.bounds[3] && bx2 - bx1 > 80 && bx2 - bx1 < 160;
    });
  // TikTok's strip runs a little ahead of the clip's own clock: aimed at the hint page's
  // middle, the cover showed the next page's first words fading in (2026-11-16, "They
  // went" behind "Bắt đầu bằng E"). So the aim is pulled back COVER_REWIND of the strip.
  const targetLeft = Math.round(x1 + (x2 - x1) * Math.max(0, coverAt - COVER_REWIND));
  let landed = false;
  for (let drag = 1; drag <= 3 && !landed; drag += 1) {
    const box = await selector();
    if (!box) break;
    const aim = targetLeft + (drag > 1 ? Math.round((targetLeft - box.bounds[0]) / 2) : 0);
    // The box's left edge stops a few px short of where the finger lifts (measured 4 px).
    adb(["shell", "input", "swipe", String(box.cx), String(strip.cy), String(aim + 8), String(strip.cy), "800"]);
    await sleep(settleMs);
    const after = await selector();
    landed = !!after && Math.abs(after.bounds[0] - targetLeft) <= 12;
    if (!landed) console.log(`  the cover selector stopped at ${after?.bounds[0] ?? "?"}px, not ${targetLeft}px; dragging again`);
  }
  if (!landed) console.warn("  ! the cover selector did not reach its frame");
  tapNode(save);
  if (!(await waitForNode((n) => n.text === "Edit cover" || n.id.endsWith(":id/hb2"), 15_000))) {
    throw new Error("the Post screen did not come back after the cover editor");
  }
  await sleep(1500); // the preview card redraws after the screen is back
  const changed = signatureDiff(before, regionSignature(postPreview)) > PICTURE_CHANGED;
  const duration = Number(
    spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", clip], { encoding: "utf8" }).stdout.trim(),
  );
  const right = duration > 0 ? await coverShows(clip, coverAt * duration) : null;
  if (right === null) {
    console.warn("  ! the cover could not be compared with the clip; only checked that it changed");
    return changed;
  }
  return right;
}

/**
 * The checklist a draft must pass before it is saved, read off the Post screen where it
 * can be: the song (proved on the editor's bar before Next), the cover (the preview
 * changed), the location (its row names the place), the description (every word of the
 * caption), the audience (everyone), and a Drafts button no keyboard covers. Anything the
 * run was told to skip (--no-sound, --no-cover, --no-location, --no-caption) is not asked.
 * @throws listing every unmet requirement, so nothing incomplete is saved
 */
async function verifyBeforeSave(caption: string): Promise<void> {
  const ui = await readScreen();
  const field = ui.find((n) => n.id.endsWith(":id/hb2"));
  const held = new Set(folded(field?.text ?? "").split(" "));
  const missingWords = folded(caption).split(" ").filter((w) => w && !held.has(w));
  const wantLocation = !has("no-location") && locationQuery.toLowerCase() !== "none";
  const placeRow = ui.find((n) => n.id.endsWith(":id/zrf") && n.text.toLowerCase().includes(locationQuery.toLowerCase()));
  const rows: [string, boolean | null, string][] = [
    ["song", has("no-sound") ? null : !!pickedSound, pickedSound ? `“${pickedSound.title}” by ${pickedSound.artist || "?"}` : "none on the clip"],
    ["cover", has("no-cover") ? null : checks.cover, checks.cover ? "the hint page" : "not the hint page"],
    ["location", wantLocation ? !!placeRow : null, placeRow?.text ?? `“${locationQuery}” not selected`],
    ["description", has("no-caption") ? null : !!field && missingWords.length === 0,
      missingWords.length ? `missing ${missingWords.join(" ")}` : "the whole caption"],
    ["audience", ui.some((n) => n.text === "Everyone can view this post"), "everyone"],
    [
      "drafts button",
      has("no-draft") || publishing
        ? null
        : ((d) => !!d && !keyboardCovers(d.cx, d.cy))(ui.find((n) => n.text === "Drafts")),
      "reachable",
    ],
    ["post button", publishing ? ((p) => !!p && !keyboardCovers(p.cx, p.cy))(postButton(ui)) : null, "reachable"],
  ];
  console.log("→ checking the post before saving");
  for (const [name, ok, detail] of rows) {
    if (ok === null) continue;
    console.log(`  ${ok ? "✓" : "✗"} ${name}: ${detail}`);
  }
  const unmet = rows.filter(([, ok]) => ok === false).map(([name, , detail]) => `${name} (${detail})`);
  if (unmet.length) {
    throw new Error(`not saved, the post is incomplete: ${unmet.join("; ")}`);
  }
}

/** The song put on this clip, recorded in the ledger once the run has succeeded. */
let pickedSound: PickedSound | null = null;
/** The share code of the clip being posted, for the song ledger. */
let postCode: string | null = null;

interface PickedSound {
  title: string;
  artist: string;
  query: string;
  row: number;
}

/** The editor's top bar: "Add sound" until a song is on the clip, then the song's title. */
const isSoundBar = (n: UiNode) => n.id.endsWith(":id/tv_top_text");
/**
 * Two song titles as TikTok shows them are the same song: equal once accents are composed and
 * spaces (no-break ones included) are collapsed. On 2026-11-20 the bar and the sheet both read
 * “Bring More Food”, an exact compare said otherwise, and the run took the song off.
 */
const sameTitle = (a: string, b: string) => {
  const plain = (text: string) => text.normalize("NFC").replace(/[\s\u00a0\u200b-\u200d\ufeff]+/gu, " ").trim().toLowerCase();
  return plain(a) === plain(b);
};
/** The sound sheet's Search button, by its label or its id. */
const isSoundSearch = (n: UiNode) => (n.desc === "Search" && n.clickable) || n.id.endsWith(":id/c6r");
/** Any sign the sound sheet is up: its Search button, its tap-outside area or its tabs. */
const isSoundSheet = (n: UiNode) => isSoundSearch(n) || n.id.endsWith(":id/touch_outside") || n.text === "For You";

/**
 * Back out of the sound search and sheet to the editor, whatever state a failed song step
 * left. Back from the search page returns to the sheet; a tap above the sheet closes it.
 */
async function backToEditor() {
  // Back is pressed ONLY on the search page. Anywhere else (or on a screen that cannot be
  // read: a playing preview makes dumps fail) it walks out of the editor, which leaves
  // TikTok asking "Continue editing this post? Save draft / Edit" and the run with no post.
  for (let i = 0; i < 6; i += 1) {
    let ui: UiNode[];
    try {
      ui = await readScreen();
    } catch {
      await sleep(1500);
      continue;
    }
    if (ui.some((n) => n.text === "Next") && ui.some(isSoundBar)) return;
    const done = ui.find((n) => n.text === "Done");
    if (ui.some((n) => n.id.endsWith(":id/volume_layout")) && done) tapNode(done);
    else if (ui.some((n) => n.id.endsWith(":id/hxw") || n.id.endsWith(":id/tv_search_action"))) {
      adb(["shell", "input", "keyevent", "4"]);
    } else if (ui.some((n) => n.id.endsWith(":id/touch_outside"))) tapPoint(540, 500);
    await sleep(1500);
  }
}

/**
 * The result rows of TikTok's sound search, top to bottom, as their "use" check buttons.
 * Titles are drawn rather than exposed, so a row is known only by where its button sits:
 * a box hugging the right edge, about 157×84 on this AVD, below the search bar and above
 * the current-sound bar.
 */
function soundResultButtons(ui: UiNode[]): UiNode[] {
  const currentBar = ui.find((n) => n.id.endsWith(":id/tv_music_select_name"))?.bounds[1] ?? 2170;
  const seen = new Set<number>();
  return ui
    .filter((n) => {
      const [x1, y1, x2, y2] = n.bounds;
      return x1 > 840 && x2 > 1000 && x2 - x1 > 120 && x2 - x1 < 200 && y2 - y1 > 60 && y2 - y1 < 110
        && y1 > 380 && y2 < currentBar && !n.text && !n.desc;
    })
    .filter((n) => (seen.has(n.cy) ? false : (seen.add(n.cy), true)))
    .sort((a, b) => a.cy - b.cy);
}

/**
 * Search TikTok's sounds and use one result row. Leaves the sound sheet open with the
 * pick at its top.
 * @returns the picked track's title and artist, as the sheet names them
 */
async function useSearchResult(query: string, row: number): Promise<{ title: string; artist: string }> {
  const search = await waitForNode(isSoundSearch, 10_000);
  if (!search) throw new Error("the sound sheet has no Search button");
  tapNode(search);
  const field = await waitForNode((n) => n.id.endsWith(":id/hxw") || (n.text === "Search" && n.clickable && n.cx < 700), 10_000);
  if (!field) throw new Error("the sound search field did not open");
  tapNode(field);
  // The field keeps the previous search when it reopens, so it is emptied first.
  adb(["shell", "input", "keyevent", "123", ...Array.from({ length: 40 }, () => "67")]); // MOVE_END, DEL×40
  // `input text` takes ASCII only and reads %s as a space; the queries are plain English.
  adb(["shell", "input", "text", query.replace(/[^\x20-\x7e]/g, "").replace(/ /g, "%s")]);
  await sleep(600);
  const go = await waitForNode((n) => n.id.endsWith(":id/tv_search_action") || (n.text === "Search" && n.cx > 850), 5_000);
  if (go) tapNode(go);
  else adb(["shell", "input", "keyevent", "66"]); // Enter
  let rows: UiNode[] = [];
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    await sleep(1000);
    rows = soundResultButtons(await readScreen());
    if (rows.length >= 3) break;
  }
  if (!rows.length) throw new Error(`the search “${query}” showed no tracks`);
  tapNode(rows[row % rows.length]!);
  // Using a track closes the search and puts it at the top of the sheet, playing, with its
  // artist on the line under it ("FASSounds · 429.3K posts").
  const picked = await waitForNode((n) => n.id.endsWith(":id/title") && !!n.text, 12_000);
  if (!picked) throw new Error("the sound sheet did not come back after the pick");
  // The artist line can lag the title by a moment; an empty read is asked again.
  let author: UiNode | undefined;
  for (let i = 0; i < 4 && !author?.text; i += 1) {
    if (i) await sleep(600);
    author = (await readScreen())
      .filter((n) => n.id.endsWith(":id/tv_author") && n.cy > picked.cy)
      .sort((a, b) => a.cy - b.cy)[0];
  }
  const artist = (author?.text ?? "").split("·")[0]!.replace(/[\u200e\u200f]/g, "").trim();
  return { title: picked.text.trim(), artist };
}

/**
 * Put an upbeat song on the clip in TikTok's editor: walk the candidate searches and rows
 * (lib/tiktok-sounds), using each and reading back what it is, until one has never gone on
 * a kept draft or post; set the clip's silent track to 0 and the song to 80%; close the
 * sheet; and check the editor's top bar names the song. When every candidate is taken, the
 * one used longest ago goes on again (never the first by default, which put one song on 12
 * posts running) and a warning says so.
 * @returns what was picked, for the ledger
 * @throws when any part fails; the caller turns it into a warning
 */
async function addUpbeatSound(): Promise<PickedSound> {
  const ledger = loadSoundLedger(SOUND_LEDGER);
  const candidates = soundCandidates(ledger, soundQuery);
  if (!(await waitForNode(isSoundBar, 10_000))) throw new Error("the editor has no Add sound bar");
  console.log(`→ choosing a song (${ledger.used.filter((u) => u.drafted).length} already used)`);
  await openSoundSheet();
  let chosen: PickedSound | null = null;
  const tried: PickedSound[] = [];
  for (const { query, row } of candidates) {
    const track = await useSearchResult(query, row);
    const unfit = isUnfitSound(track.title, track.artist);
    if (!unfit && !isUsedSound(ledger, track.title, track.artist)) {
      chosen = { ...track, query, row };
      break;
    }
    if (!unfit) tried.push({ ...track, query, row });
    console.log(
      `  “${track.title}” (${track.artist}) ${unfit ? "is no proper song" : "is already used on TikTok"}; next candidate`,
    );
    // Picks made on top of a used track did not take (2026-11-16: four in a row still read
    // “Upbeat Funk”), so it comes off the clip before the next one is tried.
    await takeSoundOff();
    await openSoundSheet();
  }
  if (!chosen) {
    const oldest = leastRecentlyUsed(ledger, tried) ?? { ...candidates[0]!, title: "", artist: "" };
    const track = await useSearchResult(oldest.query, oldest.row);
    chosen = { ...track, query: oldest.query, row: oldest.row };
    warnings.push(
      `no fresh upbeat track in ${candidates.length} tries; “${chosen.title}” (${chosen.artist}), the one used longest ago, goes on again`,
    );
  }
  if (await finishSoundSheet(chosen.title)) return chosen;

  // The sheet named the pick but the editor kept an earlier song (seen 2026-11-16: the bar
  // still said “Upbeat Funk”, a used track tried and skipped on the way). Take the song off
  // with the bar's ×, then pick the same track again into a clip with none.
  await backToEditor();
  const now = (await readScreen()).find(isSoundBar)?.text ?? "nothing";
  console.log(`  the editor kept “${now}”, not “${chosen.title}”; removing it and picking again`);
  await takeSoundOff();
  await openSoundSheet();
  const again = await useSearchResult(chosen.query, chosen.row);
  if (!sameTitle(again.title, chosen.title)) {
    await backToEditor();
    throw new Error(`picking again gave “${again.title}”, not “${chosen.title}”`);
  }
  if (await finishSoundSheet(chosen.title)) return chosen;
  await backToEditor();
  const after = (await readScreen()).find(isSoundBar)?.text ?? "nothing";
  throw new Error(`the editor names “${after}”, not the picked “${chosen.title}”`);
}

/**
 * Close the sound sheet and take the song off the clip with the editor bar's ×, so the
 * bar reads "Add sound" again.
 */
async function takeSoundOff(): Promise<void> {
  if ((await readScreen()).some((n) => n.id.endsWith(":id/touch_outside"))) tapPoint(540, 500);
  await backToEditor();
  const remove = await waitForNode((n) => n.desc === "Close" && n.id.endsWith(":id/e2t"), 5_000);
  if (remove) {
    tapNode(remove);
    await waitForNode((n) => isSoundBar(n) && n.text === "Add sound", 8_000);
  }
}

/**
 * Open the sound sheet from the editor's bar. Opening it puts TikTok's own first
 * suggestion on the clip; a pick replaces it. A tap can land before the editor is ready
 * for it (a real draft on 2026-11-16 got no song this way), so the bar is tapped again
 * while the sheet is not up.
 * @throws after 3 taps that did not open it
 */
async function openSoundSheet(): Promise<void> {
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const bar = await waitForNode(isSoundBar, 5_000);
    if (bar) tapNode(bar);
    if (await waitForNode(isSoundSheet, 8_000)) return;
    if (attempt < 3) console.log("  the sound sheet did not open; tapping the bar again");
  }
  throw new Error("the sound sheet did not open after 3 taps on the bar");
}

/**
 * Set the volumes (the clip's silent track to 0, the song to 80%), close the sheet, and
 * report whether the editor's bar names the picked song.
 * @param title - the track the sheet shows as picked
 */
async function finishSoundSheet(title: string): Promise<boolean> {
  // Volume: the sliders are not in the UI tree, so they are dragged by where their labels
  // sit. Starting the drag mid-bar is fine: the bar jumps to the touch, then follows it.
  const volume = await waitForNode((n) => n.id.endsWith(":id/volume_click_view"), 5_000);
  if (volume) {
    tapNode(volume);
    const original = await waitForNode((n) => n.id.endsWith(":id/tv_people"), 5_000);
    const song = (await readScreen()).find((n) => n.id.endsWith(":id/tv_people2"));
    if (original && song) {
      const swipe = (y: number, to: number) =>
        adb(["shell", "input", "swipe", "540", String(y), String(to), String(y), "400"]);
      swipe(original.bounds[3] + 87, 30); // the clip's own track: silent anyway, so 0
      await sleep(400);
      swipe(song.bounds[3] + 81, 842); // the song: 80% of the bar (57..1038)
      await sleep(400);
    } else {
      warnings.push("the volume panel had no sliders; the song plays at TikTok's default level");
    }
    const done = await waitForNode((n) => n.text === "Done", 5_000);
    if (done) tapNode(done);
    await sleep(800);
  } else {
    warnings.push("no Volume button; the song plays at TikTok's default level");
  }
  // Close the sheet with a tap above it; the editor's bar then names the song.
  tapPoint(540, 500);
  // A busy emulator can take well over 10 s to redraw the editor after the sheet closes.
  return !!(await waitForNode((n) => isSoundBar(n) && sameTitle(n.text, title), 25_000));
}

async function prefillPostScreen(file: string) {
  const meta = readClipMeta(file);
  const shareCode = inferShareCode(file, meta);
  const coverAt = coverAtFlag
    ? Math.min(0.95, Math.max(0.05, Number(coverAtFlag) || 0.42))
    : (meta.hintFraction ?? 0.42);
  const caption = explicitCaption || buildAutoCaption(shareCode);
  postCode = shareCode;

  console.log("→ advancing past TikTok editor");
  let nextBtn = await waitForNode((n) => n.text === "Next", 45_000);
  if (!nextBtn) {
    // TikTok sometimes sits on a black screen after the share; the same share sent again
    // to the now-running app usually opens the editor.
    console.log("  the editor did not open; sharing the clip again");
    shareAgain();
    nextBtn = await waitForNode((n) => n.text === "Next", 45_000);
  }
  if (!nextBtn) throw new Error("TikTok's editor never showed its Next button");

  // 0. Song (in the editor, before Next)
  if (!has("no-sound")) {
    try {
      pickedSound = await addUpbeatSound();
      console.log(`  song: “${pickedSound.title}” by ${pickedSound.artist || "?"} (search “${pickedSound.query}”, row ${pickedSound.row + 1})`);
    } catch (error) {
      const why = `no song was added: ${error instanceof Error ? error.message : String(error)}`;
      // Said now as well as at the end, so a run that fails later still shows why.
      console.warn(`  ! ${why}`);
      const snapshot = saveFailureSnapshot();
      if (snapshot) console.warn(`    screen at the time: ${snapshot}.png (UI tree beside it)`);
      await backToEditor();
    }
    nextBtn = (await waitForNode((n) => n.text === "Next", 10_000)) ?? nextBtn;
  }
  tapNode(nextBtn);

  const postReady = await waitForNode(
    (n) => n.text === "Edit cover" || n.id.endsWith(":id/hb2"),
    15_000,
  );
  if (!postReady) throw new Error("TikTok's Post screen did not appear after Next");

  // 1. Cover ("screenshot")
  if (!has("no-cover")) {
    // Each try leaves the editor longer after the drag before Save, in case its preview
    // was still catching up when the frame was taken.
    const settle = [1200, 2500, 4000];
    for (let attempt = 1; attempt <= settle.length && !checks.cover; attempt += 1) {
      checks.cover = await setCover(coverAt, file, settle[attempt - 1]!);
      if (!checks.cover && attempt < settle.length) console.log("  the cover is not the hint page; setting it again");
    }
  }

  // 2. Location
  if (!has("no-location") && locationQuery.toLowerCase() !== "none") {
    // The picker opens over the Post screen, and the screen reader still lists the Post
    // screen's fields under it, so "back on the Post screen" also needs the picker gone. A
    // result tap that missed (the list settling under it, or the keyboard taking it) left
    // the picker open on 2026-12-01, and the caption was then pasted into its search box.
    const pickerOpen = (ui: UiNode[]) => ui.some((n) => n.text === "Add location" || n.text === "Search locations");
    const backOnPost = async (ms: number) => {
      const deadline = Date.now() + ms;
      while (Date.now() < deadline) {
        const ui = await readScreen();
        if (!pickerOpen(ui) && ui.some((n) => n.text === "Edit cover" || n.id.endsWith(":id/hb2"))) return true;
        await sleep(500);
      }
      return false;
    };
    const isPlace = (n: UiNode) => n.text.toLowerCase().includes(locationQuery.toLowerCase()) && n.cy > 320;
    /** Tap the place in the picker's results until the picker closes on it, three times at most. */
    const pickResult = async (): Promise<boolean> => {
      for (let attempt = 0; attempt < 3; attempt += 1) {
        await sleep(800); // let the results settle before reading where the row is
        const result = (await readScreen()).find(isPlace);
        if (!result) return false;
        tapNode(result);
        if (await backOnPost(6_000)) return true;
        console.log("  the place was tapped but the picker stayed open; tapping it again");
        if (keyboardShown()) {
          adb(["shell", "input", "keyevent", "4"]); // closes only the keyboard; the picker stays
          await sleep(700);
        }
      }
      return false;
    };
    const nodes = (await readScreen());
    const quickChip = nodes.find(
      (n) => n.text.toLowerCase().includes(locationQuery.toLowerCase()) && n.cy > 950 && n.cy < 1150,
    );
    let located = false;
    if (quickChip) {
      console.log(`→ selecting location "${quickChip.text}"`);
      tapNode(quickChip);
      await sleep(1000);
      located = true;
    } else {
      const locRow = nodes.find((n) => n.text === "Location");
      if (locRow) {
        console.log(`→ opening Location picker for "${locationQuery}"`);
        tapNode(locRow);
        const match = await waitForNode(isPlace, 6_000);
        if (match) {
          located = await pickResult();
        } else {
          const searchBox = (await readScreen()).find((n) => n.text === "Search locations");
          if (searchBox) {
            tapNode(searchBox);
            await sleep(500);
            const asciiQuery = locationQuery
              .normalize("NFD")
              .replace(/[\u0300-\u036f]/g, "")
              .replace(/\s+/g, "%s");
            adb(["shell", "input", "text", asciiQuery]);
            const searched = await waitForNode(isPlace, 6_000);
            if (searched) located = await pickResult();
          }
        }
      }
    }
    if (!located) {
      console.warn(`  ! location "${locationQuery}" was not found`);
      // A picker left open would hide the description and Drafts. With its search box
      // focused, the first Back only closes the keyboard, so press until the Post screen shows.
      for (let press = 0; press < 3 && !(await backOnPost(1_000)); press += 1) {
        adb(["shell", "input", "keyevent", "4"]);
        await backOnPost(4_000);
      }
    }
  }

  // 3. Description
  if (!has("no-caption")) {
    const screen = await readScreen();
    // Never paste into a picker still open over the Post screen (its fields read through).
    if (screen.some((n) => n.text === "Add location" || n.text === "Search locations")) {
      throw new Error("the location picker is still open over the Post screen; nothing was saved");
    }
    const descBox = screen.find((n) => n.id.endsWith(":id/hb2") || n.text === "Add description...");
    if (!descBox) throw new Error("the Post screen has no description field");
    console.log("→ writing description");
    tapNode(descBox);
    await sleep(700);
    await pasteCaption(caption);
    // The keyboard covers Drafts. Asked of Android, not read off the screen: an emoji
    // keyboard (Gboard keeps the last mode) hides the button while uiautomator still lists
    // it, so the tap meant for Drafts once landed on an emoji and nothing was saved.
    // Back closes the keyboard, but one Back too many leaves the Post screen for the editor,
    // losing the post: on 2026-12-01 Android still reported a closed (floating) keyboard as
    // shown, the second Back went through, and TikTok closed. So the keyboard's state is read
    // only after it settles, and Back is never pressed while Post and Drafts are both on
    // screen, uncovered.
    const buttonsUp = async () => {
      const ui = await readScreen();
      return ui.some((n) => n.text === "Drafts") && ui.some((n) => n.text === "Post");
    };
    for (let i = 0; i < 2; i += 1) {
      await sleep(1200);
      if (!keyboardShown() || (i > 0 && (await buttonsUp()))) break;
      adb(["shell", "input", "keyevent", "4"]);
    }
    await sleep(800);
    if (!(await readScreen()).some((n) => n.text === "Edit cover" || n.id.endsWith(":id/hb2"))) {
      throw new Error("closing the keyboard left the Post screen; nothing was saved");
    }
    // The caption's tail can go missing as the keyboard closes (2026-11-16: "#b1"). Words
    // the field no longer holds are typed back at its end, once; the pre-save checklist
    // then decides.
    const field = (await readScreen()).find((n) => n.id.endsWith(":id/hb2"));
    const held = new Set(folded(field?.text ?? "").split(" "));
    const lost = folded(caption).split(" ").filter((w) => w && !held.has(w));
    if (field && lost.length) {
      console.log(`  the description lost ${lost.join(" ")}; adding it back`);
      tapNode(field);
      await sleep(600);
      adb(["shell", "input", "keyevent", "123"]); // MOVE_END
      await setEmulatorClipboard(consolePort(), ` ${lost.join(" ")} `);
      adb(["shell", "input", "keyevent", "279"]); // KEYCODE_PASTE
      await sleep(1000);
      for (let i = 0; i < 2 && keyboardShown(); i += 1) {
        adb(["shell", "input", "keyevent", "4"]);
        await sleep(700);
      }
    }
  }

  // 4. Every requirement, read off the Post screen, before anything is saved
  await verifyBeforeSave(caption);

  // 5. Post it, or save it to Drafts
  if (publishing) {
    const post = postButton(await readScreen());
    if (!post) throw new Error("the Post screen has no Post button; nothing was posted");
    console.log("→ posting");
    postTapped = true;
    tapNode(post);
    // main() proves it on the profile: the newest video is this one, minutes old.
    return;
  }
  if (!has("no-draft")) {
    const draftsBtn = await waitForNode((n) => n.text === "Drafts", 8_000);
    if (!draftsBtn) throw new Error("the Post screen has no Drafts button; nothing was saved");
    console.log("→ saving to Drafts");
    tapNode(draftsBtn);
    // Saving closes the Post screen and lands on the home feed, whose playing video fails
    // every dump; so the screen is gone once a dump reads without it or dumps keep failing.
    // The proof of the save is the draft count main() reads next.
    const deadline = Date.now() + 20_000;
    let failed = 0;
    for (;;) {
      await sleep(1000);
      const ui = dumpUi();
      failed = lastDumpFailed ? failed + 1 : 0;
      if (failed >= 3) break;
      if (!lastDumpFailed && !ui.some((n) => n.text === "Drafts" || n.text === "Edit cover" || n.id.endsWith(":id/hb2"))) break;
      // Not a failure on its own: on 2026-11-15 the home feed kept matching these markers
      // after a save that had worked, the retry saved the clip a second time, and a
      // duplicate draft was left behind. The draft count main() reads next decides.
      if (Date.now() > deadline) {
        console.log("  ! the Post screen still reads as open; the draft count decides");
        break;
      }
    }
  }
}

/** The Post screen's own Post button (bottom right, beside Drafts), not a title or a tab. */
function postButton(ui: UiNode[]): UiNode | undefined {
  return ui.find((n) => n.text === "Post" && n.clickable && n.cy > 1800);
}

/** A caption's hashtags as TikTok keeps them: the first MAX_HASHTAGS, lower-cased. */
function captionTags(caption: string): string[] {
  return (caption.normalize("NFC").match(/#[^\s#…\u2060]+/gu) ?? []).slice(0, MAX_HASHTAGS).map((t) => t.toLowerCase());
}

/** Whether a video's age label says it went up within the last three hours. */
function isFreshAge(age: string): boolean {
  return /^(just now|now|\d+\s*[sm]\s*ago|[0-3]\s*h\s*ago)$/i.test(age.trim());
}

/**
 * Whether the profile's newest video is the post with this caption: the same hashtags (the
 * rotation gives neighbouring posts different sets) and an age of three hours at most.
 */
function isThisPost(video: VideoReading | null, caption: string): boolean {
  if (!video) return false;
  const want = captionTags(caption);
  const got = video.tags.map((t) => t.toLowerCase());
  return want.length > 0 && want.length === got.length && want.every((t) => got.includes(t)) && isFreshAge(video.age);
}

/**
 * The profile's newest video, read open (TikTok is restarted on its profile for it), or
 * null when the profile shows none or it cannot be read. TikTok is left on the profile.
 */
async function readNewestVideo(pkg: string): Promise<VideoReading | null> {
  shell(`am force-stop ${pkg}`);
  await sleep(800);
  await readDraftCount(pkg); // opens the profile
  const first = gridCounts(await readScreen())[0];
  if (!first) return null;
  tapPoint(first.cx, first.bounds[1] - 180);
  await sleep(3000);
  const video = await readOpenVideo();
  shell("input keyevent KEYCODE_BACK");
  await sleep(1000);
  return video;
}

/**
 * The number on the profile's "Drafts: N" tile, from TikTok's home screen (opened when
 * it is not already up). No tile means no drafts.
 * @throws when the profile does not load
 */
async function readDraftCount(pkg: string): Promise<number> {
  let opened = false;
  for (let attempt = 0; attempt < 4 && !opened; attempt += 1) {
    const tab = await waitForNode((n) => n.desc === "Profile", 8_000, { pauseFeed: true });
    if (tab) tapNode(tab);
    // The feed is playing, or a screen such as Friends' "Follow back" card held the first
    // tap (2026-11-16): the tab's own position.
    else if (lastDumpFailed || attempt > 0) tapPoint(PROFILE_TAB.x, PROFILE_TAB.y);
    else shell(`monkey -p ${pkg} -c android.intent.category.LAUNCHER 1`); // TikTok is not up
    opened = !!(await waitForNode((n) => n.desc === "Profile menu", 12_000));
  }
  if (!opened) throw new Error("TikTok's profile did not open");
  await sleep(1500); // the drafts tile arrives after the header
  const tile = (await readScreen()).find((n) => n.id.endsWith(":id/tv_draft") || /^Drafts: \d+$/.test(n.text));
  return tile ? Number(/(\d+)/.exec(tile.text)?.[1] ?? 0) : 0;
}

/** A screenshot and UI dump of the moment a run failed, for whoever reads the log. */
function saveFailureSnapshot(): string | null {
  try {
    const dir = join(dirname(new URL(import.meta.url).pathname), "..", "logs", "tiktok-auto", "failures");
    mkdirSync(dir, { recursive: true });
    const base = join(dir, new Date().toISOString().replace(/[:.]/g, "-"));
    const png = spawnSync("adb", [...(serial ? ["-s", serial] : []), "exec-out", "screencap", "-p"], {
      maxBuffer: 64 * 1024 * 1024,
    });
    if (png.status === 0) writeFileSync(`${base}.png`, png.stdout);
    shell("uiautomator dump /sdcard/window_dump.xml >/dev/null 2>&1");
    writeFileSync(`${base}.xml`, shell("cat /sdcard/window_dump.xml"));
    return base;
  } catch {
    return null;
  }
}

/** What the views reader writes for one video, one JSON line each (tiktok.ts views reads it). */
type VideoReading = { views: number; age: string; caption: string; tags: string[] };

/**
 * The grid's view counts on the profile, top-left first: one per posted video. A count spans
 * its tile's whole width (about a third of the screen), which the header's Following,
 * Followers and Likes numbers do not.
 */
function gridCounts(ui: UiNode[]): UiNode[] {
  return ui
    .filter(
      (n) =>
        /^[\d.,]+[KM]?$/.test(n.text) &&
        (n.id.endsWith(":id/tv_play_count") || n.bounds[2] - n.bounds[0] > 250) &&
        n.bounds[3] < 2200,
    )
    .sort((a, b) => a.bounds[1] - b.bounds[1] || a.bounds[0] - b.bounds[0]);
}

/**
 * One open video's numbers: "N views", the age label ("· 2d ago"), and the caption, with
 * "more" tapped first so the hashtags at its end are on screen.
 */
/**
 * The open video's screen, paused first: a playing video keeps uiautomator from going idle,
 * and one tap in its middle pauses it (only tapped while a dump fails, so a paused video is
 * never set playing again).
 */
async function readPausedVideo(): Promise<UiNode[]> {
  // A tap lands as pause or play depending on timing, so every other failed dump gets one,
  // with time between for the pause to take.
  for (let i = 0; i < 8; i += 1) {
    const ui = dumpUi();
    if (!lastDumpFailed) return ui;
    if (i % 2 === 0) tapPoint(540, 1100);
    await sleep(1500);
  }
  return readScreen(20_000);
}

async function readOpenVideo(): Promise<VideoReading | null> {
  let ui = await readPausedVideo();
  // The caption is TikTok's `desc` view; its text decides only when the id is not there.
  const captionNode = () =>
    ui.find((n) => n.id.endsWith(":id/desc")) ?? ui.find((n) => /Từ gì mà|#\S/u.test(n.text.normalize("NFC")));
  const shown = captionNode();
  if (shown && /more[\u2060\s]*($|\|)/u.test(shown.text)) {
    tapNode(shown);
    await sleep(1200);
    ui = await readPausedVideo();
  }
  const viewsNode = ui.find((n) => /^[\d.,]+[KM]?\s+views?$/i.test(n.text));
  if (!viewsNode) return null;
  const n = viewsNode.text.replace(/\s*views?$/i, "");
  const unit = /[KM]$/i.exec(n)?.[0]?.toUpperCase();
  const base = Number(n.replace(/[KM,]/gi, ""));
  const views = Math.round(unit === "K" ? base * 1e3 : unit === "M" ? base * 1e6 : base);
  const age = ui.find((n) => /^·\s*(\d+\s*[smhdw]\s*ago|\d{1,2}-\d{1,2}(-\d{4})?)$/i.test(n.text))?.text ?? "";
  const caption = (captionNode()?.text ?? "")
    .normalize("NFC")
    .replace(/[\u2060\s]*\|[\u2060\s]*See translation$/u, "")
    .replace(/[…\u2060\s]*(more|less)[\u2060\s]*$/u, "")
    .trim();
  if (!caption && process.env.TIKTOK_VIEWS_DEBUG) console.log(ui.map((n) => `${n.id} ${n.text}`).join("\n"));
  const tags = caption.match(/#[^\s#…\u2060]+/gu) ?? [];
  return { views, age: age.replace(/^·\s*/, ""), caption, tags };
}

/**
 * Read every posted video's views from the profile, newest first, into `out` as JSON lines:
 * open the first video, read it, swipe to the next, until the list repeats or `limit` is met.
 * Reads only; it never taps anything that changes a video.
 */
async function readViews(pkg: string, out: string, limit: number) {
  shell(`am force-stop ${pkg}`);
  await sleep(800);
  await readDraftCount(pkg); // opens the profile
  const first = gridCounts(await readScreen())[0];
  if (!first) throw new Error("the profile shows no posted videos");
  console.log(`→ reading up to ${limit} video(s), newest first`);
  tapPoint(first.cx, first.bounds[1] - 180);
  await sleep(3000);
  const readings: VideoReading[] = [];
  let repeats = 0;
  while (readings.length < limit && repeats < 2) {
    const reading = await readOpenVideo();
    const last = readings.at(-1);
    if (!reading || (last && last.caption === reading.caption && last.age === reading.age && last.views === reading.views)) {
      repeats += 1;
    } else {
      repeats = 0;
      readings.push(reading);
      console.log(`  ${String(reading.views).padStart(6)} views · ${reading.age.padEnd(8)} · ${reading.tags.join(" ")}`);
    }
    adb(["shell", "input", "swipe", "540", "1700", "540", "500", "250"]);
    await sleep(2500);
  }
  writeFileSync(out, readings.map((r) => JSON.stringify(r)).join("\n") + (readings.length ? "\n" : ""));
  shell(`am force-stop ${pkg}`);
  console.log(`✓ read ${readings.length} video(s)`);
}

/** One post the retag run edits: how to know its video, and the tag line it gets. */
type RetagItem = { post: number; mustHave: string[]; mustNot: string[]; tags: string[] };
type RetagResult = { post: number; before: string; after: string; saved: boolean };

const TAG_LINE_RE = /^(#[^\s#]+\s*)+$/u;

/** The caption with its last hashtag line swapped for `tags`; everything else kept as is. */
function replaceTagLine(caption: string, tags: string[]): string {
  const lines = caption.replace(/\s+$/u, "").split("\n");
  let at = -1;
  lines.forEach((line, i) => {
    if (TAG_LINE_RE.test(line.trim())) at = i;
  });
  if (at === -1) throw new Error("the caption has no hashtag line to replace");
  lines[at] = tags.join(" ");
  return lines.join("\n");
}

/** Open the open video's Edit post screen: Share, then the action row's "Edit post". */
async function openEditPost(): Promise<UiNode> {
  const share = await waitForNode((n) => n.desc.startsWith("Share video"), 8_000);
  if (!share) throw new Error("the video has no Share button");
  tapNode(share);
  for (let i = 0; i < 5; i += 1) {
    const ui = await readScreen();
    const edit = ui.find((n) => n.text === "Edit post");
    if (edit) {
      tapNode(edit);
      const field = await waitForNode((n) => n.text.includes("#") && n.bounds[1] < 800 && n.bounds[3] < 1000, 10_000);
      if (!field) throw new Error("Edit post opened no description field");
      return field;
    }
    // The action row (Analytics, Download, …) scrolls sideways; Edit post sits far right.
    const row = ui.find((n) => ["Analytics", "Download", "Pin", "Duet", "Cast"].includes(n.text));
    if (!row) throw new Error("the share sheet has no action row");
    adb(["shell", "input", "swipe", "900", String(row.cy - 60), "100", String(row.cy - 60), "400"]);
    await sleep(1200);
  }
  throw new Error("the share sheet has no Edit post");
}

/** Leave Edit post without saving, answering a discard prompt if one comes. */
async function cancelEditPost() {
  const cancel = (await readScreen()).find((n) => n.text === "Cancel");
  if (cancel) tapNode(cancel);
  else adb(["shell", "input", "keyevent", "4"]);
  const discard = await waitForNode((n) => /^(Discard|Leave)$/i.test(n.text), 3_000);
  if (discard) tapNode(discard);
  await sleep(1500);
}

/**
 * Change the hashtag line of posted videos (Edit post), and nothing else in their captions.
 * Walks the profile's videos newest first; each item's video is the one whose caption holds
 * all its mustHave strings and none of its mustNot. With --dry-run every edit is pasted and
 * checked, then cancelled. TikTok allows one edit a day, within 7 days of posting.
 */
async function retagVideos(pkg: string, items: RetagItem[], out: string, dryRun: boolean) {
  shell(`am force-stop ${pkg}`);
  await sleep(800);
  await readDraftCount(pkg); // opens the profile
  const first = gridCounts(await readScreen())[0];
  if (!first) throw new Error("the profile shows no posted videos");
  tapPoint(first.cx, first.bounds[1] - 180);
  await sleep(3000);
  const left = new Map(items.map((item) => [item.post, item]));
  const results: RetagResult[] = [];
  let seen = 0;
  let lastCaption = "";
  let repeats = 0;
  while (left.size && seen < 40 && repeats < 2) {
    const reading = await readOpenVideo();
    const caption = reading?.caption ?? "";
    if (!reading || caption === lastCaption) repeats += 1;
    else {
      repeats = 0;
      seen += 1;
      lastCaption = caption;
      const item = [...left.values()].find(
        (it) => it.mustHave.every((m) => caption.includes(m)) && !it.mustNot.some((m) => caption.includes(m)),
      );
      if (item) {
        left.delete(item.post);
        const field = await openEditPost();
        const before = field.text.normalize("NFC");
        const after = replaceTagLine(before, item.tags);
        tapNode(field);
        await sleep(600);
        await pasteCaption(after);
        // Back hides the keyboard, but with no keyboard up it leaves Edit post unsaved.
        if (keyboardShown()) adb(["shell", "input", "keyevent", "4"]);
        await sleep(800);
        const held = (await readScreen()).find((n) =>
          item.tags.every((t) => n.text.toLowerCase().includes(t.toLowerCase())),
        );
        if (held && process.env.TIKTOK_VIEWS_DEBUG) console.log(JSON.stringify(held.text));
        if (!held) {
          await cancelEditPost();
          throw new Error(`post ${item.post}: the new hashtags did not stay in the field; nothing saved`);
        }
        let saved = false;
        if (dryRun) await cancelEditPost();
        else {
          const save = (await readScreen()).find((n) => n.text === "Save");
          if (!save) throw new Error(`post ${item.post}: Edit post has no Save button`);
          tapNode(save);
          // Save lands back on the video, playing again: read it paused, or the views never show.
          for (let i = 0; i < 6 && !saved; i += 1) {
            await sleep(2000);
            saved = (await readPausedVideo()).some((n) => /^[\d.,]+[KM]?\s+views?$/i.test(n.text));
          }
          if (!saved) throw new Error(`post ${item.post}: Save did not return to the video`);
        }
        results.push({ post: item.post, before, after, saved });
        writeFileSync(out, results.map((r) => JSON.stringify(r)).join("\n") + "\n");
        console.log(`  ${dryRun ? "[dry run] " : "✓ "}post ${item.post}: ${item.tags.join(" ")}`);
        await sleep(1500);
        continue; // read the same video again: Save returns to it
      }
    }
    adb(["shell", "input", "swipe", "540", "1700", "540", "500", "250"]);
    await sleep(2500);
  }
  writeFileSync(out, results.map((r) => JSON.stringify(r)).join("\n") + (results.length ? "\n" : ""));
  shell(`am force-stop ${pkg}`);
  if (left.size) console.log(`! not found among the videos: post(s) ${[...left.keys()].join(", ")}`);
  console.log(`✓ ${results.length} video(s) ${dryRun ? "checked (nothing saved)" : "retagged"}`);
}

async function main() {
  const viewsOut = flag("views", "");
  if (viewsOut) {
    if (!pinAvdDevice()) {
      if (!has("boot")) throw new Error(`${avd} is not running. Start the emulator, or pass --boot to start it.`);
      await bootEmulator();
    }
    shell("input keyevent KEYCODE_WAKEUP");
    shell("wm dismiss-keyguard");
    await ensureOnline();
    const tiktok = findTikTok();
    if (!tiktok) throw new Error("TikTok is not installed on the device.");
    await readViews(tiktok, resolve(viewsOut), Number(flag("views-limit", "40")));
    await freeDeviceSpace(tiktok);
    return;
  }
  if (has("online")) {
    // Only check the emulator's internet, repairing it if it can (ensureOnline).
    if (!pinAvdDevice()) throw new Error(`${avd} is not running`);
    await ensureOnline();
    console.log("✓ the emulator is online");
    return;
  }
  if (has("clean")) {
    if (!pinAvdDevice()) {
      if (!has("boot")) throw new Error(`${avd} is not running. Start the emulator, or pass --boot to start it.`);
      await bootEmulator();
    }
    const tiktok = findTikTok();
    if (!tiktok) throw new Error("TikTok is not installed on the device.");
    await freeDeviceSpace(tiktok);
    return;
  }
  const retagPlan = flag("retag", "");
  if (retagPlan) {
    if (!pinAvdDevice()) {
      if (!has("boot")) throw new Error(`${avd} is not running. Start the emulator, or pass --boot to start it.`);
      await bootEmulator();
    }
    shell("input keyevent KEYCODE_WAKEUP");
    shell("wm dismiss-keyguard");
    await ensureOnline();
    const tiktok = findTikTok();
    if (!tiktok) throw new Error("TikTok is not installed on the device.");
    const items = JSON.parse(readFileSync(resolve(retagPlan), "utf8")) as RetagItem[];
    await retagVideos(tiktok, items, resolve(flag("retag-out", `${retagPlan}.out`)), has("dry-run"));
    return;
  }
  if (!clip) throw new Error("give me a path to an .mp4");
  const file = resolve(clip);
  if (!existsSync(file)) throw new Error(`no such file: ${file}`);

  if (!pinAvdDevice()) {
    if (!has("boot")) {
      throw new Error(`${avd} is not running. Start the emulator, or pass --boot to start it.`);
    }
    await bootEmulator();
  }
  console.log(`→ using ${serial} (${avd})`);

  // A screen asleep or locked swallows taps, and a dump of it holds nothing to find.
  shell("input keyevent KEYCODE_WAKEUP");
  shell("wm dismiss-keyguard");
  await ensureOnline();

  // Space is freed after each post and each views reading (freeDeviceSpace), never before a
  // post: when /data still runs short, the run stops plainly, before sending anything.
  const freeKb = dataFreeKb();
  console.log(`  /data has ${(freeKb / 1_048_576).toFixed(1)} GB free`);
  if (freeKb < 500 * 1024) {
    throw new Error(
      `the emulator has only ${Math.round(freeKb / 1024)} MB free on /data: npm run tiktok -- clean`,
    );
  }

  const tiktok = findTikTok();
  if (!tiktok) {
    throw new Error(
      "TikTok is not installed on the device.\n" +
        "  Open the Play Store in the emulator, sign in, and install TikTok first.",
    );
  }

  // A name that will not collide with yesterday's clip in the gallery.
  const stamp = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
  const name = `${stamp}-${basename(file)}`;
  const target = `${DEVICE_DIR}/${name}`;

  const mb = (statSync(file).size / 1_048_576).toFixed(1);
  console.log(`→ pushing ${basename(file)} (${mb}MB) to ${target}`);
  adb(["push", file, target]);

  console.log("→ waiting for MediaStore to index it");
  const uri = await waitForMediaUri(name);
  if (!uri) {
    throw new Error(
      `the clip is at ${target} but MediaStore never indexed it.\n` +
        "  It can still be picked by hand from TikTok's gallery.",
    );
  }
  console.log(`  ${uri}`);

  // Start TikTok from nothing: an editor, dialog or Drafts list left open by an earlier
  // run (or by hand) would be on screen in place of the one this run expects.
  shell(`am force-stop ${tiktok}`);
  await sleep(800);
  // The draft is proved by the profile's draft count going up by one, so read it first.
  // Reading it also warms TikTok up on its home screen: a share sent straight into a cold
  // TikTok often hung on a black screen or an "isn't responding" dialog.
  const draftsBefore = await readDraftCount(tiktok);
  if (!has("no-draft") && !publishing) console.log(`  ${draftsBefore} draft(s) in TikTok before this one`);
  // The caption prefillPostScreen will type, worked out the same way.
  const caption = explicitCaption || buildAutoCaption(inferShareCode(file, readClipMeta(file)));
  if (publishing) {
    // A run that posted but could not prove it, retried, must not post the clip again.
    const newest = await readNewestVideo(tiktok);
    if (isThisPost(newest, caption)) {
      console.log(`\n✓ already live on TikTok (newest video, ${newest!.age}): nothing posted again`);
      await freeDeviceSpace(tiktok, { afterPost: true });
      return;
    }
    shell(`am force-stop ${tiktok}`);
    await sleep(800);
    await readDraftCount(tiktok); // warm TikTok up on its home screen again
  }

  const component = findShareActivity(tiktok);
  // --grant-read-uri-permission is what lets TikTok read a URI owned by MediaProvider, but
  // a grant covers only the intent's data (and ClipData), never an extra. An app's own
  // startActivity copies EXTRA_STREAM into ClipData for it; `am` does not, so with the URI
  // in the extra alone TikTok got a SecurityException, opened its share screen and closed
  // it again. `-d` puts the same URI in the data, where the grant reaches it.
  const intent = [
    "shell",
    "am",
    "start",
    "-a",
    "android.intent.action.SEND",
    "-d",
    uri,
    "-t",
    "video/mp4",
    "--grant-read-uri-permission",
    "--eu",
    "android.intent.extra.STREAM",
    uri,
    ...(component ? ["-n", component] : []),
  ];
  console.log(`→ handing it to ${component ?? "the system chooser"}`);
  adb(intent);
  shareAgain = () => adb(intent);
  // `am start` succeeds once the intent is delivered, not once TikTok shows anything: an
  // app still installing, or one that bounces to its own login, leaves another screen on
  // top. So the success line waits for TikTok to be the screen in front.
  if (!(await waitForForeground(tiktok))) {
    throw new Error(
      `TikTok did not come to the front (${foregroundPackage() || "nothing"} is showing).\n` +
        "  Is it still installing, or not yet opened and signed in? Open it once, then rerun.",
    );
  }

  if (!has("keep")) {
    // A draft can still read the clip it was made from: on 2026-11-16 drafts went missing
    // after later runs deleted their clips (each run used to clear every earlier one). So
    // a clip stays on the device for CLIP_KEEP_DAYS, longer than any draft waits to post,
    // judged by the time stamp its name starts with.
    const cutoff = Date.now() - CLIP_KEEP_DAYS * 86_400_000;
    const stale = shell(`ls ${DEVICE_DIR}`)
      .split("\n")
      .filter((f) => f.endsWith(".mp4") && f !== name)
      .filter((f) => {
        const m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})-/.exec(f);
        return !!m && Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!, +m[6]!) < cutoff;
      });
    for (const old of stale) shell(`rm ${DEVICE_DIR}/${old}`);
    if (stale.length) console.log(`  cleared ${stale.length} clip(s) older than ${CLIP_KEEP_DAYS} days`);
  }

  await prefillPostScreen(file);

  if (publishing) {
    // The upload runs in the background after Post; the video shows on the profile when done.
    let live = false;
    for (let attempt = 0; attempt < 6 && !live; attempt += 1) {
      await sleep(attempt === 0 ? 20_000 : 30_000);
      live = isThisPost(await readNewestVideo(tiktok), caption);
    }
    if (!live) {
      throw new Error("Post was tapped, but the profile's newest video is not this one after 3 minutes: check TikTok before posting it again");
    }
    console.log("  ✓ the profile's newest video is this post");
    await freeDeviceSpace(tiktok, { afterPost: true });
  } else if (!has("no-draft")) {
    const draftsAfter = await readDraftCount(tiktok);
    if (draftsAfter !== draftsBefore + 1) {
      throw new Error(`TikTok holds ${draftsAfter} draft(s), expected ${draftsBefore + 1}; the draft was not saved`);
    }
    console.log(`  ${draftsAfter} draft(s) in TikTok now`);
  }

  if (pickedSound) {
    recordSoundUse(SOUND_LEDGER, {
      ...pickedSound,
      day: dayFlag ? Number(dayFlag) : null,
      code: postCode,
      at: new Date().toISOString(),
      clip: basename(file),
      // A live post keeps its song as surely as a draft does.
      drafted: !has("no-draft"),
    });
  }
  for (const warning of warnings) console.warn(`! ${warning}`);
  console.log(
    publishing
      ? `\n✓ Posted on TikTok with ${pickedSound ? "a song, " : ""}cover, location, and description.`
      : has("no-draft")
      ? `\n✓ TikTok Post screen is prefilled (${pickedSound ? "song, " : ""}cover, location, description). Review and tap Post.`
      : `\n✓ Draft saved in TikTok with ${pickedSound ? "a song, " : ""}cover, location, and description prefilled. Open Drafts and tap Post.`,
  );
}

main().catch((error) => {
  console.error(`\n✗ ${error instanceof Error ? error.message : String(error)}`);
  if (process.env.TIKTOK_VIEWS_DEBUG && error instanceof Error) console.error(error.stack);
  if (attachedDevices().length) {
    const snapshot = saveFailureSnapshot();
    if (snapshot) console.error(`  screen at the failure: ${snapshot}.png (UI tree beside it)`);
  }
  // A failure before Post was tapped sent nothing; one after it may have posted.
  process.exitCode = postTapped ? TIKTOK_UNSETTLED_EXIT : 1;
});
