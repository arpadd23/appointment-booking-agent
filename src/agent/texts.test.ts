import { describe, expect, it } from "vitest";
import { createFrontDesk } from "../front-desk";
import { fixedClock, kata, setupWith } from "../front-desk/test-support";
import type { ModelFailureReason } from "./model";
import { hungarian, type CodeHandoffCause } from "./texts";

describe("the Handoff summary code writes when the Agent cannot finish", () => {
  // Every cause, kept complete by the types: a cause or a failure reason added later must be added here.
  const failureReasons = {
    refused: true,
    cut_off: true,
    unavailable: true,
    request_rejected: true,
    unusable_reply: true,
    unknown: true,
  } satisfies Record<ModelFailureReason, true>;
  const causesByKind = {
    model_call_limit: [{ kind: "model_call_limit", limit: 1 }],
    tool_call_limit: [{ kind: "tool_call_limit", limit: 1 }],
    model_failed: (Object.keys(failureReasons) as ModelFailureReason[]).map((reason) => ({ kind: "model_failed", reason })),
    empty_replies: [{ kind: "empty_replies" }],
    blocked_messages: [{ kind: "blocked_messages" }],
    unanswered_tool_calls: [{ kind: "unanswered_tool_calls" }],
  } satisfies { [Kind in CodeHandoffCause["kind"]]: readonly Extract<CodeHandoffCause, { kind: Kind }>[] };
  const causes: readonly CodeHandoffCause[] = Object.values(causesByKind).flat();

  it.each(causes.map((cause) => [JSON.stringify(cause), cause] as const))(
    "is never refused by the Front desk as saying nothing, for %s, even after an empty Customer message",
    (_name, cause) => {
      const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));

      const result = frontDesk.forCustomer(kata.contact).handOff({ reason: "cannot_finish", summary: hungarian.codeHandoffSummary(cause, "") });

      expect(result).toMatchObject({ ok: true });
    },
  );
});

describe("the Handoff summary code writes when the Agent signalled an emergency but its hand_off did not happen", () => {
  it("names the emergency and quotes the Customer's last message", () => {
    expect(hungarian.codeEmergencyHandoffSummary("Szikrázik a konnektor!")).toBe(
      "Az asszisztens vészhelyzetet jelzett, de a rendszer nem hajtotta végre az átadási hívását. Az ügyfél utolsó üzenete: „Szikrázik a konnektor!”",
    );
  });

  it.each(["", " ", "x", "Szikrázik a konnektor!"])("is never refused by the Front desk as saying nothing, after the Customer message %j", (message) => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));

    const result = frontDesk.forCustomer(kata.contact).handOff({ reason: "emergency", summary: hungarian.codeEmergencyHandoffSummary(message) });

    expect(result).toMatchObject({ ok: true });
  });
});

describe("the fixed texts code sends after a Handoff", () => {
  // The Owner's rule of 2026-11-25: no notice after a Handoff promises when a colleague gets in touch.
  it.each([
    ["emergencyNotice", hungarian.emergencyNotice],
    ["handoffNotice", hungarian.handoffNotice],
    ["conversationClosed", hungarian.conversationClosed],
    ["discountHandoffNotice", hungarian.discountHandoffNotice("Extra socket", 18000)],
    ["lateCancellationHandoffNotice", hungarian.lateCancellationHandoffNotice],
    ["lateMoveHandoffNotice", hungarian.lateMoveHandoffNotice],
  ])("%s promises no time for a colleague's answer", (_name, text) => {
    expect(text).not.toMatch(/hamarosan|azonnal/i);
  });
});
