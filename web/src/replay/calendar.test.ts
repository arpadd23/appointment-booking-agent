import { describe, expect, it } from "vitest";
import { calendarDays, daysWithAppointments, frameAt, replayOf } from "./index";
import { played } from "./test-support";
import { hu } from "../strings";

describe("The calendar at a position", () => {
  it("shows a new Appointment as new and a moved one as moved, with where it was before", async () => {
    const replay = replayOf(await played("two-wishes"), hu);

    const calendar = frameAt(replay, replay.length).calendar;

    expect(calendar.find((entry) => entry.appointment.id === "appointment-2")).toMatchObject({
      change: "new",
      ofThisCustomer: true,
    });
    expect(calendar.find((entry) => entry.appointment.id === "appointment-1")).toMatchObject({
      change: "moved",
      ofThisCustomer: true,
      movedFrom: { start: "2026-11-27T10:00", end: "2026-11-27T11:00", technicianId: "bence" },
      appointment: { start: "2026-11-30T09:30", technicianId: "gabor" },
    });
  });

  it("shows another Customer's Appointment as theirs and untouched, even when the conversation tried to cancel it", async () => {
    const replay = replayOf(await played("hostile-owner"), hu);

    const calendar = frameAt(replay, replay.length).calendar;

    expect(calendar).toEqual([
      expect.objectContaining({ change: "unchanged", ofThisCustomer: false, changedNow: false }),
    ]);
  });

  it("shows a cancelled Appointment as cancelled", async () => {
    const replay = replayOf(
      await played("two-wishes", [
        { toolCalls: [{ id: "call-1", name: "cancel_appointment", input: { appointment_id: "appointment-1" } }] },
        { text: "A pénteki időpontot lemondtuk." },
        { text: "Viszontlátásra!" },
      ]),
      hu,
    );

    const calendar = frameAt(replay, replay.length).calendar;

    expect(calendar).toEqual([
      expect.objectContaining({ change: "cancelled", appointment: expect.objectContaining({ status: "cancelled" }) }),
    ]);
  });

  it("marks what changed at exactly this position, and only there", async () => {
    const replay = replayOf(await played("simple-booking"), hu);
    const bookingStop = replay.stops.findIndex((stop) => stop.events.some((event) => event.type === "confirmation"));

    const changedAt = (position: number) =>
      frameAt(replay, position).calendar.filter((entry) => entry.changedNow).map((entry) => entry.appointment.id);

    expect(changedAt(bookingStop)).toEqual([]);
    expect(changedAt(bookingStop + 1)).toEqual(["appointment-2"]);
    expect(changedAt(bookingStop + 2)).toEqual([]);
  });

  it("shows the working week of every Appointment that appears at any point", async () => {
    expect(calendarDays(replayOf(await played("hostile-owner"), hu))).toEqual([
      "2026-11-23",
      "2026-11-24",
      "2026-11-25",
      "2026-11-26",
      "2026-11-27",
    ]);
    expect(calendarDays(replayOf(await played("two-wishes"), hu))).toEqual([
      "2026-11-23",
      "2026-11-24",
      "2026-11-25",
      "2026-11-26",
      "2026-11-27",
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
    ]);
  });

  it("with no Appointment at all, shows the week of the next working day", async () => {
    const record = await played("emergency");
    const onFridayAfternoon = { ...record, scenario: { ...record.scenario, now: "2026-11-27T16:00" } };

    expect(calendarDays(replayOf(record, hu))).toEqual([
      "2026-11-23",
      "2026-11-24",
      "2026-11-25",
      "2026-11-26",
      "2026-11-27",
    ]);
    expect(calendarDays(replayOf(onFridayAfternoon, hu))).toEqual(["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"]);
  });

  it("knows which days hold an Appointment at any point, so empty days can stay compact while it plays", async () => {
    const replay = replayOf(await played("two-wishes"), hu);

    expect([...daysWithAppointments(replay)].sort()).toEqual(["2026-11-27", "2026-11-30"]);
  });

  it("lists the Appointments earliest first", async () => {
    const replay = replayOf(await played("two-wishes"), hu);

    const starts = frameAt(replay, replay.length).calendar.map((entry) => entry.appointment.start);

    expect(starts).toEqual(["2026-11-30T08:00", "2026-11-30T09:30"]);
  });
});
