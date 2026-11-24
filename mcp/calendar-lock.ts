// One calendar file, one server at a time. The calendar file is read only at start-up, so two
// servers on one file would not see each other's bookings and could double-book. A server
// therefore takes an exclusive lock for its calendar file at start-up and holds it until it ends.
//
// The lock is a file beside the calendar file, created so that creation fails if it already
// exists, holding the process id and the start time. A lock whose process no longer exists is
// stale and is taken over. A lock that cannot be read is treated as held.

import { closeSync, openSync, readFileSync, renameSync, unlinkSync, writeSync } from "node:fs";
import { StartUpError } from "./start-up";

type LockContent = { readonly pid: number; readonly startedAt: string };

export type LockOptions = {
  /** Default: this process. */
  readonly pid?: number;
  /** Default: the machine's time. */
  readonly now?: () => Date;
  /** Default: isProcessRunning. */
  readonly isRunning?: (pid: number) => boolean;
  /** Where the line about taking over a stale lock goes. Default: standard error. */
  readonly log?: (line: string) => void;
};

export type CalendarLock = {
  readonly path: string;
  /** Removes the lock file if it is still this server's. Safe to call more than once. */
  release(): void;
};

/** True if a process with this id exists. One that exists but may not be signalled counts as running. */
export function isProcessRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

function readLock(path: string): LockContent | undefined {
  try {
    const content = JSON.parse(readFileSync(path, "utf8")) as Partial<LockContent>;
    return Number.isInteger(content.pid) && typeof content.startedAt === "string" ? (content as LockContent) : undefined;
  } catch {
    return undefined;
  }
}

/** Creates the lock file, or answers false if it already exists. */
function tryCreate(path: string, content: LockContent): boolean {
  let descriptor: number;
  try {
    descriptor = openSync(path, "wx");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") return false;
    throw new StartUpError(`Cannot create the lock file "${path}": ${(error as Error).message}`);
  }
  try {
    writeSync(descriptor, JSON.stringify(content));
  } finally {
    closeSync(descriptor);
  }
  return true;
}

/** Takes the lock for this calendar file, or throws a StartUpError saying who holds it. */
export function lockCalendar(calendarFile: string, options: LockOptions = {}): CalendarLock {
  const path = `${calendarFile}.lock`;
  const mine: LockContent = { pid: options.pid ?? process.pid, startedAt: (options.now ?? (() => new Date()))().toISOString() };
  const isRunning = options.isRunning ?? isProcessRunning;
  const log = options.log ?? ((line: string) => console.error(line));

  if (!tryCreate(path, mine)) {
    const holder = readLock(path);
    if (holder === undefined) {
      throw new StartUpError(
        `Another server may be using this calendar: the lock file "${path}" exists but cannot be read. If no server is running on "${calendarFile}", delete the lock file.`,
      );
    }
    if (isRunning(holder.pid)) {
      throw new StartUpError(
        `Another server is using this calendar: "${calendarFile}" is locked by process ${holder.pid}, started ${holder.startedAt}. The lock file is "${path}". Only one server may use a calendar file at a time.`,
      );
    }
    // Move the stale lock aside first: of two servers taking it over at once, only one can move it.
    const aside = `${path}.${mine.pid}.stale`;
    try {
      renameSync(path, aside);
    } catch {
      throw new StartUpError(`Another server is taking over the stale lock "${path}" at the same moment. Try again.`);
    }
    const moved = readLock(aside);
    if (moved?.pid !== holder.pid || moved.startedAt !== holder.startedAt) {
      // What was moved is another server's fresh lock, not the stale one: put it back.
      renameSync(aside, path);
      throw new StartUpError(`Another server took the lock "${path}" at the same moment. Try again.`);
    }
    unlinkSync(aside);
    if (!tryCreate(path, mine)) throw new StartUpError(`Another server took the lock "${path}" at the same moment. Try again.`);
    log(`Took over the stale lock "${path}": its process ${holder.pid}, started ${holder.startedAt}, no longer exists.`);
  }

  return {
    path,
    release() {
      const holder = readLock(path);
      if (holder?.pid === mine.pid && holder.startedAt === mine.startedAt) unlinkSync(path);
    },
  };
}
