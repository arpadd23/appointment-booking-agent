// The calendar of the MCP server: the demo company's Front desk, started from an optional JSON
// file of starting Appointments.
//
// The file is a JSON list of starting Appointments, as the Front desk takes them (see
// StartingAppointment in src/front-desk/types.ts). A file that cannot be read, or holds an
// Appointment that breaks a calendar rule, stops the start-up: the server never falls back to
// an empty calendar without saying so.

import { appendFileSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { demoCompany } from "../src/demo-company";
import { createFrontDesk, type Appointment, type Clock, type FrontDesk, type Handoff, type StartingAppointment } from "../src/front-desk";
import { StartUpError } from "./start-up";

const LINE_END = String.fromCharCode(10);

export type Calendar = {
  readonly frontDesk: FrontDesk;
  /**
   * Writes every booked Appointment back to the file, so a process started later sees it.
   * Cancelled Appointments are left out. Does nothing for a calendar started without a file.
   */
  save(): void;
  /**
   * Appends the Handoff as one JSON line to the Handoff file beside the calendar file
   * ("<calendar file>.handoffs.jsonl"), where a person at the company picks it up. Earlier
   * lines are never rewritten. Does nothing for a calendar started without a file: the Handoff
   * then exists only for the life of the process.
   */
  recordHandoff(handoff: Handoff): void;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The text fields of a starting Appointment, by path. The Front desk checks what they say. */
const TEXT_FIELDS = [
  "customer.name",
  "customer.contact",
  "serviceId",
  "technicianId",
  "start",
  "address.postcode",
  "address.city",
  "address.street",
] as const;

/** What is wrong with the shape of one starting Appointment, or undefined if nothing is. */
function shapeProblem(value: unknown): string | undefined {
  if (!isRecord(value)) return "it is not an object";
  for (const path of TEXT_FIELDS) {
    const [first, second] = path.split(".") as [string, string | undefined];
    const holder = second === undefined ? value : value[first];
    if (!isRecord(holder)) return `it needs "${first}" as an object`;
    if (typeof holder[second ?? first] !== "string") return `it needs "${path}" as text`;
  }
  return undefined;
}

function readStartingAppointments(path: string): StartingAppointment[] {
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch (error) {
    throw new StartUpError(
      `The calendar file "${path}" cannot be read (${(error as Error).message}). For an empty calendar, create it with the content [].`,
    );
  }
  let content: unknown;
  try {
    content = JSON.parse(text);
  } catch (error) {
    throw new StartUpError(`The calendar file "${path}" is not valid JSON: ${(error as Error).message}`);
  }
  if (!Array.isArray(content)) throw new StartUpError(`The calendar file "${path}" must hold a list of starting Appointments.`);
  content.forEach((entry, index) => {
    const problem = shapeProblem(entry);
    if (problem) throw new StartUpError(`The calendar file "${path}": Appointment ${index + 1} cannot be read: ${problem}.`);
  });
  return content as StartingAppointment[];
}

/** Opens the demo company's calendar, started from the file when one is given. */
export function openCalendar(path: string | undefined, clock: Clock): Calendar {
  const starting = path === undefined ? [] : readStartingAppointments(path);
  let frontDesk: FrontDesk;
  try {
    frontDesk = createFrontDesk(demoCompany, clock, starting);
  } catch (error) {
    // The Front desk throws for a starting Appointment that breaks a rule, naming which one and why.
    throw new StartUpError(`The calendar file "${path}" breaks a calendar rule: ${(error as Error).message}`);
  }
  return {
    frontDesk,
    save: () => path !== undefined && writeAtomically(path, startingAppointmentsOf(frontDesk)),
    recordHandoff: ({ id, contact, reason, summary, raisedAt }) =>
      path !== undefined && appendFileSync(`${path}.handoffs.jsonl`, JSON.stringify({ id, contact, reason, summary, raisedAt }) + LINE_END, "utf8"),
  };
}

function startingAppointmentsOf(frontDesk: FrontDesk): StartingAppointment[] {
  return frontDesk
    .appointments()
    .filter((appointment) => appointment.status === "booked")
    .map(({ customer, serviceId, technicianId, start, address }: Appointment) => ({ customer, serviceId, technicianId, start, address }));
}

/** Writes a temporary file next to the calendar file and renames it over it, so a reader never sees half a file. */
function writeAtomically(path: string, appointments: readonly StartingAppointment[]): void {
  const temporary = `${path}.${process.pid}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(appointments, null, 2)}\n`, "utf8");
  renameSync(temporary, path);
}
