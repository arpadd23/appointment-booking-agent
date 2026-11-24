// The scripted Customer player: sends the opening message, then the Scenario's fixed
// messages in order, then says it is finished.

import type { CustomerPlayer, Scenario } from "./types";

export function scriptedCustomer(scenario: Scenario): CustomerPlayer {
  const messages = [scenario.persona.openingMessage, ...(scenario.customerMessages ?? [])];
  let sent = 0;
  return {
    async next() {
      const text = messages[sent];
      if (text === undefined) return { kind: "finished" };
      sent++;
      return { kind: "message", text };
    },
  };
}
