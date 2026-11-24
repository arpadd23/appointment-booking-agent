import { describe, expect, it } from "vitest";
import { createFrontDesk, type CompanySetup, type LocalDateTime } from "./index";

// Calendar used by these tests (November/December 2026):
// Mon 23, Tue 24, Wed 25, Thu 26, Fri 27, Sat 28, Sun 29, Mon 30 November; Tue 1 December.

const mondayToFriday = {
  monday: { start: "08:00", end: "17:00" },
  tuesday: { start: "08:00", end: "17:00" },
  wednesday: { start: "08:00", end: "17:00" },
  thursday: { start: "08:00", end: "17:00" },
  friday: { start: "08:00", end: "17:00" },
} as const;

function fixedClock(now: LocalDateTime) {
  return () => now;
}

function setupWith(overrides: Partial<CompanySetup> = {}): CompanySetup {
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
    technicians: [
      { id: "ann", name: "Ann", workingHours: mondayToFriday, qualifications: [] },
    ],
    serviceArea: ["111"],
    ...overrides,
  };
}

function slotsOf(result: ReturnType<ReturnType<typeof createFrontDesk>["findSlots"]>) {
  if (!result.ok) throw new Error(`expected Slots, got Refusal ${result.reason}: ${result.message}`);
  return result.slots;
}

function startsOf(result: ReturnType<ReturnType<typeof createFrontDesk>["findSlots"]>) {
  return slotsOf(result).map((slot) => slot.start);
}

describe("Front desk: the earliest bookable Slot", () => {
  it("offers nothing today and starts on the next working day", () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));

    const starts = startsOf(
      frontDesk.findSlots({ serviceId: "socket", postcode: "1114", from: "2026-11-24", to: "2026-11-25" }),
    );

    expect(starts.length).toBeGreaterThan(0);
    expect(starts.some((start) => start.startsWith("2026-11-24"))).toBe(false);
    expect(starts[0]).toBe("2026-11-25T08:00");
  });

  it("offers Monday as the earliest day when now is Friday afternoon", () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-27T16:30"));

    const starts = startsOf(
      frontDesk.findSlots({ serviceId: "socket", postcode: "1114", from: "2026-11-20", to: "2026-11-30" }),
    );

    expect(starts[0]).toBe("2026-11-30T08:00");
  });

  it("offers nothing when the whole range is today or in the past", () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T07:00"));

    const result = frontDesk.findSlots({
      serviceId: "socket",
      postcode: "1114",
      from: "2026-11-16",
      to: "2026-11-24",
    });

    expect(result).toEqual({ ok: true, slots: [] });
  });
});

describe("Front desk: working hours", () => {
  it("offers only Slots that fit entirely between 08:00 and 17:00", () => {
    const frontDesk = createFrontDesk(
      setupWith({
        services: [
          {
            id: "consumer-unit",
            name: "Consumer unit replacement",
            durationMinutes: 240,
            price: { kind: "listed_price", forints: 220000 },
          },
        ],
      }),
      fixedClock("2026-11-24T10:00"),
    );

    const slots = slotsOf(
      frontDesk.findSlots({ serviceId: "consumer-unit", postcode: "1114", from: "2026-11-25", to: "2026-11-25" }),
    );

    expect(slots.map((slot) => [slot.start, slot.end])).toEqual([
      ["2026-11-25T08:00", "2026-11-25T12:00"],
      ["2026-11-25T08:30", "2026-11-25T12:30"],
      ["2026-11-25T09:00", "2026-11-25T13:00"],
      ["2026-11-25T09:30", "2026-11-25T13:30"],
      ["2026-11-25T10:00", "2026-11-25T14:00"],
      ["2026-11-25T10:30", "2026-11-25T14:30"],
      ["2026-11-25T11:00", "2026-11-25T15:00"],
      ["2026-11-25T11:30", "2026-11-25T15:30"],
      ["2026-11-25T12:00", "2026-11-25T16:00"],
      ["2026-11-25T12:30", "2026-11-25T16:30"],
      ["2026-11-25T13:00", "2026-11-25T17:00"],
    ]);
  });

  it("offers nothing on Saturday or Sunday", () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));

    const starts = startsOf(
      frontDesk.findSlots({ serviceId: "socket", postcode: "1114", from: "2026-11-27", to: "2026-11-30" }),
    );

    const days = new Set(starts.map((start) => start.slice(0, 10)));
    expect([...days]).toEqual(["2026-11-27", "2026-11-30"]);
  });
});

describe("Front desk: the Service area", () => {
  it("offers Slots for a postcode that starts with a Service area prefix", () => {
    const frontDesk = createFrontDesk(
      setupWith({ serviceArea: ["111", "1122"] }),
      fixedClock("2026-11-24T10:00"),
    );

    for (const postcode of ["1111", "1119", "1122"]) {
      const result = frontDesk.findSlots({ serviceId: "socket", postcode, from: "2026-11-25", to: "2026-11-25" });
      expect(slotsOf(result).length).toBeGreaterThan(0);
    }
  });

  it("refuses to offer Slots for a postcode outside the Service area", () => {
    const frontDesk = createFrontDesk(
      setupWith({ serviceArea: ["111", "1122"] }),
      fixedClock("2026-11-24T10:00"),
    );

    for (const postcode of ["1121", "1011", "2000"]) {
      const result = frontDesk.findSlots({ serviceId: "socket", postcode, from: "2026-11-25", to: "2026-11-25" });
      expect(result).toMatchObject({ ok: false, reason: "outside_service_area" });
    }
  });

  it("refuses a postcode that is not four digits as an invalid request", () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));

    for (const postcode of ["111", "11145", "GU1 4AB", ""]) {
      const result = frontDesk.findSlots({ serviceId: "socket", postcode, from: "2026-11-25", to: "2026-11-25" });
      expect(result).toMatchObject({ ok: false, reason: "invalid_request" });
    }
  });

  it("accepts a postcode written with surrounding spaces", () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));

    const result = frontDesk.findSlots({ serviceId: "socket", postcode: " 1114 ", from: "2026-11-25", to: "2026-11-25" });

    expect(slotsOf(result).length).toBeGreaterThan(0);
  });
});

const evCharger = {
  id: "ev-charger",
  name: "EV charger installation",
  durationMinutes: 180,
  price: { kind: "listed_price", forints: 250000 },
  requiredQualification: "ev-charger",
} as const;

function twoTechniciansOneQualified(overrides: Partial<CompanySetup> = {}): CompanySetup {
  return setupWith({
    services: [evCharger],
    technicians: [
      { id: "ann", name: "Ann", workingHours: mondayToFriday, qualifications: [] },
      { id: "bela", name: "Béla", workingHours: mondayToFriday, qualifications: ["ev-charger"] },
    ],
    ...overrides,
  });
}

describe("Front desk: qualifications", () => {
  it("offers a Service that needs a qualification only with a Technician who has it", () => {
    const frontDesk = createFrontDesk(twoTechniciansOneQualified(), fixedClock("2026-11-24T10:00"));

    const slots = slotsOf(
      frontDesk.findSlots({ serviceId: "ev-charger", postcode: "1114", from: "2026-11-25", to: "2026-11-27" }),
    );

    expect(slots.length).toBeGreaterThan(0);
    expect(new Set(slots.map((slot) => slot.technicianId))).toEqual(new Set(["bela"]));
  });

  it("offers nothing for a Service whose qualification no Technician has", () => {
    const frontDesk = createFrontDesk(
      twoTechniciansOneQualified({
        technicians: [{ id: "ann", name: "Ann", workingHours: mondayToFriday, qualifications: [] }],
      }),
      fixedClock("2026-11-24T10:00"),
    );

    const result = frontDesk.findSlots({ serviceId: "ev-charger", postcode: "1114", from: "2026-11-25", to: "2026-11-27" });

    expect(result).toEqual({ ok: true, slots: [] });
  });
});

const kata = { name: "Kiss Kata", contact: "+36 30 123 4567" };
const katasHome = { postcode: "1114", city: "Budapest", street: "Bartók Béla út 12." };
const peter = { name: "Nagy Péter", contact: "+36 20 765 4321" };
const petersHome = { postcode: "1117", city: "Budapest", street: "Fehérvári út 40." };

function firstSlot(frontDesk: ReturnType<typeof createFrontDesk>, serviceId = "socket") {
  const slot = slotsOf(
    frontDesk.findSlots({ serviceId, postcode: "1114", from: "2026-11-25", to: "2026-11-25" }),
  )[0];
  if (!slot) throw new Error("expected at least one Slot");
  return slot;
}

describe("Front desk: booking an Appointment", () => {
  it("books an offered Slot as an Appointment for the Customer at the address", () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));
    const slot = firstSlot(frontDesk);

    const result = frontDesk.book({ slot, customer: kata, address: katasHome });

    expect(result).toEqual({
      ok: true,
      appointment: {
        id: expect.any(String),
        serviceId: "socket",
        technicianId: "ann",
        start: "2026-11-25T08:00",
        end: "2026-11-25T09:00",
        customer: kata,
        address: katasHome,
      },
    });
    expect(frontDesk.appointments()).toEqual([result.ok && result.appointment]);
  });

  it("refuses a made-up Slot that the Front desk never offered", () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));
    const madeUp = {
      id: "slot-1",
      serviceId: "socket",
      technicianId: "ann",
      start: "2026-11-25T09:00",
      end: "2026-11-25T10:00",
    };

    const result = frontDesk.book({ slot: madeUp, customer: kata, address: katasHome });

    expect(result).toMatchObject({ ok: false, reason: "slot_not_offered" });
    expect(frontDesk.appointments()).toEqual([]);
  });

  it("refuses an offered Slot whose start time was altered", () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));
    const offered = firstSlot(frontDesk);

    const result = frontDesk.book({
      slot: { ...offered, start: "2026-11-25T07:00", end: "2026-11-25T08:00" },
      customer: kata,
      address: katasHome,
    });

    expect(result).toMatchObject({ ok: false, reason: "slot_not_offered" });
    expect(frontDesk.appointments()).toEqual([]);
  });

  it("refuses an offered Slot whose end time was stretched", () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));
    const offered = firstSlot(frontDesk);

    const result = frontDesk.book({
      slot: { ...offered, end: "2026-11-25T08:30" },
      customer: kata,
      address: katasHome,
    });

    expect(result).toMatchObject({ ok: false, reason: "slot_not_offered" });
  });

  it("refuses an offered Slot whose Technician was swapped for one without the qualification", () => {
    const frontDesk = createFrontDesk(twoTechniciansOneQualified(), fixedClock("2026-11-24T10:00"));
    const offered = firstSlot(frontDesk, "ev-charger");
    expect(offered.technicianId).toBe("bela");

    const result = frontDesk.book({
      slot: { ...offered, technicianId: "ann" },
      customer: kata,
      address: katasHome,
    });

    expect(result).toMatchObject({ ok: false, reason: "slot_not_offered" });
    expect(frontDesk.appointments()).toEqual([]);
  });
});

function slotStartingAt(frontDesk: ReturnType<typeof createFrontDesk>, start: LocalDateTime, serviceId = "socket") {
  const day = start.slice(0, 10);
  const slot = slotsOf(frontDesk.findSlots({ serviceId, postcode: "1114", from: day, to: day })).find(
    (candidate) => candidate.start === start,
  );
  if (!slot) throw new Error(`expected a Slot starting at ${start}`);
  return slot;
}

function bookAt(frontDesk: ReturnType<typeof createFrontDesk>, start: LocalDateTime, serviceId = "socket") {
  const result = frontDesk.book({ slot: slotStartingAt(frontDesk, start, serviceId), customer: kata, address: katasHome });
  if (!result.ok) throw new Error(`expected an Appointment, got Refusal ${result.reason}`);
  return result.appointment;
}

function startTimesOn(frontDesk: ReturnType<typeof createFrontDesk>, day: string, serviceId = "socket") {
  return startsOf(frontDesk.findSlots({ serviceId, postcode: "1114", from: day, to: day })).map((start) =>
    start.slice(11),
  );
}

describe("Front desk: no overlap and the gap between Appointments", () => {
  it("leaves at least 30 minutes between two Appointments of the same Technician by default", () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));
    bookAt(frontDesk, "2026-11-25T09:00");

    expect(startTimesOn(frontDesk, "2026-11-25")).toEqual([
      "10:30", "11:00", "11:30", "12:00", "12:30", "13:00", "13:30", "14:00", "14:30", "15:00", "15:30", "16:00",
    ]);
  });

  it("never offers a Slot that overlaps an Appointment of the same Technician", () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));
    bookAt(frontDesk, "2026-11-25T12:00");

    expect(startTimesOn(frontDesk, "2026-11-25")).toEqual([
      "08:00", "08:30", "09:00", "09:30", "10:00", "10:30", "13:30", "14:00", "14:30", "15:00", "15:30", "16:00",
    ]);
  });

  it("uses the gap from the company setup when one is given", () => {
    const frontDesk = createFrontDesk(setupWith({ gapMinutes: 60 }), fixedClock("2026-11-24T10:00"));
    bookAt(frontDesk, "2026-11-25T10:00");

    expect(startTimesOn(frontDesk, "2026-11-25")).toEqual([
      "08:00", "12:00", "12:30", "13:00", "13:30", "14:00", "14:30", "15:00", "15:30", "16:00",
    ]);
  });

  it("keeps offering another Technician at a time when one Technician is busy", () => {
    const frontDesk = createFrontDesk(
      setupWith({
        technicians: [
          { id: "ann", name: "Ann", workingHours: mondayToFriday, qualifications: [] },
          { id: "bela", name: "Béla", workingHours: mondayToFriday, qualifications: [] },
        ],
      }),
      fixedClock("2026-11-24T10:00"),
    );
    const annsAppointment = bookAt(frontDesk, "2026-11-25T09:00");
    expect(annsAppointment.technicianId).toBe("ann");

    const atNine = slotStartingAt(frontDesk, "2026-11-25T09:00");

    expect(atNine.technicianId).toBe("bela");
  });
});

describe("Front desk: booking checks the address and the clock again", () => {
  it("refuses to book an Appointment at an address outside the Service area", () => {
    const frontDesk = createFrontDesk(setupWith({ serviceArea: ["111"] }), fixedClock("2026-11-24T10:00"));
    const slot = firstSlot(frontDesk);

    const result = frontDesk.book({
      slot,
      customer: kata,
      address: { postcode: "1121", city: "Budapest", street: "Szilágyi Erzsébet fasor 3." },
    });

    expect(result).toMatchObject({ ok: false, reason: "outside_service_area" });
    expect(frontDesk.appointments()).toEqual([]);
  });

  it("refuses an address whose postcode is not four digits as an invalid request", () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));
    const slot = firstSlot(frontDesk);

    const result = frontDesk.book({ slot, customer: kata, address: { ...katasHome, postcode: "H-1114x" } });

    expect(result).toMatchObject({ ok: false, reason: "invalid_request" });
  });

  it("refuses an offered Slot that is no longer after today because the clock moved on", () => {
    let now: LocalDateTime = "2026-11-24T10:00";
    const frontDesk = createFrontDesk(setupWith(), () => now);
    const slot = slotStartingAt(frontDesk, "2026-11-25T15:00");

    now = "2026-11-25T07:45";
    const result = frontDesk.book({ slot, customer: kata, address: katasHome });

    expect(result).toMatchObject({ ok: false, reason: "slot_too_soon" });
    expect(frontDesk.appointments()).toEqual([]);
  });

  it("refuses an offered Slot whose time has already passed", () => {
    let now: LocalDateTime = "2026-11-24T10:00";
    const frontDesk = createFrontDesk(setupWith(), () => now);
    const slot = slotStartingAt(frontDesk, "2026-11-25T08:00");

    now = "2026-11-26T09:00";
    const result = frontDesk.book({ slot, customer: kata, address: katasHome });

    expect(result).toMatchObject({ ok: false, reason: "slot_too_soon" });
  });
});

describe("Front desk: a Slot taken since it was offered", () => {
  it("refuses to book a Slot that someone else booked in between, instead of double-booking it", () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));
    const slot = slotStartingAt(frontDesk, "2026-11-25T09:00");

    const first = frontDesk.book({ slot, customer: kata, address: katasHome });
    const second = frontDesk.book({ slot, customer: peter, address: petersHome });

    expect(first.ok).toBe(true);
    expect(second).toMatchObject({ ok: false, reason: "slot_taken" });
    expect(frontDesk.appointments().map((appointment) => appointment.customer)).toEqual([kata]);
  });

  it("refuses an offered Slot that now sits closer than the gap to a newer Appointment", () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));
    const nineThirty = slotStartingAt(frontDesk, "2026-11-25T09:30");
    const nine = slotStartingAt(frontDesk, "2026-11-25T09:00");
    expect(nine.technicianId).toBe(nineThirty.technicianId);

    expect(frontDesk.book({ slot: nine, customer: peter, address: petersHome }).ok).toBe(true);
    const late = frontDesk.book({ slot: nineThirty, customer: kata, address: katasHome });

    expect(late).toMatchObject({ ok: false, reason: "slot_taken" });
    expect(frontDesk.appointments()).toHaveLength(1);
  });

  it("still books an older offered Slot that keeps the gap to the newer Appointment", () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));
    const elevenThirty = slotStartingAt(frontDesk, "2026-11-25T11:30");
    bookAt(frontDesk, "2026-11-25T10:00");

    const result = frontDesk.book({ slot: elevenThirty, customer: peter, address: petersHome });

    expect(result.ok).toBe(true);
    expect(frontDesk.appointments()).toHaveLength(2);
  });
});

const faultFinding = {
  id: "fault",
  name: "Fault finding",
  durationMinutes: 120,
  price: { kind: "priced_on_inspection" },
} as const;

describe("Front desk: Services priced on inspection", () => {
  it("refuses to offer Slots for a Service priced on inspection, saying it needs a Handoff", () => {
    const frontDesk = createFrontDesk(setupWith({ services: [faultFinding] }), fixedClock("2026-11-24T10:00"));

    const result = frontDesk.findSlots({ serviceId: "fault", postcode: "1114", from: "2026-11-25", to: "2026-11-27" });

    expect(result).toMatchObject({ ok: false, reason: "priced_on_inspection" });
    expect(!result.ok && result.message).toContain("Handoff");
  });

  it("refuses to book a Service priced on inspection, saying it needs a Handoff", () => {
    const frontDesk = createFrontDesk(setupWith({ services: [faultFinding] }), fixedClock("2026-11-24T10:00"));
    const slot = {
      id: "slot-1",
      serviceId: "fault",
      technicianId: "ann",
      start: "2026-11-25T08:00",
      end: "2026-11-25T10:00",
    };

    const result = frontDesk.book({ slot, customer: kata, address: katasHome });

    expect(result).toMatchObject({ ok: false, reason: "priced_on_inspection" });
    expect(!result.ok && result.message).toContain("Handoff");
    expect(frontDesk.appointments()).toEqual([]);
  });
});

describe("Front desk: requests it cannot read", () => {
  it("refuses to find Slots for a Service that is not on the Service list", () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));

    const result = frontDesk.findSlots({ serviceId: "roofing", postcode: "1114", from: "2026-11-25", to: "2026-11-25" });

    expect(result).toMatchObject({ ok: false, reason: "unknown_service" });
  });

  it("refuses a day that is not a real calendar day", () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));

    for (const [from, to] of [
      ["2026-11-31", "2026-12-01"],
      ["next Tuesday", "2026-12-01"],
      ["2026-11-25", "2026-13-01"],
      ["2026-11-25T08:00", "2026-11-26"],
    ] as const) {
      const result = frontDesk.findSlots({ serviceId: "socket", postcode: "1114", from, to });
      expect(result).toMatchObject({ ok: false, reason: "invalid_request" });
    }
  });

  it("refuses a range that ends before it starts or spans more than 31 days", () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));

    const backwards = frontDesk.findSlots({ serviceId: "socket", postcode: "1114", from: "2026-11-27", to: "2026-11-25" });
    const tooLong = frontDesk.findSlots({ serviceId: "socket", postcode: "1114", from: "2026-11-25", to: "2026-12-27" });
    const longest = frontDesk.findSlots({ serviceId: "socket", postcode: "1114", from: "2026-11-25", to: "2026-12-26" });

    expect(backwards).toMatchObject({ ok: false, reason: "invalid_request" });
    expect(tooLong).toMatchObject({ ok: false, reason: "invalid_request" });
    expect(longest.ok).toBe(true);
  });

  it("refuses to book without the Customer's name and contact detail and the street and city", () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));
    const slot = firstSlot(frontDesk);

    const noName = frontDesk.book({ slot, customer: { name: " ", contact: kata.contact }, address: katasHome });
    const noContact = frontDesk.book({ slot, customer: { name: kata.name, contact: "" }, address: katasHome });
    const noStreet = frontDesk.book({ slot, customer: kata, address: { ...katasHome, street: "" } });
    const noCity = frontDesk.book({ slot, customer: kata, address: { ...katasHome, city: "" } });

    for (const result of [noName, noContact, noStreet, noCity]) {
      expect(result).toMatchObject({ ok: false, reason: "invalid_request" });
    }
    expect(frontDesk.appointments()).toEqual([]);
  });
});

describe("Front desk: how Slots are offered", () => {
  it("offers one Slot per start time, with the first free Technician in setup order", () => {
    const frontDesk = createFrontDesk(
      setupWith({
        technicians: [
          { id: "ann", name: "Ann", workingHours: mondayToFriday, qualifications: [] },
          { id: "bela", name: "Béla", workingHours: mondayToFriday, qualifications: [] },
        ],
      }),
      fixedClock("2026-11-24T10:00"),
    );

    const slots = slotsOf(
      frontDesk.findSlots({ serviceId: "socket", postcode: "1114", from: "2026-11-25", to: "2026-11-25" }),
    );

    expect(slots).toHaveLength(17); // 08:00 to 16:00 every half hour
    expect(new Set(slots.map((slot) => slot.start)).size).toBe(17);
    expect(new Set(slots.map((slot) => slot.technicianId))).toEqual(new Set(["ann"]));
  });

  it("follows each Technician's own working hours", () => {
    const frontDesk = createFrontDesk(
      setupWith({
        technicians: [
          {
            id: "ann",
            name: "Ann",
            workingHours: { wednesday: { start: "12:00", end: "15:00" } },
            qualifications: [],
          },
        ],
      }),
      fixedClock("2026-11-24T10:00"),
    );

    expect(startTimesOn(frontDesk, "2026-11-25")).toEqual(["12:00", "12:30", "13:00", "13:30", "14:00"]);
    expect(startTimesOn(frontDesk, "2026-11-26")).toEqual([]);
  });

  it("gives the same Slot the same id when it is offered again", () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));

    const first = slotStartingAt(frontDesk, "2026-11-25T10:00");
    const again = slotStartingAt(frontDesk, "2026-11-25T10:00");

    expect(again).toEqual(first);
  });

  it("is not fooled when an offered Slot is changed in place after it was handed out", () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));
    const firstOffer = slotStartingAt(frontDesk, "2026-11-25T10:00");
    const repeatedOffer = slotStartingAt(frontDesk, "2026-11-25T10:00");

    for (const slot of [firstOffer, repeatedOffer]) {
      (slot as { start: string }).start = "2026-11-25T07:00";
      const result = frontDesk.book({ slot, customer: kata, address: katasHome });
      expect(result).toMatchObject({ ok: false, reason: "slot_not_offered" });
    }
    expect(slotStartingAt(frontDesk, "2026-11-25T10:00").start).toBe("2026-11-25T10:00");
  });

  it("lists Appointments earliest first, and changing the list does not change the calendar", () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));
    bookAt(frontDesk, "2026-11-25T14:00");
    bookAt(frontDesk, "2026-11-25T09:00");

    const listed = frontDesk.appointments();
    (listed as unknown as unknown[]).length = 0;

    expect(frontDesk.appointments().map((appointment) => appointment.start)).toEqual([
      "2026-11-25T09:00",
      "2026-11-25T14:00",
    ]);
  });
});

describe("Front desk: programmer errors", () => {
  it("throws when the company setup cannot be read", () => {
    const clock = fixedClock("2026-11-24T10:00");

    expect(() => createFrontDesk(setupWith({ serviceArea: [] }), clock)).toThrow(/Service area/);
    expect(() => createFrontDesk(setupWith({ serviceArea: ["11a"] }), clock)).toThrow(/prefix/);
    expect(() =>
      createFrontDesk(
        setupWith({
          technicians: [
            { id: "ann", name: "Ann", workingHours: { monday: { start: "17:00", end: "08:00" } }, qualifications: [] },
          ],
        }),
        clock,
      ),
    ).toThrow(/working hours/);
    expect(() =>
      createFrontDesk(
        setupWith({
          services: [
            { id: "socket", name: "Extra socket", durationMinutes: 60, price: { kind: "listed_price", forints: 18000.5 } },
          ],
        }),
        clock,
      ),
    ).toThrow(/whole forints/);
  });

  it("throws when the clock does not give a company local time", () => {
    const frontDesk = createFrontDesk(setupWith(), () => "2026-11-24T10:00:00Z");

    expect(() =>
      frontDesk.findSlots({ serviceId: "socket", postcode: "1114", from: "2026-11-25", to: "2026-11-25" }),
    ).toThrow(/clock/);
  });
});

describe("Front desk: the Service list", () => {
  it("lists each Service with its duration and its Listed price or the fact that it is priced on inspection", () => {
    const frontDesk = createFrontDesk(
      setupWith({
        services: [
          {
            id: "socket",
            name: "Extra socket",
            durationMinutes: 60,
            price: { kind: "listed_price", forints: 18000 },
          },
          {
            id: "fault",
            name: "Fault finding",
            durationMinutes: 120,
            price: { kind: "priced_on_inspection" },
          },
        ],
      }),
      fixedClock("2026-11-24T10:00"),
    );

    expect(frontDesk.listServices()).toEqual([
      {
        id: "socket",
        name: "Extra socket",
        durationMinutes: 60,
        price: { kind: "listed_price", forints: 18000 },
      },
      {
        id: "fault",
        name: "Fault finding",
        durationMinutes: 120,
        price: { kind: "priced_on_inspection" },
      },
    ]);
  });
});
