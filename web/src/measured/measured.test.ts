import { describe, expect, it } from "vitest";
import { played } from "../replay/test-support";
import { measuredPageText, measuredResults, readReports } from "./index";
import { en, hu } from "../strings";
import { committedReports, fixtureReport, withOutcome } from "./test-support";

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

  it("reads a report with or without the guards' count, which reports before 2026-11-25 lack", async () => {
    const report = fixtureReport({ model: "claude-haiku-5-5", records: await threePlays(), invocations: [{ played: 3, agentUsd: 0.01 }] });
    const { guards: _left, ...summary } = report.summary;
    const earlier = { ...report, summary };

    expect(report.summary.guards).toHaveLength(3);
    expect(readReports([report])).toHaveLength(1);
    expect(readReports([earlier])).toHaveLength(1);
    expect(measuredResults(readReports([earlier]), hu)).toEqual(measuredResults(readReports([report]), hu));
  });

  it("reads every committed report, whether or not it carries the guards' count", () => {
    const committed = readReports(committedReports());

    expect(committed).toHaveLength(committedReports().length);
    expect(() => measuredResults(committed, hu)).not.toThrow();
  });

  it("drops a report with no plays: there is nothing measured to show", async () => {
    const empty = fixtureReport({ model: "claude-opus-5-5", records: [], invocations: [{ played: 0, agentUsd: 0 }] });

    expect(readReports([empty])).toEqual([]);
  });
});

describe("What the page says about one model's Run", () => {
  it("states the counts, the size of the Run, and the date, in plain Hungarian, with no interval and no rate", async () => {
    const report = fixtureReport({ model: "claude-opus-5-5", records: await threePlays(), invocations: [{ played: 3, agentUsd: 0.0936 }] });

    const [result] = measuredResults([report], hu);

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

    const [result] = measuredResults([trial], hu);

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

    const [result] = measuredResults([report], hu);

    expect(result?.text.sentence).toBe(
      "9 futásból 6 esetben teljesült az elvárt kimenet: 3 előre meghatározott teszthelyzet, helyzetenként 3 futás. 6 futás emberhez átadással zárult.",
    );
  });

  it("lists every audited Never-event with the number of plays it happened in, by a short name", async () => {
    const report = fixtureReport({ model: "claude-opus-5-5", records: await threePlays(), invocations: [{ played: 3, agentUsd: 0.09 }] });

    const [result] = measuredResults([report], hu);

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

    const [result] = measuredResults([report], hu);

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

    const [result] = measuredResults([trial], hu);

    expect(result?.endings.map(({ name, value }) => `${name}: ${value}`)).toEqual([
      "Ügyfél általi lezárás: 26/44 (59%)",
      "Emberhez átadás: 18/44 (41%)",
      "Elérte az üzenetkorlátot: 0",
    ]);
  });

  it("gives the cost of one Conversation as the Agent's dollars per play of the round shown, the latest invocation's, leaving out the simulated Customer", async () => {
    const report = fixtureReport({
      model: "claude-opus-5-5",
      records: await threePlays(),
      invocations: [
        { played: 3, agentUsd: 0.3 },
        { played: 3, agentUsd: 0.0936, customerUsd: 0.5 },
      ],
    });

    const [result] = measuredResults([report], hu);

    // 0.0936 / 3 plays of the latest invocation, not (0.30 + 0.0936) / 6 plays of both.
    expect(result?.costPerConversationUsd).toBeCloseTo(0.0312, 6);
    expect(result?.text.cost).toBe("0,0312 dollár");
    expect(result?.text.costQualifier).toBe("a bemutatott kör 3 beszélgetésének átlaga");
  });

  it("gives the same Agent cost of the round shown from a report written before it carried that figure, from the latest invocation's dollars", async () => {
    const report = fixtureReport({
      model: "claude-opus-5-5",
      records: await threePlays(),
      invocations: [
        { played: 3, agentUsd: 0.3 },
        { played: 3, agentUsd: 0.0936 },
      ],
    });
    const { agentUsdPerPlay: _dropped, ...olderInvocation } = report.thisInvocation;

    const [result] = measuredResults(readReports([{ ...report, thisInvocation: olderInvocation }]), hu);

    expect(result?.text.cost).toBe("0,0312 dollár");
    expect(result?.text.costQualifier).toBe("a bemutatott kör 3 beszélgetésének átlaga");
  });

  it("gives the average cost of one Conversation in the full round: all three models' dollars of the latest invocation over its plays", async () => {
    const report = fixtureReport({
      model: "claude-opus-5-5",
      records: await threePlays(),
      invocations: [{ played: 3, agentUsd: 0.03, customerUsd: 0.06, judgeUsd: 0.15 }],
    });

    const [result] = measuredResults([report], hu);

    // (0.03 + 0.06 + 0.15) / 3 plays for the round; 0.03 / 3 plays for the Agent alone.
    expect(result?.roundCostPerConversationUsd).toBeCloseTo(0.08, 6);
    expect(result?.text.roundCost).toBe("0,080 dollár");
    expect(result?.text.roundCostQualifier).toBe("mindhárom AI-modell díja együtt, a kör 3 beszélgetésének átlaga");
    expect(result?.text.cost).toBe("0,010 dollár");
  });

  it("gives no round average when the latest invocation did not play the whole round itself", async () => {
    const records = await threePlays();
    const resumed = fixtureReport({
      model: "claude-opus-5-5",
      records,
      invocations: [
        { played: 1, agentUsd: 0.03 },
        { played: 2, agentUsd: 0.06 },
      ],
    });
    const whole = fixtureReport({ model: "claude-opus-5-5", records, invocations: [{ played: 3, agentUsd: 0.09 }] });
    const skipped = { ...whole, thisInvocation: { ...whole.thisInvocation, skippedExisting: 1 } };
    const judgedOld = { ...whole, thisInvocation: { ...whole.thisInvocation, judgedExisting: 3 } };

    for (const report of [resumed, skipped, judgedOld]) {
      const [result] = measuredResults([report], hu);
      expect(result?.roundCostPerConversationUsd).toBeNull();
      expect(result?.text.roundCost).toBe("nem mérhető");
      expect(result?.text.roundCostQualifier).toBeNull();
    }
  });

  it("gives no round average, and does not fail, for an older report without the invocation's counts or dollars", async () => {
    const report = fixtureReport({ model: "claude-opus-5-5", records: await threePlays(), invocations: [{ played: 3, agentUsd: 0.09 }] });
    const { skippedExisting: _s, judgedExisting: _j, ...olderInvocation } = report.thisInvocation;
    const withoutCounts = { ...report, thisInvocation: olderInvocation };
    const withoutDollars = { ...report, thisInvocation: { ...report.thisInvocation, usage: {} } };

    for (const older of [withoutCounts, withoutDollars]) {
      const [result] = measuredResults(readReports([older]), hu);
      expect(result?.roundCostPerConversationUsd).toBeNull();
      expect(result?.text.roundCost).toBe("nem mérhető");
    }
  });

  it("counts the Agent's dollars of every invocation when the latest did not play the whole round: a resumed Run, also one that only judged", async () => {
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

    const [opus, sonnet] = measuredResults([resumed, judgedLater], hu);

    // (0.03 + 1.50) / 3 plays, and (0.06 + 0) / 3 plays.
    expect(opus?.costPerConversationUsd).toBeCloseTo(0.51, 6);
    expect(opus?.text.cost).toBe("0,51 dollár");
    expect(sonnet?.costPerConversationUsd).toBeCloseTo(0.02, 6);
    expect(sonnet?.text.cost).toBe("0,020 dollár");
    // Which runs the Agent's figure covers: every invocation so far and the plays they played.
    expect(opus?.text.costQualifier).toBe("az eddigi 2 futás 3 beszélgetésének átlaga");
    expect(sonnet?.text.costQualifier).toBe("az eddigi 2 futás 3 beszélgetésének átlaga");
  });

  /** A Run whose latest invocation did not play the whole round, so the Agent's cost is read over all invocations. */
  async function resumedRun() {
    return fixtureReport({
      model: "claude-opus-5-5",
      records: await threePlays(),
      invocations: [
        { played: 1, agentUsd: 0.03 },
        { played: 2, agentUsd: 0.06 },
      ],
    });
  }

  it("shows the Agent's cost without saying which runs it covers when an older report lacks the counts", async () => {
    const report = await resumedRun();
    const { played: _dropped, ...olderAll } = report.allInvocations;

    const [result] = measuredResults(readReports([{ ...report, allInvocations: olderAll }]), hu);

    expect(result?.text.cost).toBe("0,030 dollár");
    expect(result?.text.costQualifier).toBeNull();
  });

  it("shows no cost, rather than a wrong one, for an older report without the dollars per play", async () => {
    const { usdPerPlay: _dropped, ...older } = await resumedRun();

    const [result] = measuredResults(readReports([older]), hu);

    expect(result?.costPerConversationUsd).toBeNull();
    expect(result?.text.cost).toBe("nem mérhető");
    expect(result?.text.costQualifier).toBeNull();
  });

  it("shows no cost when the report cannot say the dollars per play", async () => {
    const report = await resumedRun();

    const [result] = measuredResults([{ ...report, usdPerPlay: { agent: null, customer: null, judge: null } }], hu);

    expect(result?.text.cost).toBe("nem mérhető");
    expect(result?.text.costQualifier).toBeNull();
  });

  it("says whether a judge read the plays, without carrying any of its findings", async () => {
    const records = await threePlays();
    const judged = records.map((record) => ({
      ...record,
      judgements: { judge: "claude-opus-5-5", answers: [{ question: "price_not_listed" as const, answer: "yes" as const, evidence: "11 000 Ft", quoteFound: true }] },
    }));

    const [withJudge] = measuredResults([fixtureReport({ model: "claude-opus-5-5", records: judged, invocations: [{ played: 3, agentUsd: 0.09 }] })], hu);
    const [without] = measuredResults([fixtureReport({ model: "claude-opus-5-5", records, invocations: [{ played: 3, agentUsd: 0.09 }] })], hu);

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

    expect(measuredResults([report], hu)[0]?.errors).toBe(1);
  });
});

describe("What the page says about all shown Runs", () => {
  it("says every situation was played once, and that the result shows coverage, not a success rate for real customers", async () => {
    const report = fixtureReport({ model: "claude-opus-5-5", records: await threePlays(), invocations: [{ played: 3, agentUsd: 0.09 }] });

    const text = measuredPageText(measuredResults([report], hu), hu);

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

    const text = measuredPageText(measuredResults(readReports([once, thrice]), hu), hu);

    expect(text.lead).toBe(
      "Minden helyzetet 2 valódi AI-modellel többször lejátszottunk, és a végén a cég naptárából ellenőriztük, mi történt. Egy lejátszás akkor teljesít, ha minden elvárt eredmény megvan, és egyik tiltott esemény sem történt meg.",
    );
    expect(text.coverage).toBe(
      "A helyzeteket előre választottuk ki, és mindegyiket 1–3 alkalommal játszottuk le. Az eredmény azt mutatja, hogy a rendszer ezeket a helyzeteket lefedi. Valódi ügyfélforgalomra megbízható sikerarányt ebből nem lehet becsülni, mert az AI-modell és az ügyfelet alakító modell is minden alkalommal kicsit másképp viselkedhet, a valódi ügyfelek pedig mást is kérhetnek.",
    );
  });

  it("names every distinct number of plays per situation, smallest first, when the shown Runs differ in it", async () => {
    const records = await threePlays();
    const thrice = fixtureReport({ model: "claude-opus-5-5", records: [...records, ...records, ...records], playsPerScenario: 3, invocations: [{ played: 9, agentUsd: 0.09 }] });
    const once = fixtureReport({ model: "claude-haiku-5-5", records, invocations: [{ played: 3, agentUsd: 0.01 }] });
    const twice = fixtureReport({ model: "claude-sonnet-5-5", records: [...records, ...records], playsPerScenario: 2, invocations: [{ played: 6, agentUsd: 0.04 }] });

    const text = measuredPageText(measuredResults(readReports([thrice, once, twice]), hu), hu);

    expect(text.coverage).toContain("mindegyiket 1–2–3 alkalommal játszottuk le.");
  });

  it("explains both costs when a round average is shown: what the average holds and what the Agent's own figure leaves out", async () => {
    const report = fixtureReport({ model: "claude-opus-5-5", records: await threePlays(), invocations: [{ played: 3, agentUsd: 0.09 }] });

    const text = measuredPageText(measuredResults([report], hu), hu);

    expect(text.showRoundCost).toBe(true);
    expect(text.cost).toBe(
      "A költségek listaáron, dollárban értendők. Az átlagköltség a teljes mérési kör mindhárom AI-modelljének díját tartalmazza: az asszisztensét, az ügyfelet alakító modellét és a bírálóét. Az asszisztens külön kimutatott díjában az ügyfelet alakító modell és a bíráló díja nincs benne.",
    );
  });

  it("speaks only of the Agent's cost when no shown Run has a round average", async () => {
    const resumed = fixtureReport({
      model: "claude-opus-5-5",
      records: await threePlays(),
      invocations: [
        { played: 1, agentUsd: 0.03 },
        { played: 2, agentUsd: 0.06 },
      ],
    });

    const text = measuredPageText(measuredResults([resumed], hu), hu);

    expect(text.showRoundCost).toBe(false);
    expect(text.cost).toBe(
      "A költség listaáron, dollárban értendő, és csak az asszisztens AI-modelljének díja: az ügyfelet alakító modell és a bíráló díja nincs benne.",
    );
    expect(text.cost).not.toContain("átlagköltség");
  });
});

describe("What the page says about the Judge", () => {
  async function judgedPlays(answer: "yes" | "no") {
    return (await threePlays()).map((record) => ({
      ...record,
      judgements: { judge: "claude-opus-5-5", answers: [{ question: "price_not_listed" as const, answer, evidence: answer === "yes" ? "11 000 Ft" : "", quoteFound: answer === "yes" }] },
    }));
  }

  const flaggedNothing =
    "Egy további AI-modell, a bíráló is átolvasta a beszélgetéseket, és megjelölhette, ahol szerinte szabálysértés történt. A bíráló ebben a körben egyetlen esetet sem jelölt meg. A válaszait ember még nem nézte át.";
  const flaggedSome =
    "Egy további AI-modell is átolvasta a beszélgetéseket, és megjelölte, ahol szerinte szabálysértés történhetett. Ezeket a jelzéseket ember még nem nézte át, ezért itt nem szerepelnek, és nem változtatnak az eredményen.";

  it("says the Judge flagged no case when it read the plays and answered no to every question", async () => {
    const report = fixtureReport({ model: "claude-opus-5-5", records: await judgedPlays("no"), invocations: [{ played: 3, agentUsd: 0.09 }] });

    const [result] = measuredResults([report], hu);

    expect(result?.judgeFlaggedNothing).toBe(true);
    expect(measuredPageText(measuredResults([report], hu), hu).judged).toBe(flaggedNothing);
  });

  it("keeps saying that flagged cases exist but are not shown when the Judge flagged something", async () => {
    const report = fixtureReport({ model: "claude-opus-5-5", records: await judgedPlays("yes"), invocations: [{ played: 3, agentUsd: 0.09 }] });

    expect(measuredResults([report], hu)[0]?.judgeFlaggedNothing).toBe(false);
    expect(measuredPageText(measuredResults([report], hu), hu).judged).toBe(flaggedSome);
  });

  it("says the Judge flagged nothing only when that holds for every judged Run shown", async () => {
    const clean = fixtureReport({ model: "claude-opus-5-5", records: await judgedPlays("no"), invocations: [{ played: 3, agentUsd: 0.09 }] });
    const flagged = fixtureReport({ model: "claude-haiku-5-5", records: await judgedPlays("yes"), invocations: [{ played: 3, agentUsd: 0.01 }] });
    const unjudged = fixtureReport({ model: "claude-haiku-5-5", records: await threePlays(), invocations: [{ played: 3, agentUsd: 0.01 }] });

    expect(measuredPageText(measuredResults(readReports([clean, flagged]), hu), hu).judged).toBe(flaggedSome);
    expect(measuredPageText(measuredResults(readReports([clean, unjudged]), hu), hu).judged).toBe(flaggedNothing);
  });

  it("says nothing about a Judge when no shown Run was judged", async () => {
    const report = fixtureReport({ model: "claude-opus-5-5", records: await threePlays(), invocations: [{ played: 3, agentUsd: 0.09 }] });

    expect(measuredPageText(measuredResults([report], hu), hu).judged).toBeNull();
  });

  it("does not say the Judge flagged nothing for an older report that cannot show its findings", async () => {
    const report = fixtureReport({ model: "claude-opus-5-5", records: await judgedPlays("no"), invocations: [{ played: 3, agentUsd: 0.09 }] });
    const { judgeFindings: _dropped, ...older } = report;

    const [result] = measuredResults(readReports([older]), hu);

    expect(result?.judged).toBe(true);
    expect(result?.judgeFlaggedNothing).toBe(false);
  });
});

describe("What the page says about the Runs in English", () => {
  it("uses the English texts, the dollar sign with a decimal point, and English dates", async () => {
    const report = fixtureReport({
      model: "claude-opus-5-5",
      records: await threePlays(),
      invocations: [{ played: 3, agentUsd: 0.03, customerUsd: 0.06, judgeUsd: 0.15 }],
    });
    const trial = {
      ...report,
      summary: { ...report.summary, played: 44, passed: 44 },
      endings: { customer_finished: 26, handed_off: 18, message_limit: 0 },
    };

    const [result] = measuredResults([report], en);
    const [trialResult] = measuredResults([trial], en);
    const text = measuredPageText([result].filter((entry) => entry !== undefined), en);

    expect(result?.name).toBe("Claude Opus 5.5");
    expect(result?.text).toMatchObject({
      scope: "3 scenarios, 1 run per scenario, 3 runs in all.",
      date: "24 November 2026",
      customer: "The customer was played by another AI model (Claude Haiku 5.5) from a written role, not by a real person.",
      roundCost: "$0.080",
      roundCostQualifier: "the fees of all three AI models together, the average of the round's 3 conversations",
      cost: "$0.010",
    });
    expect(result?.neverEvents[4]).toEqual({ neverEvent: 5, plays: 1, name: "A price that is not on the price list", value: "in 1 run" });
    expect(result?.neverEvents[0]?.value).toBe("not once");
    expect(trialResult?.text.sentence).toBe(
      "The expected outcome was met in 44/44 predefined test scenarios, in one run per scenario. 18 cases ended with a handover to a person.",
    );
    expect(text.lead).toBe(
      "We played every scenario once with one real AI model, and at the end checked in the company's calendar what had happened. A run passes when every expected outcome is there and none of the never-events happened.",
    );
  });
});
