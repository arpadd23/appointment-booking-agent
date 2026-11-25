import { describe, expect, it } from "vitest";
import { hungarian } from "./texts";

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
