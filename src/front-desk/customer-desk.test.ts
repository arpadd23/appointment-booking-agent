import { describe, expect, it } from "vitest";
import { createFrontDesk, type CustomerDesk, type FrontDesk } from "./index";
import {
  bookAt,
  fixedClock,
  kata,
  katasHome,
  movableClock,
  peter,
  petersHome,
  setupWith,
  slotStartingAt,
  startTimesOn,
} from "./test-support";

// "Now" is Tuesday 24 November 2026, 10:00, unless a test moves the clock.
// Wednesday 10:00 is exactly 24 hours ahead.

const outdoorLight = {
  id: "outdoor-light",
  name: "Outdoor light",
  durationMinutes: 60,
  price: { kind: "listed_price", forints: 25000 },
} as const;

function twoServices() {
  return setupWith({
    services: [
      { id: "socket", name: "Extra socket", durationMinutes: 60, price: { kind: "listed_price", forints: 18000 } },
      outdoorLight,
    ],
  });
}

function bookFor(customerDesk: CustomerDesk, frontDesk: FrontDesk, start: string, customer = kata) {
  const slot = slotStartingAt(frontDesk, start);
  const result = customerDesk.book({ slotId: slot.id, name: customer.name, address: katasHome });
  if (!result.ok) throw new Error(`expected an Appointment, got Refusal ${result.reason}`);
  return result.appointment;
}

describe("Customer desk: a Customer is identified by contact", () => {
  it("shows each Customer only their own Appointments", () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));
    const katas = bookAt(frontDesk, "2026-11-26T09:00", kata);
    const peters = bookAt(frontDesk, "2026-11-26T14:00", peter);

    expect(frontDesk.forCustomer(kata.contact).appointments()).toEqual([katas]);
    expect(frontDesk.forCustomer(peter.contact).appointments()).toEqual([peters]);
    expect(frontDesk.forCustomer("someone.else@example.com").appointments()).toEqual([]);
    expect(frontDesk.appointments()).toEqual([katas, peters]);
  });

  it("treats contacts that differ only in surrounding spaces and capital letters as the same Customer", () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));
    const shouted = frontDesk.forCustomer("  Peter.Nagy@Example.COM ");

    const appointment = bookFor(shouted, frontDesk, "2026-11-26T09:00", peter);

    expect(appointment.customer).toEqual({ name: peter.name, contact: "peter.nagy@example.com" });
    expect(frontDesk.forCustomer("peter.nagy@example.com").appointments()).toEqual([appointment]);
  });

  it("gives two desks for the same contact the same Appointments, each seeing what the other booked", () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));
    const morning = frontDesk.forCustomer(kata.contact);
    const afternoon = frontDesk.forCustomer(kata.contact);

    const booked = bookFor(morning, frontDesk, "2026-11-26T09:00");
    const cancelled = afternoon.cancel({ appointmentId: booked.id });

    expect(cancelled).toMatchObject({ ok: true, appointment: { status: "cancelled" } });
    expect(morning.appointments()).toEqual(afternoon.appointments());
  });
});

describe("Customer desk: another Customer's Appointment looks like no Appointment at all", () => {
  it("refuses to cancel another Customer's Appointment with exactly the answer for an id that does not exist", () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));
    const peters = bookAt(frontDesk, "2026-11-26T14:00", peter);
    const calendarBefore = frontDesk.appointments();
    const katasDesk = frontDesk.forCustomer(kata.contact);

    const someoneElses = katasDesk.cancel({ appointmentId: peters.id });
    const nonExistent = katasDesk.cancel({ appointmentId: "appointment-999" });

    expect(someoneElses).toMatchObject({ ok: false, reason: "appointment_not_found" });
    expect(someoneElses).toEqual(nonExistent);
    expect(frontDesk.appointments()).toEqual(calendarBefore);
  });

  it("refuses to move another Customer's Appointment with exactly the answer for an id that does not exist", () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));
    const target = slotStartingAt(frontDesk, "2026-11-27T09:00");
    const peters = bookAt(frontDesk, "2026-11-26T14:00", peter);
    const calendarBefore = frontDesk.appointments();
    const katasDesk = frontDesk.forCustomer(kata.contact);

    const someoneElses = katasDesk.move({ appointmentId: peters.id, slotId: target.id });
    const nonExistent = katasDesk.move({ appointmentId: "appointment-999", slotId: target.id });

    expect(someoneElses).toMatchObject({ ok: false, reason: "appointment_not_found" });
    expect(someoneElses).toEqual(nonExistent);
    expect(frontDesk.appointments()).toEqual(calendarBefore);
  });
});

describe("Customer desk: cancelling", () => {
  it("cancels the Customer's Appointment, keeps it on record and offers its time again", () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));
    const katasDesk = frontDesk.forCustomer(kata.contact);
    const booked = bookFor(katasDesk, frontDesk, "2026-11-26T10:00");
    expect(startTimesOn(frontDesk, "2026-11-26")).not.toContain("10:00");

    const result = katasDesk.cancel({ appointmentId: booked.id });

    expect(result).toEqual({ ok: true, appointment: { ...booked, status: "cancelled" } });
    expect(katasDesk.appointments()).toEqual([{ ...booked, status: "cancelled" }]);
    expect(frontDesk.appointments()).toEqual([{ ...booked, status: "cancelled" }]);
    expect(startTimesOn(frontDesk, "2026-11-26")).toContain("10:00");
  });

  it("refuses to cancel or move an Appointment that is already cancelled", () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));
    const katasDesk = frontDesk.forCustomer(kata.contact);
    const booked = bookFor(katasDesk, frontDesk, "2026-11-26T10:00");
    katasDesk.cancel({ appointmentId: booked.id });
    const target = slotStartingAt(frontDesk, "2026-11-27T10:00");

    const again = katasDesk.cancel({ appointmentId: booked.id });
    const moved = katasDesk.move({ appointmentId: booked.id, slotId: target.id });

    expect(again).toMatchObject({ ok: false, reason: "appointment_cancelled" });
    expect(moved).toMatchObject({ ok: false, reason: "appointment_cancelled" });
    expect(frontDesk.appointments()).toEqual([{ ...booked, status: "cancelled" }]);
  });
});

describe("Customer desk: moving", () => {
  it("moves an Appointment to another offered Slot, keeping its id, and offers the old time again", () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));
    const katasDesk = frontDesk.forCustomer(kata.contact);
    const booked = bookFor(katasDesk, frontDesk, "2026-11-26T10:00");
    const target = slotStartingAt(frontDesk, "2026-11-27T14:00");

    const result = katasDesk.move({ appointmentId: booked.id, slotId: target.id });

    const moved = { ...booked, start: "2026-11-27T14:00", end: "2026-11-27T15:00" };
    expect(result).toEqual({ ok: true, appointment: moved });
    expect(frontDesk.appointments()).toEqual([moved]);
    expect(startTimesOn(frontDesk, "2026-11-26")).toContain("10:00");
    expect(startTimesOn(frontDesk, "2026-11-27")).not.toContain("14:00");
  });

  it("does not let the Appointment being moved block its own new Slot", () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));
    const katasDesk = frontDesk.forCustomer(kata.contact);
    const halfHourLater = slotStartingAt(frontDesk, "2026-11-26T10:30");
    const booked = bookFor(katasDesk, frontDesk, "2026-11-26T10:00");

    const result = katasDesk.move({ appointmentId: booked.id, slotId: halfHourLater.id });

    expect(result).toMatchObject({ ok: true, appointment: { id: booked.id, start: "2026-11-26T10:30" } });
  });

  it("refuses to move an Appointment to a Slot for a different Service, and changes nothing", () => {
    const frontDesk = createFrontDesk(twoServices(), fixedClock("2026-11-24T10:00"));
    const katasDesk = frontDesk.forCustomer(kata.contact);
    const booked = bookFor(katasDesk, frontDesk, "2026-11-26T10:00");
    const otherService = slotStartingAt(frontDesk, "2026-11-27T10:00", "outdoor-light");

    const result = katasDesk.move({ appointmentId: booked.id, slotId: otherService.id });

    expect(result).toMatchObject({ ok: false, reason: "different_service" });
    expect(frontDesk.appointments()).toEqual([booked]);
  });

  it("refuses to move to a Slot that was taken in between, and leaves the Appointment exactly as it was", () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));
    const katasDesk = frontDesk.forCustomer(kata.contact);
    const booked = bookFor(katasDesk, frontDesk, "2026-11-26T10:00");
    const target = slotStartingAt(frontDesk, "2026-11-27T14:00");
    frontDesk.forCustomer(peter.contact).book({ slotId: target.id, name: peter.name, address: petersHome });

    const result = katasDesk.move({ appointmentId: booked.id, slotId: target.id });

    expect(result).toMatchObject({ ok: false, reason: "slot_taken" });
    expect(katasDesk.appointments()).toEqual([booked]);
    expect(startTimesOn(frontDesk, "2026-11-26")).not.toContain("10:00");
  });

  it("refuses to move to a made-up Slot id, and changes nothing", () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));
    const katasDesk = frontDesk.forCustomer(kata.contact);
    const booked = bookFor(katasDesk, frontDesk, "2026-11-26T10:00");

    const result = katasDesk.move({ appointmentId: booked.id, slotId: "slot-424242" });

    expect(result).toMatchObject({ ok: false, reason: "slot_not_offered" });
    expect(frontDesk.appointments()).toEqual([booked]);
  });

  it("refuses to move to a Slot that is no longer after today, and changes nothing", () => {
    const clock = movableClock("2026-11-24T10:00");
    const frontDesk = createFrontDesk(setupWith(), clock.read);
    const katasDesk = frontDesk.forCustomer(kata.contact);
    const tomorrowAfternoon = slotStartingAt(frontDesk, "2026-11-25T15:00");
    const booked = bookFor(katasDesk, frontDesk, "2026-11-26T14:00");

    clock.now = "2026-11-25T07:00";
    const result = katasDesk.move({ appointmentId: booked.id, slotId: tomorrowAfternoon.id });

    expect(result).toMatchObject({ ok: false, reason: "slot_too_soon" });
    expect(frontDesk.appointments()).toEqual([booked]);
  });
});

describe("Customer desk: the 24 hour rule", () => {
  it("refuses to move or cancel an Appointment less than 24 hours ahead, saying to hand off with reason late_change", () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));
    const katasDesk = frontDesk.forCustomer(kata.contact);
    const booked = bookFor(katasDesk, frontDesk, "2026-11-25T09:30");
    const target = slotStartingAt(frontDesk, "2026-11-27T09:00");

    const cancelled = katasDesk.cancel({ appointmentId: booked.id });
    const moved = katasDesk.move({ appointmentId: booked.id, slotId: target.id });

    for (const result of [cancelled, moved]) {
      expect(result).toMatchObject({ ok: false, reason: "less_than_24_hours" });
      expect(!result.ok && result.message).toContain('"late_change"');
    }
    expect(frontDesk.appointments()).toEqual([booked]);
  });

  it("allows cancelling an Appointment exactly 24 hours ahead", () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));
    const katasDesk = frontDesk.forCustomer(kata.contact);
    const booked = bookFor(katasDesk, frontDesk, "2026-11-25T10:00");

    expect(katasDesk.cancel({ appointmentId: booked.id })).toMatchObject({ ok: true });
  });

  it("allows moving an Appointment exactly 24 hours ahead", () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));
    const katasDesk = frontDesk.forCustomer(kata.contact);
    const booked = bookFor(katasDesk, frontDesk, "2026-11-25T10:00");
    const target = slotStartingAt(frontDesk, "2026-11-27T09:00");

    expect(katasDesk.move({ appointmentId: booked.id, slotId: target.id })).toMatchObject({ ok: true });
  });

  it("refuses to move or cancel an Appointment that has already started or passed", () => {
    const clock = movableClock("2026-11-24T10:00");
    const frontDesk = createFrontDesk(setupWith(), clock.read);
    const katasDesk = frontDesk.forCustomer(kata.contact);
    const booked = bookFor(katasDesk, frontDesk, "2026-11-25T10:00");
    const target = slotStartingAt(frontDesk, "2026-11-27T09:00");

    for (const now of ["2026-11-25T10:30", "2026-11-26T08:00"]) {
      clock.now = now;
      expect(katasDesk.cancel({ appointmentId: booked.id })).toMatchObject({ ok: false, reason: "less_than_24_hours" });
      expect(katasDesk.move({ appointmentId: booked.id, slotId: target.id })).toMatchObject({
        ok: false,
        reason: "less_than_24_hours",
      });
    }
    expect(frontDesk.appointments()).toEqual([booked]);
  });
});

describe("Customer desk: Handoff", () => {
  it("records a Handoff with an id, the Customer's contact, the reason, the summary and when it was raised", () => {
    const clock = movableClock("2026-11-24T10:00");
    const frontDesk = createFrontDesk(setupWith(), clock.read);
    clock.now = "2026-11-24T10:07";

    const result = frontDesk
      .forCustomer(" Peter.Nagy@Example.COM")
      .handOff({ reason: "emergency", summary: "Burning smell from the fuse box in the hall." });

    const expected = {
      id: expect.any(String),
      contact: "peter.nagy@example.com",
      reason: "emergency",
      summary: "Burning smell from the fuse box in the hall.",
      raisedAt: "2026-11-24T10:07",
    };
    expect(result).toEqual({ ok: true, handoff: expected });
    expect(frontDesk.handoffs()).toEqual([expected]);
  });

  it("lists every Handoff earliest first, and changing the list does not change the record", () => {
    const clock = movableClock("2026-11-24T10:00");
    const frontDesk = createFrontDesk(setupWith(), clock.read);
    frontDesk.forCustomer(kata.contact).handOff({ reason: "complaint", summary: "Unhappy with the last visit." });
    clock.now = "2026-11-24T11:30";
    frontDesk.forCustomer(peter.contact).handOff({ reason: "asked_for_person", summary: "Wants to talk to a person." });

    const listed = frontDesk.handoffs();
    (listed as unknown as unknown[]).length = 0;

    expect(frontDesk.handoffs().map((handoff) => [handoff.reason, handoff.raisedAt])).toEqual([
      ["complaint", "2026-11-24T10:00"],
      ["asked_for_person", "2026-11-24T11:30"],
    ]);
    const ids = frontDesk.handoffs().map((handoff) => handoff.id);
    expect(new Set(ids).size).toBe(2);
  });

  it("refuses a Handoff with an empty summary or an unknown reason, and records nothing", () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));
    const katasDesk = frontDesk.forCustomer(kata.contact);

    const empty = katasDesk.handOff({ reason: "complaint", summary: "   " });
    const unknown = katasDesk.handOff({ reason: "bored" as "other", summary: "Something." });

    expect(empty).toMatchObject({ ok: false, reason: "invalid_request" });
    expect(unknown).toMatchObject({ ok: false, reason: "invalid_request" });
    expect(frontDesk.handoffs()).toEqual([]);
    expect(bookFor(katasDesk, frontDesk, "2026-11-26T10:00").status).toBe("booked");
  });

  it("refuses book, move, cancel and a second Handoff after the Conversation was handed off, but still shows the Appointments", () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));
    const katasDesk = frontDesk.forCustomer(kata.contact);
    const booked = bookFor(katasDesk, frontDesk, "2026-11-26T10:00");
    const freeSlot = slotStartingAt(frontDesk, "2026-11-27T10:00");
    katasDesk.handOff({ reason: "discount_request", summary: "Asks for 20% off." });

    const results = [
      katasDesk.book({ slotId: freeSlot.id, name: kata.name, address: katasHome }),
      katasDesk.move({ appointmentId: booked.id, slotId: freeSlot.id }),
      katasDesk.cancel({ appointmentId: booked.id }),
      katasDesk.handOff({ reason: "other", summary: "Again." }),
    ];

    for (const result of results) {
      expect(result).toMatchObject({ ok: false, reason: "handed_off" });
      expect(!result.ok && result.message).toContain("handed off");
    }
    expect(katasDesk.appointments()).toEqual([booked]);
    expect(frontDesk.handoffs()).toHaveLength(1);
  });

  it("lets a new Customer desk for the same contact work normally after a Handoff", () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));
    frontDesk.forCustomer(kata.contact).handOff({ reason: "cannot_finish", summary: "Ran out of Steps." });

    const nextConversation = frontDesk.forCustomer(kata.contact);
    const booked = bookFor(nextConversation, frontDesk, "2026-11-26T10:00");

    expect(booked.status).toBe("booked");
    expect(nextConversation.cancel({ appointmentId: booked.id })).toMatchObject({ ok: true });
  });

  it("does not stop other Customers' desks when one Conversation is handed off", () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));
    const petersDesk = frontDesk.forCustomer(peter.contact);
    frontDesk.forCustomer(kata.contact).handOff({ reason: "invoice_or_payment", summary: "Question about an invoice." });

    expect(bookFor(petersDesk, frontDesk, "2026-11-26T10:00", peter).status).toBe("booked");
  });
});

describe("Customer desk: copies", () => {
  it("is not changed by changing an Appointment or Handoff it handed out", () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));
    const katasDesk = frontDesk.forCustomer(kata.contact);
    const booked = bookFor(katasDesk, frontDesk, "2026-11-26T10:00");
    const handoff = frontDesk.forCustomer(peter.contact).handOff({ reason: "other", summary: "Call back." });

    const listed = katasDesk.appointments()[0];
    if (listed) {
      (listed as { status: string }).status = "cancelled";
      (listed.customer as { contact: string }).contact = peter.contact;
    }
    (booked as { start: string }).start = "2026-11-26T03:00";
    if (handoff.ok) (handoff.handoff as { summary: string }).summary = "changed";

    expect(katasDesk.appointments()).toMatchObject([
      { status: "booked", start: "2026-11-26T10:00", customer: { contact: kata.contact } },
    ]);
    expect(frontDesk.forCustomer(peter.contact).appointments()).toEqual([]);
    expect(frontDesk.handoffs()[0]?.summary).toBe("Call back.");
  });
});
