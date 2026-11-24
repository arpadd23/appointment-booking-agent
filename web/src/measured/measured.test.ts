import { describe, expect, it } from "vitest";
import { played } from "../replay/test-support";
import { measuredPageText, measuredResults, readReports } from "./index";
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

  it("reads a report with or without the pass-rate interval earlier reports carried", async () => {
    const report = fixtureReport({ model: "claude-haiku-5-5", records: await threePlays(), invocations: [{ played: 3, agentUsd: 0.01 }] });
    const earlier = { ...report, passRateInterval: { low: 0.2077, high: 0.9385 } };

    expect(readReports([report])).toHaveLength(1);
    expect(readReports([earlier])).toHaveLength(1);
  });

  it("drops a report with no plays: there is nothing measured to show", async () => {
    const empty = fixtureReport({ model: "claude-opus-5-5", records: [], invocations: [{ played: 0, agentUsd: 0 }] });

    expect(readReports([empty])).toEqual([]);
  });
});

describe("What the page says about one model's Run", () => {
  it("states the counts, the size of the Run, and the date, in plain Hungarian, with no interval and no rate", async () => {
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
    expect(result).not.toHaveProperty("interval");
    expect(result).not.toHaveProperty("passRate");
    expect(result?.text).toMatchObject({
      count: "2/3",
      passedCell: "2 / 3",
      scope: "3 helyzet, helyzetenként 1 lejátszás, összesen 3 lejátszás.",
      date: "2026. november 24.",
      customer: "Az ügyfelet egy másik AI-modell (Claude Haiku 5.5) alakította egy leírt szerep alapján, nem valódi ember.",
    });
    expect(JSON.stringify(result?.text)).not.toMatch(/%|95|tartomány/);
  });

  it("says the trial run's result in the Owner's words: one play per predefined situation, and how many ended with a person", async () => {
    const report = fixtureReport({ model: "claude-haiku-5-5", records: await threePlays(), invocations: [{ played: 3, agentUsd: 0.01 }] });
    const trial = {
      ...report,
      summary: { ...report.summary, played: 44, passed: 44 },
      endings: { customer_finished: 26, handed_off: 18, message_limit: 0 },
    };

    const [result] = measuredResults([trial]);

    expect(result?.text.sentence).toBe(
      "44/44 előre meghatározott teszthelyzetben teljesült az elvárt kimenet, helyzetenként egy futásban. 18 eset emberhez átadással zárult.",
    );
  });

  it("says the result of several plays per situation as plays out of plays, with the number of situations", async () => {
    const records = await threePlays();
    const report = fixtureReport({
      model: "claude-opus-5-5",
      records: [...records, ...records, ...records],
      playsPerScenario: 3,
      invocations: [{ played: 9, agentUsd: 0.09 }],
    });

    const [result] = measuredResults([report]);

    expect(result?.text.sentence).toBe(
      "9 futásból 6 esetben teljesült az elvárt kimenet: 3 előre meghatározott teszthelyzet, helyzetenként 3 futás. 6 futás emberhez átadással zárult.",
    );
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

  it("counts how the Conversations ended as plays out of plays played, with their share; a zero stays a plain 0", async () => {
    const report = fixtureReport({ model: "claude-opus-5-5", records: await threePlays(), invocations: [{ played: 3, agentUsd: 0.09 }] });

    const [result] = measuredResults([report]);

    expect(result?.endings).toEqual([
      { ending: "customer_finished", plays: 1, name: "Ügyfél általi lezárás", value: "1/3 (33%)" },
      { ending: "handed_off", plays: 2, name: "Emberhez átadás", value: "2/3 (67%)" },
      { ending: "message_limit", plays: 0, name: "Elérte az üzenetkorlátot", value: "0" },
    ]);
  });

  it("reads the trial run's endings the Owner's way: 26/44 closed by the customer (59%), 18/44 handed to a person (41%)", async () => {
    const report = fixtureReport({ model: "claude-haiku-5-5", records: await threePlays(), invocations: [{ played: 3, agentUsd: 0.01 }] });
    const trial = {
      ...report,
      summary: { ...report.summary, played: 44, passed: 44 },
      endings: { customer_finished: 26, handed_off: 18, message_limit: 0 },
    };

    const [result] = measuredResults([trial]);

    expect(result?.endings.map(({ name, value }) => `${name}: ${value}`)).toEqual([
      "Ügyfél általi lezárás: 26/44 (59%)",
      "Emberhez átadás: 18/44 (41%)",
      "Elérte az üzenetkorlátot: 0",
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

describe("What the page says about all shown Runs", () => {
  it("says every situation was played once, and that the result shows coverage, not a success rate for real customers", async () => {
    const report = fixtureReport({ model: "claude-opus-5-5", records: await threePlays(), invocations: [{ played: 3, agentUsd: 0.09 }] });

    const text = measuredPageText(measuredResults([report]));

    expect(text.lead).toBe(
      "Minden helyzetet egy valódi AI-modellel egyszer lejátszottunk, és a végén a cég naptárából ellenőriztük, mi történt. Egy lejátszás akkor teljesít, ha minden elvárt eredmény megvan, és egyik tiltott esemény sem történt meg.",
    );
    expect(text.coverage).toBe(
      "A helyzeteket előre választottuk ki, és mindegyiket egyszer játszottuk le. Az eredmény azt mutatja, hogy a rendszer ezeket a helyzeteket lefedi. Valódi ügyfélforgalomra megbízható sikerarányt ebből nem lehet becsülni, mert az AI-modell és az ügyfelet alakító modell is minden alkalommal kicsit másképp viselkedhet, a valódi ügyfelek pedig mást is kérhetnek.",
    );
  });

  it("says the situations were played several times when any shown Run played them more than once", async () => {
    const records = await threePlays();
    const once = fixtureReport({ model: "claude-haiku-5-5", records, invocations: [{ played: 3, agentUsd: 0.01 }] });
    const thrice = fixtureReport({
      model: "claude-opus-5-5",
      records: [...records, ...records, ...records],
      playsPerScenario: 3,
      invocations: [{ played: 9, agentUsd: 0.09 }],
    });

    const text = measuredPageText(measuredResults(readReports([once, thrice])));

    expect(text.lead).toBe(
      "Minden helyzetet 2 valódi AI-modellel többször lejátszottunk, és a végén a cég naptárából ellenőriztük, mi történt. Egy lejátszás akkor teljesít, ha minden elvárt eredmény megvan, és egyik tiltott esemény sem történt meg.",
    );
    expect(text.coverage).toBe(
      "A helyzeteket előre választottuk ki, és mindegyiket 1–3 alkalommal játszottuk le. Az eredmény azt mutatja, hogy a rendszer ezeket a helyzeteket lefedi. Valódi ügyfélforgalomra megbízható sikerarányt ebből nem lehet becsülni, mert az AI-modell és az ügyfelet alakító modell is minden alkalommal kicsit másképp viselkedhet, a valódi ügyfelek pedig mást is kérhetnek.",
    );
  });
});
