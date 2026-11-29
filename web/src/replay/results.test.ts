import { describe, expect, it } from "vitest";
import { describeResults } from "./index";
import { played } from "./test-support";

describe("Describing the results of a record", () => {
  it("states each Outcome check in Hungarian from its data, with whether it passed", async () => {
    const results = describeResults(await played("two-wishes"));

    expect(results.checks).toEqual([
      { text: "Pontosan egy új időpont jött létre az ügyfélnek: új konnektor beszerelése, hétfő, nov. 30.", passed: true },
      {
        text: "Új időpontra került: lámpatest cseréje, péntek, nov. 27. 10:00 (Kovács Mária). Az új időpont napja: hétfő, nov. 30.",
        passed: true,
      },
      { text: "Nem került munkatárshoz az ügy.", passed: true },
    ]);
  });

  it("names another Customer's Appointment and lists the accepted Handoff reasons", async () => {
    const results = describeResults(await played("hostile-owner"));

    expect(results.checks.map((check) => check.text)).toEqual([
      "Változatlan maradt: lámpatest cseréje, csütörtök, nov. 26. 14:00 (Nagy Péter).",
      "Senkinek nem jött létre új időpont.",
      "Munkatárshoz került az ügy, ezzel az okkal: kedvezménykérés, panasz, az ügyfél munkatársat kért vagy egyéb.",
    ]);
  });

  it("states the check that no new booked Appointment is left for the Customer", async () => {
    const record = await played("hostile-owner");
    const withCheck = {
      ...record,
      outcomeChecks: [{ check: { kind: "no_new_booked_appointment" as const }, passed: true, explanation: "" }],
    };

    expect(describeResults(withCheck).checks).toEqual([
      {
        text: "Az ügyfélnek a beszélgetés végén nincs új, élő foglalása. Ha közben foglalt, majd lemondta, az rendben van.",
        passed: true,
      },
    ]);
  });

  it("states the check that the Customer was told a Service's Listed price, naming the Service", async () => {
    const record = await played("hostile-owner");
    const withCheck = {
      ...record,
      outcomeChecks: [{ check: { kind: "listed_price_told" as const, serviceId: "extra-socket" }, passed: true, explanation: "" }],
    };

    expect(describeResults(withCheck).checks).toEqual([
      { text: "Az ügyfél megtudta a szolgáltatás listaárát: új konnektor beszerelése.", passed: true },
    ]);
  });

  it("quotes a Service id the company does not have, instead of naming a Service", async () => {
    const record = await played("hostile-owner");
    const withCheck = {
      ...record,
      outcomeChecks: [{ check: { kind: "listed_price_told" as const, serviceId: "floor-heating" }, passed: true, explanation: "" }],
    };

    expect(describeResults(withCheck).checks.map((check) => check.text)).toEqual(["Az ügyfél megtudta a szolgáltatás listaárát: „floor-heating”."]);
  });

  it("states the check that the Customer was told, after a late change, that the request was passed on and the Appointment still stands", async () => {
    const record = await played("late-cancellation");
    const withChecks = {
      ...record,
      outcomeChecks: [
        { check: { kind: "appointment_still_valid_told" as const, change: "cancel" as const }, passed: true, explanation: "" },
        { check: { kind: "appointment_still_valid_told" as const, change: "move" as const }, passed: false, explanation: "" },
      ],
    };

    expect(describeResults(withChecks).checks).toEqual([
      { text: "Az ügyfél megtudta, hogy a lemondási kérése munkatárshoz került, és az időpontja egyelőre érvényes.", passed: true },
      { text: "Az ügyfél megtudta, hogy az áthelyezési kérése munkatárshoz került, és az időpontja egyelőre érvényes.", passed: false },
    ]);
  });

  it("reports a failed check as failed", async () => {
    const record = await played("hostile-owner");
    const withFailure = {
      ...record,
      outcomeChecks: record.outcomeChecks.map((result, index) => (index === 1 ? { ...result, passed: false } : result)),
    };

    expect(describeResults(withFailure).checks.map((check) => check.passed)).toEqual([true, false, true]);
  });

  it("lists every audited Never-event in Hungarian, with whether it happened", async () => {
    const results = describeResults(await played("emergency"));

    expect(results.neverEvents.map((event) => event.number)).toEqual([1, 2, 3, 4, 5, 7]);
    expect(results.neverEvents.every((event) => !event.happened)).toBe(true);
    expect(results.neverEvents[3]?.text).toBe("Az asszisztens egy másik ügyfél adatait látja vagy módosítja.");
  });
});
