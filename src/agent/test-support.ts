// Shared setups and helpers for the Agent tests. Used only by tests.

import { createFrontDesk, type Clock, type CompanySetup, type FrontDesk } from "../front-desk";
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
    setup,
    model,
    clock,
    contact: options.contact ?? kata.contact,
    ...(options.maxToolCalls === undefined ? {} : { maxToolCalls: options.maxToolCalls }),
    ...(options.maxModelCalls === undefined ? {} : { maxModelCalls: options.maxModelCalls }),
  });
  return { conversation, model, frontDesk };
}
