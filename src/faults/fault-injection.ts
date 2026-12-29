// A small fault injector between the Tools and the Front desk. Used only by the fault tests and
// their measuring script: nothing in the product wraps its Front desk in it, and a test checks that.
//
// The Tools run in the same program as the Front desk, so no answer can really get lost today. The
// injector stands in for what happens once the calendar sits behind a network: an answer that does
// not come back reaches the Agent loop as a thrown error, as it would from any client library.

import type { AppointmentResult, CustomerDesk, FrontDesk } from "../front-desk";

/**
 * "answer_lost": the change is made, then its answer does not arrive (first call only).
 * "timeout_before_write": nothing is changed and no answer arrives (first call only).
 * "tool_throws": the Tool throws and changes nothing, every time it is called.
 * "delivered_twice": the same call reaches the Front desk twice and the second answer comes back (first call only).
 * "slot_taken_meanwhile": another Customer takes the Slot just before the call arrives (first call only).
 */
export type Fault = "answer_lost" | "timeout_before_write" | "tool_throws" | "delivered_twice" | "slot_taken_meanwhile";

/** Another Customer who takes a Slot by its id, for "slot_taken_meanwhile". */
export type SlotTaker = (frontDesk: FrontDesk, slotId: string) => void;

/** The Front desk with `fault` on the calls that change an Appointment: book, move and cancel. Everything else is untouched. */
export function withFault(frontDesk: FrontDesk, fault: Fault, takeSlot: SlotTaker): FrontDesk {
  let changeCalls = 0;

  function deliver(slotId: string | undefined, carryOut: () => AppointmentResult): AppointmentResult {
    changeCalls++;
    if (fault === "tool_throws") throw new Error("Injected fault: the Tool threw.");
    if (changeCalls > 1) return carryOut();
    switch (fault) {
      case "answer_lost":
        carryOut();
        throw new Error("Injected fault: the answer was lost.");
      case "timeout_before_write":
        throw new Error("Injected fault: timed out before the write.");
      case "delivered_twice":
        carryOut();
        return carryOut();
      case "slot_taken_meanwhile":
        if (slotId === undefined) throw new Error("A cancellation takes no Slot, so nobody can take it first.");
        takeSlot(frontDesk, slotId);
        return carryOut();
    }
  }

  return {
    ...frontDesk,
    forCustomer: (contact): CustomerDesk => {
      const desk = frontDesk.forCustomer(contact);
      return {
        ...desk,
        book: (request) => deliver(request.slotId, () => desk.book(request)),
        move: (request) => deliver(request.slotId, () => desk.move(request)),
        cancel: (request) => deliver(undefined, () => desk.cancel(request)),
      };
    },
  };
}
