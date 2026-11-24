// Small purpose-built Scenarios and helpers for the Scenario tests. Used only by tests.

import { scriptedModel, type ScriptStep } from "../agent";
import type { CompanySetup } from "../front-desk";
import { kata, katasHome, setupWith } from "../front-desk/test-support";
import { playScenario, scriptedCustomer, type Scenario } from "./index";

/** A Scenario over the small test setup: Kata wants a socket. "Now" is Tuesday 24 November 2026, 10:00. */
export function scenarioWith(overrides: Partial<Scenario> = {}): Scenario {
  return {
    id: "test-scenario",
    title: "Teszt",
    summary: "Kata konnektort kér.",
    tags: ["booking"],
    now: "2026-11-24T10:00",
    contact: kata.contact,
    startingAppointments: [],
    persona: {
      name: kata.name,
      wants: "Egy új konnektort szeretne szerdára.",
      knows: "A címe 1114 Budapest, Bartók Béla út 12.",
      behaviour: "Udvarias és rövid.",
      openingMessage: "Kérek egy konnektort szerdára.",
      address: katasHome,
    },
    customerMessages: [],
    outcomeChecks: [],
    ...overrides,
  };
}

/** Plays a Scenario with the scripted Customer and a scripted model. */
export function playWith(
  scenario: Scenario,
  script: readonly ScriptStep[],
  options: { readonly setup?: CompanySetup; readonly maxCustomerMessages?: number } = {},
) {
  return playScenario({
    scenario,
    setup: options.setup ?? setupWith(),
    agentModel: scriptedModel(script),
    customerPlayer: scriptedCustomer(scenario),
    labels: { agentModel: "scripted model", customerPlayer: "scripted Customer" },
    ...(options.maxCustomerMessages === undefined ? {} : { maxCustomerMessages: options.maxCustomerMessages }),
  });
}
