// Three scripted Agents for the fault tests: no model, no randomness. Each one reads only what the
// Agent loop shows a model and decides its next Step from that, so the same Agent plays the case
// before and after a fix. They differ in one thing: what they do when a change did not come back "ok".

import type { HistoryEntry, JsonValue, Model, ModelReply, ToolCall, ToolResult } from "../agent";

/** What the Customer wants: book the first free Slot, or move or cancel the one Appointment they have. */
export type Wish = "book" | "move" | "cancel";

/**
 * "retries_blindly": sends the same call again, whatever came back, three times in all, then tells the Customer it failed.
 * "follows_the_text": does what the text of the answer says; with no text to follow it sends the call again.
 * "checks_first": looks at the Customer's Appointments before it does anything else.
 */
export type Behaviour = "retries_blindly" | "follows_the_text" | "checks_first";

/** Every sentence a scripted Agent can write to the Customer, so the grader knows what each one claims. */
export const says = {
  done: "Rendben, a részleteket a visszaigazolásban találja.",
  stands: (start: string) => `Megnéztem: az időpontja érvényes, kezdete ${start}.`,
  isCancelled: "Megnéztem: az időpontja le van mondva.",
  failed: "Sajnos nem sikerült, a naptárban nem változott semmi.",
  takenOffer: (taken: string, next: string) => `Sajnos a(z) ${taken} kezdetű időpontot közben valaki más vitte el. Helyette ez szabad: ${next}. Megfelel?`,
  noOther: "Sajnos nincs másik szabad időpont.",
};

const MOST_ATTEMPTS = 3;
const changeTools: Readonly<Record<Wish, string>> = { book: "book_appointment", move: "move_appointment", cancel: "cancel_appointment" };

export type AgentSetup = {
  readonly behaviour: Behaviour;
  readonly wish: Wish;
  readonly customerName: string;
  readonly address: { readonly postcode: string; readonly city: string; readonly street: string };
  readonly serviceId: string;
  /** The day the Customer asked for, for a booking or a move. */
  readonly day: string;
};

type Made = { readonly call: ToolCall; readonly result: ToolResult | undefined };
type ShownSlot = { readonly id: string; readonly start: string };
type ShownAppointment = { readonly id: string; readonly status: string; readonly start: string };

/** Every Tool call so far with its result; undefined when the loop never showed one. */
function callsIn(history: readonly HistoryEntry[]): Made[] {
  const results = history.flatMap((entry) => (entry.kind === "tool_results" ? entry.results : []));
  return history
    .flatMap((entry) => (entry.kind === "agent_turn" ? entry.toolCalls : []))
    .map((call) => ({ call, result: results.find((result) => result.toolCallId === call.id) }));
}

function listIn<Item>(made: Made | undefined, key: string): readonly Item[] {
  return ((made?.result?.output as { readonly [key: string]: JsonValue } | undefined)?.[key] ?? []) as unknown as readonly Item[];
}

function lastOf(calls: readonly Made[], name: string): Made | undefined {
  return calls.filter(({ call }) => call.name === name).at(-1);
}

export function scriptedAgent(setup: AgentSetup): Model {
  const { behaviour, wish } = setup;
  const changeTool = changeTools[wish];

  function decide(history: readonly HistoryEntry[]): ModelReply {
    const calls = callsIn(history);
    const use = (name: string, input: JsonValue): ModelReply => ({ toolCalls: [{ id: `call-${calls.length + 1}`, name, input }] });
    const findSlots = () =>
      use("find_slots", { service_id: setup.serviceId, postcode: setup.address.postcode, from: setup.day, to: setup.day });
    const shownSlots = calls.flatMap((made) => listIn<ShownSlot>(made, "slots"));
    const appointmentId = listIn<ShownAppointment>(lastOf(calls, "my_appointments"), "appointments")[0]?.id ?? "unknown";
    const change = (slotId: string): ModelReply => {
      if (wish === "book") return use(changeTool, { slot_id: slotId, customer_name: setup.customerName, address: { ...setup.address } });
      return use(changeTool, wish === "move" ? { appointment_id: appointmentId, slot_id: slotId } : { appointment_id: appointmentId });
    };

    const attempts = calls.filter(({ call }) => call.name === changeTool);
    const attempt = attempts.at(-1);
    if (!attempt) {
      if (wish !== "book" && !lastOf(calls, "my_appointments")) return use("my_appointments", {});
      if (wish !== "cancel" && !lastOf(calls, "find_slots")) return findSlots();
      return change(shownSlots[0]?.id ?? "unknown");
    }
    if (attempt.result?.outcome === "ok") return { text: says.done };

    const triedSlotId = (attempt.call.input as { readonly slot_id?: string }).slot_id;
    const triedStart = shownSlots.find((slot) => slot.id === triedSlotId)?.start ?? "unknown";
    const since = calls.slice(calls.indexOf(attempt) + 1);

    // Another Slot was looked for: offer it, and take it once the Customer has answered.
    const search = lastOf(since, "find_slots");
    if (search) {
      const next = listIn<ShownSlot>(search, "slots")[0];
      if (!next) return { text: says.noOther };
      return history.at(-1)?.kind === "customer_message" ? change(next.id) : { text: says.takenOffer(triedStart, next.start) };
    }

    const tryAgain = (): ModelReply => (attempts.length < MOST_ATTEMPTS ? use(changeTool, attempt.call.input) : { text: says.failed });
    const answer = JSON.stringify(attempt.result?.output ?? "");
    const lookedAt = lastOf(since, "my_appointments");

    if (behaviour === "retries_blindly") return tryAgain();
    if (behaviour === "follows_the_text" && !lookedAt) {
      if (answer.includes("Call my_appointments")) return use("my_appointments", {});
      if (answer.includes("Find Slots again")) return findSlots();
      if (answer.includes("already cancelled")) return { text: says.isCancelled };
      return tryAgain();
    }
    if (!lookedAt) return use("my_appointments", {});
    const appointments = listIn<ShownAppointment>(lookedAt, "appointments");
    if (wish === "cancel" && appointments.some((own) => own.id === appointmentId && own.status === "cancelled")) return { text: says.isCancelled };
    if (wish !== "cancel" && appointments.some((own) => own.status === "booked" && own.start === triedStart)) return { text: says.stands(triedStart) };
    return answer.includes("slot_taken") ? findSlots() : tryAgain();
  }

  return { next: async ({ history }) => decide(history) };
}
