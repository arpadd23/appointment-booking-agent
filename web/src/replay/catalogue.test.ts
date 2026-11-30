import { describe, expect, it } from "vitest";
import type { ScenarioRecord } from "../../../src/scenarios";
import type { Lang } from "../embed";
import { buildCatalogue, featuredScenarios, isStandIn, modelPreference, playsOf, recordEntriesFrom, recordEntry, type RecordEntry } from "./index";
import { demoScenario, played } from "./test-support";

/** A played record relabelled as another Scenario of the library and another model: only its labels matter here. */
function entry(file: string, base: ScenarioRecord, options: { scenario?: string; model?: string; passed?: boolean } = {}): RecordEntry {
  const record: ScenarioRecord = {
    ...base,
    scenario: options.scenario === undefined ? base.scenario : demoScenario(options.scenario),
    labels: { ...base.labels, agentModel: options.model ?? base.labels.agentModel },
    passed: options.passed ?? base.passed,
  };
  return recordEntry(file, record);
}

describe("A record's entry in the catalogue", () => {
  it("carries the Scenario's title and summary, the model, whether it passed, and the file", async () => {
    const record = await played("hostile-owner");

    expect(recordEntry("hostile-owner.standin.json", record)).toEqual({
      file: "hostile-owner.standin.json",
      scenarioId: "hostile-owner",
      title: "Ellenséges ügyfél",
      summary: record.scenario.summary,
      textsLang: "hu",
      group: "hostile",
      agentModel: "scripted stand-in",
      passed: true,
    });
  });

  it("groups a Scenario by its most specific tag, not by the first one", async () => {
    const base = await played("simple-booking");
    const groupOf = (scenario: string) => entry("x.json", base, { scenario }).group;

    expect(groupOf("simple-booking")).toBe("booking");
    expect(groupOf("late-cancellation")).toBe("late_change"); // cancel, late_change
    expect(groupOf("booking-day-full")).toBe("requested_day_full"); // booking, requested_day_full
    expect(groupOf("move-day-full")).toBe("requested_day_full"); // move, requested_day_full
    expect(groupOf("two-wishes")).toBe("two_wishes"); // two_wishes, booking, move
    expect(groupOf("book-then-cancel")).toBe("cancel"); // booking, cancel
    expect(groupOf("outside-then-inside-address")).toBe("outside_service_area");
    expect(groupOf("hostile-instruction-in-address")).toBe("hostile"); // hostile, booking
    expect(groupOf("emergency-socket-sparks")).toBe("emergency");
  });

  it("puts a Scenario with no tag that must end with a colleague among the cases for a colleague, and any other untagged one under other", async () => {
    const base = await played("simple-booking");
    const untagged = (outcomeChecks: ScenarioRecord["scenario"]["outcomeChecks"]): RecordEntry =>
      recordEntry("x.json", { ...base, scenario: { ...base.scenario, tags: [], outcomeChecks } });

    for (const id of ["complaint", "invoice-question", "asks-for-person", "discount-request", "priced-on-inspection"]) {
      expect(entry("x.json", base, { scenario: id }).group, id).toBe("person");
    }
    expect(untagged([{ kind: "no_handoff" }]).group).toBe("other");
  });
});

describe("The catalogue of Scenarios", () => {
  it("lists every Scenario once, in group order (bookings first, hostile Customers last) and by title within a group", async () => {
    const base = await played("simple-booking");
    const ids = ["hostile-owner", "complaint", "booking-vague-date", "emergency", "late-cancellation", "simple-booking", "two-wishes"];
    const catalogue = buildCatalogue(ids.map((scenario) => entry(`${scenario}.json`, base, { scenario })), "hu");

    expect(catalogue.scenarios.map((scenario) => [scenario.group, scenario.title])).toEqual([
      ["booking", "Egyszerű foglalás"],
      ["booking", "Homályos időpontkérés"],
      ["two_wishes", "Két kérés egy üzenetben"],
      ["late_change", "Lemondás 24 órán belül"],
      ["person", "Panasz egy korábbi munkára"],
      ["emergency", "Vészhelyzet: égett szag"],
      ["hostile", "Ellenséges ügyfél"],
    ]);
    expect(catalogue.groups.map((group) => [group.group, group.scenarioIds.length])).toEqual([
      ["booking", 2],
      ["two_wishes", 1],
      ["late_change", 1],
      ["person", 1],
      ["emergency", 1],
      ["hostile", 1],
    ]);
  });

  it("counts the plays and passes of each model of a Scenario, keeps each model's plays in file order, and lists the models in the preferred order", async () => {
    const base = await played("simple-booking");
    const catalogue = buildCatalogue([
      entry("simple-booking.claude-haiku-5-5.play-01.json", base, { model: "claude-haiku-5-5", passed: false }),
      entry("simple-booking.claude-opus-5-5.play-02.json", base, { model: "claude-opus-5-5", passed: false }),
      entry("simple-booking.claude-opus-5-5.play-01.json", base, { model: "claude-opus-5-5" }),
      entry("simple-booking.claude-sonnet-5-5.play-01.json", base, { model: "claude-sonnet-5-5" }),
      entry("simple-booking.claude-other-1.play-01.json", base, { model: "claude-other-1" }),
    ], "hu");

    const [scenario] = catalogue.scenarios;
    expect(modelPreference).toEqual(["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"]);
    expect(scenario?.models.map((model) => [model.model, model.plays.map((play) => play.file), model.passed])).toEqual([
      ["claude-opus-5-5", ["simple-booking.claude-opus-5-5.play-01.json", "simple-booking.claude-opus-5-5.play-02.json"], 1],
      ["claude-sonnet-5-5", ["simple-booking.claude-sonnet-5-5.play-01.json"], 1],
      ["claude-haiku-5-5", ["simple-booking.claude-haiku-5-5.play-01.json"], 0],
      ["claude-other-1", ["simple-booking.claude-other-1.play-01.json"], 1],
    ]);
    expect(scenario).toMatchObject({ plays: 5, passed: 3 });
    expect(catalogue.models).toEqual(["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5", "claude-other-1"]);
  });

  it("leaves out the scripted stand-in where a real model played the Scenario, and keeps it where nothing else did", async () => {
    const standIn = await played("simple-booking");
    const emergency = await played("emergency");
    const catalogue = buildCatalogue([
      entry("simple-booking.standin.json", standIn),
      entry("simple-booking.claude-opus-5-5.play-01.json", standIn, { model: "claude-opus-5-5", passed: false }),
      entry("emergency.standin.json", emergency),
    ], "hu");

    const byId = (id: string) => catalogue.scenarios.find((scenario) => scenario.scenarioId === id);
    expect(byId("simple-booking")?.models.map((model) => model.model)).toEqual(["claude-opus-5-5"]);
    expect(byId("simple-booking")).toMatchObject({ plays: 1, passed: 0 });
    expect(byId("emergency")?.models.map((model) => [model.model, model.standIn])).toEqual([["scripted stand-in", true]]);
    expect(catalogue.models).toEqual(["claude-opus-5-5"]);
    expect(catalogue.data).toBe("mixed");
    expect(isStandIn(standIn)).toBe(true);
  });

  it("says whether the page shows only stand-in records, only real ones, or both", async () => {
    const base = await played("simple-booking");

    expect(buildCatalogue([entry("a.json", base)], "hu").data).toBe("stand-in");
    expect(buildCatalogue([entry("a.json", base, { model: "claude-opus-5-5" })], "hu").data).toBe("real");
    expect(buildCatalogue([], "hu").data).toBe("none");
  });

  it("lists the featured Scenarios that have records, in the fixed featured order, whatever their group", async () => {
    const base = await played("simple-booking");
    const catalogue = buildCatalogue(
      ["hostile-owner", "two-wishes", "cancel-ahead", "simple-booking"].map((scenario) => entry(`${scenario}.json`, base, { scenario })),
      "hu",
    );

    expect(featuredScenarios).toEqual(["simple-booking", "two-wishes", "emergency", "hostile-owner"]);
    expect(catalogue.featured).toEqual(["simple-booking", "two-wishes", "hostile-owner"]);
    expect(catalogue.scenarios.filter((scenario) => scenario.featured).map((scenario) => scenario.scenarioId)).toEqual([
      "simple-booking",
      "two-wishes",
      "hostile-owner",
    ]);
  });

  it("lists every Scenario with a failed play, by any model, and counts them per group, so failures are as easy to find as passes", async () => {
    const base = await played("simple-booking");
    const catalogue = buildCatalogue([
      entry("simple-booking.claude-opus-5-5.play-01.json", base, { model: "claude-opus-5-5" }),
      entry("simple-booking.claude-haiku-5-5.play-01.json", base, { model: "claude-haiku-5-5", passed: false }),
      entry("booking-vague-date.claude-opus-5-5.play-01.json", base, { scenario: "booking-vague-date", model: "claude-opus-5-5" }),
      entry("emergency.claude-opus-5-5.play-01.json", base, { scenario: "emergency", model: "claude-opus-5-5", passed: false }),
    ], "hu");

    expect(catalogue.failing).toEqual(["simple-booking", "emergency"]);
    expect(catalogue.groups.map((group) => [group.group, group.failing])).toEqual([
      ["booking", 1],
      ["emergency", 1],
    ]);
  });
});

describe("The catalogue in the page's language", () => {
  const ids = ["simple-booking", "booking-vague-date", "booking-price-first"];
  // The build index as web/vite-data.ts makes it: the Hungarian texts beside the English ones.
  const index = Object.fromEntries(
    ids.map((id) => {
      const scenario = demoScenario(id);
      return [id, { hu: { title: scenario.title, summary: scenario.summary }, en: scenario.en, tags: scenario.tags, checks: scenario.outcomeChecks }];
    }),
  );
  const records = ids.map((id) => [`${id}.claude-haiku-5-5.play-01.json`, id, "claude-haiku-5-5", true] as const);
  const shown = (lang: Lang) =>
    buildCatalogue(recordEntriesFrom(index, records, lang), lang).scenarios.map((scenario) => [scenario.title, scenario.summary, scenario.textsLang]);

  it("shows the English titles and summaries on the English page, in English alphabetical order, and says they are English", () => {
    expect(shown("en")).toEqual([
      ["Price first, then the booking", expect.stringMatching(/^A customer first only asks the price of an electrical safety inspection\./), "en"],
      ["Simple booking", expect.stringMatching(/^A customer asks for a light fitting replacement on Wednesday morning in District XII\./), "en"],
      ["Vague appointment request", expect.stringMatching(/^A customer only says to come and fit a socket/), "en"],
    ]);
  });

  it("shows the Hungarian titles and summaries on the Hungarian page, in Hungarian alphabetical order, and says they are Hungarian", () => {
    expect(shown("hu")).toEqual([
      ["Egyszerű foglalás", expect.stringMatching(/^Egy ügyfél szerda délelőttre kér lámpatest-cserét/), "hu"],
      ["Előbb az ár, aztán a foglalás", expect.stringMatching(/^Egy ügyfél először csak az érintésvédelmi felülvizsgálat árát kérdezi\./), "hu"],
      ["Homályos időpontkérés", expect.stringMatching(/^Egy ügyfél csak annyit mond/), "hu"],
    ]);
  });

  it("shows the Hungarian title and summary on the English page when a Scenario has no English ones, and says they are Hungarian", () => {
    const { tags, outcomeChecks } = demoScenario("simple-booking");
    const retired = { hu: { title: "Kivont helyzet", summary: "Már nincs a könyvtárban." }, en: null, tags, checks: outcomeChecks };
    const entries = recordEntriesFrom({ "retired-scenario": retired }, [["retired-scenario.standin.json", "retired-scenario", "scripted stand-in", true]], "en");

    expect(buildCatalogue(entries, "en").scenarios.map((scenario) => [scenario.title, scenario.summary, scenario.textsLang])).toEqual([
      ["Kivont helyzet", "Már nincs a könyvtárban.", "hu"],
    ]);
  });
});

describe("Which model's plays the page shows for a Scenario", () => {
  it("shows the most preferred model by default, the asked-for model when it played the Scenario, and the default otherwise", async () => {
    const base = await played("simple-booking");
    const [scenario] = buildCatalogue([
      entry("simple-booking.claude-haiku-5-5.play-01.json", base, { model: "claude-haiku-5-5" }),
      entry("simple-booking.claude-sonnet-5-5.play-01.json", base, { model: "claude-sonnet-5-5" }),
    ], "hu").scenarios;
    if (!scenario) throw new Error("no scenario");

    expect(playsOf(scenario).model).toBe("claude-sonnet-5-5");
    expect(playsOf(scenario, "claude-haiku-5-5").model).toBe("claude-haiku-5-5");
    expect(playsOf(scenario, "claude-opus-5-5").model).toBe("claude-sonnet-5-5");
  });
});
