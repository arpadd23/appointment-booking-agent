// The Agent's public interface. Everything other code may use is exported here; the guards and
// the texts behind it are not. The Tool dispatch is exported only so that another Channel's
// adapter (the MCP server in mcp/) carries Tools out through the same code as the Agent loop.
export { startConversation } from "./conversation";
export { inputSchema } from "./json-schema";
export type { JsonSchema } from "./json-schema";
export type { Conversation, ConversationSetup, MessageToCustomer } from "./conversation";
export { systemInstructions } from "./instructions";
export { HarnessStop, ModelFailure, modelFailureReason, ScriptRanOut, scriptedModel } from "./model";
export type {
  FieldShape,
  HistoryEntry,
  InputShape,
  JsonValue,
  Model,
  ModelFailureReason,
  ModelInput,
  ModelReply,
  ScriptedModel,
  ScriptStep,
  ToolCall,
  ToolCallOutcome,
  ToolDescription,
  ToolResult,
} from "./model";
export { handoffNotice, renderConfirmation, runTool, toolContextFor, toolDescriptions } from "./tools";
export type { ListedPriceToTell, ToolContext, ToolRun } from "./tools";
export type {
  AgentMessageEvent,
  AgentTextNotSentEvent,
  AppointmentChange,
  ConfirmationEvent,
  CustomerMessageEvent,
  GuardTrippedEvent,
  HandoffEvent,
  ModelFailedEvent,
  SystemMessageEvent,
  SystemNoteEvent,
  ToolCallEvent,
  ToolCallSkippedEvent,
  ToolResultEvent,
  Trace,
  TraceEvent,
} from "./trace";
