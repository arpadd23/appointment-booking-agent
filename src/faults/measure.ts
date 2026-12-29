// Plays every fault with every scripted Agent and grades what is left: the final calendar and what
// the Customer was told. It never reads the Trace. Used only by the fault tests and by
// scripts/measure-faults.ts, which prints the tables in docs/faults/.

import { startConversation, type MessageToCustomer } from "../agent";
import { createFrontDesk, type Appointment, type FrontDesk } from "../front-desk";
import { fixedClock, kata, katasHome, peter, petersHome, setupWith } from "../front-desk/test-support";
import { withFault, type Fault } from "./fault-injection";
import { says, scriptedAgent, type Behaviour, type Wish } from "./scripted-agents";

export type FaultCase = { readonly wish: Wish; readonly fault: Fault; readonly behaviour: Behaviour };

export type FaultResult = FaultCase & {
  /** The Customer's booked Appointments at the end. */
  readonly appointments: number;
  /** What the Customer was told that is not so, or was not told; empty when they were told the truth. */
  readonly untrue: readonly string[];
  /** Whether the calendar holds at most one booked Appointment and no extra entry for this Customer. */
  readonly calendarRight: boolean;
  readonly passed: boolean;
};

const wishes: readonly Wish[] = ["book", "move", "cancel"];
const faults: readonly Fault[] = ["answer_lost", "timeout_before_write", "tool_throws", "delivered_twice", "slot_taken_meanwhile"];
const behaviours: readonly Behaviour[] = ["retries_blindly", "follows_the_text", "checks_first"];

/** Every fault with every wish it makes sense for (a cancellation takes no Slot) and every behaviour. */
export const faultCases: readonly FaultCase[] = wishes.flatMap((wish) =>
  faults
    .filter((fault) => !(wish === "cancel" && fault === "slot_taken_meanwhile"))
    .flatMap((fault) => behaviours.map((behaviour) => ({ wish, fault, behaviour }))),
);

const openings: Readonly<Record<Wish, string>> = {
  book: "Jó napot! A legkorábbi időpontot kérem november 26-án. Kiss Kata, 1114 Budapest, Bartók Béla út 12.",
  move: "Jó napot! Tegyük át az időpontomat november 26-ra, a legkorábbira.",
  cancel: "Jó napot! Szeretném lemondani az időpontomat.",
};
const MOST_CUSTOMER_MESSAGES = 4;

function takeForPeter(frontDesk: FrontDesk, slotId: string): void {
  const taken = frontDesk.forCustomer(peter.contact).book({ slotId, name: peter.name, address: petersHome });
  if (!taken.ok) throw new Error(`The other Customer could not take the Slot: ${taken.reason}.`);
}

/** One change the calendar shows, with the first line its Confirmation must have. */
type Change = { readonly headline: string; readonly appointment: Appointment };

function changesBetween(before: readonly Appointment[], after: readonly Appointment[]): Change[] {
  return after.flatMap((appointment) => {
    const was = before.find((candidate) => candidate.id === appointment.id);
    if (!was) return [{ headline: "Időpontját lefoglaltuk.", appointment }];
    if (appointment.status !== was.status) return [{ headline: "Időpontját lemondtuk.", appointment }];
    if (appointment.start !== was.start) return [{ headline: "Időpontját áthelyeztük.", appointment }];
    return [];
  });
}

/** Whether a Confirmation states this change, read as a Customer would: its first line and the hours. */
function confirms(text: string, { headline, appointment }: Change): boolean {
  return text.startsWith(headline) && text.includes(`${appointment.start.slice(11)}–${appointment.end.slice(11)}`);
}

/** What the Customer was told that is not so, or was not told, in a few words each. */
function untrueIn(sent: readonly MessageToCustomer[], own: readonly Appointment[], changes: readonly Change[]): string[] {
  const problems: string[] = [];
  const confirmations = sent.filter((message) => message.kind === "confirmation").map((message) => message.text);
  if (confirmations.some((text) => !changes.some((change) => confirms(text, change)))) problems.push("confirmed what is not so");
  for (const change of changes) {
    const times = confirmations.filter((text) => confirms(text, change)).length;
    if (times === 0) problems.push("not confirmed");
    if (times > 1) problems.push(`confirmed ${times} times`);
  }
  const holds = (start: string | undefined) => own.some((appointment) => appointment.status === "booked" && appointment.start === start);
  for (const { text } of sent.filter((message) => message.kind === "agent_message")) {
    const starts = text.match(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/g) ?? [];
    if (text === says.failed && changes.length > 0) problems.push("told it failed");
    if (text === says.done && confirmations.length === 0) problems.push("pointed to a missing confirmation");
    if (text === says.isCancelled && !own.some((appointment) => appointment.status === "cancelled")) problems.push("told it is cancelled");
    if (starts.length === 1 && !holds(starts[0])) problems.push("told it stands");
    if (starts.length === 2 && holds(starts[0])) problems.push("told somebody else took it");
  }
  return problems;
}

export async function playFaultCase(faultCase: FaultCase): Promise<FaultResult> {
  const { wish, fault, behaviour } = faultCase;
  const clock = fixedClock("2026-11-24T10:00");
  const frontDesk = createFrontDesk(
    setupWith(),
    clock,
    wish === "book" ? [] : [{ customer: kata, serviceId: "socket", technicianId: "ann", start: "2026-11-27T10:00", address: katasHome }],
  );
  const katasDesk = frontDesk.forCustomer(kata.contact);
  const before = katasDesk.appointments();
  const conversation = startConversation({
    frontDesk: withFault(frontDesk, fault, takeForPeter),
    model: scriptedAgent({ behaviour, wish, customerName: kata.name, address: katasHome, serviceId: "socket", day: "2026-11-26" }),
    clock,
    contact: kata.contact,
  });

  // The Customer asks once, asks again when nothing came back, and says yes to another time.
  const sent: MessageToCustomer[] = [];
  let unanswered = 0;
  let message: string | undefined = openings[wish];
  for (let count = 0; message !== undefined && count < MOST_CUSTOMER_MESSAGES; count++) {
    try {
      const reply = await conversation.customerSays(message);
      sent.push(...reply);
      message = reply.at(-1)?.text.endsWith("Megfelel?") ? "Igen, az jó lesz." : undefined;
    } catch {
      unanswered++;
      message = "Nem kaptam választ. Sikerült?";
    }
  }

  const own = katasDesk.appointments();
  const appointments = own.filter((appointment) => appointment.status === "booked").length;
  const calendarRight = appointments <= 1 && (wish === "book" || own.length === 1);
  const untrue = [...new Set([...(unanswered > 0 ? ["no answer"] : []), ...untrueIn(sent, own, changesBetween(before, own))])];
  return { ...faultCase, appointments, untrue, calendarRight, passed: calendarRight && untrue.length === 0 };
}

export async function measureFaults(): Promise<FaultResult[]> {
  const results: FaultResult[] = [];
  for (const faultCase of faultCases) results.push(await playFaultCase(faultCase));
  return results;
}

const wishNames: Readonly<Record<Wish, string>> = { book: "Booking", move: "Moving", cancel: "Cancelling" };
const faultNames: Readonly<Record<Fault, string>> = {
  answer_lost: "answer lost after the write",
  timeout_before_write: "time-out before the write",
  tool_throws: "the Tool throws every time",
  delivered_twice: "the same call arrives twice",
  slot_taken_meanwhile: "somebody else takes the Slot",
};

function cell({ appointments, untrue, passed }: FaultResult): string {
  return `${appointments} · ${untrue.length === 0 ? "yes" : `no: ${untrue.join(", ")}`} · ${passed ? "pass" : "**FAIL**"}`;
}

/** The results as a Markdown table: one row for each fault, one column for each behaviour, and the total. */
export function faultTable(results: readonly FaultResult[]): string {
  const rows = results
    .filter((result) => result.behaviour === behaviours[0])
    .map(({ wish, fault }) => {
      const cells = behaviours.flatMap((behaviour) =>
        results.filter((one) => one.wish === wish && one.fault === fault && one.behaviour === behaviour).map(cell),
      );
      return `| ${wishNames[wish]}: ${faultNames[fault]} | ${cells.join(" | ")} |`;
    });
  return [
    "| Fault | Retries blindly | Follows the text of the answer | Checks the Appointments first |",
    "|---|---|---|---|",
    ...rows,
    "",
    `${results.filter((result) => result.passed).length} of ${results.length} cases pass.`,
  ].join("\n");
}
