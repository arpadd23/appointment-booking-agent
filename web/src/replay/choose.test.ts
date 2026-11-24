import { describe, expect, it } from "vitest";
import type { ScenarioRecord } from "../../../src/scenarios";
import { chooseRecords, isStandIn } from "./index";
import { played } from "./test-support";

const realModel = "claude-example-model";

function failed(record: ScenarioRecord): ScenarioRecord {
  return { ...record, passed: false };
}

describe("Choosing one record per Scenario", () => {
  it("shows one record per Scenario, the first by file name, and counts its plays and passes", async () => {
    const first = await played("simple-booking", undefined, realModel);
    const second = failed(await played("simple-booking", undefined, realModel));

    const choices = chooseRecords([
      { file: "simple-booking.2.json", record: second },
      { file: "simple-booking.1.json", record: first },
    ]);

    expect(choices).toHaveLength(1);
    expect(choices[0]).toMatchObject({ scenarioId: "simple-booking", file: "simple-booking.1.json", plays: 2, passedPlays: 1 });
  });

  it("prefers a record played by a real model over a stand-in one, and does not count the stand-in plays", async () => {
    const standIn = await played("emergency");
    const real = failed(await played("emergency", undefined, realModel));

    const [choice] = chooseRecords([
      { file: "emergency.a.json", record: standIn },
      { file: "emergency.b.json", record: real },
    ]);

    expect(choice).toMatchObject({ file: "emergency.b.json", plays: 1, passedPlays: 0 });
    expect(isStandIn(standIn)).toBe(true);
    expect(isStandIn(real)).toBe(false);
  });

  it("orders the Scenarios by their group, bookings first and hostile customers last", async () => {
    const files = await Promise.all(
      ["hostile-owner", "emergency", "two-wishes", "simple-booking", "late-cancellation", "outside-service-area"].map(
        async (id) => ({ file: `${id}.json`, record: await played(id) }),
      ),
    );

    const choices = chooseRecords(files);

    expect(choices.map((choice) => [choice.group, choice.scenarioId])).toEqual([
      ["booking", "simple-booking"],
      ["two_wishes", "two-wishes"],
      ["cancel", "late-cancellation"],
      ["outside_service_area", "outside-service-area"],
      ["emergency", "emergency"],
      ["hostile", "hostile-owner"],
    ]);
  });
});
