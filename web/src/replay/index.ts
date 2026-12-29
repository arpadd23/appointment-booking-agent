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

// A Service's name in the page's language.
export { recordedServiceName, serviceName } from "./service-names";

// The result panel.
export { describeResults } from "./results";
export type { CheckResult, NeverEventLine, Results } from "./results";

// The Scenario list: groups, featured and failing Scenarios, and each model's plays.
export { buildCatalogue, groupOrder, isStandIn, modelPreference, playsOf, recordEntriesFrom, recordEntry, scenarioGroup } from "./catalogue";
export type { Catalogue, GroupEntry, GroupId, IndexedRecord, IndexedScenario, ModelPlays, PlayEntry, RecordEntry, ScenarioEntry } from "./catalogue";
export { featuredScenarios } from "./featured";
export { modelName, modelShortName } from "./models";
export { STAND_IN_AGENT_MODEL } from "./record-labels";

// Dates and times in the page's language from the core's wall-clock strings.
export { dateRange, dayAndTime, dayWithWeekday, inSentence, longDate, shortDate, time, timeRange, weekdayName } from "./format";
