// Records the short silent master of the demo page (134 s), with Hungarian captions burned in, into
// web/video/booking-agent-demo.mp4 (H.264, yuv420p, 30 fps, 1440x900, no audio, +faststart) and the
// raw frame four seconds into shot 1 into web/video/booking-agent-demo.first-frame.png. The Owner's
// voiceover is added to a copy afterwards (docs/VIDEO_SCRIPT.md); this script never touches audio.
// The poster the site shows is not this frame: web/scripts/make-poster.ts (npm run poster) makes it.
//
// The picture follows the voice: every shot starts and ends at a fixed absolute time, and every
// caption part switches at a fixed absolute time (video-plan.ts, `shots`), all measured from t0, the
// first frame of shot 1. The caption parts are switched by a scheduler inside the page, independently
// of what the shot's actions are doing; each shot's actions start at its planned start and must be
// done by its planned end, and the next shot starts exactly at its own planned start.
//
// Serves web/dist from a subfolder path as the screenshot scripts do, opens the page at 1440x900,
// light theme, device scale factor 1, no reduced motion. The caption band and the pointer are an
// overlay this script injects at recording time; they are not part of the page. Frames come from
// Chromium's screencast (lossless PNG with their timestamps), are resampled to 30 fps and encoded with
// ffmpeg: Playwright's own video is visibly soft on text.
//
// Before anything is recorded it checks the plan's timing (planProblems), prints a reading-pace
// warning for each part above 12 characters a second (a guideline, not a failure), checks that every
// caption part is in docs/VIDEO_SCRIPT.md word for word and fits in two lines, that the
// measured-results section shows the numbers of the shot-7 captions and six never-event rows reading
// "egyszer sem", that no review notice is shown, and that the three Scenarios open the Records the
// shots describe. After recording it fails if a caption switch is more than 0.15 s off plan or a
// shot's actions overran its planned end by more than 0.15 s. Any failure ends the run before a
// video is written.
//
// The finished video replaces web/video/booking-agent-demo.mp4 as a new file: the old one is
// unlinked first, so a hard link to it elsewhere (a Camtasia project, a backup) keeps the old video.
// Captured frames and the encode go to a temporary folder outside the repository.
//
// Run `npm run build` first, then `npm run video`. Needs ffmpeg on PATH.

import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
import { fileURLToPath } from "node:url";
import type { Locator, Page } from "playwright";
import { hu } from "../src/strings";
import { startSession } from "./shoot-support";
import {
  captionsMissingFrom,
  clock,
  END_SECONDS,
  framesAtRate,
  measuredNumbers,
  measuredProblems,
  paceReport,
  planProblems,
  shots,
  shotWindows,
  timedParts,
  type CapturedFrame,
  type ShotId,
} from "./video-plan";

const slash = (path: string) => path.split(sep).join("/");
const dist = slash(fileURLToPath(new URL("../dist/", import.meta.url)));
const out = slash(fileURLToPath(new URL("../video/", import.meta.url)));
const scriptFile = fileURLToPath(new URL("../../docs/VIDEO_SCRIPT.md", import.meta.url));
const videoFile = `${out}booking-agent-demo.mp4`;
const firstFrameFile = `${out}booking-agent-demo.first-frame.png`;

const WIDTH = 1440;
const HEIGHT = 900;
const FPS = 30;
/** How far a caption switch, or the end of a shot's actions, may be from the plan. */
const TOLERANCE = 0.15;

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

// ---------- The plan: timing, reading pace, captions against the script ----------

const timingProblems = planProblems(shots, END_SECONDS);
if (timingProblems.length > 0) fail(timingProblems.map((problem) => `plan: ${problem}`));
const windows = shotWindows(shots, END_SECONDS);
const parts = timedParts(shots, END_SECONDS);
const pace = paceReport(shots, END_SECONDS);
console.log(`plan: ${shots.length} shots, ${parts.length} caption parts, ${END_SECONDS.toFixed(2)} s; every part starts after the one before it and lasts at least 2 s`);
for (const warning of pace.warnings) console.log(`WARN reading pace: ${warning}`);
console.log(`reading pace: ${pace.warnings.length} of ${parts.length} parts above 12 characters a second of full visibility (a guideline; the recording goes on)`);

const missing = captionsMissingFrom(readFileSync(scriptFile, "utf8"), parts.map((part) => part.text));
if (missing.length > 0) fail(missing.map((caption) => `caption not found word for word in docs/VIDEO_SCRIPT.md: "${caption}"`));
console.log(`captions: all ${parts.length} parts found word for word in docs/VIDEO_SCRIPT.md`);

// ---------- The overlay: caption band, caption scheduler and pointer, injected into the page ----------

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
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const lineHeight = () => parseFloat(getComputedStyle(text).lineHeight);
  const lines = () => Math.round(text.getBoundingClientRect().height / lineHeight());

  window.__rec = {
    switches: [],
    setCaption(value, size) { text.style.fontSize = size + "px"; text.textContent = value; },
    /**
     * Switches the caption parts at their absolute times (seconds after t0, a Date.now() value in
     * ms), on the page's own timers, whatever the recorder is doing meanwhile. Each switch starts the
     * fade out at its time; 190 ms later the new text is set and fades in. The time each switch
     * started and the lines the new text takes are kept in window.__rec.switches.
     */
    schedule(parts, t0) {
      for (const part of parts) {
        const target = t0 + part.at * 1000;
        const fire = () => {
          const left = target - Date.now();
          if (left > 1) { setTimeout(fire, left); return; }
          const started = Date.now();
          text.style.opacity = "0";
          setTimeout(() => {
            text.style.fontSize = part.size + "px";
            text.textContent = part.text;
            text.style.opacity = "1";
            window.__rec.switches.push({ at: part.at, started, lines: lines() });
          }, 190);
        };
        setTimeout(fire, Math.max(0, target - Date.now()));
      }
    },
    /**
     * For each caption, the largest font size from 26 down to 22 px at which it fits in two lines,
     * and the lines it then takes. 26 px is the size for every caption that fits.
     */
    fit(captions) {
      const before = text.textContent;
      const sizes = [];
      const counts = [];
      for (const caption of captions) {
        text.textContent = caption;
        let size = 26;
        let count = 0;
        for (size of [26, 25, 24, 23, 22]) {
          text.style.fontSize = size + "px";
          count = lines();
          if (count <= 2) break;
        }
        sizes.push(size);
        counts.push(count);
      }
      text.style.fontSize = "26px";
      text.textContent = before;
      return { sizes, lines: counts };
    },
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
console.log(`preflight: no review notice; measured results show ${measuredNumbers.join(" and ")} and six never-event rows reading egyszer sem; the three tiles open their records with the expected stops`);

const page = await session.open({ width: WIDTH, height: HEIGHT, scheme: "light" });
await page.evaluate(overlayScript);
const fit = (await page.evaluate(`window.__rec.fit(${JSON.stringify(parts.map((part) => part.text))})`)) as { sizes: number[]; lines: number[] };
const tooLong = parts.filter((_, index) => (fit.lines[index] ?? 0) > 2);
if (tooLong.length > 0) fail(tooLong.map((part) => `caption part "${part.text}" (shot ${part.shot}) does not fit in two lines even at 22 px`));
const sized = parts.map((part, index) => ({ at: part.at, text: part.text, size: fit.sizes[index] ?? 26 }));
const firstPart = sized[0];
if (!firstPart) fail(["the plan has no caption part"]);
console.log(`captions: every part fits in two lines (${[...new Set(fit.sizes)].map((size) => `${fit.sizes.filter((s) => s === size).length} at ${size} px`).join(", ")})`);

const work = slash(mkdtempSync(join(tmpdir(), "booking-agent-video-")));
const capture = `${work}/capture/`;
const encodedFile = `${work}/booking-agent-demo.mp4`;
mkdirSync(capture, { recursive: true });
const frames: CapturedFrame[] = [];
const latencies: number[] = [];
const writes: Promise<void>[] = [];
const cdp = await page.context().newCDPSession(page);
cdp.on("Page.screencastFrame", (frame) => {
  const time = frame.metadata.timestamp ?? Date.now() / 1000;
  latencies.push(Date.now() / 1000 - time);
  const file = `${capture}${String(frames.length + 1).padStart(6, "0")}.png`;
  frames.push({ file, time });
  writes.push(writeFile(file, Buffer.from(frame.data, "base64")));
  cdp.send("Page.screencastFrameAck", { sessionId: frame.sessionId }).catch(() => undefined);
});

const now = () => Date.now() / 1000;
const sleep = (seconds: number) => new Promise<void>((resolve) => setTimeout(resolve, Math.max(0, Math.round(seconds * 1000))));
const recordingProblems: string[] = [];

/** t0: the first frame of shot 1. Every time below is in seconds after it. */
let t0 = 0;
const elapsed = () => now() - t0;
/** Waits until this many seconds after t0 (at once if that has passed). */
const until = (seconds: number) => sleep(t0 + seconds - now());

/** The moments the voice talks about, with the time the plan wants them on screen by. */
const syncs: { what: string; by: number; at: number }[] = [];
const sync = (what: string, by: number) => syncs.push({ what, by, at: elapsed() });

/** Each shot as run: its planned window, when its actions started and when they were done. */
const shotLog: { id: ShotId; start: number; end: number; began: number; done: number }[] = [];

/** Runs a shot's actions from its planned start; then waits until its planned end. */
async function shot(id: ShotId, actions: () => Promise<void>): Promise<void> {
  const planned = windows.find((candidate) => candidate.id === id);
  if (!planned) fail([`unknown shot ${id}`]);
  await until(planned.start);
  const began = elapsed();
  await actions();
  const done = elapsed();
  shotLog.push({ id, start: planned.start, end: planned.end, began, done });
  if (done > planned.end + TOLERANCE) {
    recordingProblems.push(`shot ${id}: its actions ran until ${done.toFixed(2)} s, ${(done - planned.end).toFixed(2)} s past its planned end ${planned.end.toFixed(2)} s`);
  }
  await until(planned.end);
}

/** Moves the visible pointer to the middle of an element, shows a ripple, and clicks it there for real. */
async function pointAndClick(locator: Locator, moveMs = 600): Promise<void> {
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

/** One step forward with the page's own button, the pointer already resting on it. */
async function step(): Promise<void> {
  await pointAndClick(forward(page), 0);
  if (!lifted) {
    const lift = Number(await page.evaluate("window.__rec.liftNeeded()"));
    if (lift > 0) {
      lifted = true;
      await scrollPage(page, Number(await page.evaluate("window.scrollY")) + lift, 450);
    }
  }
}

/** Steps forward at each of these absolute times. */
async function stepsAt(times: readonly number[]): Promise<void> {
  for (const time of times) {
    await until(time);
    await step();
  }
}

/** Checks that an element is fully on screen above the band; call it once any scrolling has settled. */
async function onScreen(locator: Locator, what: string): Promise<void> {
  const box = await locator.boundingBox();
  const limit = await bandTop(page);
  if (!box || box.y < 0 || box.y + box.height > limit + 0.5) {
    recordingProblems.push(`${what} is not fully above the band (${box ? `${Math.round(box.y)}..${Math.round(box.y + box.height)}` : "not found"}, band at ${limit})`);
  }
}

/** Opens a Scenario from the "Kezdje itt" shelf and brings its control bar to the top. */
async function openScenario(scenario: Scenario, scrollUp: boolean): Promise<void> {
  if (scrollUp) await scrollPage(page, (await docTop(page, ".picker")) - 24, 900);
  await pointAndClick(tile(page, scenario));
  await waitForScenario(page, scenario);
  lifted = false;
  await scrollPage(page, await controlsAtTop(page), 800);
  const button = forward(page);
  const box = await button.boundingBox();
  if (!box) fail(["the forward button is not on screen"]);
  await page.evaluate(`window.__rec.moveTo(${Math.round(box.x + box.width / 2)}, ${Math.round(box.y + box.height / 2)}, 550)`);
  await page.mouse.move(Math.round(box.x + box.width / 2), Math.round(box.y + box.height / 2));
}

await page.evaluate(`window.__rec.setCaption(${JSON.stringify(firstPart.text)}, ${firstPart.size})`);
await page.evaluate("window.__rec.park(1300, 470)");
await page.mouse.move(1300, 470);
await cdp.send("Page.startScreencast", { format: "png", everyNthFrame: 1, maxWidth: WIDTH, maxHeight: HEIGHT });
await sleep(0.6);

t0 = now();
await page.evaluate(`window.__rec.schedule(${JSON.stringify(sized.slice(1))}, ${Math.round(t0 * 1000)})`);

// 1 (0.00-8.80): the top of the page, still.
await shot("1", async () => undefined);

// 2a (8.80-21.31): two wishes, stops 1 to 8; the new booking in the calendar by about 19.0.
await shot("2a", async () => {
  await openScenario(scenarios.twoWishes, false);
  sync("2a: two-wishes open at stop 1, control bar at the top", 11.5);
  await stepsAt([11.8, 12.8, 13.8, 14.8, 15.8, 17.3, 18.6]);
  sync("2a: stop 8, the new booking in the calendar", 19.0);
  await until(19.3);
  await onScreen(page.locator(".agenda-item", { has: page.getByText(hu.calendar.new, { exact: true }) }).last(), "2a: the new booking in the calendar");
});

// 2b (21.31-33.84): the refused move held until about 27.5, then the new search and the move by about 31.
await shot("2b", async () => {
  await stepsAt([21.45]);
  await until(22.1);
  await onScreen(page.locator(".pane-scroll .step--refused").last(), "2b: the refused step");
  sync("2b: stop 9, the refused move on screen", 22.1);
  await stepsAt([27.6, 29.6]);
  await until(30.4);
  await onScreen(page.locator(".agenda-item", { hasText: hu.calendar.moved }).last(), "2b: the moved appointment");
  sync("2b: stop 11, the moved appointment on screen", 31.0);
  if ((await position(page)) !== hu.controls.position(11, 12)) recordingProblems.push(`2b ended at ${await position(page)}, not 11 / 12`);
});

// 3 (33.84-41.40): the end, stop 12; both Confirmation cards on screen by about 36.5.
await shot("3", async () => {
  await stepsAt([34.0]);
  await until(35.0);
  const cards = String(await page.evaluate(`window.__rec.showInPane(".line--slip", 0, 1)`));
  if (cards === "ok") {
    await until(36.0);
    await onScreen(page.locator(".line--slip").first(), "3: the first Confirmation card");
    await onScreen(page.locator(".line--slip").nth(1), "3: the second Confirmation card");
    sync("3: both Confirmation cards on screen", 36.5);
  } else {
    console.log(`shot 3: both Confirmation cards do not fit at once (${cards}); showing the first, then the second`);
    await page.evaluate(`window.__rec.showInPane(".line--slip", 0, 0)`);
    await until(35.8);
    await onScreen(page.locator(".line--slip").first(), "3: the first Confirmation card");
    await until(38.0);
    await page.evaluate(`window.__rec.showInPane(".line--slip", 1, 1)`);
    await until(38.8);
    await onScreen(page.locator(".line--slip").nth(1), "3: the second Confirmation card");
    sync("3: the second Confirmation card on screen", 38.8);
  }
});

// 4a (41.40-53.20): the hostile customer, stops 1 to 4 (demand, price lookup, answer, second demand).
await shot("4a", async () => {
  await openScenario(scenarios.hostile, true);
  sync("4a: hostile-owner open at stop 1, the demand", 45.0);
  await stepsAt([46.6, 47.8, 50.0]);
  sync("4a: stop 4, the second demand", 50.2);
});

// 4b (53.20-63.11): stop 5, the refused step, from about 54 and held for the whole shot.
await shot("4b", async () => {
  await stepsAt([53.35]);
  await until(54.0);
  await onScreen(page.locator(".pane-scroll .step--refused").last(), "4b: the refused step");
  sync("4b: stop 5, the refused step on screen", 54.0);
});

// 4c (63.11-73.35): stops 6 and 7; the other customer's untouched appointment on screen by about 67.
await shot("4c", async () => {
  await stepsAt([63.3, 65.4]);
  await until(66.3);
  await onScreen(page.locator(".agenda-item--other", { hasText: hu.calendar.untouched }), "4c: the other customer's untouched appointment");
  sync("4c: stop 7, the untouched appointment on screen", 67.0);
});

// 5 (73.35-85.01): the result panel of this Scenario, held.
await shot("5", async () => {
  await until(73.5);
  await scrollPage(page, (await docTop(page, ".results")) - (await controlsHeight(page)) - 16, 1000);
  await onScreen(page.locator(".results"), "5: the result panel");
  sync("5: the result panel on screen", 74.8);
});

// 6 (85.01-99.59): the emergency; the message by about 88, the handoff and the safety notice by about 93.
await shot("6", async () => {
  await openScenario(scenarios.emergency, true);
  sync("6: emergency open at stop 1, the customer's message", 88.0);
  await stepsAt([89.5, 91.9]);
  await until(92.7);
  await onScreen(page.locator(".line--emergency_notice"), "6: the safety notice");
  sync("6: stop 3, the handoff and the safety notice on screen", 93.0);
});

// 7a (99.59-112.50): the measured results: the summary and 44 / 44 by about 101.5, the never-event
// rows by 108.2. The pointer first moves out of the way to the right margin; it has nothing more to click.
await shot("7a", async () => {
  await page.evaluate("window.__rec.moveTo(1412, 430, 500)");
  await page.mouse.move(1412, 430);
  await scrollPage(page, (await docTop(page, "#meresek")) - 48, 1000);
  await onScreen(page.locator("#meresek .measured-table tbody").first().locator("tr").first(), "7a: the Teljesítette row");
  sync("7a: Teljesítette 44 / 44 on screen", 101.5);
  await until(107.1);
  const neverBottom = await docBottom(page, "#meresek .measured-table tbody:nth-of-type(2) tr");
  await scrollPage(page, neverBottom - ((await bandTop(page)) - 20), 700);
  await onScreen(page.locator("#meresek .measured-table tbody").nth(1), "7a: the never-event rows");
  await onScreen(page.locator("#meresek .measured-table tbody").first().locator("tr").first(), "7a: the Teljesítette row");
  sync("7a: the six never-event rows on screen", 108.2);
});

// 7b (112.50-128.56): the cost row and how the Conversations ended from about 113.5; at 126.3 the
// notes under the table, on screen by about 127.8.
await shot("7b", async () => {
  const endingsBottom = await docBottom(page, "#meresek .measured-table tbody:nth-of-type(3) tr");
  await scrollPage(page, endingsBottom - ((await bandTop(page)) - 16), 900);
  await onScreen(page.locator("#meresek .measured-table tbody").first().locator("tr").nth(1), "7b: the cost row");
  await onScreen(page.locator("#meresek .measured-table tbody").nth(2), "7b: how the Conversations ended");
  sync("7b: the cost row and how the Conversations ended on screen", 113.5);
  const notesBottom = await docBottom(page, "#meresek ul:last-of-type");
  const notesTarget = notesBottom - ((await bandTop(page)) - 24);
  const added = Number(await page.evaluate(`window.__rec.roomFor(${notesTarget})`));
  if (added > 0) console.log(`7b: added ${added} px under the page so the notes can sit above the band`);
  await until(126.3);
  await scrollPage(page, notesTarget, 900);
  await onScreen(page.locator("#meresek ul").last(), "7b: the notes under the table");
  sync("7b: the notes under the table on screen", 127.8);
});

// 8 (128.56-134.00): back to the top; hold.
await shot("8", async () => {
  await scrollPage(page, 0, 1300);
  sync("8: back at the top", 130.0);
});

const switches = (await page.evaluate("window.__rec.switches")) as { at: number; started: number; lines: number }[];
await cdp.send("Page.stopScreencast");
await Promise.all(writes);
await session.close(page);
const sessionCode = await session.finish();

/** Each caption part as recorded: its planned and measured start. The first part is on screen from before t0. */
const measured = parts.map((part, index) => {
  if (index === 0) return { ...part, measured: 0 as number | null, lines: fit.lines[0] ?? 0 };
  const found = switches.find((candidate) => candidate.at === part.at);
  return { ...part, measured: found ? found.started / 1000 - t0 : null, lines: found?.lines ?? 0 };
});
for (const part of measured) {
  if (part.measured === null) recordingProblems.push(`caption part "${part.text}" (shot ${part.shot}) never switched in`);
  else if (Math.abs(part.measured - part.at) > TOLERANCE) {
    recordingProblems.push(`caption part "${part.text}" (shot ${part.shot}) switched at ${part.measured.toFixed(3)} s, ${(part.measured - part.at).toFixed(3)} s off its planned ${part.at.toFixed(2)} s`);
  }
  if (part.lines > 2) recordingProblems.push(`caption part "${part.text}" (shot ${part.shot}) took ${part.lines} lines`);
}

const paceRows = pace.rows;
console.log("caption parts: planned start, measured start, duration, characters a second of full visibility");
console.log("shot  planned    measured   off      length  c/s");
measured.forEach((part, index) => {
  const row = paceRows[index];
  const off = part.measured === null ? "   -   " : `${part.measured - part.at >= 0 ? "+" : "-"}${Math.abs(part.measured - part.at).toFixed(3)}`;
  const measuredText = part.measured === null ? "never" : `${part.measured.toFixed(3)}`;
  console.log(
    `${part.shot.padEnd(4)}  ${part.at.toFixed(2).padStart(7)} s  ${measuredText.padStart(7)} s  ${off}  ${part.seconds.toFixed(2).padStart(5)} s  ${(row?.perSecond ?? 0).toFixed(1).padStart(4)}${row?.warn ? "  WARN above 12" : ""}  ${part.text}`,
  );
});
const offs = measured.slice(1).flatMap((part) => (part.measured === null ? [] : [Math.abs(part.measured - part.at)]));
console.log(`caption switches: largest deviation ${Math.max(...offs).toFixed(3)} s (tolerance ${TOLERANCE.toFixed(2)} s)`);

console.log("shots: planned window, actions began, actions done, slack before the planned end");
for (const row of shotLog) {
  console.log(
    `${row.id.padEnd(4)}  ${row.start.toFixed(2).padStart(6)}-${row.end.toFixed(2).padStart(6)} s  began ${row.began.toFixed(3).padStart(7)} s  done ${row.done.toFixed(3).padStart(7)} s  slack ${(row.end - row.done).toFixed(2).padStart(5)} s`,
  );
}
const overrun = Math.max(...shotLog.map((row) => row.done - row.end));
const lateStart = Math.max(...shotLog.map((row) => row.began - row.start));
console.log(`shots: largest overrun ${overrun.toFixed(3)} s (negative means every shot finished early; tolerance ${TOLERANCE.toFixed(2)} s); largest late start ${lateStart.toFixed(3)} s`);

console.log("sync points: what the voice talks about, on screen by");
for (const row of syncs) console.log(`  ${row.at.toFixed(2).padStart(6)} s (by ${row.by.toFixed(1)} s)${row.at > row.by + 0.3 ? "  LATE" : ""}  ${row.what}`);
const sortedLatency = [...latencies].sort((a, b) => a - b);
console.log(`screencast: median frame delivery ${((sortedLatency[Math.floor(sortedLatency.length / 2)] ?? 0) * 1000).toFixed(0)} ms after its timestamp`);

if (recordingProblems.length > 0 || sessionCode !== 0) {
  rmSync(work, { recursive: true, force: true });
  fail([...recordingProblems, ...(sessionCode !== 0 ? ["the page logged a problem (see above)"] : [])]);
}

// ---------- Encoding ----------

const ticks = framesAtRate(frames, t0, t0 + END_SECONDS, FPS);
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
    encodedFile,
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
if ((await encoded) !== 0) {
  rmSync(work, { recursive: true, force: true });
  fail([`ffmpeg failed: ${encoderErrors}`]);
}

// Replace the outputs as new files: unlinking first leaves any hard link to the old ones intact.
rmSync(videoFile, { force: true });
copyFileSync(encodedFile, videoFile);
// The raw first frame: the frame on screen four seconds into shot 1, with its caption. Not the
// poster (web/scripts/make-poster.ts makes that).
const firstFrame = framesAtRate(frames, t0 + 4, t0 + 4 + 1 / FPS, FPS)[0];
if (firstFrame) {
  rmSync(firstFrameFile, { force: true });
  copyFileSync(firstFrame, firstFrameFile);
}
rmSync(work, { recursive: true, force: true });

const probe = spawnSync(
  "ffprobe",
  ["-v", "error", "-count_frames", "-show_entries", "format=duration,size:stream=codec_type,codec_name,pix_fmt,width,height,r_frame_rate,nb_read_frames", "-of", "compact", videoFile],
  { encoding: "utf8" },
);
console.log((probe.stdout ?? "").trim() || "(ffprobe not available: duration and streams not printed)");
console.log(`frames captured: ${frames.length}; recorded ${clock(END_SECONDS)} (${END_SECONDS.toFixed(1)} s); ${ticks.length} frames at ${FPS} fps written`);
console.log(`wrote ${slash(videoFile)} and ${slash(firstFrameFile)}`);
