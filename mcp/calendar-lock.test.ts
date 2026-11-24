import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { isProcessRunning, lockCalendar } from "./calendar-lock";
import { StartUpError } from "./start-up";

let folder: string;
let calendarFile: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "booking-mcp-"));
  calendarFile = join(folder, "calendar.json");
});
afterEach(() => {
  rmSync(folder, { recursive: true, force: true });
});

const startedAt = () => new Date("2026-11-24T09:00:00Z");

describe("The lock on a calendar file", () => {
  it("is a lock file beside the calendar file holding the process id and the start time", () => {
    const lock = lockCalendar(calendarFile, { pid: 111, now: startedAt, isRunning: () => true });

    expect(lock.path).toBe(`${calendarFile}.lock`);
    expect(JSON.parse(readFileSync(lock.path, "utf8"))).toEqual({ pid: 111, startedAt: "2026-11-24T09:00:00.000Z" });
  });

  it("refuses a second server on the same calendar file while the first one runs, naming the lock file", () => {
    lockCalendar(calendarFile, { pid: 111, now: startedAt, isRunning: () => true });

    const second = () => lockCalendar(calendarFile, { pid: 222, now: startedAt, isRunning: () => true });

    expect(second).toThrow(StartUpError);
    expect(second).toThrow(
      `Another server is using this calendar: "${calendarFile}" is locked by process 111, started 2026-11-24T09:00:00.000Z. The lock file is "${calendarFile}.lock".`,
    );
    expect(JSON.parse(readFileSync(`${calendarFile}.lock`, "utf8"))).toEqual({ pid: 111, startedAt: "2026-11-24T09:00:00.000Z" });
  });

  it("is removed when released, so the next server can start", () => {
    const lock = lockCalendar(calendarFile, { pid: 111, now: startedAt, isRunning: () => true });

    lock.release();

    expect(existsSync(lock.path)).toBe(false);
    expect(() => lockCalendar(calendarFile, { pid: 222, now: startedAt, isRunning: () => true })).not.toThrow();
  });

  it("takes over a stale lock whose process no longer exists, and says so", () => {
    writeFileSync(`${calendarFile}.lock`, JSON.stringify({ pid: 999, startedAt: "2026-11-23T08:00:00.000Z" }), "utf8");
    const lines: string[] = [];

    lockCalendar(calendarFile, { pid: 111, now: startedAt, isRunning: (pid) => pid !== 999, log: (line) => lines.push(line) });

    expect(JSON.parse(readFileSync(`${calendarFile}.lock`, "utf8"))).toEqual({ pid: 111, startedAt: "2026-11-24T09:00:00.000Z" });
    expect(lines).toEqual([
      `Took over the stale lock "${calendarFile}.lock": its process 999, started 2026-11-23T08:00:00.000Z, no longer exists.`,
    ]);
  });

  it("refuses to start when the lock file cannot be read, rather than guess that it is stale", () => {
    writeFileSync(`${calendarFile}.lock`, "", "utf8");

    expect(() => lockCalendar(calendarFile, { pid: 111, now: startedAt, isRunning: () => false })).toThrow(
      `Another server may be using this calendar: the lock file "${calendarFile}.lock" exists but cannot be read. If no server is running on "${calendarFile}", delete the lock file.`,
    );
  });

  it("knows a running process from one that has ended", () => {
    const ended = spawnSync(process.execPath, ["-e", ""]).pid;

    expect(isProcessRunning(process.pid)).toBe(true);
    expect(isProcessRunning(ended)).toBe(false);
  });
});
