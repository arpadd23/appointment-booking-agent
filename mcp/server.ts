// The Front desk's Tools as an MCP server, for one Conversation with one Customer.
//
// The Tools are the Agent's own (src/agent/tools.ts): the same names, descriptions and input
// shapes, carried out by the same runTool against a Customer desk opened for the contact given
// at start-up. No Tool input, argument or resource names the Customer.

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { CallToolRequestSchema, ListToolsRequestSchema, type CallToolResult, type Tool } from "@modelcontextprotocol/sdk/types.js";
import { handoffNotice, inputSchema, renderConfirmation, runTool, toolContextFor, toolDescriptions, type JsonValue, type ToolRun } from "../src/agent";
import type { FrontDesk, Handoff } from "../src/front-desk";

export type BookingServerSetup = {
  readonly frontDesk: FrontDesk;
  /** The contact of the one Customer this server serves, given at start-up. Never a Tool input. */
  readonly contact: string;
  /** Called after an Appointment was booked, moved or cancelled, e.g. to write the calendar file. */
  readonly afterChange?: () => void;
  /** Called after a Handoff, before the result is returned, e.g. to record it where a person picks it up. */
  readonly afterHandoff?: (handoff: Handoff) => void;
  /** Where diagnostics go. Default: standard error. */
  readonly log?: (line: string) => void;
};

const tools: Tool[] = toolDescriptions.map((tool) => ({
  name: tool.name,
  description: tool.description,
  inputSchema: inputSchema(tool.inputShape) as Tool["inputSchema"],
}));

const CONFIRMATION_NOTE =
  "Nothing has been sent to the Customer. Give the Customer the confirmation text exactly as it is written, without changing or summarising it.";
const HANDOFF_NOTE =
  "The Conversation is closed and a person at the company will take over. Nothing has been sent to the Customer: give the Customer the notice exactly as it is written, and make no further changes.";

const NOT_SAVED =
  "The change could not be saved, so treat it as not made: do not tell the Customer that anything was booked, moved, cancelled or handed off. A person at the company must take this up: tell the Customer that their request could not be completed here and that they should contact the company directly. This server refuses every further call until it is restarted.";
const STOPPED =
  "This server could not save its calendar earlier, so it refuses every call until it is restarted. Tell the Customer that their request could not be completed here and that they should contact the company directly.";

type JsonObject = { readonly [key: string]: JsonValue };

function errorResult(output: JsonObject): CallToolResult {
  return { content: [{ type: "text", text: JSON.stringify(output) }], structuredContent: output, isError: true };
}

/**
 * One server is one Conversation: every Customer-specific Tool goes through the one Customer
 * desk opened here for the contact given at start-up.
 */
export function createBookingServer(setup: BookingServerSetup): Server {
  const context = toolContextFor(setup.frontDesk, setup.contact);
  const log = setup.log ?? ((line: string) => console.error(line));
  /**
   * Set once a change could not be saved. The Front desk in memory then holds a change the
   * file does not, so the server fails closed: it refuses every further call until restarted.
   */
  let stopped = false;

  /**
   * What the client gets: the output the Agent's model gets, as JSON text and as structured content.
   *
   * Two differences from the project's own loop. There, code sends the Confirmation and the
   * Handoff notice to the Customer itself and tells the model so. This server cannot reach the
   * Customer, so it hands the client the same texts, rendered by the same code (the Confirmation
   * from the Appointment as the Front desk returned it), for the client to pass on as they are.
   */
  function outputFor(run: ToolRun): JsonObject {
    if (run.change) {
      return {
        appointment: (run.output as JsonObject)["appointment"] ?? null,
        confirmation: renderConfirmation(run.change.kind, run.change.appointment, context),
        note: CONFIRMATION_NOTE,
      };
    }
    if (run.handoff) {
      const notice = handoffNotice(run.handoff.reason, run.listedPriceToTell, run.appointmentStillValidToTell);
      return { handed_off: true, notice: notice.text, note: HANDOFF_NOTE };
    }
    return run.output as JsonObject;
  }

  const server = new Server({ name: "booking-front-desk", version: "0.1.0" }, { capabilities: { tools: {} } });
  server.setRequestHandler(ListToolsRequestSchema, () => ({ tools }));
  server.setRequestHandler(CallToolRequestSchema, (request): CallToolResult => {
    if (stopped) return errorResult({ server_stopped: STOPPED });
    const run = runTool({ id: "mcp", name: request.params.name, input: (request.params.arguments ?? {}) as JsonValue }, context);
    try {
      if (run.change) setup.afterChange?.();
      if (run.handoff) setup.afterHandoff?.(run.handoff);
    } catch (error) {
      stopped = true;
      log(
        `Could not save after ${request.params.name}: ${(error as Error).message}. The change is treated as not made; every further call is refused until the server is restarted.`,
      );
      return errorResult({ not_saved: NOT_SAVED });
    }
    const output = outputFor(run);
    return {
      content: [{ type: "text", text: JSON.stringify(output) }],
      structuredContent: output,
      // A Refusal or a malformed call is a result the client's model reads, marked as an error.
      ...(run.outcome === "ok" ? {} : { isError: true }),
    };
  });
  return server;
}
