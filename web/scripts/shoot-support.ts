// Shared by the screenshot scripts: serve a built page from a subfolder path, open it in headless
// Chromium, and collect problems (requests to another origin, failed requests, console errors,
// stored data, internal English terms in the visible text), and run the page in each language.

import { readFile } from "node:fs/promises";
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { extname } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Browser, type Locator, type Page } from "playwright";
import { demoCompany } from "../../src/demo-company";
import { demoScenarios, type ScenarioRecord } from "../../src/scenarios";
import type { Lang } from "../src/embed";
import { inSentence, isStandIn } from "../src/replay";
import { en, hu, stringsFor, textsOf, type Strings } from "../src/strings";
import { hungarianIn, namesOf } from "../src/translation/hungarian-test-support";

/**
 * The page's folder on the portfolio site (https://arpaddemeter.com/demo/booking-agent/); the page
 * must work from here with relative paths.
 */
export const BASE = "/demo/booking-agent/";

const types: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".json": "application/json",
};

export type Session = {
  readonly browser: Browser;
  readonly origin: string;
  readonly pageUrl: string;
  readonly problems: string[];
  /** Every address the pages requested so far. */
  readonly requested: ReadonlySet<string>;
  open(options: OpenOptions): Promise<Page>;
  /** Checks for overflow, then saves the page, the whole page, or one element. */
  shoot(page: Page, name: string, fullPage?: boolean, selector?: string): Promise<void>;
  /** Checks that the page stored nothing, then closes it. */
  close(page: Page): Promise<void>;
  /** Checks storage after everything ran, closes the browser and the server, and prints the verdict. Returns the exit code. */
  finish(): Promise<number>;
};

export type OpenOptions = {
  readonly width: number;
  readonly height: number;
  readonly scheme: "light" | "dark";
  readonly scenarioId?: string;
  /** Added to the address before the hash, e.g. "?theme=dark". */
  readonly query?: string;
  readonly reducedMotion?: boolean;
  /** Device scale factor; by default 2 below 500 px wide, otherwise 1. */
  readonly scale?: number;
};

/** `dist` and `out` are folder paths ending in a slash. */
export async function startSession(dist: string, out: string): Promise<Session> {
  const server = createServer(async (request, response) => {
    const path = decodeURIComponent((request.url ?? "/").split("?")[0] ?? "/");
    if (!path.startsWith(BASE)) {
      response.writeHead(404).end("outside the subfolder");
      return;
    }
    const relative = path.slice(BASE.length) || "index.html";
    if (relative.includes("..")) {
      response.writeHead(400).end();
      return;
    }
    try {
      const body = await readFile(`${dist}${relative}`);
      response.writeHead(200, { "content-type": types[extname(relative)] ?? "application/octet-stream" }).end(body);
    } catch {
      response.writeHead(404).end("not found");
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  const origin = `http://127.0.0.1:${port}`;
  const pageUrl = `${origin}${BASE}`;
  mkdirSync(out, { recursive: true });

  const problems: string[] = [];
  const requested = new Set<string>();
  const failed = new Set<string>();
  const pages: Page[] = [];
  const browser = await chromium.launch();

  async function open(options: OpenOptions): Promise<Page> {
    const context = await browser.newContext({
      viewport: { width: options.width, height: options.height },
      colorScheme: options.scheme,
      reducedMotion: options.reducedMotion ? "reduce" : "no-preference",
      deviceScaleFactor: options.scale ?? (options.width < 500 ? 2 : 1),
    });
    const page = await context.newPage();
    pages.push(page);
    page.on("request", (request) => requested.add(request.url()));
    page.on("requestfailed", (request) => failed.add(`${request.url()} (${request.failure()?.errorText ?? "?"})`));
    page.on("response", (response) => {
      if (response.status() >= 400) failed.add(`${response.url()} (HTTP ${response.status()})`);
    });
    page.on("console", (message) => {
      if (message.type() === "error" || message.type() === "warning") problems.push(`console ${message.type()}: ${message.text()}`);
    });
    page.on("pageerror", (error) => problems.push(`page error: ${error.message}`));
    await page.goto(`${pageUrl}${options.query ?? ""}${options.scenarioId ? `#${options.scenarioId}` : ""}`, { waitUntil: "networkidle" });
    await page.evaluate(() => document.fonts.ready);
    await page.locator(".panes").first().waitFor({ state: "attached" });
    return page;
  }

  let overflowChecks = 0;
  /** Every capture first checks that nothing is wider than the screen (see overflowsOf). */
  async function shoot(page: Page, name: string, fullPage = false, selector?: string): Promise<void> {
    const found = await overflowsOf(page);
    overflowChecks++;
    for (const problem of found) problems.push(`${name}: ${problem}`);
    if (selector) await page.locator(selector).screenshot({ path: `${out}${name}.png` });
    else await page.screenshot({ path: `${out}${name}.png`, fullPage });
    console.log(`saved ${name}.png${found.length > 0 ? ` (${found.length} overflow problems)` : ""}`);
  }

  let storageChecks = 0;
  async function checkStorage(page: Page): Promise<void> {
    const stored = await page.evaluate(async () => ({
      local: localStorage.length,
      session: sessionStorage.length,
      cookie: document.cookie,
      indexedDb: "databases" in indexedDB ? (await indexedDB.databases()).length : -1,
    }));
    const cookies = await page.context().cookies();
    if (stored.local + stored.session !== 0 || stored.cookie !== "" || stored.indexedDb > 0 || cookies.length > 0) {
      problems.push(`the page stored something: ${JSON.stringify(stored)}, ${cookies.length} cookies`);
    }
    storageChecks++;
  }

  async function close(page: Page): Promise<void> {
    await checkStorage(page);
    await page.context().close();
  }

  async function finish(): Promise<number> {
    for (const page of pages) if (!page.isClosed()) await checkStorage(page);
    console.log(`overflow: ${overflowChecks} captures checked for text or a document wider than the screen`);
    console.log(`storage: ${storageChecks} pages checked, nothing stored (no cookie, localStorage, sessionStorage or IndexedDB) unless listed below`);
    await browser.close();
    server.close();
    const foreign = [...requested].filter((url) => !url.startsWith(origin));
    console.log(`requests: ${requested.size} distinct URLs, ${foreign.length} to another origin`);
    if (foreign.length > 0) problems.push(`requests to another origin: ${foreign.join(", ")}`);
    if (failed.size > 0) problems.push(`failed requests: ${[...failed].join(", ")}`);
    if (problems.length > 0) {
      console.error(`PROBLEMS (${problems.length}):`);
      for (const problem of problems) console.error(`  ${problem}`);
      return 1;
    }
    console.log("RESULT: no problems found");
    return 0;
  }

  return { browser, origin, pageUrl, problems, requested, open, shoot, close, finish };
}

/**
 * What sticks out past the screen: the document wider than the viewport, or any visible element
 * with its own text whose box reaches past the left or right edge. Allowed only inside an element
 * marked `data-scrollable` (a deliberate sideways scroller with a visible cue).
 */
export async function overflowsOf(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const found: string[] = [];
    const scrollWidth = document.documentElement.scrollWidth;
    if (scrollWidth > width) found.push(`the document is ${scrollWidth} px wide in a ${width} px viewport`);
    for (const element of document.body.querySelectorAll("*")) {
      if (element.closest("[data-scrollable], .visually-hidden, script, style, option, optgroup")) continue;
      const ownText = [...element.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? "").trim() !== "");
      if (!ownText || element.getClientRects().length === 0) continue;
      if (getComputedStyle(element).visibility === "hidden") continue;
      const box = element.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) continue;
      if (box.right > width + 0.5 || box.left < -0.5) {
        // No helper functions in here: the browser does not have the bundler helpers they would need.
        const text = (element.textContent ?? "").trim().slice(0, 40);
        const classes = typeof element.className === "string" && element.className.trim() !== "" ? `.${element.className.trim().split(/ +/).join(".")}` : "";
        found.push(`<${element.tagName.toLowerCase()}${classes}> spans ${Math.round(box.left)}..${Math.round(box.right)} px of ${width}: "${text}"`);
      }
    }
    return found;
  });
}

/** Moves the replay to a position with the keyboard, as a visitor would. */
export async function goTo(page: Page, position: number | "end"): Promise<void> {
  await page.locator("body").click({ position: { x: 2, y: 2 } });
  await page.keyboard.press("Home");
  if (position === "end") await page.keyboard.press("End");
  else for (let step = 0; step < position; step++) await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(400);
}

/** Scrolls the page so this element sits at the top, as a visitor reading it would. */
export async function scrollToTop(page: Page, selector: string): Promise<void> {
  await page.evaluate((target) => {
    const element = [...document.querySelectorAll<HTMLElement>(target)].find((candidate) => candidate.offsetParent !== null);
    if (element) window.scrollTo(0, element.getBoundingClientRect().top + window.scrollY - 8);
  }, selector);
  await page.waitForTimeout(300);
}

/** Opens a Scenario by its address, as a link to it would, and waits until its record is loaded. */
export async function openScenario(page: Page, scenarioId: string): Promise<void> {
  const url = new URL(page.url());
  url.hash = scenarioId;
  await page.goto(url.toString(), { waitUntil: "networkidle" });
  await page.reload({ waitUntil: "networkidle" });
  await page.locator(".panes").first().waitFor({ state: "attached" });
}

/**
 * Internal project terms, Tool names and raw model ids must not reach the visitor outside the raw
 * data. Message texts are left out: a Customer may write anything.
 */
export async function internalTermsVisible(page: Page): Promise<string[]> {
  const visible = await page.evaluate(() => {
    const copy = document.body.cloneNode(true) as HTMLElement;
    for (const hidden of copy.querySelectorAll(".raw, .said, .step-quote, .slip-body, script")) hidden.remove();
    return copy.innerText + [...copy.querySelectorAll("option, optgroup")].map((node) => ` ${node.textContent ?? ""} ${node.getAttribute("label") ?? ""}`).join("");
  });
  const terms =
    "Front desk|Slot|Handoff|Trace|Guard|Agent|Tool|Customer|Scenario|Never-event|Judge|stand-in|scripted|claude-[a-z0-9-]+|find_slots|book_appointment|move_appointment|cancel_appointment|my_appointments|list_services|hand_off";
  return [...new Set([...visible.matchAll(new RegExp(`(?<![A-Za-z_])(${terms})(?![A-Za-z_])`, "g"))].map((match) => match[1] ?? ""))];
}

/**
 * Which of these texts (the Hungarian ones, on the English page) are visible, option texts and
 * labels included. Recorded data is left out: messages, quotes and the raw data, where a Customer
 * may write anything, even a Scenario's title; so is the no-script text, which only a visitor
 * without JavaScript sees and which has no language choice.
 */
export async function interfaceTextsVisible(page: Page, texts: readonly string[]): Promise<string[]> {
  const visible = await page.evaluate(() => {
    const copy = document.body.cloneNode(true) as HTMLElement;
    for (const hidden of copy.querySelectorAll(".raw, .said, .step-quote, .slip-body, script, noscript")) hidden.remove();
    const options = [...copy.querySelectorAll("option, optgroup")].map((node) => `${node.textContent ?? ""} ${node.getAttribute("label") ?? ""}`);
    for (const select of copy.querySelectorAll("select")) select.remove();
    return [copy.innerText, ...options].join("\n");
  });
  const flat = visible.replace(/\s+/g, " ");
  return texts.filter((text) => flat.includes(text.replace(/\s+/g, " ")));
}

/** Where the page shows a recording's own texts: messages, held-back texts, slips, quotes, the caption's message, raw data. */
const RECORD_TEXTS = ".said, .slip-body, .step-quote, .caption [data-said], .raw pre";

/** The visible view of the English page's switch: "translation", "original", or "none" without a switch. */
async function shownView(page: Page): Promise<"translation" | "original" | "none"> {
  const pressed = page.locator('.texts-option[aria-pressed="true"]');
  if ((await pressed.count()) === 0) return "none";
  return (await pressed.innerText()) === en.translation?.translated ? "translation" : "original";
}

/**
 * Texts of the recording on the English page whose `lang` does not fit them: in translation none may
 * say lang="hu"; as recorded all must, so that a screen reader reads them with Hungarian pronunciation.
 */
export async function wrongTextsLang(page: Page): Promise<string[]> {
  const expected = (await shownView(page)) === "translation" ? null : "hu";
  return page.evaluate(
    ([selector, lang]) =>
      [...document.querySelectorAll(selector as string)]
        .filter((element) => element.getAttribute("lang") !== lang)
        .map((element) => `${element.className || element.tagName.toLowerCase()}: ${(element.textContent ?? "").slice(0, 40)}`),
    [RECORD_TEXTS, expected] as const,
  );
}

const recordsFolder = fileURLToPath(new URL("../records/", import.meta.url));
/** The real recording of each Scenario, for the names that may stand in a translation. */
const recordOf = new Map<string, ScenarioRecord>();
for (const file of readdirSync(recordsFolder)) {
  const record = JSON.parse(readFileSync(`${recordsFolder}${file}`, "utf8")) as ScenarioRecord;
  if (!isStandIn(record)) recordOf.set(record.scenario.id, record);
}

/** Hungarian left in the open recording's texts on the page, raw data included, but for the names in the record. */
export async function hungarianLeft(page: Page): Promise<string[]> {
  const scenarioId = await page.locator(".picker-narrow select").inputValue();
  const record = recordOf.get(scenarioId);
  if (!record) return [`no real recording of "${scenarioId}" to take the names from`];
  const names = namesOf(record);
  const texts = await page.locator(RECORD_TEXTS).evaluateAll((elements) => elements.map((element) => element.textContent ?? ""));
  return [...new Set(texts.flatMap((text) => hungarianIn(text, names)))];
}

/** What the visitor sees of the recording and where, to compare before and after switching. */
async function switchState(page: Page) {
  return page.evaluate(() => {
    const counter = [...document.querySelectorAll<HTMLElement>(".counter")].find((element) => element.offsetParent !== null);
    return {
      firstMessage: document.querySelector(".transcript .said")?.textContent ?? "",
      rawCaption: document.querySelector(".raw-caption")?.textContent ?? "",
      counter: counter?.textContent ?? "",
      headHeight: Math.round(document.querySelector(".scenario-head")?.getBoundingClientRect().height ?? 0),
      note: document.querySelector<HTMLElement>('.texts-notes [data-shown="true"]')?.textContent ?? "",
    };
  });
}

/**
 * The English page's switch between the translation and the original, both ways, at the replay's
 * present position (which must have a Step): the texts, their `lang`, the note and the raw data's
 * caption follow it, the position and the head's height stay, and the choice holds for the next
 * Scenario. Ends on the translation, on another Scenario. Returns what went wrong.
 */
export async function switchProblems(page: Page): Promise<string[]> {
  const texts = en.translation;
  if (texts === null) return ["the English strings have no texts for the switch"];
  const found: string[] = [];
  const button = (name: string) => page.getByRole("group", { name: texts.label }).getByRole("button", { name, exact: true });
  const record = recordOf.get(await page.locator(".picker-narrow select").inputValue());
  const recordedFirst = record?.trace.events.find((event) => event.type === "customer_message");
  const recorded = recordedFirst?.type === "customer_message" ? recordedFirst.text : "";

  if ((await shownView(page)) !== "translation") found.push("switch: the page does not open on the translation");
  const translated = await switchState(page);
  if (translated.firstMessage === recorded) found.push("switch: the first message is not translated");
  if (translated.note !== texts.translatedNote || translated.rawCaption !== texts.rawCaption) found.push("switch: the translation's note or raw-data caption is wrong");

  await button(texts.original).click();
  const original = await switchState(page);
  if (original.firstMessage !== recorded) found.push(`switch: the original view does not show the recorded message but "${original.firstMessage.slice(0, 40)}"`);
  if (original.note !== texts.originalNote || original.rawCaption !== en.steps.rawCaption) found.push("switch: the original's note or raw-data caption is wrong");
  if (original.counter !== translated.counter) found.push(`switch: the replay moved from ${translated.counter} to ${original.counter}`);
  if (original.headHeight !== translated.headHeight) found.push(`switch: the head's height changed from ${translated.headHeight} to ${original.headHeight} px`);
  for (const wrong of await wrongTextsLang(page)) found.push(`switch: in the original view without lang="hu": ${wrong}`);

  // The choice holds for another Scenario, and the way back leads to the translation.
  const other = page.locator('.pick[aria-pressed="false"]').first();
  if (await other.isVisible()) await other.click();
  else await page.locator(".picker-narrow select").selectOption({ index: 0 });
  await page.waitForLoadState("networkidle");
  await page.locator(".transcript .said").first().waitFor({ state: "attached" });
  if ((await shownView(page)) !== "original") found.push("switch: the choice was lost with the next Scenario");
  if ((await hungarianLeft(page)).length === 0) found.push("switch: the next Scenario is not in Hungarian in the original view");
  await button(texts.translated).click();
  const left = await hungarianLeft(page);
  if (left.length > 0) found.push(`switch: back in translation, Hungarian left: ${left.join(", ")}`);
  return found;
}

/**
 * The first screen without scrolling: the heading, the measured result, what it is not (a fictional
 * company, no real customers; in few words on a phone) and the link to the case study (its address, in
 * the same tab) all lie on it. Returns what went wrong.
 */
export async function firstScreenProblems(page: Page, strings: Strings): Promise<string[]> {
  const found: string[] = [];
  const seen = await page.evaluate(() =>
    ["h1", ".no-model p", ".study-link"].map((selector) => {
      const elements = [...document.querySelectorAll<HTMLElement>(selector)];
      const box = elements[0]?.getBoundingClientRect();
      return { selector, count: elements.length, onScreen: box !== undefined && box.height > 0 && box.top >= 0 && box.bottom <= window.innerHeight && window.scrollY === 0 };
    }),
  );
  for (const { selector, count, onScreen } of seen) if (count === 0 || !onScreen) found.push(`first screen: "${selector}" is not on it`);
  const caveats = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>(".no-model .result-meaning, .no-model .result-caveat")]
      .filter((element) => element.offsetParent !== null)
      .map((element) => ({ text: element.innerText, onScreen: element.getBoundingClientRect().bottom <= window.innerHeight })),
  );
  const { meaning, meaningShort } = strings.page.result;
  const [caveat, ...more] = caveats;
  if (caveat === undefined || more.length > 0) found.push(`first screen: ${caveats.length} sentences visible saying what the result is not, not one`);
  else if (!caveat.onScreen || (caveat.text !== meaning && caveat.text !== meaningShort)) found.push(`first screen: what the result is not reads "${caveat.text}" or is not on it`);
  const link = page.locator(".study-link");
  if ((await link.count()) !== 1) return [...found, `case study: ${await link.count()} links, not one`];
  const href = await link.getAttribute("href");
  if (href !== "https://arpaddemeter.com/demo/booking-agent-case-study/") found.push(`case study: the link leads to ${href}`);
  if ((await link.getAttribute("target")) !== null) found.push("case study: the link has a target");
  if (!(await link.innerText()).includes(strings.page.caseStudy)) found.push(`case study: the link reads "${await link.innerText()}"`);
  return found;
}

/** How the screenshot scripts run the page in one language. */
export type LanguageRun = {
  readonly lang: Lang;
  readonly strings: Strings;
  /** The page's address options in this language, with any others: "?lang=en&theme=dark". */
  query(...others: readonly string[]): string;
  /** Put before every screenshot's file name: "" in Hungarian (the names as before), "en-" in English. */
  readonly filePrefix: string;
  /**
   * What is wrong with the visible wording, or null: internal English terms on the Hungarian page,
   * Hungarian interface text, Service name, Scenario title or summary left on the English one, a
   * wrong `lang`, or, in translation, any Hungarian in the recording's texts.
   */
  wordingProblem(page: Page): Promise<string | null>;
};

/** The Hungarian interface texts long enough to be telling, that English does not share (model names). */
function hungarianOnlyTexts(): string[] {
  const english = new Set(textsOf(stringsFor("en")).map(([, text]) => text));
  return textsOf(hu)
    .map(([, text]) => text)
    .filter((text) => text.length >= 8 && !english.has(text));
}

/** The Hungarian Scenario titles and summaries that differ from their English ones. */
function hungarianScenarioTexts(): string[] {
  return demoScenarios.flatMap((scenario) => [
    ...(scenario.title === scenario.en.title ? [] : [scenario.title]),
    ...(scenario.summary === scenario.en.summary ? [] : [scenario.summary]),
  ]);
}

/** The company's Hungarian Service names, alone (the calendar) and inside a sentence. */
function hungarianServiceNames(): string[] {
  return demoCompany.services.flatMap(({ name }) => [name, inSentence(name)]);
}

function languageRun(lang: Lang): LanguageRun {
  const own = lang === "en" ? ["lang=en"] : [];
  const hungarianOnly = lang === "en" ? [...hungarianOnlyTexts(), ...hungarianScenarioTexts(), ...hungarianServiceNames()] : [];
  return {
    lang,
    strings: stringsFor(lang),
    query: (...others) => {
      const all = [...own, ...others];
      return all.length === 0 ? "" : `?${all.join("&")}`;
    },
    filePrefix: lang === "en" ? "en-" : "",
    wordingProblem: async (page) => {
      if (lang === "hu") {
        const terms = await internalTermsVisible(page);
        return terms.length === 0 ? null : `internal terms visible: ${terms.join(", ")}`;
      }
      const left = await interfaceTextsVisible(page, hungarianOnly);
      if (left.length > 0) return `Hungarian interface text, Service name, Scenario title or summary on the English page: ${left.join(" | ")}`;
      const wrongLang = await wrongTextsLang(page);
      if (wrongLang.length > 0) return `the recording's texts with a wrong lang on the English page: ${wrongLang.join(" | ")}`;
      if ((await shownView(page)) !== "translation") return null;
      const hungarian = await hungarianLeft(page);
      return hungarian.length === 0 ? null : `Hungarian in the translated recording: ${hungarian.join(", ")}`;
    },
  };
}

/** Every language the screenshot scripts run: Hungarian (the default), then English (?lang=en). */
export const languageRuns: readonly LanguageRun[] = (["hu", "en"] as const).map(languageRun);

/** The page's language attribute and title, as the browser has them after the script ran. */
export async function pageLanguage(page: Page): Promise<{ lang: string; title: string }> {
  return page.evaluate(() => ({ lang: document.documentElement.lang, title: document.title }));
}

/** Where the first line of the conversation starts, and the viewport's height, in CSS pixels. */
export async function firstLineTop(page: Page): Promise<{ top: number | null; viewport: number }> {
  return page.evaluate(() => {
    const line = [...document.querySelectorAll<HTMLElement>(".transcript .line")].find((candidate) => candidate.offsetParent !== null);
    return { top: line ? Math.round(line.getBoundingClientRect().top + window.scrollY) : null, viewport: window.innerHeight };
  });
}

/**
 * The mouse wheel over a pane must scroll the page once that pane has nothing more to scroll that
 * way, both down and up; a pane with its own overflow scrolls its own content first. Checks every
 * visible pane with the pointer over its middle and returns what went wrong.
 */
export async function wheelProblems(page: Page): Promise<string[]> {
  const found: string[] = [];
  const panes = page.locator(".pane-scroll");
  const count = await panes.count();
  for (let index = 0; index < count; index++) {
    const pane = panes.nth(index);
    if (!(await pane.isVisible())) continue;
    const name = (await pane.getAttribute("aria-labelledby")) ?? `pane ${index}`;
    for (const direction of ["down", "up"] as const) {
      const sign = direction === "down" ? 1 : -1;
      // The page sits with the pane's top 100 px below the screen's top, so it can move either way.
      await pane.evaluate((element) => window.scrollTo(0, element.getBoundingClientRect().top + window.scrollY - 100));
      const box = await pane.boundingBox();
      if (!box) continue;
      await page.mouse.move(box.x + box.width / 2, Math.min(box.y + box.height / 2, box.y + 200));
      const overflows = await pane.evaluate((element) => element.scrollHeight > element.clientHeight + 1);
      if (overflows) {
        // The pane at the far end from the wheel's direction: the wheel moves the pane, not the page.
        await pane.evaluate((element, down) => (element.scrollTop = down ? 0 : element.scrollHeight), sign === 1);
        const before = await scrollPositions(page, pane);
        await page.mouse.wheel(0, sign * 100);
        const after = await settledScrollPositions(page, pane);
        if ((after.pane - before.pane) * sign <= 0) found.push(`${name}: the wheel ${direction} did not scroll the pane's own content`);
        if (after.page !== before.page) found.push(`${name}: the wheel ${direction} scrolled the page while the pane still had content to scroll`);
      }
      // The pane at its end in the wheel's direction: the wheel moves the page. On a 2x screen the
      // pane's end can be half a pixel further than scrollTop reaches; that half pixel may take one
      // notch, so a second notch is allowed when the first moved the pane by at most a pixel.
      await pane.evaluate((element, down) => (element.scrollTop = down ? element.scrollHeight : 0), sign === 1);
      const before = await scrollPositions(page, pane);
      await page.mouse.wheel(0, sign * 200);
      let after = await settledScrollPositions(page, pane);
      if (after.page === before.page && Math.abs(after.pane - before.pane) <= 1) {
        await page.mouse.wheel(0, sign * 200);
        after = await settledScrollPositions(page, pane);
      }
      if ((after.page - before.page) * sign <= 0) {
        found.push(`${name}: the wheel ${direction} over the pane did not scroll the page (page at ${before.page} px, pane at its ${direction === "down" ? "bottom" : "top"})`);
      }
    }
  }
  return found;
}

async function scrollPositions(page: Page, pane: Locator): Promise<{ page: number; pane: number }> {
  return { page: await page.evaluate(() => window.scrollY), pane: await pane.evaluate((element) => element.scrollTop) };
}

/** The scroll positions once a wheel's (possibly smooth) scroll has stopped moving. */
async function settledScrollPositions(page: Page, pane: Locator): Promise<{ page: number; pane: number }> {
  let last = await scrollPositions(page, pane);
  for (let tries = 0; tries < 20; tries++) {
    await page.waitForTimeout(100);
    const now = await scrollPositions(page, pane);
    if (tries >= 3 && now.page === last.page && now.pane === last.pane) return now;
    last = now;
  }
  return last;
}

/**
 * The link back to the portfolio's "More work" block: once above the heading and once in the
 * footer, a relative address that leads to the site's main page in the page's own language, in the
 * same tab. Returns what went wrong.
 */
export async function backLinkProblems(page: Page, strings: Strings): Promise<string[]> {
  const links = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLAnchorElement>("a.back-link")].map((link) => ({
      where: link.closest("footer") ? "footer" : link.compareDocumentPosition(document.querySelector("h1") ?? link) & Node.DOCUMENT_POSITION_FOLLOWING ? "top" : "elsewhere",
      written: link.getAttribute("href") ?? "",
      resolved: link.href,
      target: link.getAttribute("target"),
      text: (link.textContent ?? "").replace(/\s+/g, " ").trim(),
      hiddenArrow: link.querySelector("[aria-hidden='true']")?.textContent ?? "",
    })),
  );
  const found: string[] = [];
  const places = links.map((link) => link.where).join(", ");
  if (places !== "top, footer") found.push(`back link: expected one above the heading and one in the footer, found: ${places || "none"}`);
  for (const link of links) {
    const url = new URL(link.resolved);
    if (/^[a-z][a-z0-9+.-]*:|^\//i.test(link.written)) found.push(`back link (${link.where}): not a relative address: ${link.written}`);
    if (url.pathname !== "/" || url.hash !== "#more-work" || url.searchParams.get("lang") !== strings.lang) {
      found.push(`back link (${link.where}): leads to ${url.pathname}${url.search}${url.hash}, not the main page's More work block in "${strings.lang}"`);
    }
    if (link.target !== null) found.push(`back link (${link.where}): has target="${link.target}"`);
    if (link.text !== `${link.hiddenArrow.trim()} ${strings.page.backToPortfolio}`.trim() || link.hiddenArrow.trim() !== "←") {
      found.push(`back link (${link.where}): reads "${link.text}"`);
    }
  }
  return found;
}

/** The page's background colour, to check the theme. */
export async function background(page: Page): Promise<string> {
  return page.evaluate(() => getComputedStyle(document.body).backgroundColor);
}
