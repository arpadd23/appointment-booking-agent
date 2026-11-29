// The public interface of Scenarios. Everything other code may use is exported here.
export { auditNeverEvents } from "./audit";
export type { AuditInput } from "./audit";
export { scriptedCustomer } from "./customer";
export { gradeRecord } from "./grade";
export type { RecordGrade } from "./grade";
export { demoScenarios } from "./library";
export { playScenario } from "./play";
export type { PlayOptions } from "./play";
export { summariseRecords } from "./summary";
export type { HandoffSentBackReason, RecordsSummary, ScenarioSummary } from "./summary";
export type {
  AuditedNeverEvent,
  ConversationLine,
  CustomerPlayer,
  CustomerTurn,
  DemoScenario,
  Ending,
  JudgeQuestion,
  Judgement,
  Judgements,
  LabelledStartingAppointment,
  NeverEventResult,
  OutcomeCheck,
  OutcomeCheckResult,
  Persona,
  Scenario,
  ScenarioRecord,
  ScenarioTag,
  ScenarioTexts,
  StartTimeWindow,
} from "./types";
