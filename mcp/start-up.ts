// Start-up of the MCP server: which Customer the process is for, and where its calendar lives.
//
// One server process is one Conversation with one Customer. The contact comes from how the
// process was started (the Channel's equivalent here), never from a Tool input.

/** Wrong or missing start-up input: the process reports it on standard error and exits. */
export class StartUpError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StartUpError";
  }
}

export type StartUpOptions = {
  /** The contact of the one Customer this process serves, as the Channel would report it. */
  readonly contact: string;
  /** The JSON file of starting Appointments the calendar starts from and is written back to. None: an empty calendar kept in memory only. */
  readonly calendarFile?: string;
};

export type Environment = { readonly [name: string]: string | undefined };

export const CONTACT_VARIABLE = "BOOKING_CUSTOMER_CONTACT";
export const CALENDAR_VARIABLE = "BOOKING_CALENDAR_FILE";

const USAGE = `Start it with --contact <the Customer's contact> (or set ${CONTACT_VARIABLE}) and optionally --calendar <JSON file> (or set ${CALENDAR_VARIABLE}).`;

/** The values of the named options, from "--name value" or "--name=value". */
function readArguments(argv: readonly string[], names: readonly string[]): Map<string, string> {
  const values = new Map<string, string>();
  for (let index = 0; index < argv.length; index++) {
    const argument = argv[index] as string;
    const equals = argument.indexOf("=");
    const name = equals === -1 ? argument : argument.slice(0, equals);
    if (!names.includes(name)) throw new StartUpError(`Unknown start-up argument "${argument}". ${USAGE}`);
    const value = equals === -1 ? argv[++index] : argument.slice(equals + 1);
    if (value === undefined) throw new StartUpError(`The argument ${name} needs a value. ${USAGE}`);
    values.set(name, value);
  }
  return values;
}

/** Reads the start-up options from the command-line arguments, falling back to the environment. */
export function readStartUpOptions(argv: readonly string[], env: Environment): StartUpOptions {
  const values = readArguments(argv, ["--contact", "--calendar"]);
  const contact = (values.get("--contact") ?? env[CONTACT_VARIABLE] ?? "").trim();
  if (contact === "") {
    throw new StartUpError(`The server needs the contact of the Customer it serves, and none was given. ${USAGE}`);
  }
  const calendarFile = values.get("--calendar") ?? env[CALENDAR_VARIABLE];
  return calendarFile === undefined || calendarFile.trim() === "" ? { contact } : { contact, calendarFile };
}
