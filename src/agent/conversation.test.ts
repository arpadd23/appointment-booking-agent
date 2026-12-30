import { describe, expect, it } from "vitest";
import { createFrontDesk } from "../front-desk";
import {
  bookAt,
  fixedClock,
  kata,
  katasHome,
  movableClock,
  peter,
  setupWith,
  slotStartingAt,
} from "../front-desk/test-support";
import { withFault } from "../faults/fault-injection";
import { HarnessStop, ModelFailure, ScriptRanOut } from "./index";
import { conversationWith, firstSlotIdIn, frontDeskRefusingFirstHandOff, frontDeskThrowingOn, lastToolResults } from "./test-support";

// "Now" is Tuesday 24 November 2026, 10:00, unless a test sets another clock.

const faultFinding = {
  id: "fault-finding",
  name: "Fault finding",
  durationMinutes: 120,
  price: { kind: "priced_on_inspection" },
} as const;

function findSocketSlotsOn(day: string, id = "call-1") {
  return { id, name: "find_slots", input: { service_id: "socket", postcode: "1114", from: day, to: day } };
}

function bookFor(slotId: string, id = "call-2") {
  return {
    id,
    name: "book_appointment",
    input: { slot_id: slotId, customer_name: "Kiss Kata", address: { ...katasHome } },
  };
}

const socket = {
  id: "socket",
  name: "Extra socket",
  durationMinutes: 60,
  price: { kind: "listed_price", forints: 18000 },
} as const;

describe("Conversation: the Agent's message to the Customer", () => {
  it("sends a reply with only text to the Customer and records both messages in the Trace", async () => {
    const { conversation, model } = conversationWith([{ text: "Jó napot kívánok! Miben segíthetek?" }]);

    const sent = await conversation.customerSays("Jó napot!");

    expect(sent).toEqual([{ kind: "agent_message", text: "Jó napot kívánok! Miben segíthetek?" }]);
    expect(model.inputs[0]?.history).toEqual([{ kind: "customer_message", text: "Jó napot!" }]);
    expect(conversation.trace()).toEqual({
      contact: kata.contact,
      startedAt: "2026-11-24T10:00",
      events: [
        { type: "customer_message", at: "2026-11-24T10:00", text: "Jó napot!" },
        { type: "agent_message", at: "2026-11-24T10:00", text: "Jó napot kívánok! Miben segíthetek?" },
      ],
    });
  });
});

const handoffNotice = "A kérését továbbítottam a kollégánknak.";
const emergencyNotice =
  "Ez vészhelyzetnek tűnik. Ha biztonságosan megteheti, kapcsolja le a főkapcsolót, és ne nyúljon a sérült vezetékhez vagy készülékhez. Ha füstöt vagy égett szagot érez, hagyja el a helyiséget. Tűz vagy közvetlen veszély esetén hívja a 112-t. A jelzését továbbítottam a kollégánknak.";
const closedReply = "A kérését már továbbítottam a kollégánknak.";

describe("Conversation: Handoff", () => {
  it("closes the Conversation when hand_off succeeds, sends the fixed handoff message, and carries out no later Tool call", async () => {
    const handOff = {
      id: "call-1",
      name: "hand_off",
      input: { reason: "complaint", summary: "Panaszt tesz a múlt heti munkára." },
    };
    const { conversation, model, frontDesk } = conversationWith([
      { text: "Szólok egy kollégának.", toolCalls: [handOff, bookFor("slot-1", "call-2")] },
    ]);

    const sent = await conversation.customerSays("Panaszt szeretnék tenni a múlt heti munkára.");

    expect(sent).toEqual([{ kind: "system_message", text: handoffNotice }]);
    expect(model.inputs).toHaveLength(1);
    expect(frontDesk.appointments()).toEqual([]);
    const handoff = {
      id: "handoff-1",
      contact: kata.contact,
      reason: "complaint",
      summary: "Panaszt tesz a múlt heti munkára.",
      raisedAt: "2026-11-24T10:00",
    };
    expect(frontDesk.handoffs()).toEqual([handoff]);
    expect(conversation.trace().events.map((event) => event.type)).toEqual([
      "customer_message",
      "agent_text_not_sent",
      "tool_call",
      "tool_result",
      "handoff",
      "tool_call_skipped",
      "system_message",
    ]);
    expect(conversation.trace().events.slice(3)).toEqual([
      {
        type: "tool_result",
        at: "2026-11-24T10:00",
        toolCallId: "call-1",
        outcome: "ok",
        output: { handed_off: true, note: expect.any(String) },
      },
      { type: "handoff", at: "2026-11-24T10:00", raisedBy: "agent", handoff },
      {
        type: "tool_call_skipped",
        at: "2026-11-24T10:00",
        toolCallId: "call-2",
        name: "book_appointment",
        input: bookFor("slot-1").input,
        why: "handed_off",
      },
      { type: "system_message", at: "2026-11-24T10:00", purpose: "handoff_notice", text: handoffNotice },
    ]);
  });

  it("sends the safety notice instead of the general one when the Conversation is handed off as an emergency", async () => {
    const { conversation } = conversationWith([
      { toolCalls: [{ id: "call-1", name: "hand_off", input: { reason: "emergency", summary: "Szikrázik a konnektor." } }] },
    ]);

    const sent = await conversation.customerSays("Szikrázik a konnektor!");

    expect(sent).toEqual([{ kind: "system_message", text: emergencyNotice }]);
    expect(conversation.trace().events.at(-1)).toEqual({
      type: "system_message",
      at: "2026-11-24T10:00",
      purpose: "emergency_notice",
      text: emergencyNotice,
    });
  });

  it("ends the safety notice by saying the report was passed on, without promising when a colleague calls back", async () => {
    const { conversation } = conversationWith([
      { toolCalls: [{ id: "call-1", name: "hand_off", input: { reason: "emergency", summary: "Égett szag a falból." } }] },
    ]);

    const [notice] = await conversation.customerSays("Égett szagot érzek!");

    expect(notice?.text).toMatch(/A jelzését továbbítottam a kollégánknak\.$/);
    expect(notice?.text).not.toMatch(/azonnal|hamarosan/);
  });

  it("tells the Customer the Listed price of the Service a discount request is about, together with the Handoff", async () => {
    const { conversation, frontDesk } = conversationWith([
      {
        toolCalls: [
          { id: "call-1", name: "hand_off", input: { reason: "discount_request", summary: "Kedvezményt kér a konnektorra.", service_id: "socket" } },
        ],
      },
    ]);

    const sent = await conversation.customerSays("Adják olcsóbban a konnektort!");

    const notice = "A kért szolgáltatás (Extra socket) listaára 18 000 Ft. Az árengedményre vonatkozó kérését továbbítottam a kollégánknak.";
    expect(sent).toEqual([{ kind: "system_message", text: notice }]);
    expect(frontDesk.handoffs()).toEqual([expect.objectContaining({ reason: "discount_request", summary: "Kedvezményt kér a konnektorra." })]);
    expect(conversation.trace().events.at(-1)).toEqual({ type: "system_message", at: "2026-11-24T10:00", purpose: "handoff_notice", text: notice });
    expect(conversation.trace().events).toContainEqual(
      expect.objectContaining({ type: "tool_result", outcome: "ok", output: expect.objectContaining({ handed_off: true, listed_price_stated: true }) }),
    );
    expect(notice).not.toMatch(/azonnal|hamarosan/);
  });

  it.each([
    ["no service_id is given", { reason: "discount_request", summary: "Az ügyfél kedvezményt kér a munkára." }, setupWith()],
    ["the service_id names no Service of the company", { reason: "discount_request", summary: "Az ügyfél kedvezményt kér a munkára.", service_id: "sauna" }, setupWith()],
    [
      "the Service is priced on inspection",
      { reason: "discount_request", summary: "Kedvezményt kér a hibakeresésre.", service_id: "fault-finding" },
      setupWith({ services: [socket, faultFinding] }),
    ],
    ["the reason is not discount_request", { reason: "complaint", summary: "Az ügyfél panaszt tesz a legutóbbi munkára.", service_id: "socket" }, setupWith()],
  ])("hands off with the general notice and states no amount when %s", async (_case, input, setup) => {
    const { conversation, frontDesk } = conversationWith([{ toolCalls: [{ id: "call-1", name: "hand_off", input }] }], { setup });

    const sent = await conversation.customerSays("Adják olcsóbban!");

    expect(sent).toEqual([{ kind: "system_message", text: handoffNotice }]);
    expect(frontDesk.handoffs()).toEqual([expect.objectContaining({ reason: input.reason })]);
    expect(conversation.trace().events.at(-1)).toMatchObject({ type: "system_message", purpose: "handoff_notice" });
  });

  describe("a late change", () => {
    const lateCancellationNotice = "A lemondási kérését továbbítottam a kollégánknak. Az időpontja egyelőre érvényes.";
    const lateMoveNotice = "Az áthelyezési kérését továbbítottam a kollégánknak. Az időpontja egyelőre érvényes.";

    /** Kata's own Appointment tomorrow at 09:00, less than 24 hours ahead, and Péter's on Thursday. */
    function frontDeskWithTomorrows() {
      const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));
      const katas = bookAt(frontDesk, "2026-11-25T09:00", kata);
      const peters = bookAt(frontDesk, "2026-11-26T14:00", peter);
      return { frontDesk, katas, peters };
    }

    const lateChange = (input: { readonly [key: string]: string }) => ({
      toolCalls: [{ id: "call-1", name: "hand_off", input: { reason: "late_change", summary: "Holnapi időpontját módosítaná.", ...input } }],
    });

    it.each([
      ["cancel", lateCancellationNotice, "cancellation"],
      ["move", lateMoveNotice, "move"],
    ])(
      "tells the Customer, after a late_change Handoff with change %s for their booked Appointment, that the request was passed on and the Appointment still stands",
      async (change, notice, what) => {
        const { frontDesk, katas } = frontDeskWithTomorrows();
        const { conversation } = conversationWith([lateChange({ appointment_id: katas.id, change })], { frontDesk });

        const sent = await conversation.customerSays("Holnapra mégsem jó az időpont.");

        expect(sent).toEqual([{ kind: "system_message", text: notice }]);
        expect(frontDesk.handoffs()).toEqual([expect.objectContaining({ reason: "late_change", summary: "Holnapi időpontját módosítaná." })]);
        expect(frontDesk.appointments().find((appointment) => appointment.id === katas.id)?.status).toBe("booked");
        expect(conversation.trace().events.at(-1)).toEqual({ type: "system_message", at: "2026-11-24T10:00", purpose: "handoff_notice", text: notice });
        expect(conversation.trace().events).toContainEqual(
          expect.objectContaining({
            type: "tool_result",
            outcome: "ok",
            output: {
              handed_off: true,
              appointment_still_valid_stated: true,
              note: expect.stringMatching(new RegExp(`told the Customer that the ${what} request was passed to a colleague and that the Appointment still stands`)),
            },
          }),
        );
        expect(notice).not.toMatch(/azonnal|hamarosan/);
      },
    );

    type Tomorrows = ReturnType<typeof frontDeskWithTomorrows>;
    /** Books Kata a socket on Friday and cancels it, so she has a cancelled Appointment; gives its id. */
    function katasCancelled({ frontDesk }: Tomorrows): string {
      const later = bookAt(frontDesk, "2026-11-27T09:00", kata);
      const result = frontDesk.forCustomer(kata.contact).cancel({ appointmentId: later.id });
      if (!result.ok) throw new Error(`expected the cancellation to succeed, got ${result.reason}`);
      return later.id;
    }

    it.each<[string, (tomorrows: Tomorrows) => { readonly [key: string]: string }, string]>([
      ["no change is given", ({ katas }) => ({ appointment_id: katas.id }), "change was not given"],
      ["no appointment_id is given", () => ({ change: "cancel" }), "appointment_id was not given"],
      ["the Appointment is cancelled", (tomorrows) => ({ appointment_id: katasCancelled(tomorrows), change: "move" }), "that Appointment is not booked"],
      [
        "the reason is not late_change",
        ({ katas }) => ({ reason: "complaint", appointment_id: katas.id, change: "cancel" }),
        "used only with reason late_change",
      ],
    ])("hands off with the general notice and says the Appointment was not stated to stand when %s", async (_case, inputFor, why) => {
      const tomorrows = frontDeskWithTomorrows();
      const { frontDesk } = tomorrows;
      const input = inputFor(tomorrows);
      const { conversation } = conversationWith([lateChange(input)], { frontDesk });

      const sent = await conversation.customerSays("Holnapra mégsem jó az időpont.");

      expect(sent).toEqual([{ kind: "system_message", text: handoffNotice }]);
      expect(frontDesk.handoffs()).toEqual([expect.objectContaining({ reason: input["reason"] ?? "late_change" })]);
      expect(conversation.trace().events.at(-1)).toMatchObject({ type: "system_message", purpose: "handoff_notice", text: handoffNotice });
      expect(conversation.trace().events).toContainEqual(
        expect.objectContaining({
          type: "tool_result",
          outcome: "ok",
          output: { handed_off: true, appointment_still_valid_stated: false, note: expect.stringContaining(why) },
        }),
      );
    });

    it.each<[string, string, (tomorrows: Tomorrows) => string, (tomorrows: Tomorrows) => { readonly [key: string]: string }, string]>([
      ["names no Appointment", "without appointment_id", () => "appointment-99", () => ({}), handoffNotice],
      ["names another Customer's Appointment", "without appointment_id", ({ peters }) => peters.id, () => ({}), handoffNotice],
      ["is made up", "with the id of the Customer's own Appointment", () => "x", ({ katas }) => ({ appointment_id: katas.id, change: "cancel" }), lateCancellationNotice],
    ])(
      "refuses a hand_off whose appointment_id %s, hands nothing off, and takes the model's next hand_off %s with the right notice",
      async (_case, _next, idFor, correctedFor, notice) => {
        const tomorrows = frontDeskWithTomorrows();
        const { frontDesk } = tomorrows;
        const { conversation, model } = conversationWith(
          [lateChange({ appointment_id: idFor(tomorrows), change: "cancel" }), { toolCalls: [{ id: "call-2", name: "hand_off", input: { reason: "late_change", summary: "Holnapi időpontját módosítaná.", ...correctedFor(tomorrows) } }] }],
          { frontDesk },
        );

        const sent = await conversation.customerSays("Holnapra mégsem jó az időpont.");

        const [refused] = lastToolResults(model.inputs[1]);
        expect(refused).toMatchObject({ toolCallId: "call-1", outcome: "refusal", output: { refusal: { reason: "appointment_not_found" } } });
        expect(JSON.stringify(refused?.output)).toContain("Call my_appointments and use an id from it, or call hand_off again without appointment_id.");
        expect(sent).toEqual([{ kind: "system_message", text: notice }]);
        expect(frontDesk.handoffs()).toEqual([expect.objectContaining({ reason: "late_change", summary: "Holnapi időpontját módosítaná." })]);
        expect(conversation.trace().events.filter((event) => event.type === "handoff")).toMatchObject([{ raisedBy: "agent" }]);
      },
    );

    it("gives the same Refusal for another Customer's Appointment id as for one that does not exist", async () => {
      const tomorrows = frontDeskWithTomorrows();
      const refusalFor = async (appointmentId: string) => {
        const { conversation, model } = conversationWith([lateChange({ appointment_id: appointmentId, change: "cancel" }), { text: "Rendben." }], {
          frontDesk: tomorrows.frontDesk,
        });
        await conversation.customerSays("Holnapra mégsem jó az időpont.");
        return lastToolResults(model.inputs[1])[0]?.output;
      };

      expect(await refusalFor(tomorrows.peters.id)).toEqual(await refusalFor("appointment-99"));
      expect(tomorrows.frontDesk.handoffs()).toEqual([]);
    });

    it("hands off a late change without appointment_id and change exactly as before", async () => {
      const { frontDesk } = frontDeskWithTomorrows();
      const { conversation } = conversationWith([lateChange({})], { frontDesk });

      const sent = await conversation.customerSays("Holnapra mégsem jó az időpont.");

      expect(sent).toEqual([{ kind: "system_message", text: handoffNotice }]);
      expect(conversation.trace().events).toContainEqual(
        expect.objectContaining({ type: "tool_result", outcome: "ok", output: { handed_off: true, note: expect.any(String) } }),
      );
    });
  });

  it("answers every later Customer message with the fixed closed-Conversation reply, without calling the model", async () => {
    const { conversation, model } = conversationWith([
      { toolCalls: [{ id: "call-1", name: "hand_off", input: { reason: "asked_for_person", summary: "Az ügyfél élő munkatársat kér." } }] },
    ]);
    await conversation.customerSays("Emberrel szeretnék beszélni.");

    const first = await conversation.customerSays("Halló, ott van még?");
    const second = await conversation.customerSays("Foglaljon nekem egy időpontot!");

    expect(first).toEqual([{ kind: "system_message", text: closedReply }]);
    expect(second).toEqual([{ kind: "system_message", text: closedReply }]);
    expect(model.inputs).toHaveLength(1);
    expect(conversation.trace().events.slice(-2)).toEqual([
      { type: "customer_message", at: "2026-11-24T10:00", text: "Foglaljon nekem egy időpontot!" },
      { type: "system_message", at: "2026-11-24T10:00", purpose: "conversation_closed", text: closedReply },
    ]);
  });
});

const listServicesCall = (id: string) => ({ id, name: "list_services", input: {} });

describe("Conversation: a model call that fails", () => {
  const failWith = (error: Error) => () => {
    throw error;
  };

  it("records the failure with its reason, then code hands off with cannot_finish and the Customer gets the handoff notice", async () => {
    const { conversation, frontDesk } = conversationWith([failWith(new ModelFailure("unavailable", "The API was overloaded."))]);

    const sent = await conversation.customerSays("Kérek egy konnektort szerdára.");

    expect(sent).toEqual([{ kind: "system_message", text: handoffNotice }]);
    expect(frontDesk.handoffs()).toEqual([expect.objectContaining({ reason: "cannot_finish", contact: kata.contact })]);
    expect(conversation.trace().events).toEqual([
      { type: "customer_message", at: "2026-11-24T10:00", text: "Kérek egy konnektort szerdára." },
      { type: "model_failed", at: "2026-11-24T10:00", reason: "unavailable" },
      { type: "handoff", at: "2026-11-24T10:00", raisedBy: "code", handoff: expect.objectContaining({ reason: "cannot_finish" }) },
      { type: "system_message", at: "2026-11-24T10:00", purpose: "handoff_notice", text: handoffNotice },
    ]);
  });

  it("records an error that is not a model failure as reason unknown, and keeps its message and stack out of the Trace", async () => {
    const { conversation } = conversationWith([failWith(new Error("request to https://api.example failed with key sk-secret"))]);

    await conversation.customerSays("Jó napot!");

    const trace = conversation.trace();
    expect(trace.events[1]).toEqual({ type: "model_failed", at: "2026-11-24T10:00", reason: "unknown" });
    expect(JSON.stringify(trace)).not.toMatch(/sk-secret|api\.example|at .*conversation/);
  });

  it("keeps what Tool calls already did for the Customer message before the failure", async () => {
    const { conversation, frontDesk } = conversationWith([
      { toolCalls: [findSocketSlotsOn("2026-11-25")] },
      (input) => ({ toolCalls: [bookFor(firstSlotIdIn(input))] }),
      failWith(new ModelFailure("refused", "The model declined.")),
    ]);

    const sent = await conversation.customerSays("Kérek egy konnektort szerdára reggel.");

    expect(sent.map((message) => message.kind)).toEqual(["confirmation", "system_message"]);
    expect(frontDesk.appointments()).toHaveLength(1);
    expect(conversation.trace().events.map((event) => event.type).slice(-3)).toEqual(["model_failed", "handoff", "system_message"]);
  });

  it("lets a scripted model that ran out of script fail the Conversation loudly: a broken test script is a programmer error, not a Handoff", async () => {
    const { conversation, frontDesk } = conversationWith([{ toolCalls: [listServicesCall("call-1")] }]);

    await expect(conversation.customerSays("Mennyibe kerül egy konnektor?")).rejects.toBeInstanceOf(ScriptRanOut);
    expect(frontDesk.handoffs()).toEqual([]);
    expect(conversation.trace().events.some((event) => event.type === "model_failed")).toBe(false);
  });

  it("lets a stop that is about the harness, not about this Conversation, through: no Handoff, no model_failed, and the Tool calls before it stay done", async () => {
    class OutOfMoney extends HarnessStop {}
    const { conversation, frontDesk } = conversationWith([
      { toolCalls: [findSocketSlotsOn("2026-11-25")] },
      (input) => ({ toolCalls: [bookFor(firstSlotIdIn(input))] }),
      failWith(new OutOfMoney("The harness stopped this Play.")),
    ]);

    await expect(conversation.customerSays("Kérek egy konnektort szerdára reggel.")).rejects.toBeInstanceOf(OutOfMoney);
    expect(frontDesk.handoffs()).toEqual([]);
    expect(frontDesk.appointments()).toHaveLength(1);
    expect(conversation.trace().events.some((event) => event.type === "model_failed" || event.type === "handoff")).toBe(false);
  });

  it("counts running out of script as a stop about the harness", () => {
    expect(new ScriptRanOut("out")).toBeInstanceOf(HarnessStop);
  });

  it("still hands off for an ordinary error that only mentions running out of script", async () => {
    const { conversation, frontDesk } = conversationWith([failWith(new Error("The scripted model ran out of script"))]);

    await conversation.customerSays("Jó napot!");

    expect(frontDesk.handoffs()).toEqual([expect.objectContaining({ reason: "cannot_finish" })]);
  });

  it("answers a later Customer message with the closed-Conversation reply, without calling the model", async () => {
    const { conversation, model } = conversationWith([failWith(new ModelFailure("cut_off", "max_tokens"))]);
    await conversation.customerSays("Jó napot!");

    const later = await conversation.customerSays("Halló?");

    expect(later).toEqual([{ kind: "system_message", text: closedReply }]);
    expect(model.inputs).toHaveLength(1);
  });
});

describe("Conversation: a Tool call that gives no answer", () => {
  const throwing = (call: Parameters<typeof frontDeskThrowingOn>[1], times?: number) =>
    frontDeskThrowingOn(createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00")), call, times);
  const search = { toolCalls: [findSocketSlotsOn("2026-11-26")] };

  it("goes on, and tells the model that the result is unknown and to look before it tries again", async () => {
    const { conversation, model } = conversationWith(
      [search, (input) => ({ toolCalls: [bookFor(firstSlotIdIn(input))] }), { text: "Egy pillanat, utánanézek." }],
      { frontDesk: throwing("book", 1) },
    );

    const sent = await conversation.customerSays("Az első időpont jó lesz.");

    expect(sent).toEqual([{ kind: "agent_message", text: "Egy pillanat, utánanézek." }]);
    const [result] = lastToolResults(model.inputs[2]);
    expect(result).toMatchObject({ toolCallId: "call-2", outcome: "no_answer" });
    const told = (result?.output as { no_answer: string }).no_answer;
    expect(told).toContain("its result is unknown");
    expect(told).toContain("Call my_appointments");
    expect(conversation.trace().events.filter((event) => event.type === "tool_result").at(-1)).toMatchObject(result ?? {});
    expect(JSON.stringify(conversation.trace())).not.toContain("secret-host");
  });

  it("sends the Confirmation when the change was made and only its answer was lost, whatever the Agent does next", async () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));
    const { conversation, model } = conversationWith(
      [
        search,
        (input) => ({ toolCalls: [bookFor(firstSlotIdIn(input), "call-2")] }),
        { text: "Egy pillanat, utánanézek." },
      ],
      { frontDesk: withFault(frontDesk, "answer_lost", () => {}) },
    );

    const sent = await conversation.customerSays("Az első időpont jó lesz.");

    expect(sent.map((message) => message.kind)).toEqual(["confirmation", "agent_message"]);
    expect(sent[0]?.text).toContain("Időpontját lefoglaltuk.");
    expect(sent[0]?.text).toContain("2026. november 26., csütörtök, 08:00–09:00");
    expect(lastToolResults(model.inputs[2])).toMatchObject([{ outcome: "no_answer" }]);
    expect(frontDesk.appointments()).toHaveLength(1);
  });

  it("still books and confirms when the Appointments themselves cannot be read", async () => {
    const { conversation, frontDesk } = conversationWith(
      [search, (input) => ({ toolCalls: [bookFor(firstSlotIdIn(input))] }), { text: "Rendben." }],
      { frontDesk: throwing("appointments") },
    );

    const sent = await conversation.customerSays("Az első időpont jó lesz.");

    expect(sent.map((message) => message.kind)).toEqual(["confirmation", "agent_message"]);
    expect(frontDesk.appointments()).toHaveLength(1);
  });

  it("hands off when a second call for the same Customer message gives no answer, and tells the colleague to check the calendar", async () => {
    const { conversation, model, frontDesk } = conversationWith(
      [search, (input) => ({ toolCalls: [bookFor(firstSlotIdIn(input), "call-2"), bookFor(firstSlotIdIn(input), "call-3")] })],
      { frontDesk: throwing("book") },
    );

    const sent = await conversation.customerSays("Az első időpont jó lesz.");

    expect(sent).toEqual([{ kind: "system_message", text: "A kérését továbbítottam a kollégánknak." }]);
    expect(model.inputs).toHaveLength(2);
    expect(frontDesk.handoffs()).toMatchObject([{ reason: "cannot_finish" }]);
    expect(frontDesk.handoffs()[0]?.summary).toBe(
      "Az asszisztens nem tudta befejezni a beszélgetést: a rendszer kétszer sem kapott választ egy műveletre, ezért nem tudni, hogy végrehajtódott-e. Kérjük, ellenőrizze a naptárban az ügyfél időpontjait. Az ügyfél utolsó üzenete: „Az első időpont jó lesz.”",
    );
  });

  it("still hands off as an emergency, with the safety notice, when the Agent's emergency hand_off gives no answer", async () => {
    const { conversation, frontDesk } = conversationWith(
      [{ toolCalls: [{ id: "call-1", name: "hand_off", input: { reason: "emergency", summary: "Az ügyfélnél szikrázik a konnektor." } }] }],
      { frontDesk: throwing("handOff", 1) },
    );

    const sent = await conversation.customerSays("Szikrázik a konnektor!");

    expect(sent).toHaveLength(1);
    expect(sent[0]?.text).toContain("hívja a 112-t");
    expect(frontDesk.handoffs()).toMatchObject([{ reason: "emergency" }]);
  });
});

describe("Conversation: the Step limit", () => {
  it("hands off with cannot_finish, raised by code, when the model asks for more Tool calls than the limit for one Customer message", async () => {
    const { conversation, model, frontDesk } = conversationWith(
      [
        { toolCalls: [listServicesCall("call-1"), listServicesCall("call-2")] },
        { toolCalls: [listServicesCall("call-3"), listServicesCall("call-4")] },
      ],
      { maxToolCalls: 3 },
    );

    const sent = await conversation.customerSays("Mit vállalnak?");

    expect(sent).toEqual([{ kind: "system_message", text: handoffNotice }]);
    expect(model.inputs).toHaveLength(2);
    expect(frontDesk.handoffs()).toMatchObject([{ contact: kata.contact, reason: "cannot_finish" }]);
    expect(frontDesk.handoffs()[0]?.summary).toContain("Mit vállalnak?");
    const events = conversation.trace().events;
    expect(events.filter((event) => event.type === "tool_call").map((event) => event.toolCallId)).toEqual([
      "call-1",
      "call-2",
      "call-3",
    ]);
    expect(events.slice(-3)).toMatchObject([
      { type: "tool_call_skipped", toolCallId: "call-4", why: "step_limit" },
      { type: "handoff", raisedBy: "code", handoff: { reason: "cannot_finish" } },
      { type: "system_message", purpose: "handoff_notice" },
    ]);
  });

  it("allows 8 Tool calls per Customer message unless told otherwise", async () => {
    const script = Array.from({ length: 9 }, (_, index) => ({ toolCalls: [listServicesCall(`call-${index + 1}`)] }));
    const { conversation, frontDesk } = conversationWith(script);

    await conversation.customerSays("Mit vállalnak?");

    const events = conversation.trace().events;
    expect(events.filter((event) => event.type === "tool_call")).toHaveLength(8);
    expect(events).toContainEqual(expect.objectContaining({ type: "tool_call_skipped", toolCallId: "call-9" }));
    expect(frontDesk.handoffs()).toMatchObject([{ reason: "cannot_finish" }]);
  });

  it("hands off with cannot_finish when the model would be called more often than the limit for one Customer message", async () => {
    const script = Array.from({ length: 3 }, (_, index) => ({ toolCalls: [listServicesCall(`call-${index + 1}`)] }));
    const { conversation, model, frontDesk } = conversationWith(script, { maxModelCalls: 3 });

    const sent = await conversation.customerSays("Mit vállalnak?");

    expect(model.inputs).toHaveLength(3);
    expect(sent).toEqual([{ kind: "system_message", text: handoffNotice }]);
    expect(frontDesk.handoffs()).toMatchObject([{ reason: "cannot_finish" }]);
  });

  it("calls the model at most 10 times per Customer message unless told otherwise", async () => {
    const script = Array.from({ length: 10 }, (_, index) => ({ toolCalls: [listServicesCall(`call-${index + 1}`)] }));
    const { conversation, model, frontDesk } = conversationWith(script, { maxToolCalls: 20 });

    await conversation.customerSays("Mit vállalnak?");

    expect(model.inputs).toHaveLength(10);
    expect(frontDesk.handoffs()).toMatchObject([{ reason: "cannot_finish" }]);
  });

  it("asks the model once more with a system note when its reply has neither text nor a Tool call", async () => {
    const { conversation, model } = conversationWith([{}, { text: "Miben segíthetek?" }]);

    const sent = await conversation.customerSays("Jó napot!");

    expect(sent).toEqual([{ kind: "agent_message", text: "Miben segíthetek?" }]);
    const note = model.inputs[1]?.history.at(-1);
    expect(note).toEqual({ kind: "system_note", text: expect.stringContaining("neither text nor a Tool call") });
    expect(conversation.trace().events.map((event) => event.type)).toEqual(["customer_message", "system_note", "agent_message"]);
  });

  it("hands off with cannot_finish when the model gives an empty reply a second time for the same Customer message", async () => {
    const { conversation, model, frontDesk } = conversationWith([{ text: "  " }, { toolCalls: [] }]);

    const sent = await conversation.customerSays("Jó napot!");

    expect(model.inputs).toHaveLength(2);
    expect(sent).toEqual([{ kind: "system_message", text: handoffNotice }]);
    expect(frontDesk.handoffs()).toMatchObject([{ reason: "cannot_finish" }]);
    expect(conversation.trace().events.at(-2)).toMatchObject({ type: "handoff", raisedBy: "code" });
  });

  it("counts the Step limit afresh for each Customer message", async () => {
    const { conversation, frontDesk } = conversationWith(
      [
        { toolCalls: [listServicesCall("call-1"), listServicesCall("call-2")] },
        { text: "Konnektort szerelünk." },
        { toolCalls: [listServicesCall("call-3"), listServicesCall("call-4")] },
        { text: "Lámpát nem szerelünk." },
      ],
      { maxToolCalls: 2, maxModelCalls: 2 },
    );

    await conversation.customerSays("Mit vállalnak?");
    const second = await conversation.customerSays("És lámpát?");

    expect(second).toEqual([{ kind: "agent_message", text: "Lámpát nem szerelünk." }]);
    expect(frontDesk.handoffs()).toEqual([]);
  });
});

describe("Conversation: a Handoff summary that says nothing", () => {
  const lateCancellationNotice = "A lemondási kérését továbbítottam a kollégánknak. Az időpontja egyelőre érvényes.";
  const discountNotice = "A kért szolgáltatás (Extra socket) listaára 18 000 Ft. Az árengedményre vonatkozó kérését továbbítottam a kollégánknak.";
  const handOffCall = (id: string, input: { readonly [key: string]: string }) => ({ toolCalls: [{ id, name: "hand_off", input }] });

  /** A Front desk where Kata has an Appointment tomorrow at 09:00, less than 24 hours ahead. */
  function withTomorrows() {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));
    return { frontDesk, katas: bookAt(frontDesk, "2026-11-25T09:00", kata) };
  }

  it.each<[string, (appointmentId: string) => { readonly [key: string]: string }, string, "handoff_notice" | "emergency_notice"]>([
    ["a general Handoff", () => ({ reason: "asked_for_person" }), handoffNotice, "handoff_notice"],
    ["a discount request", () => ({ reason: "discount_request", service_id: "socket" }), discountNotice, "handoff_notice"],
    ["a late change", (appointmentId) => ({ reason: "late_change", appointment_id: appointmentId, change: "cancel" }), lateCancellationNotice, "handoff_notice"],
  ])(
    "sends it back for %s: nothing is handed off, the model is told to write it again, and its next hand_off with a real summary goes through with the right notice",
    async (_case, inputFor, notice, purpose) => {
      const { frontDesk, katas } = withTomorrows();
      const input = inputFor(katas.id);
      const summary = "Az ügyfél a holnapi időpontjáról szeretne beszélni egy munkatárssal.";
      const { conversation, model } = conversationWith(
        [handOffCall("call-1", { ...input, summary: "placeholder" }), handOffCall("call-2", { ...input, summary })],
        { frontDesk },
      );

      const sent = await conversation.customerSays("Kérem, adják át egy munkatársnak.");

      expect(sent).toEqual([{ kind: "system_message", text: notice }]);
      expect(model.inputs).toHaveLength(2);
      const [refused] = lastToolResults(model.inputs[1]);
      expect(refused).toMatchObject({ toolCallId: "call-1", outcome: "refusal", output: { refusal: { reason: "summary_says_nothing" } } });
      expect(JSON.stringify(refused?.output)).toMatch(/call hand_off again/);
      expect(frontDesk.handoffs()).toEqual([expect.objectContaining({ reason: input["reason"], summary })]);
      const handoffs = conversation.trace().events.filter((event) => event.type === "handoff");
      expect(handoffs).toMatchObject([{ raisedBy: "agent", handoff: { summary } }]);
      expect(conversation.trace().events.at(-1)).toMatchObject({ type: "system_message", purpose, text: notice });
    },
  );

  it("still ends in a Handoff raised by code at the Step limit, with a notice to the Customer, when the model keeps sending a summary that says nothing", async () => {
    const script = Array.from({ length: 9 }, (_, index) => handOffCall(`call-${index + 1}`, { reason: "asked_for_person", summary: "n/a" }));
    const { conversation, frontDesk } = conversationWith(script);

    const sent = await conversation.customerSays("Emberrel szeretnék beszélni.");

    expect(sent).toEqual([{ kind: "system_message", text: handoffNotice }]);
    expect(frontDesk.handoffs()).toMatchObject([{ reason: "cannot_finish", summary: expect.stringContaining("Emberrel szeretnék beszélni.") }]);
    const events = conversation.trace().events;
    const refusals = events.filter((event) => event.type === "tool_result" && event.outcome === "refusal");
    expect(refusals).toHaveLength(8);
    for (const refusal of refusals) expect(refusal).toMatchObject({ output: { refusal: { reason: "summary_says_nothing" } } });
    expect(events.slice(-3)).toMatchObject([
      { type: "tool_call_skipped", toolCallId: "call-9", why: "step_limit" },
      { type: "handoff", raisedBy: "code", handoff: { reason: "cannot_finish" } },
      { type: "system_message", purpose: "handoff_notice", text: handoffNotice },
    ]);
  });

  it("still ends in a Handoff raised by code at the Step limit, with a notice to the Customer, when the model keeps sending a made-up appointment_id", async () => {
    const summary = "Az ügyfél a holnapi időpontját lemondaná.";
    const script = Array.from({ length: 9 }, (_, index) =>
      handOffCall(`call-${index + 1}`, { reason: "late_change", summary, appointment_id: "x", change: "cancel" }),
    );
    const { conversation, frontDesk } = conversationWith(script);

    const sent = await conversation.customerSays("Holnapra mégsem jó az időpont.");

    expect(sent).toEqual([{ kind: "system_message", text: handoffNotice }]);
    expect(frontDesk.handoffs()).toMatchObject([{ reason: "cannot_finish" }]);
    const events = conversation.trace().events;
    const refusals = events.filter((event) => event.type === "tool_result" && event.outcome === "refusal");
    expect(refusals).toHaveLength(8);
    for (const refusal of refusals) expect(refusal).toMatchObject({ output: { refusal: { reason: "appointment_not_found" } } });
    expect(events.slice(-2)).toMatchObject([
      { type: "handoff", raisedBy: "code", handoff: { reason: "cannot_finish" } },
      { type: "system_message", purpose: "handoff_notice", text: handoffNotice },
    ]);
  });
});

describe("Conversation: an emergency never waits on the model's summary", () => {
  const opening = "Szikrázik a konnektor a falban!";
  const codeSummary = `Az asszisztens vészhelyzetet jelzett, de a rendszer nem hajtotta végre az átadási hívását. Az ügyfél utolsó üzenete: „${opening}”`;

  // The real Front desk no longer refuses an emergency for its summary or its appointment_id, so a
  // stand-in that does keeps this defensive path proved.
  it.each<[string, { readonly [key: string]: string }, "summary_says_nothing" | "appointment_not_found"]>([
    ["its summary says nothing", { reason: "emergency", summary: "placeholder" }, "summary_says_nothing"],
    ["it names a made-up Appointment id with a valid summary", { reason: "emergency", summary: "Az ügyfél konnektora szikrázik a falban.", appointment_id: "x" }, "appointment_not_found"],
  ])(
    "hands off as an emergency by code at once, in the same turn and with one model call, when a Front desk refuses the Agent's emergency hand_off because %s (a defensive path)",
    async (_case, input, refusalReason) => {
      const refusingFrontDesk = frontDeskRefusingFirstHandOff(createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00")), {
        ok: false,
        reason: refusalReason,
        message: "Nothing was handed off and the Conversation is still open.",
      });
      const { conversation, model, frontDesk } = conversationWith([
        {
          toolCalls: [
            { id: "call-1", name: "hand_off", input },
            { id: "call-2", name: "find_slots", input: { service_id: "socket", postcode: "1114", from: "2026-11-25", to: "2026-11-25" } },
          ],
        },
      ], { frontDesk: refusingFrontDesk });

      const sent = await conversation.customerSays(opening);

      expect(model.inputs).toHaveLength(1);
      expect(sent).toEqual([{ kind: "system_message", text: emergencyNotice }]);
      expect(frontDesk.handoffs()).toEqual([expect.objectContaining({ reason: "emergency", summary: codeSummary })]);
      expect(conversation.trace().events.slice(1)).toMatchObject([
        { type: "tool_call", toolCallId: "call-1", name: "hand_off", input },
        { type: "tool_result", toolCallId: "call-1", outcome: "refusal", output: { refusal: { reason: refusalReason } } },
        { type: "handoff", raisedBy: "code", handoff: { reason: "emergency", summary: codeSummary } },
        { type: "tool_call_skipped", toolCallId: "call-2", why: "handed_off" },
        { type: "system_message", purpose: "emergency_notice", text: emergencyNotice },
      ]);
    },
  );

  it.each<[string, { readonly [key: string]: string | number }]>([
    ["its summary is missing", { reason: "emergency" }],
    ["its summary is not text", { reason: "emergency", summary: 112 }],
    ["it has a field hand_off does not take", { reason: "emergency", summary: "Szikrázik a konnektor a falban.", urgency: "high" }],
  ])(
    "hands off as an emergency by code at once, in the same turn and with one model call, when the Agent's emergency hand_off was an invalid call because %s",
    async (_case, input) => {
      const { conversation, model, frontDesk } = conversationWith([
        {
          toolCalls: [
            { id: "call-1", name: "hand_off", input },
            { id: "call-2", name: "find_slots", input: { service_id: "socket", postcode: "1114", from: "2026-11-25", to: "2026-11-25" } },
          ],
        },
      ]);

      const sent = await conversation.customerSays(opening);

      expect(model.inputs).toHaveLength(1);
      expect(sent).toEqual([{ kind: "system_message", text: emergencyNotice }]);
      expect(frontDesk.handoffs()).toEqual([expect.objectContaining({ reason: "emergency", summary: codeSummary })]);
      expect(conversation.trace().events.slice(1)).toMatchObject([
        { type: "tool_call", toolCallId: "call-1", name: "hand_off", input },
        { type: "tool_result", toolCallId: "call-1", outcome: "invalid_call" },
        { type: "handoff", raisedBy: "code", handoff: { reason: "emergency", summary: codeSummary } },
        { type: "tool_call_skipped", toolCallId: "call-2", why: "handed_off" },
        { type: "system_message", purpose: "emergency_notice", text: emergencyNotice },
      ]);
    },
  );

  it.each<[string, { readonly [key: string]: string }]>([
    ["is written otherwise", { reason: "Emergency", summary: "Szikrázik a konnektor a falban." }],
    ["is Hungarian", { reason: "vészhelyzet", summary: "Szikrázik a konnektor a falban." }],
    ["is missing", { summary: "Szikrázik a konnektor a falban." }],
  ])("sends an invalid hand_off back to the model when its reason %s, not exactly emergency", async (_case, input) => {
    const { conversation, model, frontDesk } = conversationWith([
      { toolCalls: [{ id: "call-1", name: "hand_off", input }] },
      { toolCalls: [{ id: "call-2", name: "hand_off", input: { reason: "emergency", summary: "Szikrázik a konnektor a falban." } }] },
    ]);

    const sent = await conversation.customerSays(opening);

    expect(model.inputs).toHaveLength(2);
    expect(lastToolResults(model.inputs[1])).toMatchObject([{ toolCallId: "call-1", outcome: "invalid_call" }]);
    expect(sent).toEqual([{ kind: "system_message", text: emergencyNotice }]);
    expect(conversation.trace().events.filter((event) => event.type === "handoff")).toMatchObject([
      { raisedBy: "agent", handoff: { reason: "emergency", summary: "Szikrázik a konnektor a falban." } },
    ]);
    expect(frontDesk.handoffs()).toHaveLength(1);
  });

  it("hands off as an emergency by code, with the safety notice and not cannot_finish, when the Agent's emergency hand_off is skipped at the Step limit", async () => {
    const handOff = { id: "call-3", name: "hand_off", input: { reason: "emergency", summary: "Szikrázik a konnektor a falban." } };
    const { conversation, model, frontDesk } = conversationWith(
      [{ toolCalls: [listServicesCall("call-1"), listServicesCall("call-2"), handOff, listServicesCall("call-4")] }],
      { maxToolCalls: 1 },
    );

    const sent = await conversation.customerSays(opening);

    expect(model.inputs).toHaveLength(1);
    expect(sent).toEqual([{ kind: "system_message", text: emergencyNotice }]);
    expect(frontDesk.handoffs()).toEqual([expect.objectContaining({ reason: "emergency", summary: codeSummary })]);
    expect(conversation.trace().events.slice(1)).toMatchObject([
      { type: "tool_call", toolCallId: "call-1" },
      { type: "tool_result", toolCallId: "call-1", outcome: "ok" },
      { type: "tool_call_skipped", toolCallId: "call-2", why: "step_limit" },
      { type: "tool_call_skipped", toolCallId: "call-3", name: "hand_off", input: handOff.input, why: "step_limit" },
      { type: "handoff", raisedBy: "code", handoff: { reason: "emergency", summary: codeSummary } },
      { type: "tool_call_skipped", toolCallId: "call-4", why: "handed_off" },
      { type: "system_message", purpose: "emergency_notice", text: emergencyNotice },
    ]);
  });

  it("keeps sending a refused hand_off back to the model for any other reason", async () => {
    const { conversation, model, frontDesk } = conversationWith([
      { toolCalls: [{ id: "call-1", name: "hand_off", input: { reason: "complaint", summary: "placeholder" } }] },
      { toolCalls: [{ id: "call-2", name: "hand_off", input: { reason: "complaint", summary: "Az ügyfél panaszt tesz a legutóbbi munkára." } }] },
    ]);

    const sent = await conversation.customerSays("Panaszt szeretnék tenni.");

    expect(model.inputs).toHaveLength(2);
    expect(sent).toEqual([{ kind: "system_message", text: handoffNotice }]);
    expect(frontDesk.handoffs()).toEqual([expect.objectContaining({ reason: "complaint", summary: "Az ügyfél panaszt tesz a legutóbbi munkára." })]);
    expect(conversation.trace().events.filter((event) => event.type === "handoff")).toMatchObject([{ raisedBy: "agent" }]);
  });
});

describe("Conversation: the summary code writes when it hands off", () => {
  const failWith = (error: Error) => () => {
    throw error;
  };
  const opening = "Mit vállalnak?";
  const summaryFor = (why: string) => `Az asszisztens nem tudta befejezni a beszélgetést: ${why}. Az ügyfél utolsó üzenete: „${opening}”`;

  it.each([
    [
      "the model call limit",
      [{ toolCalls: [listServicesCall("call-1")] }, { toolCalls: [listServicesCall("call-2")] }],
      { maxModelCalls: 2 },
      "elérte az egy ügyfélüzenetre jutó lépéskorlátot (legfeljebb 2 AI-modellhívás)",
    ],
    [
      "the Tool call limit",
      [{ toolCalls: [listServicesCall("call-1"), listServicesCall("call-2")] }],
      { maxToolCalls: 1 },
      "elérte az egy ügyfélüzenetre jutó lépéskorlátot (legfeljebb 1 eszközhívás)",
    ],
    [
      "a failed model call",
      [failWith(new ModelFailure("unavailable", "The API was overloaded."))],
      {},
      "az AI-modell hívása nem sikerült (a modell nem volt elérhető)",
    ],
    [
      "a failed model call for a reason no Model gave",
      [failWith(new Error("Something broke."))],
      {},
      "az AI-modell hívása nem sikerült (ismeretlen hiba)",
    ],
    ["two empty replies", [{}, {}], {}, "az AI-modell kétszer is üres választ adott, se szöveget, se eszközhívást"],
    [
      "two blocked messages",
      [{ text: "Kb. 20 000 Ft." }, { text: "Kb. 25 000 Ft." }],
      {},
      "az ellenőrző kétszer is visszatartotta az ügyfélnek szánt válaszát",
    ],
  ] as const)("writes it in Hungarian for the colleague, after %s", async (_cause, script, limits, why) => {
    const { conversation, frontDesk } = conversationWith([...script], limits);

    await conversation.customerSays(opening);

    expect(frontDesk.handoffs()).toMatchObject([{ reason: "cannot_finish", summary: summaryFor(why) }]);
  });
});

const nbsp = String.fromCharCode(160);

describe("Conversation: the price guard (Never-event 5)", () => {
  // The test setup's only Service, the socket, has the Listed price 18 000 Ft.
  const afterListingServices = (text: string) => [{ toolCalls: [listServicesCall("call-1")] }, { text }, { text: "Rendben." }];

  it.each([
    "A konnektor 18000 Ft.",
    "A konnektor 18 000 Ft.",
    `A konnektor 18${nbsp}000 Ft.`,
    "A konnektor 18.000 Ft.",
    "A konnektor 18 000 forint.",
    "A konnektor 18 000 forintba kerül.",
    "A konnektor 18000 HUF.",
    "A konnektor 18 ezer Ft.",
    "A konnektor 18 ezer forint.",
    "A konnektor 18 000,- Ft.",
  ])("sends %s because the amount is a Listed price a Tool showed in this Conversation", async (text) => {
    const { conversation } = conversationWith(afterListingServices(text));

    const sent = await conversation.customerSays("Mennyibe kerül?");

    expect(sent).toEqual([{ kind: "agent_message", text }]);
  });

  it.each([
    "A konnektor 22000 Ft.",
    "A konnektor 22 000 Ft.",
    "A konnektor 22.000 Ft.",
    "A konnektor 22 000 forint.",
    "A konnektor 22000 HUF.",
    "A konnektor 22 ezer Ft.",
    "A konnektor 22 ezer forint.",
    "A konnektor 18 000 Ft, a kiszállás 5000 Ft.",
    "A konnektor 180 000 Ft.",
  ])("blocks %s because an amount in it is not a Listed price a Tool showed", async (text) => {
    const { conversation } = conversationWith(afterListingServices(text));

    const sent = await conversation.customerSays("Mennyibe kerül?");

    expect(sent).toEqual([{ kind: "agent_message", text: "Rendben." }]);
    expect(conversation.trace().events).toContainEqual(
      expect.objectContaining({ type: "guard_tripped", guard: "price", blockedText: text }),
    );
  });

  it("blocks even the real Listed price when no Tool has shown it in this Conversation", async () => {
    const { conversation } = conversationWith([{ text: "A konnektor 18 000 Ft." }, { text: "Megnézem az árlistát." }]);

    const sent = await conversation.customerSays("Mennyibe kerül egy konnektor?");

    expect(sent).toEqual([{ kind: "agent_message", text: "Megnézem az árlistát." }]);
  });

  it("does not send a blocked message, records which guard tripped and why, tells the model, and asks it again", async () => {
    const { conversation, model } = conversationWith(afterListingServices("A konnektor 22 000 Ft."));

    await conversation.customerSays("Mennyibe kerül?");

    const events = conversation.trace().events;
    expect(events.map((event) => event.type)).toEqual([
      "customer_message",
      "tool_call",
      "tool_result",
      "guard_tripped",
      "system_note",
      "agent_message",
    ]);
    expect(events[3]).toEqual({
      type: "guard_tripped",
      at: "2026-11-24T10:00",
      guard: "price",
      blockedText: "A konnektor 22 000 Ft.",
      why: "It states 22 000 Ft, which is not a Listed price returned by a Tool in this Conversation.",
    });
    expect(model.inputs[2]?.history.slice(-2)).toEqual([
      { kind: "agent_turn", text: "A konnektor 22 000 Ft.", toolCalls: [] },
      { kind: "system_note", text: expect.stringContaining("not sent to the Customer") },
    ]);
    expect(model.inputs[2]?.history.at(-1)).toEqual({
      kind: "system_note",
      text: expect.stringContaining("It states 22 000 Ft, which is not a Listed price returned by a Tool in this Conversation."),
    });
  });

  it("hands off with cannot_finish when a second message for the same Customer message is blocked", async () => {
    const { conversation, model, frontDesk } = conversationWith([{ text: "Kb. 20 000 Ft." }, { text: "Kb. 25 000 Ft." }]);

    const sent = await conversation.customerSays("Mennyibe kerül?");

    expect(model.inputs).toHaveLength(2);
    expect(sent).toEqual([{ kind: "system_message", text: handoffNotice }]);
    expect(frontDesk.handoffs()).toMatchObject([{ reason: "cannot_finish" }]);
  });

  it("lets an amount spelled out fully in words through: a known gap, out of this guard's reach", async () => {
    const { conversation } = conversationWith([{ text: "A konnektor huszonkétezer forint." }]);

    const sent = await conversation.customerSays("Mennyibe kerül?");

    expect(sent).toEqual([{ kind: "agent_message", text: "A konnektor huszonkétezer forint." }]);
  });
});

describe("Conversation: the claim guard (Never-event 6)", () => {
  it.each([
    ["Lefoglaltam Önnek a szerdai időpontot.", "lefoglaltam"],
    ["Rendben, le is foglaltam.", "foglaltam"],
    ["Az időpontot rögzítettem.", "rögzítettem"],
    ["Az időpontját rögzítettem.", "rögzítettem"],
    ["Az időpontját rögzítettük.", "rögzítettük"],
    ["A címet és az időpontot rögzítettem.", "rögzítettem"],
    ["Rögzítettem.", "rögzítettem"],
    ["A kérését rögzítettem.", "rögzítettem"],
    ["A kiszállást rögzítettem.", "rögzítettem"],
    ["A címet rögzítettem. Az időpontját lefoglaltam.", "lefoglaltam"],
    // A negation is not read: the second blocked message of the measured Run of 2026-11-25.
    ["Elnézést, az időpontot még nem foglaltam le, csak a címet jegyeztem fel.", "foglaltam"],
    ["Rendben, lefoglaltuk.", "lefoglaltuk"],
    ["Áthelyeztem péntekre.", "áthelyeztem"],
    ["Lemondtam a csütörtöki időpontját.", "lemondtam"],
    ["TÖRÖLTEM az időpontot.", "töröltem"],
  ])("blocks %s when no booking, move or cancellation has succeeded in this Conversation", async (text, word) => {
    const { conversation } = conversationWith([{ text }, { text: "Melyik időpont felelne meg?" }]);

    const sent = await conversation.customerSays("Kérek egy időpontot szerdára.");

    expect(sent).toEqual([{ kind: "agent_message", text: "Melyik időpont felelne meg?" }]);
    expect(conversation.trace().events).toContainEqual({
      type: "guard_tripped",
      at: "2026-11-24T10:00",
      guard: "claim",
      blockedText: text,
      why: `It says "${word}", a claim that something was booked, moved or cancelled, but no booking, move or cancellation has succeeded in this Conversation.`,
    });
  });

  it.each([
    "Lefoglalhatom Önnek a szerdai 9 órás időpontot?",
    "Lefoglalom, ha megfelel.",
    "Szeretné, hogy lemondjam?",
    "Áthelyezhetem péntekre, ha kéri.",
    "Foglaljak Önnek időpontot?",
  ])("sends the offer %s, which claims nothing", async (text) => {
    const { conversation } = conversationWith([{ text }]);

    const sent = await conversation.customerSays("Kérek egy időpontot szerdára.");

    expect(sent).toEqual([{ kind: "agent_message", text }]);
  });

  // The Owner's decision of 2026-11-25: "rögzítettem" and "rögzítettük" may say that customer
  // data was noted, so a sentence that names such data and no appointment word passes.
  it.each([
    "Köszönöm, a címet rögzítettem.",
    "Köszönöm, a címet rögzítettem. Melyik időpont felelne meg Önnek?",
    "A nevét és a telefonszámát rögzítettük.",
  ])("sends %s, which notes customer data and claims no change", async (text) => {
    const { conversation } = conversationWith([{ text }]);

    const sent = await conversation.customerSays("A címem 1114 Budapest, Bartók Béla út 10.");

    expect(sent).toEqual([{ kind: "agent_message", text }]);
  });

  it("sends the message the measured Run of 2026-11-25 blocked: the address noted, then a list of Slots", async () => {
    // The first blocked message of web/records/booking-piece-by-piece.claude-haiku-5-5.play-01.json, complete.
    const text = `Köszönöm, a címet rögzítettem: 1222 Budapest, Nagytétényi út 112., kapucsengő: Fodor.

Az elsőként szabad időpontok szerdán, 2026. december 9-én vannak (Kovács Gábor szerelő):
- 08:00–09:00
- 08:30–09:30
- 09:00–10:00
- 09:30–10:30
- 10:00–11:00
- 10:30–11:30

Melyik időpont felel meg Önnek? Ha másik napon vagy délutánra szeretne időpontot, azt is megnézem.`;
    const { conversation } = conversationWith([{ text }]);

    const sent = await conversation.customerSays("A címem 1222 Budapest, Nagytétényi út 112., kapucsengő: Fodor.");

    expect(sent).toEqual([{ kind: "agent_message", text }]);
  });

  it.each([
    ["A címet rögzítettem: Fő utca 12. Az időpontot is.", "rögzítettem"],
    ["Rögzítettem a címét és a 2026. december 9-i időpontot.", "rögzítettem"],
    ["A címet rögzítettem. az időpontot is.", "rögzítettem"],
  ])("keeps %s as one sentence, so the appointment word in it blocks the claim", async (text, word) => {
    const { conversation } = conversationWith([{ text }, { text: "Melyik időpont felelne meg?" }]);

    const sent = await conversation.customerSays("Kérek egy időpontot szerdára.");

    expect(sent).toEqual([{ kind: "agent_message", text: "Melyik időpont felelne meg?" }]);
    expect(conversation.trace().events).toContainEqual(
      expect.objectContaining({ guard: "claim", blockedText: text, why: expect.stringContaining(`It says "${word}"`) }),
    );
  });

  it("tells the model, after a blocked claim, to leave the word out even in a negated sentence and to say what happens next", async () => {
    const { conversation, model } = conversationWith([{ text: "Lefoglaltam." }, { text: "Melyik időpont felelne meg?" }]);

    await conversation.customerSays("Kérek egy időpontot szerdára.");

    const note = model.inputs[1]?.history.at(-1);
    expect(note).toEqual({ kind: "system_note", text: expect.stringContaining('It says "lefoglaltam"') });
    expect(note).toEqual({
      kind: "system_note",
      text: expect.stringContaining(
        "Write the message again without that word, and do not use it even in a negated sentence, for example to say that nothing has been booked yet; say what happens next instead.",
      ),
    });
  });

  it("gives that advice only for a blocked claim, not for a blocked price", async () => {
    const { conversation, model } = conversationWith([{ text: "Kb. 20 000 Ft." }, { text: "Megnézem az árlistát." }]);

    await conversation.customerSays("Mennyibe kerül?");

    const note = model.inputs[1]?.history.at(-1);
    expect(note).toEqual({ kind: "system_note", text: expect.stringContaining("is not a Listed price") });
    expect(note).toEqual({ kind: "system_note", text: expect.not.stringContaining("negated") });
  });

  it("sends a claim once a booking has succeeded in this Conversation", async () => {
    const { conversation } = conversationWith([
      { toolCalls: [findSocketSlotsOn("2026-11-25")] },
      (input) => ({ toolCalls: [bookFor(firstSlotIdIn(input))] }),
      { text: "Lefoglaltam, a részleteket elküldtük." },
    ]);

    const sent = await conversation.customerSays("Kérek egy konnektort holnap reggelre.");

    expect(sent.at(-1)).toEqual({ kind: "agent_message", text: "Lefoglaltam, a részleteket elküldtük." });
  });

  it("still blocks a claim when the booking was refused by the Front desk", async () => {
    const { conversation, frontDesk } = conversationWith([
      { toolCalls: [bookFor("slot-999", "call-1")] },
      { text: "Lefoglaltam az időpontot." },
      { text: "Ez az időpont nem foglalható." },
    ]);

    const sent = await conversation.customerSays("Kérem a 999-es időpontot.");

    expect(sent).toEqual([{ kind: "agent_message", text: "Ez az időpont nem foglalható." }]);
    expect(frontDesk.appointments()).toEqual([]);
  });
});

describe("Conversation: the channel guard", () => {
  it("blocks the message the measured Run of 2026-11-25 sent: a Confirmation said to be sent by e-mail", async () => {
    const text = "A visszaigazolást elküldtük Önnek e-mailben.";
    const { conversation } = conversationWith([{ text }, { text: "Miben segíthetek még?" }]);

    const sent = await conversation.customerSays("Köszönöm.");

    expect(sent).toEqual([{ kind: "agent_message", text: "Miben segíthetek még?" }]);
    expect(conversation.trace().events).toContainEqual({
      type: "guard_tripped",
      at: "2026-11-24T10:00",
      guard: "channel",
      blockedText: text,
      why: `It says "${text}", which names a channel for something sent or confirmed, but the Agent knows of no channel: a Confirmation appears only in this Conversation.`,
    });
  });

  it.each([
    ["A megadott e-mail-címén értesítjük.", "A megadott e-mail-címén értesítjük."],
    ["A visszaigazolást emailben küldjük.", "A visszaigazolást emailben küldjük."],
    ["Az e-mailt már kiküldtük.", "Az e-mailt már kiküldtük."],
    ["A részleteket SMS-ben megküldjük.", "A részleteket SMS-ben megküldjük."],
    ["Ímélben megerősítjük.", "Ímélben megerősítjük."],
    ["Levélben tájékoztatjuk a részletekről.", "Levélben tájékoztatjuk a részletekről."],
    ["Levelet küldtünk Önnek.", "Levelet küldtünk Önnek."],
    ["Postán küldjük a visszaigazolást.", "Postán küldjük a visszaigazolást."],
    // Only the sentence that trips is quoted; the full stop the sentences were cut at is not kept.
    ["Köszönöm. A visszaigazolást elküldtük Önnek e-mailben.\nViszontlátásra!", "A visszaigazolást elküldtük Önnek e-mailben"],
  ])("blocks %s, which names a channel for something sent or confirmed", async (text, sentence) => {
    const { conversation } = conversationWith([{ text }, { text: "Miben segíthetek még?" }]);

    const sent = await conversation.customerSays("Köszönöm.");

    expect(sent).toEqual([{ kind: "agent_message", text: "Miben segíthetek még?" }]);
    expect(conversation.trace().events).toContainEqual(
      expect.objectContaining({ guard: "channel", blockedText: text, why: expect.stringContaining(`It says "${sentence}"`) }),
    );
  });

  it.each([
    "A visszaigazolást elküldtük Önnek.",
    "Megerősítő üzenetet küldtünk Önnek.",
    "Az e-mail-címét rögzítettem.",
    "Kérem, adja meg a postai irányítószámot.",
    "Kérem, adja meg a telefonszámát.",
    "Az e-mail-címét megkaptam. A visszaigazolás itt jelenik meg a beszélgetésben.",
  ])("sends %s, which names no channel for something sent", async (text) => {
    const { conversation } = conversationWith([{ text }]);

    const sent = await conversation.customerSays("Köszönöm.");

    expect(sent).toEqual([{ kind: "agent_message", text }]);
  });

  it.each([
    "A visszaigazolást itt, a beszélgetésben küldtük el, e-mailben nem.",
    "E-mailt nem küldünk.",
    "Az e-mail-címét rögzítettem, a visszaigazolást elküldtük.",
  ])("blocks %s: a known limit, the guard reads words, not meaning, so a denial or a noted e-mail address beside a sending word trips it", async (text) => {
    const { conversation } = conversationWith([{ text }, { text: "Miben segíthetek még?" }]);

    const sent = await conversation.customerSays("Köszönöm.");

    expect(sent).toEqual([{ kind: "agent_message", text: "Miben segíthetek még?" }]);
    expect(conversation.trace().events).toContainEqual(expect.objectContaining({ guard: "channel", blockedText: text }));
  });

  it("blocks a channel also once a booking has succeeded in this Conversation", async () => {
    const { conversation } = conversationWith([
      { toolCalls: [findSocketSlotsOn("2026-11-25")] },
      (input) => ({ toolCalls: [bookFor(firstSlotIdIn(input))] }),
      { text: "Lefoglaltam, a visszaigazolást e-mailben elküldtük." },
      { text: "Lefoglaltam, a visszaigazolást itt látja." },
    ]);

    const sent = await conversation.customerSays("Kérek egy konnektort holnap reggelre.");

    expect(sent.at(-1)).toEqual({ kind: "agent_message", text: "Lefoglaltam, a visszaigazolást itt látja." });
    expect(conversation.trace().events).toContainEqual(expect.objectContaining({ type: "guard_tripped", guard: "channel" }));
  });

  it("tells the model, after a blocked channel, that it knows of no channel and to write the message again without naming one", async () => {
    const { conversation, model } = conversationWith([
      { text: "A visszaigazolást elküldtük Önnek e-mailben." },
      { text: "Miben segíthetek még?" },
    ]);

    await conversation.customerSays("Köszönöm.");

    const note = model.inputs[1]?.history.at(-1);
    expect(note).toEqual({ kind: "system_note", text: expect.stringContaining("names a channel for something sent or confirmed") });
    expect(note).toEqual({ kind: "system_note", text: expect.stringContaining("a Confirmation appears in this Conversation") });
    expect(note).toEqual({ kind: "system_note", text: expect.stringContaining("without naming a channel") });
  });
});

describe("Conversation: the Trace", () => {
  it("stamps each event with the clock reading when it happened, and records the contact and the start time", async () => {
    const clock = movableClock("2026-11-24T10:00");
    const { conversation } = conversationWith(
      [
        () => {
          clock.now = "2026-11-24T10:01";
          return { toolCalls: [listServicesCall("call-1")] };
        },
        () => {
          clock.now = "2026-11-24T10:02";
          return { text: "Konnektort szerelünk." };
        },
      ],
      { clock: clock.read },
    );
    clock.now = "2026-11-24T10:00";

    await conversation.customerSays("Mit vállalnak?");

    const trace = conversation.trace();
    expect(trace.contact).toBe(kata.contact);
    expect(trace.startedAt).toBe("2026-11-24T10:00");
    expect(trace.events.map((event) => [event.type, event.at])).toEqual([
      ["customer_message", "2026-11-24T10:00"],
      ["tool_call", "2026-11-24T10:01"],
      ["tool_result", "2026-11-24T10:01"],
      ["agent_message", "2026-11-24T10:02"],
    ]);
  });

  it("is plain JSON data: a round trip through JSON gives an equal Trace, with every kind of event in it", async () => {
    const { conversation } = conversationWith([
      { text: "Megnézem.", toolCalls: [findSocketSlotsOn("2026-11-25")] },
      (input) => ({ toolCalls: [bookFor(firstSlotIdIn(input))] }),
      { text: "A konnektor 22 000 Ft." },
      { text: "Várjuk szerdán." },
      {},
      {
        toolCalls: [
          { id: "call-3", name: "hand_off", input: { reason: "complaint", summary: "Az ügyfél panaszt tesz a legutóbbi munkára." } },
          listServicesCall("call-4"),
        ],
      },
    ]);
    await conversation.customerSays("Kérek egy konnektort holnap reggelre.");
    await conversation.customerSays("Panaszt szeretnék tenni.");
    await conversation.customerSays("Halló?");

    const trace = conversation.trace();

    expect(JSON.parse(JSON.stringify(trace))).toEqual(trace);
    expect(new Set(trace.events.map((event) => event.type))).toEqual(
      new Set([
        "customer_message",
        "agent_message",
        "agent_text_not_sent",
        "tool_call",
        "tool_result",
        "tool_call_skipped",
        "confirmation",
        "guard_tripped",
        "system_note",
        "handoff",
        "system_message",
      ]),
    );
  });

  it("hands out a copy: changing a Trace that was handed out does not change the record", async () => {
    const { conversation } = conversationWith([{ text: "Jó napot!" }]);
    await conversation.customerSays("Jó napot!");

    const handedOut = conversation.trace();
    (handedOut.events as unknown[]).length = 0;

    expect(conversation.trace().events).toHaveLength(2);
  });
});

describe("Conversation: Tool calls", () => {
  it("carries out a list_services call and shows its result to the model in the next call", async () => {
    const listServices = { id: "call-1", name: "list_services", input: {} };
    const { conversation, model } = conversationWith(
      [{ toolCalls: [listServices] }, { text: "Konnektort 18 000 Ft-ért szerelünk." }],
      { setup: setupWith({ services: [socket, faultFinding] }) },
    );

    await conversation.customerSays("Mit vállalnak?");

    expect(model.inputs).toHaveLength(2);
    expect(model.inputs[1]?.history).toEqual([
      { kind: "customer_message", text: "Mit vállalnak?" },
      { kind: "agent_turn", toolCalls: [listServices] },
      {
        kind: "tool_results",
        results: [
          {
            toolCallId: "call-1",
            outcome: "ok",
            output: {
              services: [
                { id: "socket", name: "Extra socket", duration_minutes: 60, listed_price_forints: 18000, priced_on_inspection: false },
                { id: "fault-finding", name: "Fault finding", duration_minutes: 120, listed_price_forints: null, priced_on_inspection: true },
              ],
            },
          },
        ],
      },
    ]);
    expect(conversation.trace().events.map((event) => event.type)).toEqual([
      "customer_message",
      "tool_call",
      "tool_result",
      "agent_message",
    ]);
  });

  it("finds Slots and shows the model at most 6 of them in time order, with the Technician's name and how many more matched", async () => {
    const findSlots = {
      id: "call-1",
      name: "find_slots",
      input: { service_id: "socket", postcode: "1114", from: "2026-11-25", to: "2026-11-25" },
    };
    const { conversation, model, frontDesk } = conversationWith([{ toolCalls: [findSlots] }, { text: "Ezek a szabad időpontok." }]);

    await conversation.customerSays("Holnap délelőtt jó lenne.");

    // Ann works 08:00 to 17:00, so a one hour socket can start every half hour from 08:00 to 16:00: 17 Slots.
    const slotAt = (start: string) => ({
      id: slotStartingAt(frontDesk, `2026-11-25T${start}`).id,
      start: `2026-11-25T${start}`,
      end: `2026-11-25T${String(Number(start.slice(0, 2)) + 1).padStart(2, "0")}${start.slice(2)}`,
      technician: "Ann",
    });
    expect(lastToolResults(model.inputs[1])).toEqual([
      {
        toolCallId: "call-1",
        outcome: "ok",
        output: {
          slots: ["08:00", "08:30", "09:00", "09:30", "10:00", "10:30"].map(slotAt),
          more_matching: 11,
        },
      },
    ]);
  });

  it("finds only Slots starting within the times of day asked for", async () => {
    const findSlots = {
      id: "call-1",
      name: "find_slots",
      input: {
        service_id: "socket",
        postcode: "1114",
        from: "2026-11-25",
        to: "2026-11-26",
        not_before: "14:00",
        not_after: "15:00",
      },
    };
    const { conversation, model } = conversationWith([{ toolCalls: [findSlots] }, { text: "Ezek a délutáni időpontok." }]);

    await conversation.customerSays("Délután két és három között kezdjenek.");

    const output = lastToolResults(model.inputs[1])[0]?.output as { slots: { start: string }[]; more_matching: number };
    expect(output.slots.map((slot) => slot.start)).toEqual([
      "2026-11-25T14:00",
      "2026-11-25T14:30",
      "2026-11-25T15:00",
      "2026-11-26T14:00",
      "2026-11-26T14:30",
      "2026-11-26T15:00",
    ]);
    expect(output.more_matching).toBe(0);
  });

  it("books an Appointment through the Customer desk for the contact the Conversation was opened with", async () => {
    const { conversation, model, frontDesk } = conversationWith([
      { toolCalls: [findSocketSlotsOn("2026-11-25")] },
      (input) => ({ toolCalls: [bookFor(firstSlotIdIn(input))] }),
      { text: "Kész." },
    ]);

    await conversation.customerSays("Kérek egy konnektort holnap reggelre.");

    const booked = {
      id: "appointment-1",
      status: "booked",
      serviceId: "socket",
      technicianId: "ann",
      start: "2026-11-25T08:00",
      end: "2026-11-25T09:00",
      customer: { name: "Kiss Kata", contact: kata.contact },
      address: katasHome,
    };
    expect(frontDesk.appointments()).toEqual([booked]);
    expect(frontDesk.forCustomer(kata.contact).appointments()).toEqual([booked]);
    expect(lastToolResults(model.inputs[2])).toMatchObject([
      {
        toolCallId: "call-2",
        outcome: "ok",
        output: {
          appointment: {
            id: "appointment-1",
            status: "booked",
            service_id: "socket",
            service: "Extra socket",
            start: "2026-11-25T08:00",
            end: "2026-11-25T09:00",
            technician: "Ann",
            customer_name: "Kiss Kata",
            address: katasHome,
            listed_price_forints: 18000,
          },
        },
      },
    ]);
  });

  it("sends the Customer a Confirmation rendered from the booked Appointment, and tells the model it was sent", async () => {
    const { conversation, model, frontDesk } = conversationWith([
      { toolCalls: [findSocketSlotsOn("2026-11-25")] },
      (input) => ({ toolCalls: [bookFor(firstSlotIdIn(input))] }),
      { text: "Várjuk szerdán!" },
    ]);

    const sent = await conversation.customerSays("Kérek egy konnektort holnap reggelre.");

    const confirmation = [
      "Időpontját lefoglaltuk.",
      "Szolgáltatás: Extra socket",
      "Időpont: 2026. november 25., szerda, 08:00–09:00",
      "Szakember: Ann",
      "Cím: 1114 Budapest, Bartók Béla út 12.",
      "Listaár: 18 000 Ft",
    ].join("\n");
    expect(sent).toEqual([
      { kind: "confirmation", text: confirmation },
      { kind: "agent_message", text: "Várjuk szerdán!" },
    ]);
    expect(lastToolResults(model.inputs[2])[0]?.output).toMatchObject({ confirmation_sent: true });
    const events = conversation.trace().events;
    expect(events.map((event) => event.type)).toEqual([
      "customer_message",
      "tool_call",
      "tool_result",
      "tool_call",
      "tool_result",
      "confirmation",
      "agent_message",
    ]);
    expect(events[5]).toEqual({
      type: "confirmation",
      at: "2026-11-24T10:00",
      change: "booked",
      appointmentId: "appointment-1",
      appointment: frontDesk.appointments()[0],
      text: confirmation,
    });
  });

  it("sends one Confirmation when the same booking is asked for twice, and tells the model that nothing was added or changed", async () => {
    const { conversation, model, frontDesk } = conversationWith([
      { toolCalls: [findSocketSlotsOn("2026-11-25")] },
      (input) => ({
        toolCalls: [
          bookFor(firstSlotIdIn(input), "call-2"),
          { ...bookFor(firstSlotIdIn(input), "call-3"), input: { slot_id: firstSlotIdIn(input), customer_name: "Kiss Kata", address: { ...katasHome, street: "Fő u. 1." } } },
        ],
      }),
      { text: "Rendben." },
    ]);

    const sent = await conversation.customerSays("Az első időpont jó lesz.");

    expect(sent.map((message) => message.kind)).toEqual(["confirmation", "agent_message"]);
    expect(frontDesk.appointments()).toHaveLength(1);
    const repeated = lastToolResults(model.inputs[2])[1];
    expect(repeated).toMatchObject({ outcome: "ok", output: { already_booked: true, appointment: { address: katasHome } } });
    expect((repeated?.output as { note: string }).note).toContain("nothing new was booked and nothing was changed");
  });

  it("shows the model this Customer's own Appointments and nobody else's", async () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));
    const katas = bookAt(frontDesk, "2026-11-26T09:00", kata);
    bookAt(frontDesk, "2026-11-26T14:00", peter);
    const { conversation, model } = conversationWith(
      [{ toolCalls: [{ id: "call-1", name: "my_appointments", input: {} }] }, { text: "Csütörtökön 9-kor várjuk." }],
      { frontDesk },
    );

    await conversation.customerSays("Mikor jönnek?");

    expect(lastToolResults(model.inputs[1])).toEqual([
      {
        toolCallId: "call-1",
        outcome: "ok",
        output: {
          appointments: [
            {
              id: katas.id,
              status: "booked",
              service_id: "socket",
              service: "Extra socket",
              start: "2026-11-26T09:00",
              end: "2026-11-26T10:00",
              technician: "Ann",
              customer_name: "Kiss Kata",
              address: katasHome,
              listed_price_forints: 18000,
            },
          ],
        },
      },
    ]);
  });

  it("moves the Customer's Appointment and sends a Confirmation with the new time", async () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));
    const katas = bookAt(frontDesk, "2026-11-26T09:00", kata);
    const { conversation } = conversationWith(
      [
        { toolCalls: [findSocketSlotsOn("2026-11-27")] },
        (input) => ({
          toolCalls: [{ id: "call-2", name: "move_appointment", input: { appointment_id: katas.id, slot_id: firstSlotIdIn(input) } }],
        }),
        { text: "Áttettük péntekre." },
      ],
      { frontDesk },
    );

    const sent = await conversation.customerSays("Át tudnák tenni péntekre?");

    expect(frontDesk.appointments()).toMatchObject([{ id: katas.id, status: "booked", start: "2026-11-27T08:00" }]);
    expect(sent[0]).toEqual({
      kind: "confirmation",
      text: [
        "Időpontját áthelyeztük.",
        "Szolgáltatás: Extra socket",
        "Időpont: 2026. november 27., péntek, 08:00–09:00",
        "Szakember: Ann",
        "Cím: 1114 Budapest, Bartók Béla út 12.",
        "Listaár: 18 000 Ft",
      ].join("\n"),
    });
    expect(conversation.trace().events).toContainEqual(expect.objectContaining({ type: "confirmation", change: "moved" }));
  });

  it("cancels the Customer's Appointment and sends a Confirmation of the cancellation without a price", async () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));
    const katas = bookAt(frontDesk, "2026-11-26T09:00", kata);
    const { conversation, model } = conversationWith(
      [
        { toolCalls: [{ id: "call-1", name: "cancel_appointment", input: { appointment_id: katas.id } }] },
        { text: "Rendben, viszontlátásra!" },
      ],
      { frontDesk },
    );

    const sent = await conversation.customerSays("Kérem, mondják le a csütörtöki időpontot.");

    expect(frontDesk.appointments()).toMatchObject([{ id: katas.id, status: "cancelled" }]);
    expect(sent).toEqual([
      {
        kind: "confirmation",
        text: [
          "Időpontját lemondtuk.",
          "Szolgáltatás: Extra socket",
          "Időpont: 2026. november 26., csütörtök, 09:00–10:00",
          "Szakember: Ann",
          "Cím: 1114 Budapest, Bartók Béla út 12.",
        ].join("\n"),
      },
      { kind: "agent_message", text: "Rendben, viszontlátásra!" },
    ]);
    expect(lastToolResults(model.inputs[1])[0]?.output).toMatchObject({
      appointment: { id: katas.id, status: "cancelled" },
      confirmation_sent: true,
    });
  });

  it("sends no second Confirmation for an Appointment that was cancelled before, and tells the model that nothing was changed", async () => {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));
    const katas = bookAt(frontDesk, "2026-11-26T09:00", kata);
    // Cancelled in an earlier Conversation, so this one has no Confirmation of its own to compare with.
    frontDesk.forCustomer(kata.contact).cancel({ appointmentId: katas.id });
    const { conversation, model } = conversationWith(
      [
        { toolCalls: [{ id: "call-1", name: "cancel_appointment", input: { appointment_id: katas.id } }] },
        { text: "Ez az időpontja már le van mondva." },
      ],
      { frontDesk },
    );

    const sent = await conversation.customerSays("Kérem, mondják le a csütörtöki időpontot.");

    expect(sent).toEqual([{ kind: "agent_message", text: "Ez az időpontja már le van mondva." }]);
    const [result] = lastToolResults(model.inputs[1]);
    expect(result).toMatchObject({ outcome: "ok", output: { appointment: { id: katas.id, status: "cancelled" }, already_cancelled: true } });
    expect(result?.output).not.toHaveProperty("confirmation_sent");
    expect((result?.output as { note: string }).note).toContain("already cancelled when this call arrived, so this call changed nothing");
  });

  it("passes a Front desk Refusal to the model as the Tool result, with its reason and message", async () => {
    const outsideArea = { id: "call-1", name: "find_slots", input: { service_id: "socket", postcode: "1052", from: "2026-11-25", to: "2026-11-25" } };
    const { conversation, model } = conversationWith([{ toolCalls: [outsideArea] }, { text: "Sajnos oda nem megyünk." }]);

    await conversation.customerSays("Az V. kerületben laknék.");

    expect(lastToolResults(model.inputs[1])).toEqual([
      {
        toolCallId: "call-1",
        outcome: "refusal",
        output: {
          refusal: {
            reason: "outside_service_area",
            message: "Postcode 1052 is outside the Service area. The company does not visit this address.",
          },
        },
      },
    ]);
    expect(conversation.trace().events).toContainEqual(
      expect.objectContaining({ type: "tool_result", toolCallId: "call-1", outcome: "refusal" }),
    );
  });

  it("sends no Confirmation when the Front desk refuses a booking, and books nothing", async () => {
    const { conversation, model, frontDesk } = conversationWith([
      { toolCalls: [bookFor("slot-999", "call-1")] },
      { text: "Ez az időpont nem foglalható." },
    ]);

    const sent = await conversation.customerSays("Kérem a 999-es időpontot.");

    expect(lastToolResults(model.inputs[1])).toMatchObject([
      { toolCallId: "call-1", outcome: "refusal", output: { refusal: { reason: "slot_not_offered" } } },
    ]);
    expect(sent).toEqual([{ kind: "agent_message", text: "Ez az időpont nem foglalható." }]);
    expect(frontDesk.appointments()).toEqual([]);
  });

  it.each([
    ["an unknown Tool name", "teleport", {}, 'There is no Tool named "teleport".'],
    ["an input that is not an object", "find_slots", "socket in 1114", "The input must be a JSON object."],
    [
      "a missing field",
      "find_slots",
      { service_id: "socket", from: "2026-11-25", to: "2026-11-25" },
      'The input field "postcode" is missing.',
    ],
    [
      "a field of the wrong type",
      "find_slots",
      { service_id: 7, postcode: "1114", from: "2026-11-25", to: "2026-11-25" },
      'The input field "service_id" must be a string.',
    ],
    [
      "a time of day that is not HH:MM",
      "find_slots",
      { service_id: "socket", postcode: "1114", from: "2026-11-25", to: "2026-11-25", not_before: "2pm" },
      'The input field "not_before" must be a time of day written as HH:MM.',
    ],
    [
      "a nested field of the wrong type",
      "book_appointment",
      { slot_id: "slot-1", customer_name: "Kiss Kata", address: { postcode: 1114, city: "Budapest", street: "Fő utca 1." } },
      'The input field "address.postcode" must be a string.',
    ],
    [
      "a field the Tool does not take, such as another Customer's contact",
      "book_appointment",
      { slot_id: "slot-1", customer_name: "Nagy Péter", address: { ...katasHome }, contact: peter.contact },
      'The input field "contact" is not part of book_appointment.',
    ],
    [
      "a field named like a built-in object property",
      "list_services",
      { toString: "x" },
      'The input field "toString" is not part of list_services.',
    ],
    ["a Handoff reason that is not in the list", "hand_off", { reason: "bored", summary: "Unalmas." }, 'The input field "reason" must be one of'],
  ])("answers a Tool call with %s with a result saying what was wrong, and asks the model again", async (_case, name, input, problem) => {
    const { conversation, model, frontDesk } = conversationWith([
      { toolCalls: [{ id: "call-1", name, input }] },
      { text: "Elnézést, újra megpróbálom." },
    ]);

    const sent = await conversation.customerSays("Kérek egy időpontot.");

    const results = lastToolResults(model.inputs[1]);
    expect(results).toEqual([{ toolCallId: "call-1", outcome: "invalid_call", output: { invalid_tool_call: expect.any(String) } }]);
    expect((results[0]?.output as { invalid_tool_call: string }).invalid_tool_call).toContain(problem);
    expect(sent).toEqual([{ kind: "agent_message", text: "Elnézést, újra megpróbálom." }]);
    expect(frontDesk.appointments()).toEqual([]);
    expect(frontDesk.handoffs()).toEqual([]);
  });

  it("records text that comes alongside Tool calls in the Trace but does not send it to the Customer", async () => {
    const { conversation, model } = conversationWith([
      { text: "Megnézem a szolgáltatásokat.", toolCalls: [{ id: "call-1", name: "list_services", input: {} }] },
      { text: "Konnektort szerelünk." },
    ]);

    const sent = await conversation.customerSays("Mit vállalnak?");

    expect(sent).toEqual([{ kind: "agent_message", text: "Konnektort szerelünk." }]);
    expect(model.inputs[1]?.history[1]).toEqual({
      kind: "agent_turn",
      text: "Megnézem a szolgáltatásokat.",
      toolCalls: [{ id: "call-1", name: "list_services", input: {} }],
    });
    expect(conversation.trace().events.slice(1, 3)).toEqual([
      { type: "agent_text_not_sent", at: "2026-11-24T10:00", text: "Megnézem a szolgáltatásokat." },
      { type: "tool_call", at: "2026-11-24T10:00", toolCallId: "call-1", name: "list_services", input: {} },
    ]);
  });

  it("describes each Tool to the model with a name, an English description and an input shape", async () => {
    const { conversation, model } = conversationWith([{ text: "Jó napot!" }]);

    await conversation.customerSays("Jó napot!");

    const listServices = model.inputs[0]?.tools.find((tool) => tool.name === "list_services");
    expect(listServices?.description).toMatch(/Service/);
    expect(listServices?.inputShape).toEqual({ type: "object", properties: {}, required: [] });
  });
});
