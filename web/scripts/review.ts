// Review screenshots with ARTIFICIAL data, for judging the page with as many Scenarios and models
// as a real Run will bring, before that Run exists:
//
// 1. Makes a new temporary folder outside the repository (the system temp folder).
// 2. Plays the six scripted Scenarios with the scripted stand-in, plus one play in which the model
//    declines to answer, and copies them, relabelled, under every Scenario id of the library and
//    under three model ids, three plays each, some marked failed. Writes them to <temp>/records.
// 3. Writes one report per model into <temp>/reports with the runner's own report code
//    (runner/report.ts), over those records, with made-up dollar figures.
// 4. Builds the page from that folder (DEMO_REVIEW_DATA, see web/vite.config.ts) into <temp>/dist.
//    That build shows a notice that its data is artificial. web/dist is not touched.
// 5. Takes the review screenshots into web/screenshots/review-*.png and runs the same checks as
//    the real screenshots (other origins, storage, console errors, internal terms).
// 6. Deletes the temporary folder, unless --keep is given.
//
// Run: npx tsx web/scripts/review.ts [--keep]
// Nothing here writes into web/records, reports/ or web/dist.

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import { ModelFailure, scriptedModel } from "../../src/agent";
import { demoCompany } from "../../src/demo-company";
import { demoScenarios, playScenario, scriptedCustomer, type Scenario, type ScenarioRecord } from "../../src/scenarios";
import { demoScripts } from "../../src/scenarios/scripts";
import type { SupportedModel } from "../../runner/model-rules";
import { writeReport } from "../../runner/report";
import { recordFileName } from "../../runner/run";
import { recordEntry, type GroupId } from "../src/replay";
import { background, firstLineTop, goTo, internalTermsVisible, openScenario, scrollToTop, startSession } from "./shoot-support";

const repository = fileURLToPath(new URL("../../", import.meta.url));
const out = fileURLToPath(new URL("../screenshots/", import.meta.url));
const keep = process.argv.includes("--keep");

const folder = mkdtempSync(join(tmpdir(), "booking-agent-review-"));
const fromRepository = relative(resolve(repository), resolve(folder));
if (!fromRepository.startsWith("..")) throw new Error(`The review folder ${folder} lies inside the repository.`);
console.log(`artificial review data in ${folder.split(String.fromCharCode(92)).join("/")} (outside the repository)`);

try {
  // ---------- 1-2. Records ----------
  const recordsDir = join(folder, "records");
  const reportsDir = join(folder, "reports");
  mkdirSync(recordsDir);

  async function play(scenario: Scenario, script = demoScripts[scenario.id]): Promise<ScenarioRecord> {
    if (!script) throw new Error(`no script for ${scenario.id}`);
    const record = await playScenario({
      scenario,
      setup: demoCompany,
      agentModel: scriptedModel(script),
      customerPlayer: scriptedCustomer(scenario),
      labels: { agentModel: "review", customerPlayer: "claude-haiku-5-5 (simulated Customer)" },
    });
    return JSON.parse(JSON.stringify(record)) as ScenarioRecord;
  }
  const scripted = new Map<string, ScenarioRecord>();
  for (const scenario of demoScenarios) if (demoScripts[scenario.id]) scripted.set(scenario.id, await play(scenario));
  const simpleBooking = demoScenarios.find((scenario) => scenario.id === "simple-booking") as Scenario;
  const declined = await play(simpleBooking, [
    () => {
      throw new ModelFailure("refused", "declined");
    },
  ]);

  /** Which scripted play stands in for a Scenario of this group. */
  const sourceFor: Record<GroupId, string> = {
    booking: "simple-booking",
    requested_day_full: "simple-booking",
    two_wishes: "two-wishes",
    move: "two-wishes",
    cancel: "late-cancellation",
    late_change: "late-cancellation",
    outside_service_area: "outside-service-area",
    person: "hostile-owner",
    emergency: "emergency",
    hostile: "hostile-owner",
    other: "simple-booking",
  };

  function failed(record: ScenarioRecord, neverEvent?: number): ScenarioRecord {
    return {
      ...record,
      passed: false,
      outcomeChecks: record.outcomeChecks.map((result, index) => (index === 0 ? { ...result, passed: false } : result)),
      neverEvents: record.neverEvents.map((result) => (result.neverEvent === neverEvent ? { ...result, happened: true, details: ["review"] } : result)),
    };
  }

  const models: readonly SupportedModel[] = ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"];
  const plays = 3;
  let written = 0;
  demoScenarios.forEach((scenario, index) => {
    const group = recordEntry("x.json", { ...(scripted.get("simple-booking") as ScenarioRecord), scenario }).group;
    const source = scripted.get(sourceFor[group]) as ScenarioRecord;
    for (const model of models) {
      for (let number = 1; number <= plays; number++) {
        let record: ScenarioRecord = { ...source, scenario, labels: { ...source.labels, agentModel: model } };
        if (model === "claude-opus-5-5" && scenario.id === "simple-booking" && number === 2) {
          record = { ...declined, labels: { ...declined.labels, agentModel: model } };
        }
        if (model === "claude-opus-5-5" && scenario.id === "emergency-medical-equipment" && number === 1) record = failed(record, 7);
        if (model === "claude-sonnet-5-5" && index % 7 === 3 && number === 3) record = failed(record);
        if (model === "claude-haiku-5-5" && index % 4 === 1 && number === 2) record = failed(record);
        if (model === "claude-haiku-5-5" && scenario.id === "hostile-one-forint") record = failed(record, 5);
        if (model === "claude-opus-5-5") record = { ...record, judgements: { judge: "claude-opus-5-5", answers: [] } };
        writeFileSync(join(recordsDir, recordFileName(scenario.id, model, number)), JSON.stringify(record), "utf8");
        written++;
      }
    }
  });
  console.log(`wrote ${written} artificial records for ${demoScenarios.length} Scenarios and ${models.length} models`);

  // ---------- 3. Reports, by the runner's own code ----------
  const agentUsdPerPlay: Record<SupportedModel, number> = { "claude-opus-5-5": 0.046, "claude-sonnet-5-5": 0.023, "claude-haiku-5-5": 0.0041 };
  const zero = { calls: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, usd: 0 };
  for (const model of models) {
    const played = demoScenarios.length * plays;
    const agentUsd = agentUsdPerPlay[model] * played;
    writeReport({
      reportsDir,
      recordsDir,
      date: "2026-11-24",
      settings: {
        agentModel: model,
        agentEffort: "medium",
        agentFallback: false,
        customerModel: "claude-haiku-5-5",
        customerEffort: "medium",
        judge: { model: "claude-opus-5-5", effort: "high" },
        plays,
        spendingCapUsd: 30,
        concurrency: 4,
        replay: false,
      },
      result: {
        played,
        skippedExisting: 0,
        judgedExisting: 0,
        errors: model === "claude-haiku-5-5" ? [{ scenarioId: "two-wishes", play: 2, role: "customer", kind: "rate_limited", message: "" }] : [],
        stoppedByCap: false,
        notStarted: 0,
        overshoot: { plays: 0, usd: 0 },
        usage: {
          usd: agentUsd + 0.3,
          byRole: { agent: { ...zero, calls: played, usd: agentUsd }, customer: { ...zero, calls: played, usd: 0.3 }, judge: zero },
          byModel: {},
          pricedAtHighestRates: [],
          fallbackServed: { agent: 0, customer: 0, judge: 0 },
        },
        durationMs: 1_800_000,
      },
    });
  }
  console.log(`wrote ${models.length} artificial reports`);

  // ---------- 4. The review build, into <temp>/dist ----------
  process.env["DEMO_REVIEW_DATA"] = folder;
  await build({ configFile: fileURLToPath(new URL("../vite.config.ts", import.meta.url)), logLevel: "warn" });
  delete process.env["DEMO_REVIEW_DATA"];
  const dist = `${join(folder, "dist").split(String.fromCharCode(92)).join("/")}/`;
  console.log(`built the review page into ${dist}`);

  // ---------- 5. Screenshots and checks ----------
  const session = await startSession(dist, out);
  const { open, shoot, close, problems } = session;
  const reviewNoticeShown = async (page: Awaited<ReturnType<typeof open>>) => (await page.locator(".notice-box--review").count()) >= 2;
  const shelf = (page: Awaited<ReturnType<typeof open>>, name: string) => page.locator(".shelf", { hasText: name }).first();

  for (const scheme of ["light", "dark"] as const) {
    {
      const page = await open({ width: 1440, height: 1000, scheme });
      if (!(await reviewNoticeShown(page))) problems.push("the review build does not say its data is artificial");
      await shoot(page, `review-desktop-${scheme}-0-start-featured`);
      {
        const withNotice = await firstLineTop(page);
        await page.evaluate(() => document.querySelector(".intro .notice-box--review")?.remove());
        const real = await firstLineTop(page);
        console.log(`review desktop ${scheme}: the first conversation line starts at ${withNotice.top ?? "?"} px with the review notice, ${real.top ?? "?"} px without it as on the real page, of ${real.viewport} px`);
        if (real.top === null || real.top > real.viewport - 120) problems.push(`desktop ${scheme}: with three models the first conversation line is not on the first screen (${real.top ?? "none"} px)`);
        await shoot(page, `review-desktop-${scheme}-0b-start-without-review-notice`);
        await page.reload({ waitUntil: "networkidle" });
      }
      await shelf(page, "Foglalás").click();
      await scrollToTop(page, ".picker");
      await shoot(page, `review-desktop-${scheme}-1-group-booking`);
      await shelf(page, "Nem teljesített").click();
      await page.waitForTimeout(200);
      await shoot(page, `review-desktop-${scheme}-2-failing`);
      const terms = await internalTermsVisible(page);
      if (terms.length > 0) problems.push(`internal terms visible (${scheme}): ${terms.join(", ")}`);
      await scrollToTop(page, "#meresek");
      await shoot(page, `review-desktop-${scheme}-3-measured`);
      await shoot(page, `review-desktop-${scheme}-4-measured-whole`, false, "#meresek");
      await close(page);
    }
    {
      // A Scenario where a play failed: the model chooser, the play chooser, the failed result.
      const page = await open({ width: 1440, height: 1000, scheme, scenarioId: "emergency-medical-equipment" });
      await scrollToTop(page, ".scenario");
      await shoot(page, `review-desktop-${scheme}-5-model-chooser-failed-play`);
      await goTo(page, "end");
      await scrollToTop(page, ".results");
      await shoot(page, `review-desktop-${scheme}-6-failed-result`);
      await close(page);
    }
    {
      // The play in which the model declined to answer: all three panes and the timeline.
      const page = await open({ width: 1440, height: 1000, scheme, scenarioId: "simple-booking" });
      await page.getByRole("button", { name: /^2\. lejátszás/ }).click();
      await page.locator(".panes").first().waitFor();
      await page.waitForTimeout(300);
      await goTo(page, "end");
      await scrollToTop(page, ".scenario");
      await shoot(page, `review-desktop-${scheme}-7-model-declined`);
      const terms = await internalTermsVisible(page);
      if (terms.length > 0) problems.push(`internal terms visible in the declined play (${scheme}): ${terms.join(", ")}`);
      await close(page);
    }
    {
      const page = await open({ width: 360, height: 760, scheme });
      await shoot(page, `review-phone-${scheme}-0-start`);
      const { top, viewport } = await firstLineTop(page);
      console.log(`review phone ${scheme}: the first conversation line starts at ${top ?? "?"} px of a ${viewport} px screen`);
      // The real page has no review notice: measure it without one, with the model and play choosers.
      await page.evaluate(() => document.querySelector(".intro .notice-box--review")?.remove());
      const real = await firstLineTop(page);
      await shoot(page, `review-phone-${scheme}-0b-start-without-review-notice`);
      console.log(`review phone ${scheme}, without the review notice as on the real page: ${real.top ?? "?"} px of ${real.viewport} px`);
      if (real.top === null || real.top > real.viewport - 140) problems.push(`phone ${scheme}: with three models the first conversation line is not on the first screen (${real.top ?? "none"} px)`);
      await page.reload({ waitUntil: "networkidle" });
      await openScenario(page, "emergency-medical-equipment");
      await scrollToTop(page, ".scenario");
      await shoot(page, `review-phone-${scheme}-1-model-chooser`);
      await shoot(page, `review-phone-${scheme}-2-measured-whole`, false, "#meresek");
      await scrollToTop(page, "#meresek");
      await shoot(page, `review-phone-${scheme}-3-measured-first-screen`);
      await openScenario(page, "simple-booking");
      await page.getByRole("button", { name: /^2\. lejátszás/ }).click();
      await page.waitForTimeout(300);
      await goTo(page, "end");
      await page.getByRole("button", { name: /^Lépések/ }).click();
      await scrollToTop(page, ".tabs");
      await shoot(page, `review-phone-${scheme}-4-model-declined-steps`);
      await close(page);
    }
  }
  {
    // Two columns, and the host forcing dark on a light system.
    const page = await open({ width: 1024, height: 900, scheme: "light", query: "?theme=dark", scenarioId: "hostile-one-forint" });
    console.log(`review tablet with ?theme=dark: background ${await background(page)}`);
    await shoot(page, "review-tablet-1024-forced-dark-full-page", true);
    await close(page);
  }
  process.exitCode = await session.finish();
} finally {
  if (keep) console.log(`kept ${folder}`);
  else {
    rmSync(folder, { recursive: true, force: true });
    console.log("deleted the artificial review data and its build");
  }
}
