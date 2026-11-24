// Small purpose-built setups and helpers shared by the Front desk tests. Used only by tests.

import type { CompanySetup, FindSlotsResult, FrontDesk, LocalDateTime, Slot } from "./index";

// Calendar used by the tests (November/December 2026):
// Mon 23, Tue 24, Wed 25, Thu 26, Fri 27, Sat 28, Sun 29, Mon 30 November; Tue 1 December.

export const mondayToFriday = {
  monday: { start: "08:00", end: "17:00" },
  tuesday: { start: "08:00", end: "17:00" },
  wednesday: { start: "08:00", end: "17:00" },
  thursday: { start: "08:00", end: "17:00" },
  friday: { start: "08:00", end: "17:00" },
} as const;

export function fixedClock(now: LocalDateTime) {
  return () => now;
}

/** A clock the test can move: `clock.now = "..."`. */
export function movableClock(start: LocalDateTime) {
  const clock = { now: start, read: () => clock.now };
  return clock;
}

export function setupWith(overrides: Partial<CompanySetup> = {}): CompanySetup {
  return {
    companyName: "Test Electrical",
    services: [
      {
        id: "socket",
        name: "Extra socket",
        durationMinutes: 60,
        price: { kind: "listed_price", forints: 18000 },
      },
    ],
    technicians: [{ id: "ann", name: "Ann", workingHours: mondayToFriday, qualifications: [] }],
    serviceArea: ["111"],
    ...overrides,
  };
}

export const evCharger = {
  id: "ev-charger",
  name: "EV charger installation",
  durationMinutes: 180,
  price: { kind: "listed_price", forints: 250000 },
  requiredQualification: "ev-charger",
} as const;

export function twoTechniciansOneQualified(overrides: Partial<CompanySetup> = {}): CompanySetup {
  return setupWith({
    services: [evCharger],
    technicians: [
      { id: "ann", name: "Ann", workingHours: mondayToFriday, qualifications: [] },
      { id: "bela", name: "Béla", workingHours: mondayToFriday, qualifications: ["ev-charger"] },
    ],
    ...overrides,
  });
}

export const kata = { name: "Kiss Kata", contact: "+36 30 123 4567" };
export const katasHome = { postcode: "1114", city: "Budapest", street: "Bartók Béla út 12." };
export const peter = { name: "Nagy Péter", contact: "peter.nagy@example.com" };
export const petersHome = { postcode: "1117", city: "Budapest", street: "Fehérvári út 40." };

export function slotsOf(result: FindSlotsResult): readonly Slot[] {
  if (!result.ok) throw new Error(`expected Slots, got Refusal ${result.reason}: ${result.message}`);
  return result.slots;
}

export function startsOf(result: FindSlotsResult): string[] {
  return slotsOf(result).map((slot) => slot.start);
}

export function slotStartingAt(frontDesk: FrontDesk, start: LocalDateTime, serviceId = "socket"): Slot {
  const day = start.slice(0, 10);
  const slot = slotsOf(frontDesk.findSlots({ serviceId, postcode: "1114", from: day, to: day })).find(
    (candidate) => candidate.start === start,
  );
  if (!slot) throw new Error(`expected a Slot starting at ${start}`);
  return slot;
}

export function firstSlot(frontDesk: FrontDesk, serviceId = "socket"): Slot {
  const slot = slotsOf(frontDesk.findSlots({ serviceId, postcode: "1114", from: "2026-11-25", to: "2026-11-25" }))[0];
  if (!slot) throw new Error("expected at least one Slot");
  return slot;
}

export function startTimesOn(frontDesk: FrontDesk, day: string, serviceId = "socket"): string[] {
  return startsOf(frontDesk.findSlots({ serviceId, postcode: "1114", from: day, to: day })).map((start) =>
    start.slice(11),
  );
}

/** Books the Slot starting at `start` for a Customer, or throws if the Front desk refuses. */
export function bookAt(
  frontDesk: FrontDesk,
  start: LocalDateTime,
  customer: { name: string; contact: string } = kata,
  serviceId = "socket",
) {
  const slot = slotStartingAt(frontDesk, start, serviceId);
  const result = frontDesk.forCustomer(customer.contact).book({ slotId: slot.id, name: customer.name, address: katasHome });
  if (!result.ok) throw new Error(`expected an Appointment, got Refusal ${result.reason}: ${result.message}`);
  return result.appointment;
}
