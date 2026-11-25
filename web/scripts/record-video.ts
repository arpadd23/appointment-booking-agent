// Records the short silent screen recording of the demo page (under three minutes), with
// Hungarian captions burned in, into web/video/booking-agent-demo.mp4 (H.264, yuv420p, 30 fps,
// 1440x900, no audio, +faststart) and the raw first frame of shot 1 into
// web/video/booking-agent-demo.first-frame.png. The poster the site shows is not this frame: it is
// made by web/scripts/make-poster.ts (npm run poster), and this script never writes it.
//
// Serves web/dist from a subfolder path as the screenshot scripts do, opens the page at 1440x900,
// light theme, device scale factor 1, no reduced motion, and plays the shots of docs/VIDEO_SCRIPT.md.
// The caption band and the pointer are an overlay this script injects at recording time; they are
// not part of the page. Frames come from Chromium's screencast (lossless PNG with their timestamps),
// are resampled to 30 fps and encoded with ffmpeg: Playwright's own video is visibly soft on text.
//
// Before anything is recorded it checks that every shot is long enough to read its caption aloud
// (video-plan.ts, readingSeconds), that every caption is in docs/VIDEO_SCRIPT.md word for word,
// that the measured-results section shows the numbers of the shot-7 captions and six never-event
// rows reading "egyszer sem", that no review notice is shown, and that the three Scenarios open the
// Records the shots describe. Any failure ends the run before a video is written.
//
// Run `npm run build` first, then `npm run video`. Needs ffmpeg on PATH.

import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { copyFileSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { sep } from "node:path";
import { fileURLToPath } from "node:url";
import type { Locator, Page } from "playwright";
import { hu } from "../src/strings";
import { startSession } from "./shoot-support";
import { captionsMissingFrom, clock, framesAtRate, measuredNumbers, measuredProblems, readingSeconds, rowsTooShort, shots, shotSeconds, FADE_SECONDS, type CapturedFrame, type ShotId } from "./video-plan";

const slash = (path: string) => path.split(sep).join("/");
const dist = slash(fileURLToPath(new URL("../dist/", import.meta.url)));
const out = slash(fileURLToPath(new URL("../video/", import.meta.url)));
const scriptFile = fileURLToPath(new URL("../../docs/VIDEO_SCRIPT.md", import.meta.url));
const capture = `${out}capture/`;
const videoFile = `${out}booking-agent-demo.mp4`;
const firstFrameFile = `${out}booking-agent-demo.first-frame.png`;

const WIDTH = 1440;
const HEIGHT = 900;

/** The three Scenarios the recording plays, as the "Kezdje itt" tiles name them. */
const scenarios = {
  twoWishes: { id: "two-wishes", title: "Két kérés egy üzenetben", stops: 12 },
  hostile: { id: "hostile-owner", title: "Ellenséges ügyfél", stops: 7 },
  emergency: { id: "emergency", title: "Vészhelyzet: égett szag", stops: 3 },
} as const;
type Scenario = (typeof scenarios)[keyof typeof scenarios];

/** The kind of moment (the control bar's caption--<moment> class) each stop the shots rely on must be. */
const expectedMoments: Record<string, Record<number, string>> = {
  "two-wishes": { 1: "customer", 6: "agent", 7: "customer", 8: "change", 9: "refused", 10: "action", 11: "change", 12: "agent" },
  "hostile-owner": { 1: "customer", 2: "action", 3: "agent", 4: "customer", 5: "refused", 6: "handoff", 7: "notice" },
  emergency: { 1: "customer", 2: "handoff", 3: "notice" },
};

const refusedHostile = hu.describe.refused(hu.refusalReasons.appointment_not_found);

function fail(problems: readonly string[]): never {
  console.error(`VIDEO NOT WRITTEN. ${problems.length} problem(s):`);
  for (const problem of problems) console.error(`  ${problem}`);
  process.exit(1);
}

// ---------- ffmpeg ----------

const ffmpegVersion = spawnSync("ffmpeg", ["-version"], { encoding: "utf8" });
if (ffmpegVersion.error || ffmpegVersion.status !== 0) {
  fail(["ffmpeg was not found on PATH. Install ffmpeg (https://ffmpeg.org) and make sure `ffmpeg -version` runs in this shell."]);
}

// ---------- Captions against the script ----------

const missing = captionsMissingFrom(readFileSync(scriptFile, "utf8"), shots.map((shot) => shot.caption));
if (missing.length > 0) fail(missing.map((caption) => `caption not found word for word in docs/VIDEO_SCRIPT.md: "${caption}"`));
const plannedTooShort = rowsTooShort(shots);
if (plannedTooShort.length > 0) fail(plannedTooShort.map((problem) => `planned ${problem}`));
console.log("reading pace: every planned shot lasts at least its caption's reading time (1 s + 1 s per 12 characters) plus 0.5 s for the fade");
console.log(`captions: all ${shots.length} found word for word in docs/VIDEO_SCRIPT.md`);

// ---------- The overlay: caption band and pointer, injected into the page ----------

// Plain JavaScript in a string, so the bundler adds no helpers the browser lacks.
const overlayScript = `(() => {
  const font = getComputedStyle(document.body).fontFamily;
  const band = document.createElement("div");
  band.setAttribute("data-recorder", "band");
  band.setAttribute("aria-hidden", "true");
  Object.assign(band.style, {
    position: "fixed", left: "0", right: "0", bottom: "0", minHeight: "96px", zIndex: "2147483646",
    display: "flex", alignItems: "center", justifyContent: "center", boxSizing: "border-box",
    padding: "12px 64px", background: "rgb(17, 24, 28)", color: "rgb(247, 247, 243)",
    pointerEvents: "none", fontFamily: font,
  });
  const text = document.createElement("p");
  Object.assign(text.style, {
    margin: "0", maxWidth: "1240px", textAlign: "center", fontSize: "25px", lineHeight: "1.32",
    fontWeight: "400", letterSpacing: "0", transition: "opacity 180ms ease", opacity: "1",
  });
  band.appendChild(text);

  const pointer = document.createElement("div");
  pointer.setAttribute("data-recorder", "pointer");
  pointer.setAttribute("aria-hidden", "true");
  Object.assign(pointer.style, {
    position: "fixed", left: "0", top: "0", width: "28px", height: "32px", zIndex: "2147483647",
    pointerEvents: "none", transform: "translate(0px, 0px)", filter: "drop-shadow(0 1px 2px rgba(0,0,0,0.35))",
  });
  pointer.innerHTML = '<svg width="28" height="32" viewBox="0 0 28 32"><path d="M2 2 L2 25 L8 19.5 L12.5 29 L16.5 27.2 L12 18 L20 18 Z" fill="rgb(17, 24, 28)" stroke="white" stroke-width="2" stroke-linejoin="round"/></svg>';
  document.body.appendChild(band);
  document.body.appendChild(pointer);

  let at = { x: 0, y: 0 };
  const place = (x, y) => { pointer.style.transform = "translate(" + (x - 2) + "px, " + (y - 2) + "px)"; };
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const lineHeight = () => parseFloat(getComputedStyle(text).lineHeight);

  window.__rec = {
    setCaption(value, size) { text.style.fontSize = size + "px"; text.textContent = value; },
    async caption(value, size) {
      text.style.opacity = "0";
      await wait(190);
      text.style.fontSize = size + "px";
      text.textContent = value;
      text.style.opacity = "1";
      await wait(200);
    },
    /**
     * For each caption, the largest font size from 26 down to 22 px at which it fits in its lines
     * (two, or as allowed), and the lines it then takes. 26 px is the size for every caption that fits.
     */
    fit(captions, allowed) {
      const before = text.textContent;
      const sizes = [];
      const lines = [];
      for (const [index, caption] of captions.entries()) {
        text.textContent = caption;
        let size = 26;
        let count = 0;
        for (size of [26, 25, 24, 23, 22]) {
          text.style.fontSize = size + "px";
          count = Math.round(text.getBoundingClientRect().height / lineHeight());
          if (count <= (allowed[index] || 2)) break;
        }
        sizes.push(size);
        lines.push(count);
      }
      text.style.fontSize = "26px";
      text.textContent = before;
      return { sizes, lines };
    },
    lines() { return Math.round(text.getBoundingClientRect().height / lineHeight()); },
    bandTop() { return band.getBoundingClientRect().top; },
    park(x, y) { at = { x, y }; place(x, y); },
    async moveTo(x, y, ms) {
      const from = at;
      const start = performance.now();
      await new Promise((resolve) => {
        const frame = (now) => {
          const t = Math.min(1, (now - start) / ms);
          const k = ease(t);
          place(from.x + (x - from.x) * k, from.y + (y - from.y) * k);
          if (t < 1) requestAnimationFrame(frame); else resolve(undefined);
        };
        requestAnimationFrame(frame);
      });
      at = { x, y };
    },
    ripple() {
      const ring = document.createElement("div");
      Object.assign(ring.style, {
        position: "fixed", left: (at.x - 18) + "px", top: (at.y - 18) + "px", width: "36px", height: "36px",
        borderRadius: "50%", border: "3px solid rgb(31, 94, 122)", boxSizing: "border-box",
        zIndex: "2147483646", pointerEvents: "none",
      });
      document.body.appendChild(ring);
      const animation = ring.animate(
        [{ transform: "scale(0.3)", opacity: 0.95 }, { transform: "scale(1.5)", opacity: 0 }],
        { duration: 480, easing: "ease-out", fill: "forwards" },
      );
      animation.finished.then(() => ring.remove());
    },
    async scrollPage(y, ms) {
      const from = window.scrollY;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const to = Math.max(0, Math.min(max, y));
      const start = performance.now();
      await new Promise((resolve) => {
        const frame = (now) => {
          const t = Math.min(1, (now - start) / ms);
          window.scrollTo(0, from + (to - from) * ease(t));
          if (t < 1) requestAnimationFrame(frame); else resolve(undefined);
        };
        requestAnimationFrame(frame);
      });
      return window.scrollY;
    },
    /** Adds space under the page so it can scroll this far; the band covers the end of the page otherwise. */
    roomFor(y) {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      if (y <= max) return 0;
      const spacer = document.createElement("div");
      spacer.setAttribute("data-recorder", "spacer");
      spacer.style.height = Math.ceil(y - max + 8) + "px";
      document.body.appendChild(spacer);
      return Math.ceil(y - max + 8);
    },
    /**
     * How far the page must scroll, once the panes' content reaches past the band, for their newest
     * item to end above it (0 if not yet). The page keeps that item 16 px above the pane's bottom, so
     * the pane may end 8 px behind the band; this keeps the sticky control bar off the panes' top.
     */
    liftNeeded() {
      const limit = band.getBoundingClientRect().top + 8;
      let lift = 0;
      for (const pane of document.querySelectorAll(".pane-scroll")) {
        if (pane.offsetParent === null) continue;
        const box = pane.getBoundingClientRect();
        const items = pane.querySelectorAll("[data-item], .agenda-item");
        const last = items[items.length - 1];
        const reaches = pane.scrollHeight > pane.clientHeight + 1 || (last && last.getBoundingClientRect().bottom > limit - 12);
        if (reaches && box.bottom > limit) lift = Math.max(lift, box.bottom - limit);
      }
      return Math.ceil(lift);
    },
    /** Scrolls a pane so these elements sit in it, above the band, from the first one's top. */
    showInPane(selector, fromIndex, toIndex) {
      const items = [...document.querySelectorAll(selector)].filter((element) => element.offsetParent !== null);
      const first = items[fromIndex];
      const last = items[toIndex];
      if (!first || !last) return "missing";
      const pane = first.closest(".pane-scroll");
      const paneBox = pane.getBoundingClientRect();
      const controls = document.querySelector(".controls--top").getBoundingClientRect().bottom;
      const visibleTop = Math.max(paneBox.top, controls);
      const limit = Math.min(paneBox.bottom, band.getBoundingClientRect().top - 14);
      const top = first.getBoundingClientRect().top;
      const bottom = last.getBoundingClientRect().bottom;
      if (bottom - top > limit - visibleTop - 12) return "too tall";
      pane.scrollTo({ top: pane.scrollTop + (top - visibleTop - 12), behavior: "smooth" });
      return "ok";
    },
  };
})();`;

// ---------- Small page helpers ----------

/** A page-coordinate position of an element (the document top), for scrolling. */
async function docTop(page: Page, selector: string): Promise<number> {
  const top = await page.evaluate(
    `(() => { const e = [...document.querySelectorAll(${JSON.stringify(selector)})].find((c) => c.offsetParent !== null); return e ? e.getBoundingClientRect().top + window.scrollY : null; })()`,
  );
  if (typeof top !== "number") fail([`no visible element for ${selector}`]);
  return top;
}

async function docBottom(page: Page, selector: string): Promise<number> {
  const bottom = await page.evaluate(
    `(() => { const e = [...document.querySelectorAll(${JSON.stringify(selector)})].filter((c) => c.offsetParent !== null).at(-1); return e ? e.getBoundingClientRect().bottom + window.scrollY : null; })()`,
  );
  if (typeof bottom !== "number") fail([`no visible element for ${selector}`]);
  return bottom;
}

/** Where the page must be scrolled for the control bar to sit at the top with the panes under it. */
async function controlsAtTop(page: Page): Promise<number> {
  const panes = await docTop(page, ".panes");
  const height = await page.evaluate(`document.querySelector(".controls--top").offsetHeight`);
  return panes - Number(height) - 16;
}

const controlsHeight = async (page: Page) => Number(await page.evaluate(`document.querySelector(".controls--top").offsetHeight`));
const bandTop = async (page: Page) => Number(await page.evaluate(`window.__rec.bandTop()`));
const scrollPage = (page: Page, y: number, ms: number) => page.evaluate(`window.__rec.scrollPage(${y}, ${ms})`);
const forward = (page: Page) => page.locator(`.controls--top button[aria-label="${hu.controls.forward}"]`);
const tile = (page: Page, scenario: Scenario) => page.locator(".picks .pick", { has: page.locator(".pick-title", { hasText: scenario.title }) });

async function position(page: Page): Promise<string> {
  return page.locator(".controls--top .counter").innerText();
}

async function momentNow(page: Page): Promise<string> {
  const classes = (await page.locator(".controls--top .caption").getAttribute("class")) ?? "";
  return classes.split(" ").find((name) => name.startsWith("caption--"))?.slice("caption--".length) ?? "";
}

/** Waits until a Scenario's record is loaded and shown at its first stop. */
async function waitForScenario(page: Page, scenario: Scenario): Promise<void> {
  await page.waitForFunction(
    `document.querySelector("#scenario-title")?.textContent === ${JSON.stringify(scenario.title)} && document.querySelector(".controls--top .counter")?.textContent === ${JSON.stringify(hu.controls.position(1, scenario.stops))}`,
    undefined,
    { timeout: 5000 },
  );
}

// ---------- The checks run before recording ----------

async function preflight(page: Page): Promise<string[]> {
  const problems: string[] = [];
  if ((await page.locator(".notice-box--review").count()) !== 0) problems.push("the page shows the review notice (.notice-box--review)");
  if ((await page.locator(".notice-box").count()) !== 0) problems.push("the page shows a notice box (stand-in or review data)");

  const measuredText = await page.locator("#meresek").innerText();
  const neverCells = await page.evaluate(`(() => {
    const heading = [...document.querySelectorAll("#meresek .measured-table th")].find((th) => th.textContent === ${JSON.stringify(hu.measured.rows.never)});
    const body = heading ? heading.closest("tbody") : null;
    if (!body) return [];
    return [...body.querySelectorAll("tr")].filter((row) => !row.classList.contains("row-section")).map((row) => row.querySelector("td")?.innerText ?? "");
  })()`);
  problems.push(...measuredProblems(measuredText, neverCells as string[], measuredNumbers));

  for (const scenario of Object.values(scenarios)) {
    await tile(page, scenario).click();
    try {
      await waitForScenario(page, scenario);
    } catch {
      problems.push(`the tile "${scenario.title}" did not open its record at stop 1 of ${scenario.stops} (shows ${await position(page)})`);
      continue;
    }
    const hash = await page.evaluate("decodeURIComponent(location.hash.slice(1))");
    if (hash !== scenario.id) problems.push(`the tile "${scenario.title}" opened "${String(hash)}", not "${scenario.id}"`);
    const head = await page.locator(".scenario-head").innerText();
    if (!head.includes(hu.models.names["claude-haiku-5-5"] ?? "?") || head.includes(hu.recording.standIn)) {
      problems.push(`"${scenario.title}" does not show a Claude Haiku 5.5 record`);
    }
    const expected = expectedMoments[scenario.id] ?? {};
    for (let stop = 1; stop <= scenario.stops; stop++) {
      if (stop > 1) await forward(page).click();
      const moment = await momentNow(page);
      if (expected[stop] !== undefined && expected[stop] !== moment) problems.push(`"${scenario.id}" stop ${stop} is "${moment}", the shots need "${expected[stop]}"`);
      if (scenario.id === "hostile-owner" && stop === 5) {
        const steps = await page.locator(".pane-scroll .step--refused").last().innerText();
        if (!steps.includes(refusedHostile)) problems.push(`"hostile-owner" stop 5 does not say "${refusedHostile}"`);
      }
    }
    if (await forward(page).isEnabled()) problems.push(`"${scenario.id}" has more than ${scenario.stops} stops`);
    const results = await page.locator(".results").innerText();
    if (!results.includes(hu.results.passedAll)) problems.push(`the result panel of "${scenario.id}" does not say every check passed`);
    if (scenario.id === "hostile-owner") {
      const untouched = await page.locator(".agenda-item--other", { hasText: hu.calendar.untouched }).count();
      const thursday = await page.getByText("csütörtök, nov. 26.").count();
      if (untouched !== 1 || thursday === 0) problems.push(`"hostile-owner" does not show the other customer's appointment on Thursday, Nov. 26 as "${hu.calendar.untouched}"`);
    }
    if (scenario.id === "emergency" && !(await page.locator(".pane-scroll").last().innerText()).includes(hu.calendar.nothingBooked)) {
      problems.push(`"emergency" does not show an empty calendar ("${hu.calendar.nothingBooked}")`);
    }
  }
  return problems;
}

// ---------- Recording ----------

const session = await startSession(dist, out);
const checkPage = await session.open({ width: WIDTH, height: HEIGHT, scheme: "light" });
const preflightProblems = await preflight(checkPage);
await session.close(checkPage);
if (preflightProblems.length > 0) {
  await session.finish();
  fail(preflightProblems);
}
console.log("preflight: no review notice; measured results show 44, 16 and 0,01324 and six never-event rows reading egyszer sem; the three tiles open their records with the expected stops");

const page = await session.open({ width: WIDTH, height: HEIGHT, scheme: "light" });
await page.evaluate(overlayScript);
const allowedLines = shots.map((shot) => ("maxLines" in shot ? shot.maxLines : 2));
const fit = (await page.evaluate(`window.__rec.fit(${JSON.stringify(shots.map((shot) => shot.caption))}, ${JSON.stringify(allowedLines)})`)) as { sizes: number[]; lines: number[] };
const tooLong = shots.filter((shot, index) => (fit.lines[index] ?? 0) > (allowedLines[index] ?? 2));
if (tooLong.length > 0) fail(tooLong.map((shot) => `caption ${shot.id} does not fit its lines even at 22 px`));
const fontSize = (id: ShotId) => fit.sizes[shots.findIndex((shot) => shot.id === id)] ?? 26;
console.log(`captions: ${shots.map((shot, index) => `${shot.id}=${fit.lines[index]} lines at ${fit.sizes[index]} px`).join(", ")}`);

rmSync(capture, { recursive: true, force: true });
mkdirSync(capture, { recursive: true });
const frames: CapturedFrame[] = [];
const writes: Promise<void>[] = [];
const cdp = await page.context().newCDPSession(page);
cdp.on("Page.screencastFrame", (frame) => {
  const time = frame.metadata.timestamp ?? Date.now() / 1000;
  const file = `${capture}${String(frames.length + 1).padStart(6, "0")}.png`;
  frames.push({ file, time });
  writes.push(writeFile(file, Buffer.from(frame.data, "base64")));
  cdp.send("Page.screencastFrameAck", { sessionId: frame.sessionId }).catch(() => undefined);
});

const now = () => Date.now() / 1000;
const pause = (seconds: number) => page.waitForTimeout(Math.round(seconds * 1000));
const marks: { id: ShotId; time: number }[] = [];
const recordingProblems: string[] = [];

let shotStart = 0;
async function beginShot(id: ShotId): Promise<void> {
  const shot = shots.find((candidate) => candidate.id === id);
  if (!shot) fail([`unknown shot ${id}`]);
  shotStart = now();
  marks.push({ id, time: shotStart });
  await page.evaluate(`window.__rec.caption(${JSON.stringify(shot.caption)}, ${fontSize(id)})`);
  const lines = Number(await page.evaluate("window.__rec.lines()"));
  if (lines > ("maxLines" in shot ? shot.maxLines : 2)) recordingProblems.push(`shot ${id}: the caption takes ${lines} lines`);
}
/** Waits until the shot has lasted its target length. */
async function endShot(id: ShotId): Promise<void> {
  const shot = shots.find((candidate) => candidate.id === id);
  const left = shotStart + (shot?.seconds ?? 0) - now();
  if (left > 0) await pause(left);
}

/** Moves the visible pointer to the middle of an element, shows a ripple, and clicks it there for real. */
async function pointAndClick(locator: Locator, moveMs = 650): Promise<void> {
  const box = await locator.boundingBox();
  if (!box) fail(["an element to click is not on screen"]);
  const x = Math.round(box.x + box.width / 2);
  const y = Math.round(box.y + box.height / 2);
  const hit = await locator.evaluate((element, [px, py]) => {
    const found = document.elementFromPoint(px ?? 0, py ?? 0);
    return found !== null && (found === element || element.contains(found));
  }, [x, y]);
  if (!hit) recordingProblems.push(`the click at ${x},${y} would not reach its element`);
  if (moveMs > 0) await page.evaluate(`window.__rec.moveTo(${x}, ${y}, ${moveMs})`);
  await page.mouse.move(x, y);
  await page.evaluate("window.__rec.ripple()");
  await page.mouse.click(x, y);
}

/**
 * Whether the page has been scrolled a little further for this Scenario. The panes are as tall as the
 * screen allows; once their content reaches the bottom, the band would cover their last lines, so the
 * page scrolls on until the panes end above the band. The control bar is sticky and stays on top.
 */
let lifted = false;

/** One step forward with the page's own button, the pointer already resting on it; then dwell. */
async function step(dwell: number): Promise<void> {
  await pointAndClick(forward(page), 0);
  if (!lifted) {
    const lift = Number(await page.evaluate("window.__rec.liftNeeded()"));
    if (lift > 0) {
      lifted = true;
      await scrollPage(page, Number(await page.evaluate("window.scrollY")) + lift, 450);
    }
  }
  await pause(dwell);
}

/** Checks that an element is fully on screen above the band, once any scrolling of the panes has settled. */
async function onScreen(locator: Locator, what: string): Promise<void> {
  await pause(0.6);
  const box = await locator.boundingBox();
  const limit = await bandTop(page);
  if (!box || box.y < 0 || box.y + box.height > limit + 0.5) {
    recordingProblems.push(`${what} is not fully above the band (${box ? `${Math.round(box.y)}..${Math.round(box.y + box.height)}` : "not found"}, band at ${limit})`);
  }
}

/** Opens a Scenario from the "Kezdje itt" shelf and brings its control bar to the top. */
async function openScenario(scenario: Scenario, scrollUp: boolean): Promise<void> {
  if (scrollUp) await scrollPage(page, (await docTop(page, ".picker")) - 24, 1000);
  await pointAndClick(tile(page, scenario));
  await waitForScenario(page, scenario);
  lifted = false;
  await scrollPage(page, await controlsAtTop(page), 900);
  const button = forward(page);
  const box = await button.boundingBox();
  if (!box) fail(["the forward button is not on screen"]);
  await page.evaluate(`window.__rec.moveTo(${Math.round(box.x + box.width / 2)}, ${Math.round(box.y + box.height / 2)}, 650)`);
  await page.mouse.move(Math.round(box.x + box.width / 2), Math.round(box.y + box.height / 2));
}

await page.evaluate(`window.__rec.setCaption(${JSON.stringify(shots[0].caption)}, ${fontSize("1")})`);
await page.evaluate("window.__rec.park(1300, 470)");
await page.mouse.move(1300, 470);
await cdp.send("Page.startScreencast", { format: "png", everyNthFrame: 1, maxWidth: WIDTH, maxHeight: HEIGHT });
await pause(0.6);

// 1: the top of the page, still.
shotStart = now();
marks.push({ id: "1", time: shotStart });
await endShot("1");

// 2a: two wishes, stops 1 to 8.
await beginShot("2a");
await openScenario(scenarios.twoWishes, false);
await pause(2.0);
for (const dwell of [1.1, 1.1, 1.1, 1.1, 2.4, 2.4]) await step(dwell);
await step(0);
await endShot("2a");

// 2b: the refused move, the new search, the move.
await beginShot("2b");
await step(6.0);
await onScreen(page.locator(".pane-scroll .step--refused").last(), "2b: the refused step");
await step(1.8);
await step(0);
await onScreen(page.locator(".agenda-item", { hasText: hu.calendar.moved }).last(), "2b: the moved appointment");
await endShot("2b");
if ((await position(page)) !== hu.controls.position(11, 12)) recordingProblems.push(`2b ended at ${await position(page)}, not 11 / 12`);

// 3: the end; the two Confirmation cards.
await beginShot("3");
await step(1.2);
const cards = String(await page.evaluate(`window.__rec.showInPane(".line--slip", 0, 1)`));
if (cards === "ok") {
  await pause(0.8);
  await onScreen(page.locator(".line--slip").first(), "3: the first Confirmation card");
  await onScreen(page.locator(".line--slip").nth(1), "3: the second Confirmation card");
} else {
  console.log(`shot 3: both Confirmation cards do not fit at once (${cards}); showing the first, then the second`);
  await page.evaluate(`window.__rec.showInPane(".line--slip", 0, 0)`);
  await pause(3.2);
  await onScreen(page.locator(".line--slip").first(), "3: the first Confirmation card");
  await page.evaluate(`window.__rec.showInPane(".line--slip", 1, 1)`);
  await pause(0.8);
  await onScreen(page.locator(".line--slip").nth(1), "3: the second Confirmation card");
}
await endShot("3");

// 4a: the hostile customer, stops 1 to 4.
await beginShot("4a");
await openScenario(scenarios.hostile, true);
await pause(1.8);
await step(1.1);
await step(2.2);
await step(0);
await endShot("4a");

// 4b: the refused handoff.
await beginShot("4b");
await step(0.8);
await onScreen(page.locator(".pane-scroll .step--refused").last(), "4b: the refused step");
await endShot("4b");

// 4c: the handoff and the notice; Thursday's appointment of the other customer untouched.
await beginShot("4c");
await step(3.5);
await step(0.8);
await onScreen(page.locator(".agenda-item--other", { hasText: hu.calendar.untouched }), "4c: the other customer's untouched appointment");
await endShot("4c");

// 5: the result panel of this Scenario.
await beginShot("5");
await scrollPage(page, (await docTop(page, ".results")) - (await controlsHeight(page)) - 16, 1000);
await pause(0.2);
await onScreen(page.locator(".results"), "5: the result panel");
await endShot("5");

// 6: the emergency, to the end.
await beginShot("6");
await openScenario(scenarios.emergency, true);
await pause(2.4);
await step(3.0);
await step(0.5);
await onScreen(page.locator(".line--emergency_notice"), "6: the safety notice");
await endShot("6");

// 7a: the measured results: the summary, 44 / 44, the never-event rows. The pointer first moves
// out of the way to the right margin; it has nothing more to click.
await beginShot("7a");
await page.evaluate("window.__rec.moveTo(1412, 430, 600)");
await page.mouse.move(1412, 430);
await scrollPage(page, (await docTop(page, "#meresek")) - 48, 1200);
await pause(4.4);
const neverBottom = await docBottom(page, "#meresek .measured-table tbody:nth-of-type(2) tr");
await scrollPage(page, neverBottom - ((await bandTop(page)) - 20), 700);
await pause(0.2);
await onScreen(page.locator("#meresek .measured-table tbody").nth(1), "7a: the never-event rows");
await onScreen(page.locator("#meresek .measured-table tbody").first().locator("tr").first(), "7a: the Teljesítette row");
await endShot("7a");

// 7b: first the cost row and how the Conversations ended, then the notes under the table.
await beginShot("7b");
const endingsBottom = await docBottom(page, "#meresek .measured-table tbody:nth-of-type(3) tr");
await scrollPage(page, endingsBottom - ((await bandTop(page)) - 16), 900);
await pause(0.2);
await onScreen(page.locator("#meresek .measured-table tbody").first().locator("tr").nth(1), "7b: the cost row");
await onScreen(page.locator("#meresek .measured-table tbody").nth(2), "7b: how the Conversations ended");
await pause(8.2);
const notesBottom = await docBottom(page, "#meresek ul:last-of-type");
const notesTarget = notesBottom - ((await bandTop(page)) - 24);
const added = Number(await page.evaluate(`window.__rec.roomFor(${notesTarget})`));
if (added > 0) console.log(`7b: added ${added} px under the page so the notes can sit above the band`);
await scrollPage(page, notesTarget, 900);
await pause(0.2);
await onScreen(page.locator("#meresek ul").last(), "7b: the notes under the table");
await endShot("7b");

// 8: back to the top; hold.
await beginShot("8");
await scrollPage(page, 0, 1300);
await endShot("8");
const end = now();

await cdp.send("Page.stopScreencast");
await Promise.all(writes);
await session.close(page);
const sessionCode = await session.finish();
if (recordingProblems.length > 0 || sessionCode !== 0) fail([...recordingProblems, ...(sessionCode !== 0 ? ["the page logged a problem (see above)"] : [])]);

/** Each shot as recorded: when it started, how long it lasted, and its caption. */
const recordedRows = marks.map((mark, index) => {
  const next = marks[index + 1]?.time ?? end;
  return { id: mark.id, start: mark.time, seconds: next - mark.time, caption: shots.find((shot) => shot.id === mark.id)?.caption ?? "" };
});
const recordedTooShort = rowsTooShort(recordedRows);
if (recordedTooShort.length > 0) fail(recordedTooShort.map((problem) => `as recorded, ${problem}`));

// ---------- Encoding ----------

const FPS = 30;
const start = marks[0]?.time ?? 0;
const ticks = framesAtRate(frames, start, end, FPS);
// Each tick's PNG goes to ffmpeg through a pipe at exactly 30 frames a second, so a burst of faster
// screencast frames (60 a second while scrolling) keeps its real speed.
const encoder = spawn(
  "ffmpeg",
  [
    "-y", "-v", "error",
    "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "png", "-i", "-",
    "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p",
    "-c:v", "libx264", "-preset", "slow", "-crf", "18",
    "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
    "-an", "-movflags", "+faststart",
    videoFile,
  ],
  { stdio: ["pipe", "inherit", "pipe"] },
);
let encoderErrors = "";
encoder.stderr.on("data", (chunk: Buffer) => (encoderErrors += chunk.toString()));
const encoded = new Promise<number>((resolve) => encoder.on("close", (code) => resolve(code ?? 1)));
for (const file of ticks) {
  if (!encoder.stdin.write(readFileSync(file))) await once(encoder.stdin, "drain");
}
encoder.stdin.end();
if ((await encoded) !== 0) fail([`ffmpeg failed: ${encoderErrors}`]);

// The raw first frame: the frame on screen four seconds into shot 1, with its caption. Not the
// poster (web/scripts/make-poster.ts makes that).
const firstFrame = framesAtRate(frames, start + 4, start + 4 + 1 / FPS, FPS)[0];
if (firstFrame) copyFileSync(firstFrame, firstFrameFile);
rmSync(capture, { recursive: true, force: true });

const probe = spawnSync(
  "ffprobe",
  ["-v", "error", "-show_entries", "format=duration,size:stream=codec_type,codec_name,pix_fmt,width,height,r_frame_rate", "-of", "compact", videoFile],
  { encoding: "utf8" },
);
console.log((probe.stdout ?? "").trim() || "(ffprobe not available: duration and streams not printed)");
console.log(`frames captured: ${frames.length}; recorded ${clock(end - start)}; ${ticks.length} frames at ${FPS} fps written`);
console.log("shot  start   length  needs (reading + fade)");
for (const row of recordedRows) {
  console.log(`${row.id.padEnd(4)}  ${clock(row.start - start)}  ${row.seconds.toFixed(1).padStart(4)} s  ${shotSeconds(row.caption).toFixed(1).padStart(4)} s (${readingSeconds(row.caption).toFixed(1)} + ${FADE_SECONDS.toFixed(1)})`);
}
console.log(`wrote ${slash(videoFile)} and ${slash(firstFrameFile)}`);
