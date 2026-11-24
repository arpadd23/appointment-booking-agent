// Helpers for the scripted model replies: they pick Slot ids from what the model was shown,
// as a real model would, instead of guessing them.

import type { ModelInput } from "../../agent";

/** The id of the Slot starting at `start` in the result of the find_slots call `toolCallId`. */
export function slotIdFrom(input: ModelInput, toolCallId: string, start: string): string {
  for (const entry of input.history) {
    if (entry.kind !== "tool_results") continue;
    const result = entry.results.find((candidate) => candidate.toolCallId === toolCallId);
    const slots = (result?.output as { slots?: { id: string; start: string }[] } | undefined)?.slots ?? [];
    const slot = slots.find((candidate) => candidate.start === start);
    if (slot) return slot.id;
  }
  throw new Error(`The script expected the result of ${toolCallId} to show a Slot starting at ${start}.`);
}
