// The replay module's public interface: everything the page may use. Pure: no React, no DOM.

// A record and a position -> what each pane shows.
export { frameAt, replayOf } from "./replay";
export type {
  CalendarChange,
  CalendarEntry,
  ConversationLine,
  Frame,
  Moment,
  Replay,
  StepEntry,
  StepTone,
  Stop,
} from "./replay";
export type { StepDescription } from "./describe";

// The calendar pane's days.
export { calendarDays, daysWithAppointments } from "./calendar";

// The result panel.
export { describeResults } from "./results";
export type { CheckResult, NeverEventLine, Results } from "./results";

// Which record to show per Scenario.
export { chooseRecords, isStandIn, modelPreference } from "./choose";
export type { LoadedRecord, ScenarioChoice } from "./choose";
export { STAND_IN_AGENT_MODEL } from "./record-labels";

// Hungarian dates and times from the core's wall-clock strings.
export { dateRange, dayAndTime, dayWithWeekday, inSentence, longDate, shortDate, time, weekdayName } from "./format";
