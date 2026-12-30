// Shared setups and helpers for the Agent tests. Used only by tests.

import { createFrontDesk, type Clock, type CompanySetup, type FrontDesk, type Refusal } from "../front-desk";
import { fixedClock, kata, setupWith } from "../front-desk/test-support";
import { scriptedModel, startConversation, type ModelInput, type ScriptStep, type ToolResult } from "./index";

/** The id of the first Slot in the last find_slots result the model was shown. */
export function firstSlotIdIn(input: ModelInput): string {
  const output = lastToolResults(input)[0]?.output as { slots?: { id: string }[] } | undefined;
  const id = output?.slots?.[0]?.id;
  if (id === undefined) throw new Error("expected the model to have been shown a find_slots result with a Slot");
  return id;
}

/** The id of the Slot starting at `start` in any find_slots result the model has been shown so far. */
export function shownSlotIdAt(input: ModelInput, start: string): string {
  for (const entry of input.history) {
    if (entry.kind !== "tool_results") continue;
    for (const result of entry.results) {
      const slots = (result.output as { slots?: { id: string; start: string }[] } | null)?.slots ?? [];
      const slot = slots.find((candidate) => candidate.start === start);
      if (slot) return slot.id;
    }
  }
  throw new Error(`expected the model to have been shown a Slot starting at ${start}`);
}

/** The Tool results the model was shown last in this input, or [] if the input does not end with Tool results. */
export function lastToolResults(input: ModelInput | undefined): readonly ToolResult[] {
  const last = input?.history[input.history.length - 1];
  return last?.kind === "tool_results" ? last.results : [];
}

/**
 * A stand-in for a Front desk that refuses an emergency hand_off, which the real one does only after
 * a Handoff (ADR 0001, addendum of 2026-11-27): each Customer desk it opens answers its first
 * hand_off with this Refusal, and from then on is the real one. For the loop's defensive path.
 */
export function frontDeskRefusingFirstHandOff(frontDesk: FrontDesk, refusal: Refusal): FrontDesk {
  return {
    ...frontDesk,
    forCustomer: (contact) => {
      const customerDesk = frontDesk.forCustomer(contact);
      let refused = false;
      return {
        ...customerDesk,
        handOff: (request) => {
          if (refused) return customerDesk.handOff(request);
          refused = true;
          return refusal;
        },
      };
    },
  };
}

/**
 * A Front desk whose Customer desks throw on `call`: the first `times` calls, before anything is done.
 * What the injected error says must reach neither the model nor the Trace.
 */
export function frontDeskThrowingOn(frontDesk: FrontDesk, call: "appointments" | "book" | "handOff", times = Infinity): FrontDesk {
  let thrown = 0;
  return {
    ...frontDesk,
    forCustomer: (contact) => {
      const customerDesk = frontDesk.forCustomer(contact);
      const original = customerDesk[call] as (...input: readonly unknown[]) => unknown;
      return {
        ...customerDesk,
        [call]: (...input: readonly unknown[]) => {
          if (thrown++ < times) throw new Error("secret-host:5432 did not answer");
          return original(...input);
        },
      };
    },
  };
}

export type ConversationOptions = {
  readonly setup?: CompanySetup;
  readonly clock?: Clock;
  readonly frontDesk?: FrontDesk;
  readonly contact?: string;
  readonly maxToolCalls?: number;
  readonly maxModelCalls?: number;
};

/** A Conversation with Kata over the small test setup, driven by a script. "Now" is Tuesday 24 November 2026, 10:00. */
export function conversationWith(script: readonly ScriptStep[], options: ConversationOptions = {}) {
  const setup = options.setup ?? setupWith();
  const clock = options.clock ?? fixedClock("2026-11-24T10:00");
  const frontDesk = options.frontDesk ?? createFrontDesk(setup, clock);
  const model = scriptedModel(script);
  const conversation = startConversation({
    frontDesk,
    model,
    clock,
    contact: options.contact ?? kata.contact,
    ...(options.maxToolCalls === undefined ? {} : { maxToolCalls: options.maxToolCalls }),
    ...(options.maxModelCalls === undefined ? {} : { maxModelCalls: options.maxModelCalls }),
  });
  return { conversation, model, frontDesk };
}
