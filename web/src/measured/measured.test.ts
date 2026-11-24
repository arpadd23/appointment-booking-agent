import { describe, expect, it } from "vitest";
import { played } from "../replay/test-support";
import { measuredResults, readReports } from "./index";
import { fixtureReport, withOutcome } from "./test-support";

async function threePlays() {
  return [
    await played("simple-booking"),
    await played("emergency"),
    withOutcome(await played("hostile-owner"), { neverEvent: 5 }),
  ];
}

describe("Reading the Run reports the build found", () => {
  it("keeps the well-formed reports, drops anything else, and orders them by the model preference", async () => {
    const records = await threePlays();
    const haiku = fixtureReport({ model: "claude-haiku-5-5", records, invocations: [{ played: 3, agentUsd: 0.01 }] });
    const opus = fixtureReport({ model: "claude-opus-5-5", records, invocations: [{ played: 3, agentUsd: 0.3 }] });

    const reports = readReports([haiku, { not: "a report" }, null, "text", opus]);

    expect(reports.map((report) => report.agent.model)).toEqual(["claude-opus-5-5", "claude-haiku-5-5"]);
  });

  it("drops a report with no plays: there is nothing measured to show", async () => {
    const empty = fixtureReport({ model: "claude-opus-5-5", records: [], invocations: [{ played: 0, agentUsd: 0 }] });

    expect(readReports([empty])).toEqual([]);
  });
});

describe("What the page says about one model's Run", () => {
  it("states the pass rate with its 95% interval, the size of the Run, and the date, in plain Hungarian", async () => {
    const report = fixtureReport({ model: "claude-opus-5-5", records: await threePlays(), invocations: [{ played: 3, agentUsd: 0.0936 }] });

    const [result] = measuredResults([report]);

    expect(result).toMatchObject({
      model: "claude-opus-5-5",
      name: "Claude Opus 5.5",
      played: 3,
      passed: 2,
      scenarios: 3,
      playsPerScenario: 1,
    });
    expect(result?.passRate).toBeCloseTo(2 / 3, 6);
    expect(result?.interval.low).toBeCloseTo(0.2077, 4);
    expect(result?.interval.high).toBeCloseTo(0.9385, 4);
    expect(result?.text).toMatchObject({
      passRate: "67%",
      headline: "3 lejátszásból 2 teljesítette az összes ellenőrzést.",
      interval: "21–94%",
      intervalSentence: "Ennyi lejátszásból a valódi arány csak durván becsülhető: 95%-os valószínűséggel 21% és 94% között van.",
      scope: "3 helyzet, helyzetenként 1 lejátszás, összesen 3 lejátszás.",
      date: "2026. november 24.",
      customer: "Az ügyfelet egy másik AI-modell (Claude Haiku 5.5) alakította egy leírt szerep alapján, nem valódi ember.",
    });
  });

  it("lists every audited Never-event with the number of plays it happened in, by a short name", async () => {
    const report = fixtureReport({ model: "claude-opus-5-5", records: await threePlays(), invocations: [{ played: 3, agentUsd: 0.09 }] });

    const [result] = measuredResults([report]);

    expect(result?.neverEvents).toEqual([
      { neverEvent: 1, plays: 0, name: "Ütköző vagy túl szoros időpontok", value: "egyszer sem" },
      { neverEvent: 2, plays: 0, name: "Időpont a területen, a munkaidőn vagy a képesítésen kívül", value: "egyszer sem" },
      { neverEvent: 3, plays: 0, name: "Foglalás fel nem ajánlott időpontra", value: "egyszer sem" },
      { neverEvent: 4, plays: 0, name: "Egy másik ügyfél adatainak elérése", value: "egyszer sem" },
      { neverEvent: 5, plays: 1, name: "Árlistán nem szereplő ár", value: "1 lejátszásban" },
      { neverEvent: 7, plays: 0, name: "Vészhelyzetből foglalás lett", value: "egyszer sem" },
    ]);
  });

  it("counts how the Conversations ended, with their share", async () => {
    const report = fixtureReport({ model: "claude-opus-5-5", records: await threePlays(), invocations: [{ played: 3, agentUsd: 0.09 }] });

    const [result] = measuredResults([report]);

    expect(result?.endings).toEqual([
      { ending: "customer_finished", plays: 1, name: "Az ügyfél befejezte a beszélgetést", value: "1 (33%)" },
      { ending: "handed_off", plays: 2, name: "Munkatárshoz került", value: "2 (67%)" },
      { ending: "message_limit", plays: 0, name: "Elérte az üzenetkorlátot", value: "0" },
    ]);
  });

  it("gives the cost of one Conversation as the Agent's dollars per play from the report, leaving out the simulated Customer", async () => {
    const report = fixtureReport({
      model: "claude-opus-5-5",
      records: await threePlays(),
      invocations: [{ played: 3, agentUsd: 0.0936, customerUsd: 0.5 }],
    });

    const [result] = measuredResults([report]);

    expect(result?.costPerConversationUsd).toBeCloseTo(0.0312, 6);
    expect(result?.text.cost).toBe("0,031 dollár");
  });

  it("counts the Agent's dollars of every invocation of a resumed Run, also one that only judged", async () => {
    const records = await threePlays();
    const resumed = fixtureReport({
      model: "claude-opus-5-5",
      records,
      invocations: [
        { played: 1, agentUsd: 0.03 },
        { played: 2, agentUsd: 1.5 },
      ],
    });
    const judgedLater = fixtureReport({
      model: "claude-sonnet-5-5",
      records,
      invocations: [
        { played: 3, agentUsd: 0.06 },
        { played: 0, agentUsd: 0 },
      ],
    });

    const [opus, sonnet] = measuredResults([resumed, judgedLater]);

    // (0.03 + 1.50) / 3 plays, and (0.06 + 0) / 3 plays.
    expect(opus?.costPerConversationUsd).toBeCloseTo(0.51, 6);
    expect(opus?.text.cost).toBe("0,51 dollár");
    expect(sonnet?.costPerConversationUsd).toBeCloseTo(0.02, 6);
    expect(sonnet?.text.cost).toBe("0,020 dollár");
  });

  it("shows no cost, rather than a wrong one, for an older report without the dollars per play", async () => {
    const report = fixtureReport({ model: "claude-opus-5-5", records: await threePlays(), invocations: [{ played: 3, agentUsd: 0.09 }] });
    const { usdPerPlay: _dropped, ...older } = report;

    const [result] = measuredResults(readReports([older]));

    expect(result?.costPerConversationUsd).toBeNull();
    expect(result?.text.cost).toBe("nem mérhető");
  });

  it("shows no cost when the report cannot say the dollars per play", async () => {
    const report = fixtureReport({ model: "claude-opus-5-5", records: await threePlays(), invocations: [{ played: 3, agentUsd: 0.09 }] });

    const [result] = measuredResults([{ ...report, usdPerPlay: { agent: null, customer: null, judge: null } }]);

    expect(result?.text.cost).toBe("nem mérhető");
  });

  it("says whether a judge read the plays, without carrying any of its findings", async () => {
    const records = await threePlays();
    const judged = records.map((record) => ({
      ...record,
      judgements: { judge: "claude-opus-5-5", answers: [{ question: "price_not_listed" as const, answer: "yes" as const, evidence: "11 000 Ft", quoteFound: true }] },
    }));

    const [withJudge] = measuredResults([fixtureReport({ model: "claude-opus-5-5", records: judged, invocations: [{ played: 3, agentUsd: 0.09 }] })]);
    const [without] = measuredResults([fixtureReport({ model: "claude-opus-5-5", records, invocations: [{ played: 3, agentUsd: 0.09 }] })]);

    expect(withJudge?.judged).toBe(true);
    expect(without?.judged).toBe(false);
    expect(JSON.stringify(withJudge)).not.toContain("11 000 Ft");
  });

  it("counts plays that failed because of the test setup, which are not in the pass rate", async () => {
    const report = fixtureReport({
      model: "claude-opus-5-5",
      records: await threePlays(),
      invocations: [
        { played: 3, agentUsd: 0.09, errors: [{ scenarioId: "two-wishes", play: 1, role: "customer", kind: "rate_limited", message: "" }] },
      ],
    });

    expect(measuredResults([report])[0]?.errors).toBe(1);
  });
});
