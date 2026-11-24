// Entry point of the booking MCP server over stdio: one process is one Conversation with one
// Customer, whose contact is given at start-up (see start-up.ts and README.md).
//
// Standard output carries the protocol and nothing else; a stray line there breaks the client.
// Every diagnostic goes to standard error.

import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { openCalendar } from "./calendar-file";
import { lockCalendar, type CalendarLock } from "./calendar-lock";
import { budapestClock } from "./clock";
import { createBookingServer } from "./server";
import { readStartUpOptions, StartUpError } from "./start-up";

// Anything that logs with console.log, here or in a dependency, writes to standard error instead.
console.log = console.error;
console.info = console.error;
console.debug = console.error;

/**
 * Removes the calendar lock on every exit path the process can see: a normal end (standard input
 * closed), process.exit, a termination signal, an uncaught error. A forced kill (SIGKILL, or
 * TerminateProcess on Windows) runs no code; its lock is left behind and the next server takes
 * it over as stale, because its process no longer exists.
 */
function releaseOnExit(lock: CalendarLock): void {
  process.on("exit", () => {
    try {
      lock.release();
    } catch (error) {
      console.error(`Could not remove the lock file "${lock.path}": ${(error as Error).message}`);
    }
  });
  for (const [signal, code] of [["SIGINT", 130], ["SIGTERM", 143], ["SIGHUP", 129], ["SIGBREAK", 149]] as const) {
    process.on(signal, () => process.exit(code));
  }
  for (const event of ["uncaughtException", "unhandledRejection"] as const) {
    process.on(event, (error: unknown) => {
      console.error(error);
      process.exit(1);
    });
  }
}

async function main(): Promise<void> {
  const options = readStartUpOptions(process.argv.slice(2), process.env);
  // One calendar file, one server at a time: without a calendar file there is nothing to lock.
  if (options.calendarFile !== undefined) releaseOnExit(lockCalendar(options.calendarFile));
  const calendar = openCalendar(options.calendarFile, budapestClock());
  const server = createBookingServer({
    frontDesk: calendar.frontDesk,
    contact: options.contact,
    afterChange: calendar.save,
    afterHandoff: calendar.recordHandoff,
  });
  // When the client closes standard input, nothing keeps the process alive and it ends.
  await server.connect(new StdioServerTransport());
  console.error(
    `Booking MCP server started for one Customer; calendar: ${options.calendarFile ?? "in memory only (no --calendar file)"}.`,
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof StartUpError ? `Cannot start: ${error.message}` : error);
  process.exitCode = 1;
});
