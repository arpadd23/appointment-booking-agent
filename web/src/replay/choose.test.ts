import { describe, expect, it } from "vitest";
import type { ScenarioRecord } from "../../../src/scenarios";
import { chooseRecords, isStandIn, modelPreference } from "./index";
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

  it("prefers the models in a fixed order: Claude Opus 5.5, then Claude Sonnet 5.5, then Claude Haiku 5.5, then any other real model, then a stand-in", async () => {
    const recordOf = async (model: string, file: string) => ({ file, record: await played("simple-booking", undefined, model) });
    const all = [
      await recordOf("scripted stand-in", "simple-booking.a.json"),
      await recordOf("claude-other-1", "simple-booking.b.json"),
      await recordOf("claude-haiku-5-5", "simple-booking.claude-haiku-5-5.play-01.json"),
      await recordOf("claude-sonnet-5-5", "simple-booking.claude-sonnet-5-5.play-01.json"),
      await recordOf("claude-opus-5-5", "simple-booking.claude-opus-5-5.play-02.json"),
      { ...(await recordOf("claude-opus-5-5", "simple-booking.claude-opus-5-5.play-01.json")), record: failed(await played("simple-booking", undefined, "claude-opus-5-5")) },
    ];
    const chosenFrom = (files: typeof all) => chooseRecords(files)[0]?.file;

    expect(modelPreference).toEqual(["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"]);
    // Within one model: the first play by file name, passed or not.
    expect(chooseRecords(all)[0]).toMatchObject({ file: "simple-booking.claude-opus-5-5.play-01.json", plays: 2, passedPlays: 1 });
    expect(chosenFrom(all.slice(0, 4))).toBe("simple-booking.claude-sonnet-5-5.play-01.json");
    expect(chosenFrom(all.slice(0, 3))).toBe("simple-booking.claude-haiku-5-5.play-01.json");
    expect(chosenFrom(all.slice(0, 2))).toBe("simple-booking.b.json");
    expect(chosenFrom(all.slice(0, 1))).toBe("simple-booking.a.json");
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
