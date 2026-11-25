import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { StartingAppointment } from "../src/front-desk";
import { openCalendar } from "./calendar-file";
import { StartUpError } from "./start-up";

// Tuesday 24 November 2026, 10:00 company local time.
const clock = () => "2026-11-24T10:00";

const annasAppointment: StartingAppointment = {
  customer: { name: "Kiss Anna", contact: "anna@example.com" },
  serviceId: "extra-socket",
  technicianId: "gabor",
  start: "2026-11-26T09:00",
  address: { postcode: "1114", city: "Budapest", street: "Bartók Béla út 12." },
};

let folder: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "booking-mcp-"));
});
afterEach(() => {
  rmSync(folder, { recursive: true, force: true });
});

function calendarFileWith(content: string): string {
  const path = join(folder, "calendar.json");
  writeFileSync(path, content, "utf8");
  return path;
}

describe("The calendar file of the MCP server", () => {
  it("starts the calendar with the Appointments the file holds", () => {
    const path = calendarFileWith(JSON.stringify([annasAppointment]));

    const { frontDesk } = openCalendar(path, clock);

    expect(frontDesk.appointments()).toEqual([
      {
        id: "appointment-1",
        status: "booked",
        serviceId: "extra-socket",
        technicianId: "gabor",
        start: "2026-11-26T09:00",
        end: "2026-11-26T10:00",
        customer: { name: "Kiss Anna", contact: "anna@example.com" },
        address: { postcode: "1114", city: "Budapest", street: "Bartók Béla út 12." },
      },
    ]);
  });

  it("starts an empty calendar of the demo company when no file is given", () => {
    const { frontDesk } = openCalendar(undefined, clock);

    expect(frontDesk.appointments()).toEqual([]);
    expect(frontDesk.company().companyName).toBe("Fénypont Villanyszerelés Kft.");
  });

  it("refuses to start from a file that does not exist, instead of starting an empty calendar", () => {
    const path = join(folder, "missing.json");

    expect(() => openCalendar(path, clock)).toThrow(StartUpError);
    expect(() => openCalendar(path, clock)).toThrow(/missing\.json/);
  });

  it("refuses to start from a file that is not JSON", () => {
    const path = calendarFileWith("[{ not json");

    expect(() => openCalendar(path, clock)).toThrow(StartUpError);
    expect(() => openCalendar(path, clock)).toThrow(/not valid JSON/);
  });

  it("refuses a file that is not a list of starting Appointments", () => {
    expect(() => openCalendar(calendarFileWith(JSON.stringify({ appointments: [] })), clock)).toThrow(/list/);
    const withoutAddress = { ...annasAppointment, address: undefined };
    expect(() => openCalendar(calendarFileWith(JSON.stringify([annasAppointment, withoutAddress])), clock)).toThrow(
      /Appointment 2.*address/,
    );
    const contactAsNumber = { ...annasAppointment, customer: { name: "Kiss Anna", contact: 36301234567 } };
    expect(() => openCalendar(calendarFileWith(JSON.stringify([contactAsNumber])), clock)).toThrow(StartUpError);
  });

  it("refuses a file with an Appointment that breaks a calendar rule, saying which one and why", () => {
    const outsideServiceArea = { ...annasAppointment, address: { ...annasAppointment.address, postcode: "1051" } };
    const path = calendarFileWith(JSON.stringify([outsideServiceArea]));

    expect(() => openCalendar(path, clock)).toThrow(StartUpError);
    expect(() => openCalendar(path, clock)).toThrow(/Starting Appointment 1.*outside the Service area/);
  });

  it("writes the booked Appointments back, so a calendar opened from the file later sees them", () => {
    const path = calendarFileWith(JSON.stringify([annasAppointment]));
    const calendar = openCalendar(path, clock);
    const found = calendar.frontDesk.findSlots({ serviceId: "light-fitting", postcode: "1221", from: "2026-11-27", to: "2026-11-27" });
    if (!found.ok) throw new Error(found.message);
    const slot = found.slots.find((candidate) => candidate.start === "2026-11-27T13:00");
    if (!slot) throw new Error("No Slot at 13:00.");
    const booked = calendar.frontDesk
      .forCustomer("Bela@Example.com")
      .book({ slotId: slot.id, name: "Nagy Béla", address: { postcode: "1221", city: "Budapest", street: "Kossuth utca 3." } });
    if (!booked.ok) throw new Error(booked.message);

    calendar.save();

    expect(JSON.parse(readFileSync(path, "utf8"))).toEqual([
      annasAppointment,
      {
        customer: { name: "Nagy Béla", contact: "bela@example.com" },
        serviceId: "light-fitting",
        // The first Technician in setup order who is free takes the Slot.
        technicianId: "gabor",
        start: "2026-11-27T13:00",
        address: { postcode: "1221", city: "Budapest", street: "Kossuth utca 3." },
      },
    ]);
    const reopened = openCalendar(path, clock);
    expect(reopened.frontDesk.forCustomer("bela@example.com").appointments().map((appointment) => appointment.start)).toEqual([
      "2026-11-27T13:00",
    ]);
  });

  it("leaves cancelled Appointments out of the file", () => {
    const path = calendarFileWith(JSON.stringify([annasAppointment]));
    const calendar = openCalendar(path, clock);
    const cancelled = calendar.frontDesk.forCustomer("anna@example.com").cancel({ appointmentId: "appointment-1" });
    if (!cancelled.ok) throw new Error(cancelled.message);

    calendar.save();

    expect(JSON.parse(readFileSync(path, "utf8"))).toEqual([]);
  });

  it("writes through a temporary file and leaves only the calendar file behind", () => {
    const path = calendarFileWith("[]");
    const calendar = openCalendar(path, clock);

    calendar.save();

    expect(readdirSync(folder)).toEqual(["calendar.json"]);
    expect(readFileSync(path, "utf8")).toBe("[]\n");
  });

  it("writes nothing when the calendar was started without a file", () => {
    const calendar = openCalendar(undefined, clock);
    calendar.save();
    calendar.recordHandoff({ id: "handoff-1", contact: "anna@example.com", reason: "complaint", summary: "Panasz.", raisedAt: "2026-11-24T10:00" });

    expect(readdirSync(folder)).toEqual([]);
  });

  it("appends every Handoff as one JSON line to a file beside the calendar file, keeping the lines of earlier processes", () => {
    const path = calendarFileWith("[]");
    const first = openCalendar(path, clock);
    const firstHandoff = first.frontDesk.forCustomer("anna@example.com").handOff({ reason: "emergency", summary: "Szikrázik a konnektor." });
    if (!firstHandoff.ok) throw new Error(firstHandoff.message);
    first.recordHandoff(firstHandoff.handoff);
    const later = openCalendar(path, clock);
    const laterHandoff = later.frontDesk.forCustomer("bela@example.com").handOff({ reason: "complaint", summary: "Az ügyfél panaszt tesz a legutóbbi munkára." });
    if (!laterHandoff.ok) throw new Error(laterHandoff.message);

    later.recordHandoff(laterHandoff.handoff);

    const lines = readFileSync(`${path}.handoffs.jsonl`, "utf8").split(String.fromCharCode(10));
    expect(lines.map((line) => (line === "" ? "" : JSON.parse(line)))).toEqual([
      { id: "handoff-1", contact: "anna@example.com", reason: "emergency", summary: "Szikrázik a konnektor.", raisedAt: "2026-11-24T10:00" },
      { id: "handoff-1", contact: "bela@example.com", reason: "complaint", summary: "Az ügyfél panaszt tesz a legutóbbi munkára.", raisedAt: "2026-11-24T10:00" },
      "",
    ]);
  });

  it("refuses a file in which two Appointments of one Technician overlap", () => {
    const path = calendarFileWith(JSON.stringify([annasAppointment, { ...annasAppointment, start: "2026-11-26T09:30" }]));

    expect(() => openCalendar(path, clock)).toThrow(/Starting Appointment 2.*overlaps/);
  });
});
