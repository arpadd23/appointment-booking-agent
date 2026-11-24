// The company clock for the MCP server. The Front desk has no clock of its own and takes one
// that returns company local time; here, outside the pure core, the machine's time is read and
// converted to Budapest local time.

import type { Clock } from "../src/front-desk";

const COMPANY_TIME_ZONE = "Europe/Budapest";

const formatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: COMPANY_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  // h23 writes midnight as 00, never 24.
  hourCycle: "h23",
});

/** "YYYY-MM-DDTHH:MM" in Budapest local time for this instant. Seconds are dropped, not rounded. */
function budapestLocalTime(instant: Date): string {
  const parts = Object.fromEntries(formatter.formatToParts(instant).map((part) => [part.type, part.value]));
  return `${parts["year"]}-${parts["month"]}-${parts["day"]}T${parts["hour"]}:${parts["minute"]}`;
}

/**
 * A Clock that reads `now` on every call and gives it in company local time. `now` is the
 * machine's time by default; tests pass a fixed one.
 */
export function budapestClock(now: () => Date = () => new Date()): Clock {
  return () => budapestLocalTime(now());
}
