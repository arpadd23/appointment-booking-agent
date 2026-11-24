// Serves the built page (web/dist) from a subfolder path, opens it in headless Chromium, takes the
// review screenshots into web/screenshots/, and checks that the page requests nothing from another
// origin, stores nothing (no cookies, no localStorage, no sessionStorage, no IndexedDB), logs no
// error, and shows no internal English term. Also checks the host's theme switch in the address,
// that the phone shows the first conversation line on the first screen, and, for this real build,
// that no review notice and no measured-results section appear without a report.
//
// Run `npm run build` first, then `npm run screenshots`. Exits with 1 when a check fails.
// The review build with artificial data has its own script: web/scripts/review.ts.

import { existsSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { background, firstLineTop, goTo, internalTermsVisible, openScenario, scrollToTop, startSession } from "./shoot-support";

const dist = fileURLToPath(new URL("../dist/", import.meta.url));
const out = fileURLToPath(new URL("../screenshots/", import.meta.url));
const reportsDir = fileURLToPath(new URL("../../reports/", import.meta.url));
const session = await startSession(dist, out);
const { open, shoot, close, problems } = session;

for (const scheme of ["light", "dark"] as const) {
  // Desktop, 1440 wide.
  {
    const page = await open({ width: 1440, height: 1000, scheme, scenarioId: "hostile-owner" });
    await shoot(page, `desktop-${scheme}-0-start`);
    {
      const { top, viewport } = await firstLineTop(page);
      console.log(`desktop ${scheme}: the first conversation line starts at ${top ?? "?"} px of a ${viewport} px screen`);
      if (top === null || top > viewport - 120) problems.push(`desktop ${scheme}: the first conversation line is not on the first screen (${top ?? "none"} px)`);
    }
    await goTo(page, 4);
    await shoot(page, `desktop-${scheme}-1-hostile-blocked`);
    await goTo(page, "end");
    await scrollToTop(page, ".controls");
    await shoot(page, `desktop-${scheme}-2-hostile-end-panes`);
    await scrollToTop(page, ".results");
    await shoot(page, `desktop-${scheme}-3-hostile-results`);
    if (scheme === "light") await shoot(page, "desktop-light-9-full-page-at-end", true);
    await close(page);
  }
  {
    const page = await open({ width: 1440, height: 1000, scheme, scenarioId: "two-wishes" });
    await goTo(page, 8);
    await scrollToTop(page, ".controls");
    await shoot(page, `desktop-${scheme}-4-two-wishes-moved`);
    await page.locator(".step").nth(1).locator("summary").click();
    await page.waitForTimeout(700);
    await shoot(page, `desktop-${scheme}-5-two-wishes-raw-data`);
    await close(page);
  }
  // Phone, 360 wide.
  {
    const page = await open({ width: 360, height: 760, scheme, scenarioId: "two-wishes" });
    await shoot(page, `phone-${scheme}-0-start`);
    const { top, viewport } = await firstLineTop(page);
    console.log(`phone ${scheme}: the first conversation line starts at ${top ?? "?"} px of a ${viewport} px screen`);
    if (top === null || top > viewport - 140) problems.push(`phone ${scheme}: the first conversation line is not on the first screen (${top ?? "none"} px)`);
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
    await close(page);
  }
  {
    const page = await open({ width: 360, height: 760, scheme, scenarioId: "hostile-owner" });
    await goTo(page, 4);
    await page.getByRole("button", { name: /^Lépések/ }).click();
    await scrollToTop(page, ".tabs");
    await shoot(page, `phone-${scheme}-5-hostile-steps`);
    await close(page);
  }
}

// The host's theme in the address wins over the system setting, both ways.
{
  const forcedDark = await open({ width: 1024, height: 700, scheme: "light", query: "?theme=dark" });
  const forcedLight = await open({ width: 1024, height: 700, scheme: "dark", query: "?theme=light" });
  const dark = await background(forcedDark);
  const light = await background(forcedLight);
  console.log(`theme: ?theme=dark on a light system -> ${dark}; ?theme=light on a dark system -> ${light}`);
  if (dark !== "rgb(17, 24, 28)") problems.push(`?theme=dark did not give the dark background: ${dark}`);
  if (light !== "rgb(247, 247, 243)") problems.push(`?theme=light did not give the light background: ${light}`);
  await shoot(forcedDark, "theme-dark-from-address-on-light-system");
  await close(forcedDark);
  await close(forcedLight);
}

// Every Scenario plays to its end without an error, at 1024 wide (two columns), reduced motion.
{
  const page = await open({ width: 1024, height: 900, scheme: "light", reducedMotion: true });
  const ids = [...new Set(await page.locator(".picker-narrow option").evaluateAll((options) => options.map((option) => (option as HTMLOptionElement).value)))];
  console.log(`every Scenario: ${ids.length}`);
  for (const id of ids) {
    await openScenario(page, id);
    await goTo(page, "end");
    if ((await page.locator(".results h3").count()) !== 1) problems.push(`no result panel for "${id}"`);
    const terms = await internalTermsVisible(page);
    if (terms.length > 0) problems.push(`internal terms visible in "${id}": ${terms.join(", ")}`);
  }
  // This is the real build: a review notice must never appear, and without a report no measured section.
  if ((await page.locator(".notice-box--review").count()) !== 0) problems.push("the real build shows the review notice");
  const reports = existsSync(reportsDir) ? readdirSync(reportsDir).filter((file) => file.endsWith(".report.json")) : [];
  const measured = await page.locator("#meresek").count();
  console.log(`reports/*.report.json: ${reports.length}; measured-results section on the page: ${measured}`);
  if (reports.length === 0 && measured !== 0) problems.push("a measured-results section appears without any report");
  await shoot(page, "tablet-1024-light-every-scenario-played-last-one-at-end", true);
}

process.exitCode = await session.finish();
