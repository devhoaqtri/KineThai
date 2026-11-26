/**
 * Make the site's icons and link-preview images from one source each, so they can be
 * regenerated after a brand change instead of edited by hand.
 *
 * The mark is public/brand/logo.svg (the green "a" with a leaf cut out), the one source
 * every icon is drawn from. Writes into public/:
 * - favicon.svg: the mark itself, the icon every current browser uses;
 * - favicon.ico (16, 32, 48) for whatever asks for /favicon.ico by name;
 * - apple-touch-icon.png (180) for a home-screen shortcut on iPhone and iPad;
 * - brand/logo-<size>.png (16–1024) and brand/logo-mono.svg (Safari pinned tab);
 * - brand/logo-maskable.svg and -192/-512.png, the install icons Android crops to a shape;
 * - og/<locale>.jpg (1200x630), one per language site: the image a shared link shows.
 *
 * Rendered by the installed Chrome over DevTools (scripts/lib/cdp), fonts from Google Fonts
 * like the app; JPEGs encoded by ffmpeg.
 * Run: npx tsx scripts/make-brand-images.ts [--icons]   (--icons skips the link previews)
 *
 * Depends on: ./lib/cdp, target-language (titles, language names, addresses), ffmpeg
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { launchChrome, type Cdp } from "./lib/cdp";
import {
  TARGET_LOCALES,
  languageName,
  siteAddress,
  siteBrand,
  type TargetLocale,
} from "../src/features/vocabulary/lib/target-language";

const PUBLIC = resolve(import.meta.dirname, "../public");

const INK = "#0a0014";
const MINT = "#34e0a8";
/** Behind the mark where an icon may not be transparent (iOS home screen, Android install). */
const ICON_BACKDROP = "#ffffff";
/** Fraction of an install icon the mark fills: Android may crop it to a circle of 80%. */
const MASKABLE_SCALE = 0.56;
/** Fraction of the iOS home-screen square the mark fills; iOS rounds the corners itself. */
const TOUCH_SCALE = 0.78;
const PNG_SIZES = [16, 32, 48, 64, 96, 128, 192, 256, 512, 1024];

/** The mark, transparent around it (public/brand/logo.svg). */
const LOGO_SVG = readFileSync(join(PUBLIC, "brand/logo.svg"), "utf8");
const LOGO_VIEWBOX = /viewBox="([^"]+)"/.exec(LOGO_SVG)![1];
const LOGO_INNER = LOGO_SVG.replace(/^[\s\S]*?<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");
/** Kept as FAVICON_SVG for the link previews below. */
const FAVICON_SVG = LOGO_SVG;

/**
 * The mark on a square backdrop, scaled to `scale` of the side and centred.
 * @param scale Fraction of the square the mark fills. @param fill Backdrop colour.
 */
function markOnSquare(scale: number, fill: string): string {
  const [x, y, w, h] = LOGO_VIEWBOX.split(/\s+/).map(Number);
  const round = (value: number) => Math.round(value * 100) / 100;
  const side = round(Math.max(w, h) / scale);
  const ox = round(x - (side - w) / 2);
  const oy = round(y - (side - h) / 2);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${ox} ${oy} ${side} ${side}">
  <rect x="${ox}" y="${oy}" width="${side}" height="${side}" fill="${fill}"/>${LOGO_INNER}</svg>
`;
}

/** One-colour silhouette for Safari's pinned tab (mask-icon), which takes black only. */
const MONO_SVG = LOGO_SVG.replace(/<defs>[\s\S]*?<\/defs>\s*/, "").replace(
  /fill="url\(#[^)]+\)"/,
  'fill="#000"',
);

const FONTS =
  "https://fonts.googleapis.com/css2?family=Inter:wght@500;700&family=Space+Grotesk:wght@700&display=swap";

const escape = (text: string) =>
  text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** The link-preview card for one language site. */
function previewHtml(locale: TargetLocale): string {
  const brand = siteBrand(locale);
  const language = languageName(locale);
  const mark = FAVICON_SVG.replace("<svg ", '<svg width="132" height="132" ');
  return `<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="${FONTS}">
<style>
  html, body { margin: 0; width: 1200px; height: 630px; overflow: hidden; }
  body {
    box-sizing: border-box; padding: 84px 96px; color: #fff;
    font-family: Inter, system-ui, sans-serif;
    background:
      radial-gradient(900px 520px at 88% 8%, #7c2d9244, transparent 70%),
      radial-gradient(700px 480px at 6% 100%, #0f766e55, transparent 70%),
      linear-gradient(135deg, #2a0d52, ${INK} 70%);
    display: flex; flex-direction: column; justify-content: space-between;
  }
  .top { display: flex; align-items: center; gap: 28px; }
  .brand { font-family: "Space Grotesk", Inter, sans-serif; font-weight: 700; font-size: 76px; letter-spacing: -0.02em; }
  .brand span { color: ${MINT}; }
  h1 { margin: 0; font-size: 68px; line-height: 1.12; font-weight: 700; letter-spacing: -0.015em; text-wrap: balance; }
  .sub { margin-top: 22px; font-size: 32px; font-weight: 500; color: #d9cdee; }
  .address { font-size: 28px; font-weight: 500; color: ${MINT}; }
</style></head><body>
  <div class="top">${mark}<div class="brand">${escape(brand.lead)}<span>${escape(brand.accent)}</span></div></div>
  <div>
    <h1>Đoán từ trước khi<br>đáp án hiện ra</h1>
    <div class="sub">Từ vựng tiếng ${escape(language)} qua gợi ý tiếng Việt · miễn phí</div>
  </div>
  <div class="address">${escape(siteAddress(locale))}</div>
</body></html>`;
}

/** A page that draws one SVG at one size, edge to edge, on a transparent page. */
function iconHtml(size: number, svg: string = LOGO_SVG): string {
  const sized = svg.replace("<svg ", `<svg width="${size}" height="${size}" `);
  return `<!doctype html><html><head><style>html,body{margin:0;background:transparent}svg{display:block}</style></head><body>${sized}</body></html>`;
}

async function render(cdp: Cdp, html: string, width: number, height: number): Promise<Buffer> {
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await cdp.send("Emulation.setDefaultBackgroundColorOverride", {
    color: { r: 0, g: 0, b: 0, a: 0 },
  });
  const file = join(PUBLIC, `.render-${width}x${height}.html`);
  writeFileSync(file, html);
  try {
    await cdp.send("Page.navigate", { url: `file://${file}` });
    // Fonts first: a preview drawn in a fallback face would ship as the brand.
    for (let tries = 0; tries < 100; tries += 1) {
      const { result } = await cdp.send<{ result: { value: boolean } }>("Runtime.evaluate", {
        expression: "document.readyState === 'complete' && document.fonts.status === 'loaded'",
        returnByValue: true,
      });
      if (result.value) break;
      await sleep(100);
    }
    await sleep(200);
    const { data } = await cdp.send<{ data: string }>("Page.captureScreenshot", { format: "png" });
    return Buffer.from(data, "base64");
  } finally {
    rmSync(file, { force: true });
  }
}

/** An .ico holding PNG images, the form every browser since Vista reads. */
function icoFromPngs(pngs: { size: number; png: Buffer }[]): Buffer {
  const header = Buffer.alloc(6 + 16 * pngs.length);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(pngs.length, 4);
  let offset = header.length;
  pngs.forEach(({ size, png }, index) => {
    const entry = 6 + 16 * index;
    header.writeUInt8(size >= 256 ? 0 : size, entry);
    header.writeUInt8(size >= 256 ? 0 : size, entry + 1);
    header.writeUInt8(0, entry + 2);
    header.writeUInt8(0, entry + 3);
    header.writeUInt16LE(1, entry + 4);
    header.writeUInt16LE(32, entry + 6);
    header.writeUInt32LE(png.length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += png.length;
  });
  return Buffer.concat([header, ...pngs.map(({ png }) => png)]);
}

function toJpeg(png: Buffer, file: string): void {
  const source = `${file}.png`;
  writeFileSync(source, png);
  try {
    const run = spawnSync(
      "ffmpeg",
      ["-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-i", source, "-q:v", "3", file],
      { timeout: 30_000 },
    );
    if (run.status !== 0) throw new Error(`ffmpeg failed on ${file}: ${run.stderr}`);
  } finally {
    rmSync(source, { force: true });
  }
}

const iconsOnly = process.argv.includes("--icons");
const chrome = await launchChrome(["--disable-lcd-text", "--font-render-hinting=none"]);
try {
  const { cdp } = chrome;
  writeFileSync(join(PUBLIC, "favicon.svg"), LOGO_SVG);
  const icons = [];
  for (const size of [16, 32, 48])
    icons.push({ size, png: await render(cdp, iconHtml(size), size, size) });
  writeFileSync(join(PUBLIC, "favicon.ico"), icoFromPngs(icons));
  // iOS shows transparency as black and rounds the corners itself: a full, opaque square.
  writeFileSync(
    join(PUBLIC, "apple-touch-icon.png"),
    await render(cdp, iconHtml(180, markOnSquare(TOUCH_SCALE, ICON_BACKDROP)), 180, 180),
  );
  for (const size of PNG_SIZES) {
    writeFileSync(
      join(PUBLIC, "brand", `logo-${size}.png`),
      await render(cdp, iconHtml(size), size, size),
    );
  }
  const maskable = markOnSquare(MASKABLE_SCALE, ICON_BACKDROP);
  writeFileSync(join(PUBLIC, "brand", "logo-maskable.svg"), maskable);
  for (const size of [192, 512]) {
    writeFileSync(
      join(PUBLIC, "brand", `logo-maskable-${size}.png`),
      await render(cdp, iconHtml(size, maskable), size, size),
    );
  }
  writeFileSync(join(PUBLIC, "brand", "logo-mono.svg"), MONO_SVG);
  console.log("favicon.svg, favicon.ico, apple-touch-icon.png and brand/ icons written");
  if (!iconsOnly) {
    mkdirSync(join(PUBLIC, "og"), { recursive: true });
    for (const locale of TARGET_LOCALES) {
      const file = join(PUBLIC, "og", `${locale}.jpg`);
      toJpeg(await render(cdp, previewHtml(locale), 1200, 630), file);
      console.log(`og/${locale}.jpg  ${Math.round(readFileSync(file).length / 1024)} KB`);
    }
  }
} finally {
  await chrome.close();
}
