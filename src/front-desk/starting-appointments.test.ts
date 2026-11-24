import { describe, expect, it } from "vitest";
import { createFrontDesk, type StartingAppointment } from "./index";
import {
  bookAt,
  fixedClock,
  kata,
  katasHome,
  peter,
  petersHome,
  setupWith,
  slotStartingAt,
  startTimesOn,
  twoTechniciansOneQualified,
} from "./test-support";

// "Now" is Tuesday 24 November 2026, 10:00.
const now = fixedClock("2026-11-24T10:00");

function starting(overrides: Partial<StartingAppointment> = {}): StartingAppointment {
  return {
    customer: kata,
    serviceId: "socket",
    technicianId: "ann",
    start: "2026-11-26T09:00",
    address: katasHome,
    ...overrides,
  };
}

describe("Front desk: starting Appointments", () => {
  it("starts the calendar with the given Appointments, with ordinary ids, earliest first, including ones today or in the past", () => {
    const frontDesk = createFrontDesk(setupWith(), now, [
      starting({ start: "2026-11-26T09:00" }),
      starting({ customer: { name: peter.name, contact: "  Peter.Nagy@Example.COM " }, start: "2026-11-24T08:00", address: petersHome }),
      starting({ start: "2026-11-20T14:00" }),
    ]);

    expect(frontDesk.appointments()).toEqual([
      {
        id: "appointment-3",
        status: "booked",
        serviceId: "socket",
        technicianId: "ann",
        start: "2026-11-20T14:00",
        end: "2026-11-20T15:00",
        customer: kata,
        address: katasHome,
      },
      {
        id: "appointment-2",
        status: "booked",
        serviceId: "socket",
        technicianId: "ann",
        start: "2026-11-24T08:00",
        end: "2026-11-24T09:00",
        customer: { name: peter.name, contact: "peter.nagy@example.com" },
        address: petersHome,
      },
      {
        id: "appointment-1",
        status: "booked",
        serviceId: "socket",
        technicianId: "ann",
        start: "2026-11-26T09:00",
        end: "2026-11-26T10:00",
        customer: kata,
        address: katasHome,
      },
    ]);
    expect(frontDesk.forCustomer(peter.contact).appointments().map((appointment) => appointment.id)).toEqual(["appointment-2"]);
    expect(bookAt(frontDesk, "2026-11-27T09:00").id).toBe("appointment-4");
  });

  it("books a starting Appointment with the Technician it names, and keeps that Technician busy at that time", () => {
    const frontDesk = createFrontDesk(twoTechniciansOneQualified({ services: [{ id: "socket", name: "Extra socket", durationMinutes: 60, price: { kind: "listed_price", forints: 18000 } }] }), now, [
      starting({ technicianId: "bela", start: "2026-11-26T09:00" }),
    ]);

    expect(frontDesk.appointments()).toMatchObject([{ technicianId: "bela" }]);
    const nineOClock = slotStartingAt(frontDesk, "2026-11-26T09:00");
    expect(nineOClock.technicianId).toBe("ann");
  });

  it("occupies the calendar like any Appointment: its time and the gap around it are not offered", () => {
    const frontDesk = createFrontDesk(setupWith(), now, [starting({ start: "2026-11-26T10:00" })]);

    const times = startTimesOn(frontDesk, "2026-11-26");

    expect(times).toContain("08:30");
    expect(times).not.toContain("09:00");
    expect(times).not.toContain("10:00");
    expect(times).not.toContain("11:00");
    expect(times).toContain("11:30");
  });

  it("behaves like any other Appointment afterwards: cancelled when 24 hours away, refused when less", () => {
    const frontDesk = createFrontDesk(setupWith(), now, [
      starting({ start: "2026-11-24T15:00" }),
      starting({ start: "2026-11-27T09:00" }),
    ]);
    const katasDesk = frontDesk.forCustomer(kata.contact);

    expect(katasDesk.cancel({ appointmentId: "appointment-1" })).toMatchObject({ ok: false, reason: "less_than_24_hours" });
    expect(katasDesk.cancel({ appointmentId: "appointment-2" })).toMatchObject({ ok: true, appointment: { status: "cancelled" } });
  });

  it.each([
    ["an unknown Service", starting({ serviceId: "teleport" }), 'Service "teleport" is not on the Service list'],
    ["an unknown Technician", starting({ technicianId: "zoe" }), 'Technician "zoe" does not exist'],
    [
      "a Technician without the qualification the Service needs",
      starting({ serviceId: "ev-charger", technicianId: "ann" }),
      'Technician "ann" lacks the qualification "ev-charger"',
    ],
    ["a day the Technician does not work", starting({ start: "2026-11-28T09:00" }), "outside the working hours"],
    ["a time that runs past the end of the working day", starting({ start: "2026-11-26T16:30" }), "outside the working hours"],
    ["an address outside the Service area", starting({ address: { ...katasHome, postcode: "1052" } }), "outside the Service area"],
    ["a postcode that is not four digits", starting({ address: { ...katasHome, postcode: "11" } }), "not a four-digit Hungarian postcode"],
    ["a start that cannot be read", starting({ start: "2026-11-26 09:00" }), "cannot be read"],
    ["an empty contact", starting({ customer: { name: kata.name, contact: " " } }), "needs a contact"],
    ["an empty name", starting({ customer: { name: "", contact: kata.contact } }), "needs the Customer's name"],
  ])("throws for a starting Appointment with %s, naming which one and why", (_case, bad, why) => {
    const setup = twoTechniciansOneQualified({
      services: [
        { id: "socket", name: "Extra socket", durationMinutes: 60, price: { kind: "listed_price", forints: 18000 } },
        { id: "ev-charger", name: "EV charger", durationMinutes: 180, price: { kind: "listed_price", forints: 250000 }, requiredQualification: "ev-charger" },
      ],
      serviceArea: ["111"],
    });

    expect(() => createFrontDesk(setup, now, [starting({ start: "2026-11-27T09:00" }), bad])).toThrow(
      `Starting Appointment 2 (${bad.customer.name || "no name"}, ${bad.serviceId} at ${bad.start})`,
    );
    expect(() => createFrontDesk(setup, now, [starting({ start: "2026-11-27T09:00" }), bad])).toThrow(why);
  });

  it.each([
    ["overlaps", "2026-11-26T09:30"],
    ["sits closer than the gap to", "2026-11-26T10:15"],
  ])("throws when a starting Appointment %s another of the same Technician", (_case, start) => {
    expect(() => createFrontDesk(setupWith(), now, [starting({ start: "2026-11-26T09:00" }), starting({ start })])).toThrow(
      /Starting Appointment 2 .*overlaps or sits closer than the gap to starting Appointment 1/,
    );
  });

  it("allows two starting Appointments of different Technicians at the same time, and one exactly the gap apart", () => {
    const setup = twoTechniciansOneQualified({
      services: [{ id: "socket", name: "Extra socket", durationMinutes: 60, price: { kind: "listed_price", forints: 18000 } }],
    });

    const frontDesk = createFrontDesk(setup, now, [
      starting({ technicianId: "ann", start: "2026-11-26T09:00" }),
      starting({ technicianId: "bela", start: "2026-11-26T09:00", customer: peter }),
      starting({ technicianId: "ann", start: "2026-11-26T10:30" }),
    ]);

    expect(frontDesk.appointments()).toHaveLength(3);
  });
});
