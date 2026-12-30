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

describe("Customer desk: the same booking sent again", () => {
  // The double booking of docs/faults/before.md at its root; it failed before the fix.
  it("gives the Customer the Appointment they already hold for exactly that Slot, and adds nothing to the calendar", () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));
    const katasDesk = frontDesk.forCustomer(kata.contact);
    const slot = slotStartingAt(frontDesk, "2026-11-26T10:00");
    const request = { slotId: slot.id, name: kata.name, address: katasHome };
    const first = katasDesk.book(request);
    const calendar = frontDesk.appointments();

    const second = katasDesk.book(request);

    expect(first.ok).toBe(true);
    expect(second).toMatchObject(first);
    expect(frontDesk.appointments()).toEqual(calendar);
    expect(calendar).toHaveLength(1);
  });

  it("says that it was held already, and keeps the name and address it was booked with", () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));
    const katasDesk = frontDesk.forCustomer(kata.contact);
    const slot = slotStartingAt(frontDesk, "2026-11-26T10:00");
    const booked = bookFor(katasDesk, frontDesk, "2026-11-26T10:00");

    const again = katasDesk.book({ slotId: slot.id, name: "Kiss Katalin", address: petersHome });

    expect(again).toEqual({ ok: true, appointment: booked, alreadyHeld: true });
  });

  it("still refuses another Customer with slot_taken, and names nobody", () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));
    const slot = slotStartingAt(frontDesk, "2026-11-26T10:00");
    bookFor(frontDesk.forCustomer(kata.contact), frontDesk, "2026-11-26T10:00");

    const result = frontDesk.forCustomer(peter.contact).book({ slotId: slot.id, name: peter.name, address: petersHome });

    expect(result).toEqual({
      ok: false,
      reason: "slot_taken",
      message: "This Slot has been taken since it was offered. Find Slots again and offer the Customer another one.",
    });
  });

  it("does not take an Appointment for another Service at the same time for the same one", () => {
    const frontDesk = createFrontDesk(twoServices(), fixedClock("2026-11-24T10:00"));
    const katasDesk = frontDesk.forCustomer(kata.contact);
    const outdoorSlot = slotStartingAt(frontDesk, "2026-11-26T10:00", "outdoor-light");
    bookFor(katasDesk, frontDesk, "2026-11-26T10:00");

    const result = katasDesk.book({ slotId: outdoorSlot.id, name: kata.name, address: katasHome });

    expect(result).toMatchObject({ ok: false, reason: "slot_taken" });
  });

  it("books a new Appointment when the one for that Slot was cancelled", () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));
    const katasDesk = frontDesk.forCustomer(kata.contact);
    const cancelled = bookFor(katasDesk, frontDesk, "2026-11-26T10:00");
    katasDesk.cancel({ appointmentId: cancelled.id });

    const again = bookFor(katasDesk, frontDesk, "2026-11-26T10:00");

    expect(again.id).not.toBe(cancelled.id);
    expect(katasDesk.appointments().map(({ status }) => status)).toEqual(["cancelled", "booked"]);
  });

  it("recognises the repeat also after midnight, when the Slot itself is no longer bookable", () => {
    const clock = movableClock("2026-11-24T23:59");
    const frontDesk = createFrontDesk(setupWith(), clock.read);
    const katasDesk = frontDesk.forCustomer(kata.contact);
    const slot = slotStartingAt(frontDesk, "2026-11-25T10:00");
    const request = { slotId: slot.id, name: kata.name, address: katasHome };
    katasDesk.book(request);
    clock.now = "2026-11-25T00:01";

    expect(katasDesk.book(request)).toMatchObject({ ok: true, alreadyHeld: true });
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

  it("refuses to move an Appointment that is already cancelled", () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));
    const katasDesk = frontDesk.forCustomer(kata.contact);
    const booked = bookFor(katasDesk, frontDesk, "2026-11-26T10:00");
    katasDesk.cancel({ appointmentId: booked.id });
    const target = slotStartingAt(frontDesk, "2026-11-27T10:00");

    const moved = katasDesk.move({ appointmentId: booked.id, slotId: target.id });

    expect(moved).toMatchObject({ ok: false, reason: "appointment_cancelled" });
    expect(frontDesk.appointments()).toEqual([{ ...booked, status: "cancelled" }]);
  });
});

describe("Customer desk: the same cancellation sent again", () => {
  it("gives the Customer the cancelled Appointment, says that it was cancelled already, and changes nothing", () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));
    const katasDesk = frontDesk.forCustomer(kata.contact);
    const booked = bookFor(katasDesk, frontDesk, "2026-11-26T10:00");
    katasDesk.cancel({ appointmentId: booked.id });
    bookAt(frontDesk, "2026-11-26T10:00", peter);
    const calendar = frontDesk.appointments();

    const again = katasDesk.cancel({ appointmentId: booked.id });

    expect(again).toEqual({ ok: true, appointment: { ...booked, status: "cancelled" }, alreadyCancelled: true });
    expect(frontDesk.appointments()).toEqual(calendar);
  });

  it("accepts it also less than 24 hours ahead, because there is nothing left to change", () => {
    const clock = movableClock("2026-11-24T10:00");
    const frontDesk = createFrontDesk(setupWith(), clock.read);
    const katasDesk = frontDesk.forCustomer(kata.contact);
    const booked = bookFor(katasDesk, frontDesk, "2026-11-26T10:00");
    katasDesk.cancel({ appointmentId: booked.id });
    clock.now = "2026-11-26T09:00";

    expect(katasDesk.cancel({ appointmentId: booked.id })).toMatchObject({ ok: true, alreadyCancelled: true });
  });

  it("refuses another Customer's cancelled Appointment with exactly the answer for an id that does not exist", () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));
    const katasDesk = frontDesk.forCustomer(kata.contact);
    const petersDesk = frontDesk.forCustomer(peter.contact);
    const peters = bookAt(frontDesk, "2026-11-26T14:00", peter);
    petersDesk.cancel({ appointmentId: peters.id });

    const someoneElses = katasDesk.cancel({ appointmentId: peters.id });

    expect(someoneElses).toMatchObject({ ok: false, reason: "appointment_not_found" });
    expect(someoneElses).toEqual(katasDesk.cancel({ appointmentId: "appointment-999" }));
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

  it("refuses a Handoff with an unknown reason, and records nothing", () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));
    const katasDesk = frontDesk.forCustomer(kata.contact);

    const unknown = katasDesk.handOff({ reason: "bored" as "other", summary: "Az ügyfél élő munkatársat kér." });

    expect(unknown).toMatchObject({ ok: false, reason: "invalid_request" });
    expect(frontDesk.handoffs()).toEqual([]);
    expect(bookFor(katasDesk, frontDesk, "2026-11-26T10:00").status).toBe("booked");
  });

  it("refuses a summary that says nothing (empty, under 20 characters or under 3 words once trimmed), hands nothing off and keeps the Conversation open", () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));
    const katasDesk = frontDesk.forCustomer(kata.contact);

    for (const summary of ["   ", "placeholder", "summary", "n/a", "Átadás.", "Az ügyfél kér.", "  Az   ügyfél kér.  ", "Munkatársatszeretnébeszélni"]) {
      const result = katasDesk.handOff({ reason: "asked_for_person", summary });

      expect(result, summary).toMatchObject({ ok: false, reason: "summary_says_nothing" });
      expect(!result.ok && result.message, summary).toMatch(/nothing was handed off/i);
      expect(!result.ok && result.message, summary).toMatch(/in Hungarian, what the Customer asked for and what the colleague needs to know/);
      expect(!result.ok && result.message, summary).toMatch(/call hand_off again/);
    }
    expect(frontDesk.handoffs()).toEqual([]);
    expect(bookFor(katasDesk, frontDesk, "2026-11-26T10:00").status).toBe("booked");
  });

  describe("with an Appointment id", () => {
    const summary = "Az ügyfél a holnapi időpontját lemondaná.";

    /** Kata with one booked and one cancelled Appointment, Péter with one booked Appointment. */
    function withAppointments() {
      const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));
      const katasDesk = frontDesk.forCustomer(kata.contact);
      const katasBooked = bookFor(katasDesk, frontDesk, "2026-11-26T10:00");
      const katasCancelled = bookFor(katasDesk, frontDesk, "2026-11-27T10:00");
      katasDesk.cancel({ appointmentId: katasCancelled.id });
      const petersBooked = bookFor(frontDesk.forCustomer(peter.contact), frontDesk, "2026-11-30T10:00", peter);
      return { frontDesk, katasDesk, katasBooked, katasCancelled, petersBooked };
    }

    it("refuses, with a valid summary, an id that is not one of this Customer's Appointments, exactly alike for one that does not exist and for another Customer's, and hands nothing off", () => {
      const { frontDesk, katasDesk, petersBooked } = withAppointments();

      const madeUp = katasDesk.handOff({ reason: "late_change", summary, appointmentId: "x" });
      const someoneElses = katasDesk.handOff({ reason: "late_change", summary, appointmentId: petersBooked.id });

      expect(madeUp).toMatchObject({ ok: false, reason: "appointment_not_found" });
      expect(someoneElses).toEqual(madeUp);
      expect(!madeUp.ok && madeUp.message).toMatch(/nothing was handed off/i);
      expect(!madeUp.ok && madeUp.message).toMatch(/Call my_appointments and use an id from it, or call hand_off again without appointment_id/);
      expect(!madeUp.ok && madeUp.message).not.toContain(petersBooked.id);
      expect(frontDesk.handoffs()).toEqual([]);
      expect(bookFor(katasDesk, frontDesk, "2026-12-01T10:00").status).toBe("booked");
    });

    it("refuses a made-up id with any reason", () => {
      const { frontDesk, katasDesk } = withAppointments();

      for (const reason of ["complaint", "discount_request", "other"] as const) {
        expect(katasDesk.handOff({ reason, summary, appointmentId: "appointment-99" }), reason).toMatchObject({ ok: false, reason: "appointment_not_found" });
      }
      expect(frontDesk.handoffs()).toEqual([]);
    });

    it("accepts the same call with the id of one of this Customer's own Appointments, booked or cancelled, with any reason", () => {
      for (const [reason, which] of [
        ["late_change", "katasBooked"],
        ["late_change", "katasCancelled"],
        ["complaint", "katasBooked"],
      ] as const) {
        const appointments = withAppointments();

        const result = appointments.katasDesk.handOff({ reason, summary, appointmentId: appointments[which].id });

        expect(result, `${reason} ${which}`).toMatchObject({ ok: true, handoff: { reason, summary } });
        expect(appointments.frontDesk.handoffs()).toHaveLength(1);
      }
    });

    it("refuses an own Appointment's id with a summary that says nothing, for the summary", () => {
      const { frontDesk, katasDesk, katasBooked } = withAppointments();

      const result = katasDesk.handOff({ reason: "late_change", summary: "placeholder", appointmentId: katasBooked.id });

      expect(result).toMatchObject({ ok: false, reason: "summary_says_nothing" });
      expect(frontDesk.handoffs()).toEqual([]);
    });

    it("accepts an emergency with another Customer's or a non-existent id, and nothing in the Handoff refers to that id", () => {
      for (const which of ["someoneElses", "madeUp"] as const) {
        const { frontDesk, katasDesk, petersBooked } = withAppointments();
        const appointmentId = which === "someoneElses" ? petersBooked.id : "appointment-99";

        const result = katasDesk.handOff({ reason: "emergency", summary: "Égett szag a konnektorból.", appointmentId });

        expect(result, which).toMatchObject({ ok: true, handoff: { reason: "emergency", summary: "Égett szag a konnektorból." } });
        expect(frontDesk.handoffs(), which).toHaveLength(1);
        expect(JSON.stringify(result), which).not.toContain(appointmentId);
        expect(JSON.stringify(frontDesk.handoffs()), which).not.toContain(appointmentId);
      }
    });

    it("refuses a made-up id together with a summary that says nothing for the id first", () => {
      const { frontDesk, katasDesk } = withAppointments();

      const result = katasDesk.handOff({ reason: "discount_request", summary: "placeholder", appointmentId: "x" });

      expect(result).toMatchObject({ ok: false, reason: "appointment_not_found" });
      expect(frontDesk.handoffs()).toEqual([]);
    });
  });

  describe("for an emergency", () => {
    it("accepts a summary that says nothing by the usual rule and keeps it as written, trimmed", () => {
      const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));

      const result = frontDesk.forCustomer(kata.contact).handOff({ reason: "emergency", summary: "  Szikrázik!  " });

      expect(result).toMatchObject({ ok: true, handoff: { contact: kata.contact, reason: "emergency", summary: "Szikrázik!" } });
      expect(frontDesk.handoffs()).toEqual([expect.objectContaining({ reason: "emergency", summary: "Szikrázik!" })]);
    });

    it("accepts an empty or blank summary and puts the fixed text from code in its place", () => {
      const fixedText = "Az asszisztens vészhelyzetet jelzett, de nem írt hozzá összefoglalót. Kérjük, azonnal hívja vissza az ügyfelet.";

      const lineBreakAndTab = String.fromCharCode(10, 9);
      for (const summary of ["", "   ", ` ${lineBreakAndTab} `]) {
        const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));

        const result = frontDesk.forCustomer(kata.contact).handOff({ reason: "emergency", summary });

        expect(result, JSON.stringify(summary)).toMatchObject({ ok: true, handoff: { reason: "emergency", summary: fixedText } });
        expect(frontDesk.handoffs(), JSON.stringify(summary)).toEqual([expect.objectContaining({ reason: "emergency", summary: fixedText })]);
      }
    });

    it("still refuses it after the Conversation was handed off, whatever its summary", () => {
      const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));
      const katasDesk = frontDesk.forCustomer(kata.contact);
      katasDesk.handOff({ reason: "complaint", summary: "Az ügyfél panaszt tesz a legutóbbi munkára." });

      for (const summary of ["Égett szag a konnektorból, szikrázik.", "Szikrázik!", ""]) {
        expect(katasDesk.handOff({ reason: "emergency", summary }), summary).toMatchObject({ ok: false, reason: "handed_off" });
      }
      expect(frontDesk.handoffs()).toEqual([expect.objectContaining({ reason: "complaint" })]);
    });

    it("leaves every other reason under the summary rule and the appointment-id Refusal", () => {
      const otherReasons = ["complaint", "priced_on_inspection", "discount_request", "late_change", "invoice_or_payment", "asked_for_person", "cannot_finish", "other"] as const;
      const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));
      const katasDesk = frontDesk.forCustomer(kata.contact);

      for (const reason of otherReasons) {
        expect(katasDesk.handOff({ reason, summary: "Szikrázik!" }), reason).toMatchObject({ ok: false, reason: "summary_says_nothing" });
        expect(katasDesk.handOff({ reason, summary: "" }), reason).toMatchObject({ ok: false, reason: "summary_says_nothing" });
        expect(katasDesk.handOff({ reason, summary: "Az ügyfél élő munkatársat kér.", appointmentId: "appointment-99" }), reason).toMatchObject({
          ok: false,
          reason: "appointment_not_found",
        });
      }
      expect(frontDesk.handoffs()).toEqual([]);
    });
  });

  it("accepts a short summary that does say something, and the next Handoff after a refused summary goes through", () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));
    const katasDesk = frontDesk.forCustomer(kata.contact);

    const refused = katasDesk.handOff({ reason: "asked_for_person", summary: "placeholder" });
    const accepted = katasDesk.handOff({ reason: "asked_for_person", summary: "  Az ügyfél élő munkatársat kér. " });

    expect(refused).toMatchObject({ ok: false, reason: "summary_says_nothing" });
    expect(accepted).toMatchObject({ ok: true, handoff: { reason: "asked_for_person", summary: "Az ügyfél élő munkatársat kér." } });
    expect(frontDesk.handoffs()).toHaveLength(1);
  });

  it("refuses book, move, cancel and a second Handoff after the Conversation was handed off, but still shows the Appointments", () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));
    const katasDesk = frontDesk.forCustomer(kata.contact);
    const booked = bookFor(katasDesk, frontDesk, "2026-11-26T10:00");
    const freeSlot = slotStartingAt(frontDesk, "2026-11-27T10:00");
    katasDesk.handOff({ reason: "discount_request", summary: "Asks for 20% off the socket price." });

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
    frontDesk.forCustomer(kata.contact).handOff({ reason: "cannot_finish", summary: "The Agent ran out of Steps for this Customer." });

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
    const handoff = frontDesk.forCustomer(peter.contact).handOff({ reason: "other", summary: "Wants a call back about the visit." });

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
    expect(frontDesk.handoffs()[0]?.summary).toBe("Wants a call back about the visit.");
  });
});
