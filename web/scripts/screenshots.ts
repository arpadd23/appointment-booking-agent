// Serves the built page (web/dist) from a subfolder path, opens it in headless Chromium, takes the
// review screenshots into web/screenshots/, and checks that the page requests nothing from another
// origin, stores nothing (no cookies, no localStorage, no sessionStorage, no IndexedDB), logs no
// error, and shows no internal English term. Also checks the host's theme switch in the address,
// that the phone shows the first conversation line on the first screen, and, for this real build,
// that no review notice and no measured-results section appear without a report. On a 1440x900
// laptop screen and a 360 px phone it also checks that the mouse wheel over each pane scrolls the
// page once the pane is at its end, and the link back to the portfolio site above the heading and
// in the footer; on those and on a 390 px phone, that the heading, the measured result and the link
// to the case study are on the first screen.
//
// Everything runs twice: in Hungarian (the default; file names as before) and in English
// (`?lang=en`; file names start with "en-"). The internal-term check is for the Hungarian page
// only; the English page is checked instead for its language attribute and title and for any
// Hungarian interface text, Service name, Scenario title or Scenario summary left on it, for any
// Hungarian left in a translated conversation or its raw data, and for the switch between the
// translation and the original, both ways. The Hungarian page must never fetch a translation.
//
// Run `npm run build` first, then `npm run screenshots`. Exits with 1 when a check fails.
// The review build with artificial data has its own script: web/scripts/review.ts.

import { existsSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  backLinkProblems,
  background,
  firstScreenProblems,
  firstLineTop,
  goTo,
  languageRuns,
  openScenario,
  pageLanguage,
  scrollToTop,
  startSession,
  switchProblems,
  wheelProblems,
} from "./shoot-support";

const dist = fileURLToPath(new URL("../dist/", import.meta.url));
const out = fileURLToPath(new URL("../screenshots/", import.meta.url));
const reportsDir = fileURLToPath(new URL("../../reports/", import.meta.url));
const session = await startSession(dist, out);
const { open, shoot, close, problems, requested } = session;

/** How many Scenarios the page listed; every one has a translation. */
let recordings = 0;

for (const run of languageRuns) {
  const { lang, strings } = run;
  const query = run.query();
  const name = (shot: string) => `${run.filePrefix}${shot}`;
  const withTheme = (theme: string) => run.query(`theme=${theme}`);
  const tab = (label: string) => new RegExp(`^${label}`);

  for (const scheme of ["light", "dark"] as const) {
    // Desktop, 1440 wide.
    {
      const page = await open({ width: 1440, height: 1000, scheme, scenarioId: "hostile-owner", query });
      await shoot(page, name(`desktop-${scheme}-0-start`));
      {
        const { top, viewport } = await firstLineTop(page);
        console.log(`${lang} desktop ${scheme}: the first conversation line starts at ${top ?? "?"} px of a ${viewport} px screen`);
        if (top === null || top > viewport - 120) problems.push(`${lang} desktop ${scheme}: the first conversation line is not on the first screen (${top ?? "none"} px)`);
      }
      await goTo(page, 4);
      await shoot(page, name(`desktop-${scheme}-1-hostile-blocked`));
      await goTo(page, "end");
      await scrollToTop(page, ".controls");
      await shoot(page, name(`desktop-${scheme}-2-hostile-end-panes`));
      await scrollToTop(page, ".results");
      await shoot(page, name(`desktop-${scheme}-3-hostile-results`));
      if (scheme === "light") await shoot(page, name("desktop-light-9-full-page-at-end"), true);
      await close(page);
    }
    {
      const page = await open({ width: 1440, height: 1000, scheme, scenarioId: "two-wishes", query });
      await goTo(page, 8);
      await scrollToTop(page, ".controls");
      await shoot(page, name(`desktop-${scheme}-4-two-wishes-moved`));
      await page.locator(".step").nth(1).locator("summary").click();
      await page.waitForTimeout(700);
      await shoot(page, name(`desktop-${scheme}-5-two-wishes-raw-data`));
      await close(page);
    }
    // Phone, 360 wide.
    {
      const page = await open({ width: 360, height: 760, scheme, scenarioId: "two-wishes", query });
      await shoot(page, name(`phone-${scheme}-0-start`));
      const { top, viewport } = await firstLineTop(page);
      console.log(`${lang} phone ${scheme}: the first conversation line starts at ${top ?? "?"} px of a ${viewport} px screen`);
      if (top === null || top > viewport - 140) problems.push(`${lang} phone ${scheme}: the first conversation line is not on the first screen (${top ?? "none"} px)`);
      await goTo(page, 7);
      await scrollToTop(page, ".tabs");
      await shoot(page, name(`phone-${scheme}-1-conversation`));
      await page.getByRole("button", { name: tab(strings.panes.short.steps) }).click();
      await page.waitForTimeout(700);
      await shoot(page, name(`phone-${scheme}-2-steps`));
      await page.getByRole("button", { name: tab(strings.panes.short.calendar) }).click();
      await page.waitForTimeout(700);
      await shoot(page, name(`phone-${scheme}-3-calendar`));
      await goTo(page, "end");
      await scrollToTop(page, ".results");
      await shoot(page, name(`phone-${scheme}-4-results`));
      await close(page);
    }
    {
      const page = await open({ width: 360, height: 760, scheme, scenarioId: "hostile-owner", query });
      await goTo(page, 4);
      await page.getByRole("button", { name: tab(strings.panes.short.steps) }).click();
      await scrollToTop(page, ".tabs");
      await shoot(page, name(`phone-${scheme}-5-hostile-steps`));
      await close(page);
    }
  }

  // The mouse wheel over each pane scrolls the page once the pane is at its end, on a laptop screen
  // and on a phone; the link back to the portfolio is above the heading and in the footer. On a
  // 900 px high laptop screen the first conversation line only has to start on the screen with room
  // for its first row (40 px); the 1000 px check above keeps its stricter margin.
  for (const size of [
    { width: 1440, height: 900, label: "desktop 1440x900", shot: "desktop", margin: 40 },
    { width: 360, height: 760, label: "phone 360x760", shot: "phone", margin: 140 },
    { width: 390, height: 844, label: "phone 390x844", shot: "phone-390", margin: 140 },
  ]) {
    const page = await open({ width: size.width, height: size.height, scheme: "light", scenarioId: "hostile-owner", query });
    const { top, viewport } = await firstLineTop(page);
    console.log(`${lang} ${size.label}: the first conversation line starts at ${top ?? "?"} px of a ${viewport} px screen`);
    if (top === null || top > viewport - size.margin) problems.push(`${lang} ${size.label}: the first conversation line is not on the first screen (${top ?? "none"} px)`);
    await shoot(page, name(`${size.shot}-light-6-top-of-page`));
    for (const problem of [...(await firstScreenProblems(page, strings)), ...(await backLinkProblems(page, strings))]) problems.push(`${lang} ${size.label}: ${problem}`);
    if (lang === "en") {
      await goTo(page, 3);
      const switching = await switchProblems(page);
      console.log(`${lang} ${size.label} translation switch: ${switching.length === 0 ? "both ways as expected" : `${switching.length} problems`}`);
      for (const problem of switching) problems.push(`${lang} ${size.label}: ${problem}`);
      await openScenario(page, "hostile-owner");
    }
    await goTo(page, "end");
    const wheel = await wheelProblems(page);
    console.log(`${lang} ${size.label} mouse wheel over the panes: ${wheel.length === 0 ? "the page scrolls past each pane" : `${wheel.length} problems`}`);
    for (const problem of wheel) problems.push(`${lang} ${size.label}: ${problem}`);
    await close(page);
  }

  // The host's theme in the address wins over the system setting, both ways.
  {
    const forcedDark = await open({ width: 1024, height: 700, scheme: "light", query: withTheme("dark") });
    const forcedLight = await open({ width: 1024, height: 700, scheme: "dark", query: withTheme("light") });
    const dark = await background(forcedDark);
    const light = await background(forcedLight);
    console.log(`${lang} theme: ${withTheme("dark")} on a light system -> ${dark}; ${withTheme("light")} on a dark system -> ${light}`);
    if (dark !== "rgb(17, 24, 28)") problems.push(`${lang}: ${withTheme("dark")} did not give the dark background: ${dark}`);
    if (light !== "rgb(247, 247, 243)") problems.push(`${lang}: ${withTheme("light")} did not give the light background: ${light}`);
    await shoot(forcedDark, name("theme-dark-from-address-on-light-system"));
    await close(forcedDark);
    await close(forcedLight);
  }

  // Every Scenario plays to its end without an error, at 1024 wide (two columns), reduced motion.
  {
    const page = await open({ width: 1024, height: 900, scheme: "light", reducedMotion: true, query });
    const { lang: pageLang, title } = await pageLanguage(page);
    console.log(`${lang}: the page says lang="${pageLang}", title "${title}"`);
    if (pageLang !== strings.lang) problems.push(`${lang}: the page's lang attribute is "${pageLang}"`);
    if (title !== strings.page.title) problems.push(`${lang}: the page's title is "${title}"`);
    const ids = [...new Set(await page.locator(".picker-narrow option").evaluateAll((options) => options.map((option) => (option as HTMLOptionElement).value)))];
    console.log(`${lang} every Scenario: ${ids.length}`);
    recordings = ids.length;
    for (const id of ids) {
      await openScenario(page, id);
      await goTo(page, "end");
      if ((await page.locator(".results h3").count()) !== 1) problems.push(`${lang}: no result panel for "${id}"`);
      const wording = await run.wordingProblem(page);
      if (wording !== null) problems.push(`${lang} "${id}": ${wording}`);
    }
    // This is the real build: a review notice must never appear, and without a report no measured section.
    if ((await page.locator(".notice-box--review").count()) !== 0) problems.push(`${lang}: the real build shows the review notice`);
    const reports = existsSync(reportsDir) ? readdirSync(reportsDir).filter((file) => file.endsWith(".report.json")) : [];
    const measured = await page.locator("#meresek").count();
    console.log(`${lang} reports/*.report.json: ${reports.length}; measured-results section on the page: ${measured}`);
    if (reports.length === 0 && measured !== 0) problems.push(`${lang}: a measured-results section appears without any report`);
    await shoot(page, name("tablet-1024-light-every-scenario-played-last-one-at-end"), true);
  }

  // Hungarian runs first: until then no translation may have been asked for; the English run asks for all.
  const translations = [...requested].filter((url) => url.includes("/translation-en-")).length;
  console.log(`${lang}: ${translations} translation files fetched so far`);
  if (lang === "hu" && translations !== 0) problems.push(`hu: the Hungarian page fetched ${translations} translation files`);
  if (lang === "en" && translations !== recordings) problems.push(`en: ${translations} translation files fetched for ${recordings} Scenarios`);
}

process.exitCode = await session.finish();
