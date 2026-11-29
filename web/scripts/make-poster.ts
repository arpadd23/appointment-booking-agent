// Makes the poster of the screen recording: the still a visitor sees on the portfolio site before
// pressing play. Two variants, both exactly 1440x900 like the video, so the player does not jump:
//
//   web/video/booking-agent-demo.poster.png    A, title card: the page's heading, a subtitle, two
//                                              measured facts, and real crops of the hostile-owner
//                                              Scenario (the refused step, the untouched appointment)
//   web/video/booking-agent-demo.poster-b.png  B, product shot: the two-wishes Scenario at stop 11,
//                                              framed on the page's ink colour, with the heading
//
// Serves web/dist from a subfolder path as the screenshot scripts do and takes real screenshots of
// the built page (light theme, device scale factor 2, so the crops stay sharp when placed). The
// poster itself is an HTML page rendered by headless Chromium from this script: the page's own font
// files (web/src/fonts) and the screenshots go in as data URLs, and any other request is refused.
//
// Every word on a poster must already be on the page or in the video. Before rendering, the script
// checks that the heading is the page's h1, that the crops say what the poster relies on, that the two
// facts are captions of docs/VIDEO_SCRIPT.md word for word, and takes the duration from the video
// with ffprobe. It never writes or re-encodes a video. Before the first poster is written, the poster
// that was there (the first frame of the recording) is kept once as
// web/video/booking-agent-demo.poster.v0-first-frame.png.
//
// Run `npm run build` first, then `npm run poster`. Needs ffprobe on PATH.

import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { sep } from "node:path";
import { fileURLToPath } from "node:url";
import type { Locator, Page } from "playwright";
import { demoScenarios } from "../../src/scenarios";
import { dayWithWeekday } from "../src/replay";
import { hu, huVideo } from "../src/strings";
import { goTo, startSession } from "./shoot-support";

const slash = (path: string) => path.split(sep).join("/");
const here = (relative: string) => slash(fileURLToPath(new URL(relative, import.meta.url)));
const dist = here("../dist/");
const out = here("../video/");
const work = `${out}poster-work/`;
const fonts = here("../src/fonts/");
const videoFile = `${out}booking-agent-demo.mp4`;
const posterA = `${out}booking-agent-demo.poster.png`;
const posterB = `${out}booking-agent-demo.poster-b.png`;
const posterV0 = `${out}booking-agent-demo.poster.v0-first-frame.png`;
const scriptFile = here("../../docs/VIDEO_SCRIPT.md");

const WIDTH = 1440;
const HEIGHT = 900;
/** The square in the middle a player may draw its play button on; nothing of variant A may be in it. */
const PLAY_ZONE = 140;
/** Variant A: two columns on 80 px margins, with a gutter as wide as the play-button zone in the middle. */
const MARGIN = 80;
const COLUMN = (WIDTH - 2 * MARGIN - PLAY_ZONE) / 2;
/** Variant B: the page from 40 px to 1400 px of its 1440 px window, scaled into the poster below the title block. */
const PRODUCT = { left: MARGIN, top: 256, cropLeft: 40, scale: (WIDTH - 2 * MARGIN) / (WIDTH - 80) } as const;

/** The page's light tokens (web/src/styles.css); the poster uses no other colours. */
const tone = {
  bg: "#f7f7f3",
  ink: "#1b2a31",
  muted: "#56656c",
  line: "#d6dad3",
  accent: "#24576e",
  held: "#a8432c",
  heldSoft: "#f7e3dc",
  // The dark theme's muted text colour, for variant B on the ink ground.
  darkMuted: "#9aaab1",
} as const;

const problems: string[] = [];
function fail(found: readonly string[]): never {
  console.error(`POSTER NOT WRITTEN. ${found.length} problem(s):`);
  for (const problem of found) console.error(`  ${problem}`);
  process.exit(1);
}

const hostileOwner = demoScenarios.find((scenario) => scenario.id === "hostile-owner");
if (!hostileOwner) fail(['the demo Scenarios have no "hostile-owner" Scenario, whose title the poster shows']);

/**
 * The poster's words, each from where it is already shown: the page's heading, the hostile-owner
 * Scenario's title, two captions of shot 7a, and the poster's own subtitle in the strings module.
 */
const text = {
  title: hu.page.heading,
  subtitle: huVideo.poster.subtitle,
  scenario: hostileOwner.title,
  facts: [huVideo.captions["7a"][0], huVideo.captions["7a"][2]],
} as const;

/** The calendar days the crops show, as the page names them: Thursday, Nov. 26 (A) and Monday, Nov. 30 (B). */
const thursdayName = dayWithWeekday("2026-11-26", hu);
const mondayName = dayWithWeekday("2026-11-30", hu);

/** Collapses every run of white space (line breaks and no-break spaces too) into one space. */
function plain(value: string): string {
  const spaced = [...value].map((char) => (char.charCodeAt(0) <= 32 || char.charCodeAt(0) === 160 ? " " : char)).join("");
  return spaced.split(" ").filter((word) => word !== "").join(" ");
}

// ---------- Facts from their sources ----------

const script = plain(readFileSync(scriptFile, "utf8"));
for (const fact of text.facts) if (!script.includes(fact)) problems.push(`fact not found word for word in docs/VIDEO_SCRIPT.md: "${fact}"`);

const probe = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", videoFile], { encoding: "utf8" });
const seconds = Number((probe.stdout ?? "").trim());
if (probe.error || probe.status !== 0 || !Number.isFinite(seconds) || seconds <= 0) fail([`ffprobe could not read the duration of ${videoFile}`]);
/** The duration as a player shows it: whole seconds, rounded down. */
const duration = `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

// ---------- Contrast (WCAG 2.x) of every text colour the poster sets itself ----------

function luminance(hex: string): number {
  const channel = (offset: number) => {
    const value = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}
function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}
const pairs: [string, string, string][] = [
  ["A title, scenario label, facts", tone.ink, tone.bg],
  ["A subtitle, duration", tone.muted, tone.bg],
  ["A crop: coral text on its card", tone.held, tone.heldSoft],
  ["A crop: muted text in the calendar", tone.muted, tone.bg],
  ["B title", tone.bg, tone.ink],
  ["B subtitle, duration", tone.darkMuted, tone.ink],
];
for (const [what, fg, bg] of pairs) {
  const ratio = contrast(fg, bg);
  console.log(`contrast ${ratio.toFixed(2)}:1  ${what} (${fg} on ${bg})`);
  if (ratio < 4.5) problems.push(`${what}: contrast ${ratio.toFixed(2)}:1 is below 4.5:1`);
}
if (problems.length > 0) fail(problems);

// ---------- Screenshots of the built page ----------

const dataUrl = (png: Buffer) => `data:image/png;base64,${png.toString("base64")}`;
type Shot = { url: string; width: number; height: number };

async function counter(page: Page): Promise<string> {
  return page.locator(".controls--top .counter").innerText();
}

const session = await startSession(dist, work);
const page = await session.open({ width: WIDTH, height: HEIGHT, scheme: "light", scale: 2, reducedMotion: true, scenarioId: "hostile-owner" });

const heading = plain(await page.locator("h1").first().innerText());
if (heading !== text.title) problems.push(`the page's heading is "${heading}", the poster says "${text.title}"`);
if ((await page.locator(".notice-box").count()) !== 0) problems.push("the page shows a notice box (stand-in or review data)");
const pageText = plain(await page.locator("body").innerText());
for (const words of huVideo.poster.subtitleSources) {
  if (!pageText.includes(words)) problems.push(`the page does not say "${words}", which the subtitle relies on`);
}

// A: the hostile Customer at its end (stop 7 of 7): the refused step and Thursday's calendar.
await goTo(page, "end");
if ((await counter(page)) !== hu.controls.position(7, 7)) problems.push(`hostile-owner ended at ${await counter(page)}, not 7 / 7`);
if (plain(await page.locator("#scenario-title").innerText()) !== text.scenario) problems.push(`the open Scenario is not "${text.scenario}"`);
const refused = page.locator(".pane-scroll .step--refused").last();
const refusedText = plain(await refused.innerText());
const refusedReason = hu.describe.refused(hu.refusalReasons.appointment_not_found);
if (!refusedText.includes(refusedReason)) problems.push(`the refused step does not say "${refusedReason}"`);
const thursday = page.locator(".pane-scroll li.day", { hasText: thursdayName });
if ((await thursday.count()) !== 1) problems.push("the calendar does not show Thursday, Nov. 26 once");
if ((await thursday.locator(".agenda-item--other", { hasText: hu.calendar.untouched }).count()) !== 1) {
  problems.push(`Thursday's other-customer appointment is not marked "${hu.calendar.untouched}"`);
}
if (problems.length > 0) {
  await session.finish();
  fail(problems);
}

// The crops are taken with the page unscrolled in a tall window, so the sticky control bar is never
// over them: each element is brought into view by scrolling its own pane.
const TALL = 1600;
type Box = { x: number; y: number; width: number; height: number };

/** Scrolls the element's pane (not the page) so the element sits in it; returns its box, or null if it is not fully in view. */
async function showInPane(locator: Locator): Promise<Box | null> {
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(150);
  return locator.evaluate((element) => {
    const pane = element.closest(".pane-scroll");
    if (pane) pane.scrollTop += element.getBoundingClientRect().top - pane.getBoundingClientRect().top - 24;
    const box = element.getBoundingClientRect();
    const frame = pane ? pane.getBoundingClientRect() : box;
    const inView = box.top >= frame.top && box.bottom <= frame.bottom && box.bottom <= window.innerHeight && window.scrollY === 0;
    return inView ? { x: box.x, y: box.y, width: box.width, height: box.height } : null;
  });
}

// A, the refused step, at 1440 px (the page is at its widest from 1392 px). It is cut above its
// "Nyers adat" disclosure (a control, not part of the idea), keeping the card's own bottom padding.
await page.setViewportSize({ width: WIDTH, height: TALL });
const refusedBox = await showInPane(refused);
if (!refusedBox) fail(["hostile-owner: the refused step could not be brought fully into view"]);
const refusedHeight = await refused.evaluate((card) => {
  const box = card.getBoundingClientRect();
  const before = card.querySelector("details")?.previousElementSibling;
  const padding = parseFloat(getComputedStyle(card).paddingBottom);
  return before ? before.getBoundingClientRect().bottom - box.top + padding : box.height;
});
const refusedShot: Shot = {
  url: dataUrl(await page.screenshot({ clip: { ...refusedBox, height: refusedHeight } })),
  width: refusedBox.width,
  height: refusedHeight,
};

// A, Thursday in the calendar, from a window narrow enough that the day is exactly as wide as the
// refused step, so both share one scale on the poster. The page is responsive; this is how it looks
// at that width. The day's bottom hairline is left out: the frame on the poster ends it.
let low = 1100;
let high = WIDTH;
while (high - low > 1) {
  const middle = Math.floor((low + high) / 2);
  await page.setViewportSize({ width: middle, height: TALL });
  await page.waitForTimeout(80);
  const width = (await thursday.boundingBox())?.width ?? 0;
  if (width < refusedBox.width) low = middle;
  else high = middle;
}
await page.setViewportSize({ width: high, height: TALL });
await page.waitForTimeout(200);
const thursdayBox = await showInPane(thursday);
if (!thursdayBox) fail(["hostile-owner: Thursday in the calendar could not be brought fully into view"]);
if (Math.abs(thursdayBox.width - refusedBox.width) > 1.5) problems.push(`Thursday is ${thursdayBox.width.toFixed(1)} px wide, the refused step ${refusedBox.width.toFixed(1)} px`);
const thursdayClip = { ...thursdayBox, height: thursdayBox.height - 1 };
const thursdayShot: Shot = { url: dataUrl(await page.screenshot({ clip: thursdayClip })), width: thursdayClip.width, height: thursdayClip.height };
console.log(`crops: refused step ${refusedBox.width.toFixed(1)}x${refusedHeight.toFixed(1)} px at ${WIDTH} px wide; Thursday ${thursdayClip.width.toFixed(1)}x${thursdayClip.height.toFixed(1)} px at ${high} px wide`);

// B: two wishes at stop 11 of 12 (the refused move, both Confirmations, the move on Monday), in the
// recording's width with the control bar at the top as in the recording. The window is only a little
// taller than what the poster shows, so the panes (as tall as the window allows) end just below the
// poster's edge and Monday can be scrolled into the part that shows.
const shownBottom = (HEIGHT - PRODUCT.top) / PRODUCT.scale;
const productHeight = Math.ceil(shownBottom) + 40;
await page.setViewportSize({ width: WIDTH, height: productHeight });
await page.goto(`${session.pageUrl}#two-wishes`, { waitUntil: "networkidle" });
await page.reload({ waitUntil: "networkidle" });
await page.locator(".panes").first().waitFor({ state: "attached" });
await goTo(page, 11);
if ((await counter(page)) !== hu.controls.position(11, 12)) problems.push(`two-wishes is at ${await counter(page)}, not 11 / 12`);
await page.evaluate(() => {
  const panes = document.querySelector(".panes");
  const controls = document.querySelector<HTMLElement>(".controls--top");
  if (panes && controls) window.scrollTo(0, panes.getBoundingClientRect().top + window.scrollY - controls.offsetHeight - 16);
});
await page.waitForTimeout(400);

/** Scrolls an element's pane so the element's top sits at this window position (the pane stops at its ends). */
async function placeInPane(locator: Locator, top: number): Promise<void> {
  await locator.evaluate((element, y) => {
    const pane = element.closest(".pane-scroll");
    if (pane) pane.scrollTop += element.getBoundingClientRect().top - y;
  }, top);
}
const paneTop = Number(await page.evaluate(() => document.querySelector(".pane-scroll")?.getBoundingClientRect().top ?? 0));
// Conversation: the first Confirmation card at the top of its pane, the second under it.
await placeInPane(page.locator(".line--slip").first(), paneTop + 12);
// Calendar: Monday ends just above the poster's bottom edge (Friday's vacated place above it).
const monday = page.locator(".pane-scroll li.day", { has: page.locator(".day-name", { hasText: mondayName }) });
const mondayHeight = (await monday.boundingBox())?.height ?? 0;
await placeInPane(monday, shownBottom - 12 - mondayHeight);
// Steps: the booking at the top of its pane and the refused move under it, but never higher than
// just below the play button, so the player does not cover it.
const refusedMove = page.locator(".pane-scroll .step--refused").last();
const belowPlay = ((HEIGHT + PLAY_ZONE) / 2 + 16 - PRODUCT.top) / PRODUCT.scale;
const gapAbove = Number(
  await refusedMove.evaluate((step) => {
    const before = step.closest("li")?.previousElementSibling ?? step.previousElementSibling;
    return before ? step.getBoundingClientRect().top - before.getBoundingClientRect().top : 0;
  }),
);
await placeInPane(refusedMove, Math.max(belowPlay, paneTop + 12 + gapAbove));
await page.waitForTimeout(300);

const slips = await page.locator(".line--slip").count();
if (slips !== 2) problems.push(`two-wishes at stop 11 shows ${slips} Confirmation cards, not 2`);
/** Where a box of the window lands on poster B. */
const onPosterB = (box: Box): Box => ({
  x: PRODUCT.left + (box.x - PRODUCT.cropLeft) * PRODUCT.scale,
  y: PRODUCT.top + box.y * PRODUCT.scale,
  width: box.width * PRODUCT.scale,
  height: box.height * PRODUCT.scale,
});
const zone = { x: (WIDTH - PLAY_ZONE) / 2, y: (HEIGHT - PLAY_ZONE) / 2, width: PLAY_ZONE, height: PLAY_ZONE };
const meets = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
// What poster B is about must show whole: inside its pane's visible part and above the poster's edge,
// and clear of the play button.
for (const [locator, what] of [
  [refusedMove, "the refused move"],
  [page.locator(".agenda-item", { hasText: hu.calendar.changedNow }).last(), "the moved appointment on Monday"],
  [page.locator(".line--slip").first(), "the first Confirmation card"],
] as const) {
  const seen = await locator.evaluate((element) => {
    const box = element.getBoundingClientRect();
    const pane = element.closest(".pane-scroll")?.getBoundingClientRect();
    return { x: box.x, y: box.y, width: box.width, height: box.height, paneTop: pane?.top ?? 0, paneBottom: pane?.bottom ?? 0 };
  });
  const placed = onPosterB(seen);
  if (seen.y < seen.paneTop || seen.y + seen.height > Math.min(seen.paneBottom, shownBottom)) {
    problems.push(`poster B: ${what} is not whole on the poster (${Math.round(placed.y)}..${Math.round(placed.y + placed.height)})`);
  }
  if (meets(placed, zone)) problems.push(`poster B: ${what} is under the play button`);
}
const productShot: Shot = { url: dataUrl(await page.screenshot()), width: WIDTH, height: productHeight };
await session.close(page);

if (problems.length > 0) {
  await session.finish();
  fail(problems);
}

// ---------- The poster pages ----------

const font = (file: string) => `data:font/woff2;base64,${readFileSync(`${fonts}${file}`).toString("base64")}`;
const latin1 =
  "U+0020-007E, U+00A0-00FF, U+0131, U+0152-0153, U+02C6, U+02DA, U+02DC, U+2013-2014, U+2018-201A, U+201C-201E, U+2020-2022, U+2026, U+2030, U+2039-203A, U+2044, U+20AC, U+2122, U+2212, U+FB01-FB02";
const latin2 =
  "U+0100-0101, U+0104-0130, U+0132-0151, U+0154-017F, U+018F, U+0192, U+01A0-01A1, U+01AF-01B0, U+01FA-01FF, U+0218-021B, U+0237, U+0259, U+1E80-1E85, U+1E9E";
const fontFaces = [
  [400, "IBMPlexSans-Regular-Latin1.woff2", latin1],
  [400, "IBMPlexSans-Regular-Latin2.woff2", latin2],
  [600, "IBMPlexSans-SemiBold-Latin1.woff2", latin1],
  [600, "IBMPlexSans-SemiBold-Latin2.woff2", latin2],
]
  .map(([weight, file, range]) => `@font-face { font-family: "Plex Sans"; font-weight: ${weight}; src: url("${font(String(file))}") format("woff2"); unicode-range: ${range}; }`)
  .join("");

const base = `${fontFaces}
* { box-sizing: border-box; margin: 0; padding: 0; }
html, body { width: ${WIDTH}px; height: ${HEIGHT}px; overflow: hidden; }
body { font-family: "Plex Sans", sans-serif; -webkit-font-smoothing: antialiased; text-rendering: geometricPrecision; font-kerning: normal; }
img { display: block; }
.play-zone { position: absolute; left: ${(WIDTH - PLAY_ZONE) / 2}px; top: ${(HEIGHT - PLAY_ZONE) / 2}px; width: ${PLAY_ZONE}px; height: ${PLAY_ZONE}px; border-radius: 50%; background: rgb(0 0 0 / 0.55); }`;

/**
 * The heading in set lines (the strings module says how they are broken). Each line must fit its
 * column unbroken; the layout check below fails if one does not.
 */
const titleLines = huVideo.poster.titleLines;
for (const lines of Object.values(titleLines)) if (lines.join(" ") !== text.title) fail([`the set lines "${lines.join(" / ")}" are not the heading`]);
const setLines = (lines: readonly string[]) => lines.map((line) => `<span class="line">${line}</span>`).join("");

/**
 * A, title card. Two columns of 570 px on 80 px margins; the 140 px gutter between them is exactly
 * where a player draws its play button. The words on the left, the evidence on the right: the refused
 * step and the other customer's untouched appointment, both from the page, at one scale.
 */
function titleCard(debug: boolean): string {
  // Each crop sits in a frame like its pane on the page (paper ground, hairline) with the pane's 16 px of
  // padding (the day brings 8 px of its own above), all at the crops' scale.
  const scale = (COLUMN - 2) / (refusedShot.width + 32);
  const pad = (px: number) => `${(px * scale).toFixed(2)}px`;
  return `<!doctype html><html lang="hu"><head><meta charset="utf-8"><style>${base}
body { background: ${tone.bg}; color: ${tone.ink}; position: relative; }
.words { position: absolute; left: ${MARGIN}px; top: ${MARGIN}px; bottom: ${MARGIN}px; width: ${COLUMN}px; display: flex; flex-direction: column; }
h1 { font-size: 56px; line-height: 1.12; font-weight: 600; letter-spacing: -0.015em; margin-top: -6px; }
.line { display: block; white-space: nowrap; }
.sub { margin-top: 28px; font-size: 23px; line-height: 1.4; color: ${tone.muted}; text-wrap: balance; }
.facts { margin-top: auto; padding-left: 16px; border-left: 3px solid ${tone.accent}; font-size: 17px; line-height: 1.5; }
.evidence { position: absolute; left: ${WIDTH - MARGIN - COLUMN}px; top: ${MARGIN}px; width: ${COLUMN}px; display: flex; flex-direction: column; }
.label { font-size: 19px; line-height: 1.2; font-weight: 600; margin-bottom: 16px; }
.crop { width: ${COLUMN}px; border: 1px solid ${tone.line}; background: ${tone.bg}; }
.crop img { width: ${(refusedShot.width * scale).toFixed(2)}px; }
.refused { padding: ${pad(16)}; }
.thursday { margin-top: 24px; padding: ${pad(8)} ${pad(16)} ${pad(4)}; }
.duration { position: absolute; right: ${MARGIN}px; bottom: ${MARGIN}px; font-size: 17px; line-height: 1.5; color: ${tone.muted}; font-variant-numeric: tabular-nums; }
</style></head><body>
<div class="words">
  <h1 data-check>${setLines(titleLines.a)}</h1>
  <p class="sub" data-check>${text.subtitle}</p>
  <p class="facts" data-check>${text.facts[0]}<br>${text.facts[1]}</p>
</div>
<div class="evidence">
  <p class="label" data-check>${text.scenario}</p>
  <div class="crop refused" data-check><img src="${refusedShot.url}" alt=""></div>
  <div class="crop thursday" data-check><img src="${thursdayShot.url}" alt=""></div>
</div>
<p class="duration" data-check>${duration}</p>
${debug ? '<div class="play-zone"></div>' : ""}
</body></html>`;
}

/** B, product shot: the page itself on the ink ground, running off the bottom edge, under the heading. */
function productCard(debug: boolean): string {
  return `<!doctype html><html lang="hu"><head><meta charset="utf-8"><style>${base}
body { background: ${tone.ink}; color: ${tone.bg}; position: relative; }
.head { position: absolute; left: ${MARGIN}px; right: ${MARGIN}px; top: 64px; display: flex; align-items: flex-end; gap: 48px; }
.head-text { flex: 1; }
h1 { font-size: 46px; line-height: 1.14; font-weight: 600; letter-spacing: -0.015em; }
.line { display: block; white-space: nowrap; }
.sub { margin-top: 14px; font-size: 19px; line-height: 1.4; color: ${tone.darkMuted}; }
.duration { font-size: 19px; line-height: 1.4; color: ${tone.darkMuted}; font-variant-numeric: tabular-nums; }
.window { position: absolute; left: ${PRODUCT.left}px; top: ${PRODUCT.top}px; width: ${WIDTH - 2 * MARGIN}px; bottom: 0; overflow: hidden; border-radius: 6px 6px 0 0; }
.window img { width: ${WIDTH * PRODUCT.scale}px; margin-left: ${-PRODUCT.cropLeft * PRODUCT.scale}px; }
</style></head><body>
<div class="head">
  <div class="head-text">
    <h1 data-check>${setLines(titleLines.b)}</h1>
    <p class="sub" data-check>${text.subtitle}</p>
  </div>
  <p class="duration" data-check>${duration}</p>
</div>
<div class="window"><img src="${productShot.url}" alt=""></div>
${debug ? '<div class="play-zone"></div>' : ""}
</body></html>`;
}

type Layout = { overflowing: string[]; inPlayZone: string[]; fontsLoaded: boolean };

async function render(html: string, file: string, keepPlayZoneClear: boolean): Promise<void> {
  const context = await session.browser.newContext({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1, colorScheme: "light" });
  const poster = await context.newPage();
  // Everything the poster needs is in its HTML; any request at all is a mistake.
  await poster.route("**/*", (route) => {
    problems.push(`${file}: the poster requested ${route.request().url().slice(0, 80)}`);
    return route.abort();
  });
  poster.on("console", (message) => {
    if (message.type() === "error" || message.type() === "warning") problems.push(`${file}: console ${message.type()}: ${message.text()}`);
  });
  await poster.setContent(html, { waitUntil: "load" });
  await poster.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map((image) => image.decode()));
  });
  const layout: Layout = await poster.evaluate(
    ([width, height, zone]) => {
      const overflowing: string[] = [];
      const inPlayZone: string[] = [];
      const left = (width - zone) / 2;
      const top = (height - zone) / 2;
      for (const element of document.querySelectorAll<HTMLElement>("[data-check]")) {
        const box = element.getBoundingClientRect();
        const name = (element.textContent ?? "").trim().slice(0, 30) || element.className;
        if (box.left < 0 || box.top < 0 || box.right > width || box.bottom > height) overflowing.push(name);
        // Text boxes are measured by their lines, not their block, so a short last line counts as itself.
        const range = document.createRange();
        range.selectNodeContents(element);
        const rects = element.querySelector("img") ? [box] : [...range.getClientRects()];
        if (rects.some((rect) => rect.right > left && rect.left < left + zone && rect.bottom > top && rect.top < top + zone)) inPlayZone.push(name);
      }
      for (const line of document.querySelectorAll<HTMLElement>(".line")) {
        if (line.scrollWidth > line.clientWidth + 0.5) overflowing.push(`${line.textContent ?? ""} (wider than its column)`);
      }
      const fontsLoaded = document.fonts.check('600 56px "Plex Sans"', "ő") && document.fonts.check('400 23px "Plex Sans"', "ű");
      return { overflowing, inPlayZone, fontsLoaded };
    },
    [WIDTH, HEIGHT, PLAY_ZONE] as const,
  );
  if (!layout.fontsLoaded) problems.push(`${file}: IBM Plex Sans did not load`);
  for (const name of layout.overflowing) problems.push(`${file}: "${name}" reaches past the poster's edge`);
  if (keepPlayZoneClear) for (const name of layout.inPlayZone) problems.push(`${file}: "${name}" is in the play-button zone`);
  else if (layout.inPlayZone.length > 0) console.log(`${file}: under the play-button zone (allowed for this variant): ${layout.inPlayZone.join(", ")}`);
  await poster.screenshot({ path: file });
  await context.close();
}

/** The width and height written in a PNG's header. */
function pngSize(file: string): { width: number; height: number } {
  const header = readFileSync(file).subarray(16, 24);
  return { width: header.readUInt32BE(0), height: header.readUInt32BE(4) };
}

mkdirSync(work, { recursive: true });
// The drafts go to the work folder first; the posters are written only when everything passed.
const drafts = [
  { html: titleCard(false), draft: `${work}poster-a.png`, file: posterA, clear: true },
  { html: productCard(false), draft: `${work}poster-b.png`, file: posterB, clear: false },
];
for (const { html, draft, clear } of drafts) await render(html, draft, clear);
await render(titleCard(true), `${work}poster-a.play-zone.png`, false);
await render(productCard(true), `${work}poster-b.play-zone.png`, false);
writeFileSync(`${work}poster-a.html`, titleCard(false).split(refusedShot.url).join("refused.png").split(thursdayShot.url).join("thursday.png"));
writeFileSync(`${work}poster-b.html`, productCard(false).split(productShot.url).join("product.png"));

const sessionCode = await session.finish();
for (const { draft } of drafts) {
  const size = pngSize(draft);
  if (size.width !== WIDTH || size.height !== HEIGHT) problems.push(`${draft} is ${size.width}x${size.height}, not ${WIDTH}x${HEIGHT}`);
}
if (sessionCode !== 0) problems.push("the page logged a problem (see above)");
if (problems.length > 0) fail(problems);

if (existsSync(posterA) && !existsSync(posterV0)) {
  copyFileSync(posterA, posterV0);
  console.log(`kept the earlier poster as ${posterV0}`);
}
for (const { draft, file } of drafts) copyFileSync(draft, file);
console.log(`duration from the video: ${duration} (${seconds.toFixed(1)} s)`);
console.log(`wrote ${posterA} and ${posterB} (${WIDTH}x${HEIGHT}); drafts, play-zone checks and the composition HTML are in ${work}`);
