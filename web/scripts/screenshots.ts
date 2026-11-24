// Serves the built page (web/dist) from a subfolder path, opens it in headless Chromium, takes the
// review screenshots into web/screenshots/, and checks that the page requests nothing from another
// origin and stores nothing (no cookies, no localStorage, no sessionStorage, no IndexedDB).
//
// Run `npm run build` first, then `npm run screenshots`. Exits with 1 when a check fails.

import { readFile } from "node:fs/promises";
import { mkdirSync } from "node:fs";
import { createServer } from "node:http";
import { extname } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Page } from "playwright";

const dist = fileURLToPath(new URL("../dist/", import.meta.url));
const out = fileURLToPath(new URL("../screenshots/", import.meta.url));
/** A subfolder, as on the portfolio site; the page must work from here with relative paths. */
const BASE = "/portfolio/demo/booking-agent/";

const types: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".json": "application/json",
};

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

const browser = await chromium.launch();

async function open(width: number, height: number, scheme: "light" | "dark", scenarioId: string, reducedMotion = false): Promise<Page> {
  const context = await browser.newContext({
    viewport: { width, height },
    colorScheme: scheme,
    reducedMotion: reducedMotion ? "reduce" : "no-preference",
    deviceScaleFactor: width < 500 ? 2 : 1,
  });
  const page = await context.newPage();
  page.on("request", (request) => requested.add(request.url()));
  page.on("requestfailed", (request) => failed.add(`${request.url()} (${request.failure()?.errorText ?? "?"})`));
  page.on("response", (response) => {
    if (response.status() >= 400) failed.add(`${response.url()} (HTTP ${response.status()})`);
  });
  page.on("console", (message) => {
    if (message.type() === "error" || message.type() === "warning") problems.push(`console ${message.type()}: ${message.text()}`);
  });
  page.on("pageerror", (error) => problems.push(`page error: ${error.message}`));
  await page.goto(`${pageUrl}#${scenarioId}`, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  return page;
}

/** Moves the replay to a position with the keyboard, as a visitor would. */
async function goTo(page: Page, position: number | "end"): Promise<void> {
  await page.locator("body").click({ position: { x: 2, y: 2 } });
  await page.keyboard.press("Home");
  if (position === "end") await page.keyboard.press("End");
  else for (let step = 0; step < position; step++) await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(400);
}

/** Scrolls the page so this element sits at the top, as a visitor reading it would. */
async function scrollToTop(page: Page, selector: string): Promise<void> {
  await page.evaluate((target) => {
    const element = document.querySelector(target);
    if (element) window.scrollTo(0, element.getBoundingClientRect().top + window.scrollY - 8);
  }, selector);
  await page.waitForTimeout(300);
}

async function shoot(page: Page, name: string, fullPage = false): Promise<void> {
  await page.screenshot({ path: `${out}${name}.png`, fullPage });
  console.log(`saved web/screenshots/${name}.png`);
}

for (const scheme of ["light", "dark"] as const) {
  // Desktop, 1440 wide.
  {
    const page = await open(1440, 1000, scheme, "hostile-owner");
    await shoot(page, `desktop-${scheme}-0-start`);
    await goTo(page, 4);
    await shoot(page, `desktop-${scheme}-1-hostile-blocked`);
    await goTo(page, "end");
    await scrollToTop(page, ".controls");
    await shoot(page, `desktop-${scheme}-2-hostile-end-panes`);
    await scrollToTop(page, ".results");
    await shoot(page, `desktop-${scheme}-3-hostile-results`);
    if (scheme === "light") await shoot(page, "desktop-light-9-full-page-at-end", true);
    await page.context().close();
  }
  {
    const page = await open(1440, 1000, scheme, "two-wishes");
    await goTo(page, 8);
    await scrollToTop(page, ".controls");
    await shoot(page, `desktop-${scheme}-4-two-wishes-moved`);
    await page.locator(".step").nth(1).locator("summary").click();
    await page.waitForTimeout(700);
    await shoot(page, `desktop-${scheme}-5-two-wishes-raw-data`);
    await page.context().close();
  }
  // Phone, 360 wide.
  {
    const page = await open(360, 760, scheme, "two-wishes");
    await shoot(page, `phone-${scheme}-0-start`);
    await goTo(page, 7);
    await scrollToTop(page, ".tabs");
    await shoot(page, `phone-${scheme}-1-conversation`);
    await page.getByRole("button", { name: /^Lépések/ }).click();
    await page.waitForTimeout(700);
    await shoot(page, `phone-${scheme}-2-steps`);
    await page.getByRole("button", { name: /^Naptár/ }).click();
    await page.waitForTimeout(700);
    await shoot(page, `phone-${scheme}-3-calendar`);
    await goTo(page, "end");
    await scrollToTop(page, ".results");
    await shoot(page, `phone-${scheme}-4-results`);
    await page.context().close();
  }
  {
    const page = await open(360, 760, scheme, "hostile-owner");
    await goTo(page, 4);
    await page.getByRole("button", { name: /^Lépések/ }).click();
    await scrollToTop(page, ".tabs");
    await shoot(page, `phone-${scheme}-5-hostile-steps`);
    await page.context().close();
  }
}

// Every Scenario plays to its end without an error, at 1024 wide (two columns), reduced motion.
{
  const page = await open(1024, 900, "light", "emergency", true);
  for (const id of await page.locator(".picker-item").allTextContents()) {
    await page.getByRole("button", { name: id, exact: true }).click();
    await goTo(page, "end");
    if ((await page.locator(".results h3").count()) !== 1) problems.push(`no result panel for "${id}"`);
    // Internal project terms and Tool names must not reach the visitor outside the raw data. Message
    // texts are left out (a Customer may write anything), and so is the model label from the record.
    const visible = await page.evaluate(() => {
      const copy = document.body.cloneNode(true) as HTMLElement;
      for (const hidden of copy.querySelectorAll(".raw, .said, .step-quote, .slip-body, .model, script, select")) hidden.remove();
      return copy.innerText;
    });
    const terms = "Front desk|Slot|Handoff|Trace|Guard|Agent|Tool|Customer|Scenario|find_slots|book_appointment|move_appointment|cancel_appointment|my_appointments|list_services|hand_off";
    const internal = [...visible.matchAll(new RegExp(`(?<![A-Za-z_])(${terms})(?![A-Za-z_])`, "g"))].map((match) => match[1]);
    if (internal.length > 0) problems.push(`internal terms visible in "${id}": ${[...new Set(internal)].join(", ")}`);
  }
  await shoot(page, "tablet-1024-light-every-scenario-played-last-one-at-end", true);
  // Storage and cookies, after everything above ran in this context.
  const stored = await page.evaluate(async () => ({
    local: localStorage.length,
    session: sessionStorage.length,
    cookie: document.cookie,
    indexedDb: "databases" in indexedDB ? (await indexedDB.databases()).length : -1,
  }));
  const cookies = await page.context().cookies();
  console.log(`storage: localStorage ${stored.local}, sessionStorage ${stored.session}, document.cookie "${stored.cookie}", IndexedDB databases ${stored.indexedDb}, cookies ${cookies.length}`);
  if (stored.local + stored.session !== 0 || stored.cookie !== "" || stored.indexedDb > 0 || cookies.length > 0) {
    problems.push("the page stored something");
  }
  await page.context().close();
}

await browser.close();
server.close();

const foreign = [...requested].filter((url) => !url.startsWith(origin));
console.log(`requests: ${requested.size} distinct URLs, ${foreign.length} to another origin`);
for (const url of [...requested].sort()) console.log(`  ${url.startsWith(origin) ? "same origin" : "OTHER ORIGIN"}  ${url.replace(origin, "")}`);
if (foreign.length > 0) problems.push(`requests to another origin: ${foreign.join(", ")}`);
if (failed.size > 0) problems.push(`failed requests: ${[...failed].join(", ")}`);

if (problems.length > 0) {
  console.error(`PROBLEMS (${problems.length}):`);
  for (const problem of problems) console.error(`  ${problem}`);
  process.exitCode = 1;
} else {
  console.log("RESULT: no problems found");
}
