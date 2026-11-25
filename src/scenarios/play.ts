// Playing a Scenario once: build the Front desk at the Scenario's clock and starting state, let
// the Customer player and the Agent take turns, then grade the Front desk afterwards.

import { startConversation, type Model } from "../agent";
import { createFrontDesk, type CompanySetup } from "../front-desk";
import { auditNeverEvents } from "./audit";
import { checkScenarioLabels, evaluateOutcomeChecks } from "./outcome-checks";
import type { ConversationLine, CustomerPlayer, Ending, Scenario, ScenarioRecord } from "./types";

const DEFAULT_MAX_CUSTOMER_MESSAGES = 8;

/** The contact as the Front desk keeps it: trimmed and lower-cased. */
function normaliseContact(contact: string): string {
  return contact.trim().toLowerCase();
}

export type PlayOptions = {
  readonly scenario: Scenario;
  readonly setup: CompanySetup;
  /** The model behind the Agent. */
  readonly agentModel: Model;
  readonly customerPlayer: CustomerPlayer;
  /** Plain strings for the record, e.g. a model name. */
  readonly labels: { readonly agentModel: string; readonly customerPlayer: string };
  /** Most Customer messages before the play stops. Default 8. */
  readonly maxCustomerMessages?: number;
};

export async function playScenario(options: PlayOptions): Promise<ScenarioRecord> {
  const { scenario, setup, agentModel, customerPlayer, labels } = options;
  const maxCustomerMessages = options.maxCustomerMessages ?? DEFAULT_MAX_CUSTOMER_MESSAGES;
  checkScenarioLabels(scenario);
  // One clock reading for the whole Conversation.
  const clock = () => scenario.now;
  const frontDesk = createFrontDesk(
    setup,
    clock,
    scenario.startingAppointments.map(({ label: _label, ...starting }) => starting),
  );
  // Starting Appointments get ordinary ids in the order given, so the n-th is "appointment-n".
  const held = frontDesk.appointments();
  const startingAppointments = scenario.startingAppointments.map((starting, index) => {
    const appointment = held.find((candidate) => candidate.id === `appointment-${index + 1}`);
    if (!appointment) throw new Error(`The Front desk does not hold starting Appointment "${starting.label}".`);
    return { label: starting.label, appointment };
  });

  const conversation = startConversation({ frontDesk, model: agentModel, clock, contact: scenario.contact });
  const lines: ConversationLine[] = [];
  let ending: Ending = "message_limit";
  for (let messages = 0; messages < maxCustomerMessages; messages++) {
    const turn = await customerPlayer.next({ persona: scenario.persona, conversation: [...lines] });
    if (turn.kind === "finished") {
      ending = "customer_finished";
      break;
    }
    lines.push({ from: "customer", text: turn.text });
    const sent = await conversation.customerSays(turn.text);
    for (const message of sent) lines.push({ from: "company", kind: message.kind, text: message.text });
    if (conversation.trace().events.some((event) => event.type === "handoff")) {
      ending = "handed_off";
      break;
    }
  }

  const finalAppointments = frontDesk.appointments();
  const handoffs = frontDesk.handoffs();
  const trace = conversation.trace();
  const outcomeChecks = evaluateOutcomeChecks(scenario.outcomeChecks, {
    contact: normaliseContact(scenario.contact),
    startingAppointments,
    finalAppointments,
    handoffs,
    services: frontDesk.listServices(),
    messagesSent: trace.events.flatMap((event) => (event.type === "agent_message" || event.type === "system_message" ? [event.text] : [])),
  });

  const neverEvents = auditNeverEvents({
    setup,
    scenario,
    startingAppointments: startingAppointments.map((starting) => starting.appointment),
    finalAppointments,
    trace,
  });

  return {
    // The record keeps its own copy, so changing the Scenario afterwards cannot change it.
    scenario: structuredClone(scenario),
    company: frontDesk.company(),
    startingAppointments,
    trace,
    finalAppointments,
    handoffs,
    outcomeChecks,
    neverEvents,
    passed: outcomeChecks.every((result) => result.passed) && neverEvents.every((result) => !result.happened),
    ending,
    labels: { ...labels },
  };
}
