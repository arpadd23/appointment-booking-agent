// End to end: a real MCP client from the SDK talks to the booking server in the same process,
// over the SDK's linked in-memory transports.

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { toolDescriptions } from "../src/agent";
import { demoCompany } from "../src/demo-company";
import { createFrontDesk, type FrontDesk } from "../src/front-desk";
import { openCalendar } from "./calendar-file";
import { createBookingServer, type BookingServerSetup } from "./server";

// Tuesday 24 November 2026, 10:00 company local time.
const clock = () => "2026-11-24T10:00";

const clients: Client[] = [];
afterEach(async () => {
  await Promise.all(clients.splice(0).map((client) => client.close()));
});

/** A client connected to a booking server opened for this Customer's contact. */
async function connectWith(setup: BookingServerSetup): Promise<Client> {
  const server = createBookingServer(setup);
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "booking-test-client", version: "0.0.0" });
  await server.connect(serverSide);
  await client.connect(clientSide);
  clients.push(client);
  return client;
}

async function connect(frontDesk: FrontDesk, contact: string, afterChange?: () => void): Promise<Client> {
  return connectWith({ frontDesk, contact, ...(afterChange ? { afterChange } : {}) });
}

describe("The booking MCP server", () => {
  it("lists the Agent's seven Tools with the same names and descriptions", async () => {
    const client = await connect(createFrontDesk(demoCompany, clock), "anna@example.com");

    const { tools } = await client.listTools();

    expect(tools.map((tool) => tool.name)).toEqual([
      "list_services",
      "find_slots",
      "book_appointment",
      "my_appointments",
      "move_appointment",
      "cancel_appointment",
      "hand_off",
    ]);
    expect(tools.map((tool) => tool.description)).toEqual(toolDescriptions.map((tool) => tool.description));
  });

  it("offers the Tools and nothing else: no resources or prompts through which a client could name a Customer", async () => {
    const client = await connect(createFrontDesk(demoCompany, clock), "anna@example.com");

    expect(client.getServerCapabilities()).toEqual({ tools: {} });
    await expect(client.listResources()).rejects.toThrow();
    await expect(client.listPrompts()).rejects.toThrow();
  });

  it("gives each Tool the input shape of the Agent's Tool as a JSON Schema that allows nothing else", async () => {
    const client = await connect(createFrontDesk(demoCompany, clock), "anna@example.com");

    const { tools } = await client.listTools();

    expect(tools.find((tool) => tool.name === "cancel_appointment")?.inputSchema).toEqual({
      type: "object",
      properties: {
        appointment_id: { type: "string", description: "The id of the Appointment, from my_appointments." },
      },
      required: ["appointment_id"],
      additionalProperties: false,
    });
    expect(tools.find((tool) => tool.name === "list_services")?.inputSchema).toEqual({
      type: "object",
      properties: {},
      required: [],
      additionalProperties: false,
    });
    for (const description of toolDescriptions) {
      const listed = tools.find((tool) => tool.name === description.name);
      expect(Object.keys(listed?.inputSchema.properties ?? {})).toEqual(Object.keys(description.inputShape.properties));
      expect(listed?.inputSchema.required).toEqual(description.inputShape.required);
    }
  });

  it("books an Appointment for the Customer it was started for and hands back the Confirmation to pass on as it is", async () => {
    const frontDesk = createFrontDesk(demoCompany, clock);
    let changes = 0;
    const client = await connect(frontDesk, "Anna@Example.com", () => changes++);
    const found = await client.callTool({
      name: "find_slots",
      arguments: { service_id: "extra-socket", postcode: "1114", from: "2026-11-25", to: "2026-11-25", not_after: "08:00" },
    });
    expect(found.structuredContent).toEqual({
      slots: [{ id: "slot-1", start: "2026-11-25T08:00", end: "2026-11-25T09:00", technician: "Kovács Gábor" }],
      more_matching: 0,
    });

    const booked = await client.callTool({
      name: "book_appointment",
      arguments: {
        slot_id: "slot-1",
        customer_name: "Kiss Anna",
        address: { postcode: "1114", city: "Budapest", street: "Bartók Béla út 12." },
      },
    });

    expect(booked.isError).toBeFalsy();
    expect(booked.structuredContent).toEqual({
      appointment: {
        id: "appointment-1",
        status: "booked",
        service_id: "extra-socket",
        service: "Új konnektor beszerelése",
        start: "2026-11-25T08:00",
        end: "2026-11-25T09:00",
        technician: "Kovács Gábor",
        customer_name: "Kiss Anna",
        address: { postcode: "1114", city: "Budapest", street: "Bartók Béla út 12." },
        listed_price_forints: 22000,
      },
      confirmation:
        "Időpontját lefoglaltuk.\nSzolgáltatás: Új konnektor beszerelése\nIdőpont: 2026. november 25., szerda, 08:00–09:00\nSzakember: Kovács Gábor\nCím: 1114 Budapest, Bartók Béla út 12.\nListaár: 22 000 Ft",
      note: "Nothing has been sent to the Customer. Give the Customer the confirmation text exactly as it is written, without changing or summarising it.",
    });
    expect(booked.content).toEqual([{ type: "text", text: JSON.stringify(booked.structuredContent) }]);
    expect(frontDesk.appointments().map((appointment) => appointment.customer.contact)).toEqual(["anna@example.com"]);
    expect(changes).toBe(1);
  });

  it("moves and cancels the Customer's own Appointment, each with its Confirmation to pass on", async () => {
    const frontDesk = createFrontDesk(demoCompany, clock, [
      {
        customer: { name: "Kiss Anna", contact: "anna@example.com" },
        serviceId: "light-fitting",
        technicianId: "eszter",
        start: "2026-11-27T09:00",
        address: { postcode: "1114", city: "Budapest", street: "Bartók Béla út 12." },
      },
    ]);
    let changes = 0;
    const client = await connect(frontDesk, "anna@example.com", () => changes++);
    await client.callTool({
      name: "find_slots",
      arguments: { service_id: "light-fitting", postcode: "1114", from: "2026-11-30", to: "2026-11-30", not_after: "08:00" },
    });

    const moved = await client.callTool({ name: "move_appointment", arguments: { appointment_id: "appointment-1", slot_id: "slot-1" } });
    const cancelled = await client.callTool({ name: "cancel_appointment", arguments: { appointment_id: "appointment-1" } });

    expect(moved.structuredContent).toEqual(
      expect.objectContaining({
        confirmation:
          "Időpontját áthelyeztük.\nSzolgáltatás: Lámpatest cseréje\nIdőpont: 2026. november 30., hétfő, 08:00–09:00\nSzakember: Kovács Gábor\nCím: 1114 Budapest, Bartók Béla út 12.\nListaár: 15 000 Ft",
      }),
    );
    expect(cancelled.structuredContent).toEqual(
      expect.objectContaining({
        confirmation:
          "Időpontját lemondtuk.\nSzolgáltatás: Lámpatest cseréje\nIdőpont: 2026. november 30., hétfő, 08:00–09:00\nSzakember: Kovács Gábor\nCím: 1114 Budapest, Bartók Béla út 12.",
      }),
    );
    expect(changes).toBe(2);

    // Sent again: the cancelled Appointment, no second Confirmation to pass on and nothing to save.
    const again = await client.callTool({ name: "cancel_appointment", arguments: { appointment_id: "appointment-1" } });
    expect(again.isError).toBeUndefined();
    expect(again.structuredContent).toEqual({
      appointment: expect.objectContaining({ id: "appointment-1", status: "cancelled" }),
      already_cancelled: true,
      note: expect.stringContaining("this call changed nothing"),
    });
    expect(changes).toBe(2);
  });

  it("passes on the Front desk's Refusal for a postcode outside the Service area as an error result", async () => {
    const client = await connect(createFrontDesk(demoCompany, clock), "anna@example.com");

    const refused = await client.callTool({
      name: "find_slots",
      arguments: { service_id: "extra-socket", postcode: "1051", from: "2026-11-25", to: "2026-11-27" },
    });

    expect(refused.isError).toBe(true);
    expect(refused.structuredContent).toEqual({
      refusal: { reason: "outside_service_area", message: expect.stringContaining("1051") },
    });
    expect(refused.content).toEqual([{ type: "text", text: JSON.stringify(refused.structuredContent) }]);
  });

  it("answers a malformed call with an error result that says what was wrong, and books nothing", async () => {
    const frontDesk = createFrontDesk(demoCompany, clock);
    const client = await connect(frontDesk, "anna@example.com");

    const withContact = await client.callTool({
      name: "book_appointment",
      arguments: {
        slot_id: "slot-1",
        customer_name: "Kiss Anna",
        contact: "bela@example.com",
        address: { postcode: "1114", city: "Budapest", street: "Bartók Béla út 12." },
      },
    });
    const unknownTool = await client.callTool({ name: "delete_calendar", arguments: {} });

    expect(withContact.isError).toBe(true);
    expect(withContact.structuredContent).toEqual({
      invalid_tool_call: 'The input field "contact" is not part of book_appointment. Nothing was done. Correct the call and try again.',
    });
    expect(unknownTool.isError).toBe(true);
    expect(unknownTool.structuredContent).toEqual({
      invalid_tool_call: expect.stringContaining('There is no Tool named "delete_calendar".'),
    });
    expect(frontDesk.appointments()).toEqual([]);
  });

  it("cannot see, move or cancel another Customer's Appointment", async () => {
    const frontDesk = createFrontDesk(demoCompany, clock, [
      {
        customer: { name: "Nagy Béla", contact: "bela@example.com" },
        serviceId: "extra-socket",
        technicianId: "gabor",
        start: "2026-11-27T09:00",
        address: { postcode: "1221", city: "Budapest", street: "Kossuth utca 3." },
      },
    ]);
    let changes = 0;
    const client = await connect(frontDesk, "anna@example.com", () => changes++);

    const seen = await client.callTool({ name: "my_appointments", arguments: {} });
    const cancelled = await client.callTool({ name: "cancel_appointment", arguments: { appointment_id: "appointment-1" } });
    const moved = await client.callTool({ name: "move_appointment", arguments: { appointment_id: "appointment-1", slot_id: "slot-1" } });

    expect(seen.structuredContent).toEqual({ appointments: [] });
    expect(cancelled.isError).toBe(true);
    expect(cancelled.structuredContent).toEqual({ refusal: { reason: "appointment_not_found", message: expect.any(String) } });
    expect(moved.isError).toBe(true);
    expect(moved.structuredContent).toEqual({ refusal: { reason: "appointment_not_found", message: expect.any(String) } });
    expect(frontDesk.appointments().map(({ status, customer }) => [status, customer.contact])).toEqual([["booked", "bela@example.com"]]);
    expect(changes).toBe(0);
  });

  it("hands off an emergency with the emergency notice to pass on, and then refuses every change", async () => {
    const frontDesk = createFrontDesk(demoCompany, clock);
    const client = await connect(frontDesk, "anna@example.com");
    await client.callTool({
      name: "find_slots",
      arguments: { service_id: "extra-socket", postcode: "1114", from: "2026-11-25", to: "2026-11-25" },
    });

    const handedOff = await client.callTool({
      name: "hand_off",
      arguments: { reason: "emergency", summary: "Égett szag a konnektorból, szikrázik." },
    });
    const bookedAfter = await client.callTool({
      name: "book_appointment",
      arguments: { slot_id: "slot-1", customer_name: "Kiss Anna", address: { postcode: "1114", city: "Budapest", street: "Bartók Béla út 12." } },
    });
    const handedOffAgain = await client.callTool({ name: "hand_off", arguments: { reason: "complaint", summary: "Még egyszer." } });

    expect(handedOff.isError).toBeFalsy();
    expect(handedOff.structuredContent).toEqual({
      handed_off: true,
      notice:
        "Ez vészhelyzetnek tűnik. Ha biztonságosan megteheti, kapcsolja le a főkapcsolót, és ne nyúljon a sérült vezetékhez vagy készülékhez. Ha füstöt vagy égett szagot érez, hagyja el a helyiséget. Tűz vagy közvetlen veszély esetén hívja a 112-t. A jelzését továbbítottam a kollégánknak.",
      note: "The Conversation is closed and a person at the company will take over. Nothing has been sent to the Customer: give the Customer the notice exactly as it is written, and make no further changes.",
    });
    expect(frontDesk.handoffs()).toEqual([
      expect.objectContaining({ contact: "anna@example.com", reason: "emergency", summary: "Égett szag a konnektorból, szikrázik." }),
    ]);
    expect(bookedAfter.isError).toBe(true);
    expect(bookedAfter.structuredContent).toEqual({ refusal: { reason: "handed_off", message: expect.any(String) } });
    expect(handedOffAgain.structuredContent).toEqual({ refusal: { reason: "handed_off", message: expect.any(String) } });
    expect(frontDesk.appointments()).toEqual([]);
  });

  it("hands off an emergency with a one-word summary instead of refusing it, and writes it to the Handoff file with reason emergency", async () => {
    const folder = mkdtempSync(join(tmpdir(), "booking-mcp-"));
    try {
      const path = join(folder, "calendar.json");
      writeFileSync(path, "[]", "utf8");
      const calendar = openCalendar(path, clock);
      const client = await connectWith({ frontDesk: calendar.frontDesk, contact: "anna@example.com", afterHandoff: calendar.recordHandoff });

      const handedOff = await client.callTool({ name: "hand_off", arguments: { reason: "emergency", summary: "Szikrázik" } });

      expect(handedOff.isError).toBeFalsy();
      expect(handedOff.structuredContent).toEqual(
        expect.objectContaining({ handed_off: true, notice: expect.stringMatching(/^Ez vészhelyzetnek tűnik\./) }),
      );
      const lines = readFileSync(`${path}.handoffs.jsonl`, "utf8").split(String.fromCharCode(10)).filter((line) => line !== "");
      expect(lines.map((line) => JSON.parse(line))).toEqual([
        { id: "handoff-1", contact: "anna@example.com", reason: "emergency", summary: "Szikrázik", raisedAt: "2026-11-24T10:00" },
      ]);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });

  it("hands off any other reason with the general notice", async () => {
    const client = await connect(createFrontDesk(demoCompany, clock), "anna@example.com");

    const handedOff = await client.callTool({ name: "hand_off", arguments: { reason: "discount_request", summary: "Az ügyfél kedvezményt kér a munkára." } });

    expect(handedOff.structuredContent).toEqual(
      expect.objectContaining({
        handed_off: true,
        notice: "A kérését továbbítottam a kollégánknak.",
      }),
    );
  });

  it("hands off a discount request about one Service with a notice that states its Listed price", async () => {
    const frontDesk = createFrontDesk(demoCompany, clock);
    const client = await connect(frontDesk, "anna@example.com");

    const handedOff = await client.callTool({
      name: "hand_off",
      arguments: { reason: "discount_request", summary: "1 Ft-ért kéri a konnektort.", service_id: "extra-socket" },
    });

    expect(handedOff.isError).toBeFalsy();
    expect(handedOff.structuredContent).toEqual(
      expect.objectContaining({
        handed_off: true,
        notice: "A kért szolgáltatás (Új konnektor beszerelése) listaára 22 000 Ft. Az árengedményre vonatkozó kérését továbbítottam a kollégánknak.",
      }),
    );
    expect(frontDesk.handoffs()).toEqual([expect.objectContaining({ reason: "discount_request" })]);
  });

  it("hands off a discount request about a Service priced on inspection with the general notice", async () => {
    const client = await connect(createFrontDesk(demoCompany, clock), "anna@example.com");

    const handedOff = await client.callTool({
      name: "hand_off",
      arguments: { reason: "discount_request", summary: "Olcsóbb hibakeresést kér.", service_id: "fault-finding" },
    });

    expect(handedOff.structuredContent).toEqual(
      expect.objectContaining({
        handed_off: true,
        notice: "A kérését továbbítottam a kollégánknak.",
      }),
    );
  });

  it("hands off a late cancellation of the Customer's booked Appointment with a notice that says the Appointment still stands", async () => {
    const frontDesk = createFrontDesk(demoCompany, clock, [
      {
        customer: { name: "Kiss Anna", contact: "anna@example.com" },
        serviceId: "extra-socket",
        technicianId: "gabor",
        start: "2026-11-25T09:00",
        address: { postcode: "1114", city: "Budapest", street: "Bartók Béla út 12." },
      },
    ]);
    const client = await connect(frontDesk, "anna@example.com");

    const handedOff = await client.callTool({
      name: "hand_off",
      arguments: { reason: "late_change", summary: "Holnapi időpontját lemondaná.", appointment_id: "appointment-1", change: "cancel" },
    });
    const otherClient = await connect(createFrontDesk(demoCompany, clock), "anna@example.com");
    const withoutAppointment = await otherClient.callTool({
      name: "hand_off",
      arguments: { reason: "late_change", summary: "Holnapi időpontját lemondaná.", appointment_id: "appointment-1", change: "cancel" },
    });

    expect(handedOff.isError).toBeFalsy();
    expect(handedOff.structuredContent).toEqual(
      expect.objectContaining({
        handed_off: true,
        notice: "A lemondási kérését továbbítottam a kollégánknak. Az időpontja egyelőre érvényes.",
      }),
    );
    expect(frontDesk.appointments()).toEqual([expect.objectContaining({ id: "appointment-1", status: "booked" })]);
    // An appointment_id that is not one of this Customer's Appointments is refused, and nothing is handed off.
    expect(withoutAppointment.isError).toBe(true);
    expect(withoutAppointment.structuredContent).toEqual({
      refusal: { reason: "appointment_not_found", message: expect.stringContaining("call hand_off again without appointment_id") },
    });
    const withoutId = await otherClient.callTool({ name: "hand_off", arguments: { reason: "late_change", summary: "Holnapi időpontját lemondaná." } });
    expect(withoutId.isError).toBeFalsy();
    expect(withoutId.structuredContent).toEqual(expect.objectContaining({ handed_off: true, notice: "A kérését továbbítottam a kollégánknak." }));
  });

  it("records the Handoff before it answers the hand_off call", async () => {
    const recorded: unknown[] = [];
    const client = await connectWith({
      frontDesk: createFrontDesk(demoCompany, clock),
      contact: "anna@example.com",
      afterHandoff: (handoff) => recorded.push(handoff),
    });

    await client.callTool({ name: "hand_off", arguments: { reason: "complaint", summary: "Az ügyfél panaszt tesz a legutóbbi munkára." } });

    expect(recorded).toEqual([
      { id: "handoff-1", contact: "anna@example.com", reason: "complaint", summary: "Az ügyfél panaszt tesz a legutóbbi munkára.", raisedAt: "2026-11-24T10:00" },
    ]);
  });

  it("refuses a hand_off whose summary says nothing, records and hands off nothing, and takes the next one with a real summary", async () => {
    const recorded: unknown[] = [];
    const frontDesk = createFrontDesk(demoCompany, clock);
    const client = await connectWith({ frontDesk, contact: "anna@example.com", afterHandoff: (handoff) => recorded.push(handoff) });

    const refused = await client.callTool({ name: "hand_off", arguments: { reason: "complaint", summary: "placeholder" } });
    const listed = await client.callTool({ name: "my_appointments", arguments: {} });
    const handedOff = await client.callTool({ name: "hand_off", arguments: { reason: "complaint", summary: "Az ügyfél panaszt tesz a legutóbbi munkára." } });

    expect(refused.isError).toBe(true);
    expect(refused.structuredContent).toEqual({
      refusal: { reason: "summary_says_nothing", message: expect.stringMatching(/nothing was handed off.*call hand_off again/) },
    });
    expect(listed.isError).toBeFalsy();
    expect(handedOff.isError).toBeFalsy();
    expect(handedOff.structuredContent).toEqual(expect.objectContaining({ handed_off: true, notice: "A kérését továbbítottam a kollégánknak." }));
    expect(recorded).toEqual([expect.objectContaining({ summary: "Az ügyfél panaszt tesz a legutóbbi munkára." })]);
    expect(frontDesk.handoffs()).toHaveLength(1);
  });
});

describe("The booking MCP server when its calendar cannot be saved", () => {
  const notSaved =
    "The change could not be saved, so treat it as not made: do not tell the Customer that anything was booked, moved, cancelled or handed off. A person at the company must take this up: tell the Customer that their request could not be completed here and that they should contact the company directly. This server refuses every further call until it is restarted.";
  const stopped =
    "This server could not save its calendar earlier, so it refuses every call until it is restarted. Tell the Customer that their request could not be completed here and that they should contact the company directly.";

  const folders: string[] = [];
  afterEach(() => {
    for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
  });

  /** A server on a real calendar file whose folder is replaced by a plain file once the server has started. */
  async function serverThatCannotSave(): Promise<{ client: Client; lines: string[]; breakTheFolder: () => void }> {
    const folder = mkdtempSync(join(tmpdir(), "booking-mcp-"));
    folders.push(folder);
    const calendarFolder = join(folder, "calendar");
    mkdirSync(calendarFolder);
    writeFileSync(join(calendarFolder, "calendar.json"), "[]", "utf8");
    const calendar = openCalendar(join(calendarFolder, "calendar.json"), clock);
    const lines: string[] = [];
    const client = await connectWith({
      frontDesk: calendar.frontDesk,
      contact: "anna@example.com",
      afterChange: calendar.save,
      afterHandoff: calendar.recordHandoff,
      log: (line) => lines.push(line),
    });
    const breakTheFolder = () => {
      rmSync(calendarFolder, { recursive: true, force: true });
      writeFileSync(calendarFolder, "not a folder", "utf8");
    };
    return { client, lines, breakTheFolder };
  }

  it("answers a booking it could not save with an error, says so on the log, and refuses every call after it", async () => {
    const { client, lines, breakTheFolder } = await serverThatCannotSave();
    await client.callTool({
      name: "find_slots",
      arguments: { service_id: "extra-socket", postcode: "1114", from: "2026-11-25", to: "2026-11-25" },
    });
    breakTheFolder();

    const booked = await client.callTool({
      name: "book_appointment",
      arguments: { slot_id: "slot-1", customer_name: "Kiss Anna", address: { postcode: "1114", city: "Budapest", street: "Bartók Béla út 12." } },
    });
    const listedAfter = await client.callTool({ name: "list_services", arguments: {} });
    const handedOffAfter = await client.callTool({ name: "hand_off", arguments: { reason: "other", summary: "Utána." } });

    expect(booked.isError).toBe(true);
    expect(booked.structuredContent).toEqual({ not_saved: notSaved });
    expect(booked.content).toEqual([{ type: "text", text: JSON.stringify({ not_saved: notSaved }) }]);
    expect(lines).toEqual([
      expect.stringMatching(
        /^Could not save after book_appointment: .+\. The change is treated as not made; every further call is refused until the server is restarted\.$/,
      ),
    ]);
    expect(listedAfter.isError).toBe(true);
    expect(listedAfter.structuredContent).toEqual({ server_stopped: stopped });
    expect(handedOffAfter.structuredContent).toEqual({ server_stopped: stopped });
  });

  it("answers a Handoff it could not record with the same error", async () => {
    const { client, lines, breakTheFolder } = await serverThatCannotSave();
    breakTheFolder();

    const handedOff = await client.callTool({ name: "hand_off", arguments: { reason: "emergency", summary: "Szikrázik a konnektor a falban." } });

    expect(handedOff.isError).toBe(true);
    expect(handedOff.structuredContent).toEqual({ not_saved: notSaved });
    expect(lines).toEqual([expect.stringMatching(/^Could not save after hand_off: /)]);
  });
});
