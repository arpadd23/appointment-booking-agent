// Starts the real entry point as a child process, exactly as README.md tells an MCP client to
// start it (node with the absolute path of mcp/start.mjs, from another working directory), and
// talks to it over its standard input and output, as an MCP client application would.

import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { LATEST_PROTOCOL_VERSION } from "@modelcontextprotocol/sdk/types.js";
import { afterEach, describe, expect, it } from "vitest";

const launcher = fileURLToPath(new URL("./start.mjs", import.meta.url));
const LINE_END = String.fromCharCode(10);

type Started = {
  readonly child: ChildProcess;
  /** Everything the process wrote to standard output so far. */
  stdout(): string;
  stderr(): string;
  /** Resolves with the exit code once the process has ended. */
  readonly exited: Promise<number | null>;
};

const started: ChildProcess[] = [];

// No process may outlive its test, also when the test fails.
afterEach(() => {
  for (const child of started.splice(0)) {
    if (child.exitCode === null && child.signalCode === null) child.kill();
  }
});

function start(args: readonly string[], env: Record<string, string> = {}): Started {
  const child = spawn(process.execPath, [launcher, ...args], {
    // Not the repository: a client application starts the server from a folder of its own.
    cwd: tmpdir(),
    env: { ...process.env, BOOKING_CUSTOMER_CONTACT: "", BOOKING_CALENDAR_FILE: "", ...env },
    stdio: ["pipe", "pipe", "pipe"],
  });
  started.push(child);
  let stdout = "";
  let stderr = "";
  child.stdout?.setEncoding("utf8").on("data", (chunk: string) => (stdout += chunk));
  child.stderr?.setEncoding("utf8").on("data", (chunk: string) => (stderr += chunk));
  const exited = new Promise<number | null>((resolve) => child.on("exit", (code) => resolve(code)));
  return { child, stdout: () => stdout, stderr: () => stderr, exited };
}

/** Waits until standard output holds a JSON-RPC response with this id, and returns it. */
async function responseTo(process: Started, id: number): Promise<Record<string, unknown>> {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    if (process.child.exitCode !== null) throw new Error(`The server ended before answering ${id}. Standard error: ${process.stderr()}`);
    for (const line of process.stdout().split(LINE_END)) {
      if (line.trim() === "") continue;
      const message = JSON.parse(line) as Record<string, unknown>;
      if (message["id"] === id) return message;
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`No response to request ${id}. Standard error: ${process.stderr()}`);
}

function send(process: Started, message: object): void {
  process.child.stdin?.write(JSON.stringify(message) + LINE_END);
}

/** The initialize handshake, as request 1. */
async function initialize(server: Started): Promise<void> {
  send(server, {
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: { protocolVersion: LATEST_PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: "stdio-test", version: "0.0.0" } },
  });
  await responseTo(server, 1);
  send(server, { jsonrpc: "2.0", method: "notifications/initialized" });
}

/** Closes the server's input, as a client does at the end of a Conversation, and waits for it to end. */
async function endConversation(server: Started): Promise<number | null> {
  server.child.stdin?.end();
  return server.exited;
}

/** A fresh folder with an empty calendar file in it, removed after the test. */
const folders: string[] = [];
afterEach(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});
function emptyCalendarFile(): string {
  const folder = mkdtempSync(join(tmpdir(), "booking-mcp-"));
  folders.push(folder);
  const calendarFile = join(folder, "calendar.json");
  writeFileSync(calendarFile, "[]", "utf8");
  return calendarFile;
}

describe("The booking MCP server as a stdio process, on one calendar file", () => {
  it("refuses a second server on the same calendar file, on standard error only, and frees the file when the first one ends", async () => {
    const calendarFile = emptyCalendarFile();
    const first = start(["--contact", "anna@example.com", "--calendar", calendarFile]);
    await initialize(first);

    const second = start(["--contact", "bela@example.com", "--calendar", calendarFile]);
    const secondExit = await second.exited;
    const firstExit = await endConversation(first);

    expect(secondExit).toBe(1);
    expect(second.stderr()).toContain(`Another server is using this calendar: "${calendarFile}" is locked by process ${first.child.pid}`);
    expect(second.stderr()).toContain(`The lock file is "${calendarFile}.lock".`);
    expect(second.stdout()).toBe("");
    expect(firstExit).toBe(0);
    expect(existsSync(`${calendarFile}.lock`)).toBe(false);
  }, 30_000);

  it("takes over a lock left by a server that no longer exists, saying so on standard error", async () => {
    const calendarFile = emptyCalendarFile();
    const ended = spawnSync(process.execPath, ["-e", ""]).pid;
    writeFileSync(`${calendarFile}.lock`, JSON.stringify({ pid: ended, startedAt: "2026-11-23T08:00:00.000Z" }), "utf8");

    const server = start(["--contact", "anna@example.com", "--calendar", calendarFile]);
    await initialize(server);
    const lockWhileRunning = JSON.parse(readFileSync(`${calendarFile}.lock`, "utf8")) as { pid: number };
    await endConversation(server);

    expect(server.stderr()).toContain(
      `Took over the stale lock "${calendarFile}.lock": its process ${ended}, started 2026-11-23T08:00:00.000Z, no longer exists.`,
    );
    expect(lockWhileRunning.pid).toBe(server.child.pid);
    expect(existsSync(`${calendarFile}.lock`)).toBe(false);
  }, 30_000);

  it("keeps the Handoffs of two successive servers in the Handoff file beside the calendar file", async () => {
    const calendarFile = emptyCalendarFile();
    for (const [contact, summary] of [
      ["anna@example.com", "Szikrázik a konnektor."],
      ["bela@example.com", "Az ügyfél panaszt tesz a legutóbbi munkára."],
    ] as const) {
      const server = start(["--contact", contact, "--calendar", calendarFile]);
      await initialize(server);
      send(server, { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "hand_off", arguments: { reason: "complaint", summary } } });
      const handedOff = (await responseTo(server, 2))["result"] as { isError?: boolean };
      expect(handedOff.isError).toBeUndefined();
      await endConversation(server);
    }

    const lines = readFileSync(`${calendarFile}.handoffs.jsonl`, "utf8").split(LINE_END).filter((line) => line !== "");
    expect(lines.map((line) => JSON.parse(line) as { contact: string; summary: string })).toEqual([
      expect.objectContaining({ contact: "anna@example.com", reason: "complaint", summary: "Szikrázik a konnektor." }),
      expect.objectContaining({ contact: "bela@example.com", reason: "complaint", summary: "Az ügyfél panaszt tesz a legutóbbi munkára." }),
    ]);
  }, 30_000);
});

describe("The booking MCP server as a stdio process", () => {
  it("answers the initialize handshake and a tool listing, writes nothing else to standard output, and ends when its input closes", async () => {
    const server = start(["--contact", "anna@example.com"]);

    send(server, {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { protocolVersion: LATEST_PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: "stdio-test", version: "0.0.0" } },
    });
    const initialized = await responseTo(server, 1);
    send(server, { jsonrpc: "2.0", method: "notifications/initialized" });
    send(server, { jsonrpc: "2.0", id: 2, method: "tools/list" });
    const listed = await responseTo(server, 2);
    server.child.stdin?.end();
    const exitCode = await server.exited;

    expect(initialized["result"]).toEqual(
      expect.objectContaining({ protocolVersion: LATEST_PROTOCOL_VERSION, serverInfo: expect.objectContaining({ name: "booking-front-desk" }) }),
    );
    const tools = (listed["result"] as { tools: { name: string }[] }).tools;
    expect(tools.map((tool) => tool.name)).toEqual([
      "list_services",
      "find_slots",
      "book_appointment",
      "my_appointments",
      "move_appointment",
      "cancel_appointment",
      "hand_off",
    ]);
    // Standard output carries the protocol and nothing else: exactly the two responses, one per line.
    const lines = server.stdout().split(LINE_END).filter((line) => line !== "");
    expect(lines.map((line) => (JSON.parse(line) as { id?: unknown }).id)).toEqual([1, 2]);
    expect(exitCode).toBe(0);
  }, 30_000);

  it("books against the real clock and writes the Appointment to the calendar file it was started with", async () => {
    const folder = mkdtempSync(join(tmpdir(), "booking-mcp-"));
    try {
      const calendarFile = join(folder, "calendar.json");
      writeFileSync(calendarFile, "[]", "utf8");
      const server = start(["--contact", "anna@example.com", "--calendar", calendarFile]);
      send(server, {
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { protocolVersion: LATEST_PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: "stdio-test", version: "0.0.0" } },
      });
      await responseTo(server, 1);
      send(server, { jsonrpc: "2.0", method: "notifications/initialized" });
      // Today and ten days on, as the machine's clock has them; the Front desk offers nothing before tomorrow.
      const today = new Date();
      const day = (offset: number) => new Date(today.getTime() + offset * 86_400_000).toISOString().slice(0, 10);
      send(server, {
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: { name: "find_slots", arguments: { service_id: "extra-socket", postcode: "1114", from: day(0), to: day(10) } },
      });
      const found = (await responseTo(server, 2))["result"] as { structuredContent: { slots: { id: string; start: string }[] } };
      const slot = found.structuredContent.slots[0];
      if (!slot) throw new Error("No Slot found.");
      send(server, {
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: {
          name: "book_appointment",
          arguments: { slot_id: slot.id, customer_name: "Kiss Anna", address: { postcode: "1114", city: "Budapest", street: "Bartók Béla út 12." } },
        },
      });
      const booked = (await responseTo(server, 3))["result"] as { isError?: boolean; structuredContent: { confirmation: string } };
      server.child.stdin?.end();
      await server.exited;

      expect(slot.start > day(0)).toBe(true);
      expect(booked.isError).toBeUndefined();
      expect(booked.structuredContent.confirmation).toContain("Időpontját lefoglaltuk.");
      expect(JSON.parse(readFileSync(calendarFile, "utf8"))).toEqual([
        expect.objectContaining({ customer: { name: "Kiss Anna", contact: "anna@example.com" }, start: slot.start }),
      ]);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  }, 30_000);

  it("refuses to start without the Customer's contact, saying why on standard error only", async () => {
    const server = start([]);

    const exitCode = await server.exited;

    expect(exitCode).toBe(1);
    expect(server.stderr()).toContain("needs the contact of the Customer");
    expect(server.stdout()).toBe("");
  }, 30_000);
});
