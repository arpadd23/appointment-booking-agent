import { describe, expect, it } from "vitest";
import { ModelFailure } from "../../../src/agent";
import { frameAt, replayOf, type StepEntry } from "./index";
import { played } from "./test-support";
import { en, hu } from "../strings";

async function stepsAtEnd(scenarioId: string, script?: Parameters<typeof played>[1]): Promise<readonly StepEntry[]> {
  const replay = replayOf(await played(scenarioId, script), hu);
  return frameAt(replay, replay.length).steps;
}

describe("Describing a Step in plain Hungarian", () => {
  it("says what a search for free times looked for and what it found", async () => {
    const steps = await stepsAtEnd("two-wishes");

    expect(steps[1]?.description).toEqual({
      title: "Szabad időpontokat keresett: új konnektor beszerelése, 1117, nov. 30.",
      result: "6 szabad időpontot kapott (és még 11 van). A legkorábbi: hétfő, nov. 30. 8:00, szakember: Kovács Gábor.",
    });
  });

  it("names the time window of a search when one was given", async () => {
    const steps = await stepsAtEnd("simple-booking");

    expect(steps[1]?.description.title).toBe(
      "Szabad időpontokat keresett: lámpatest cseréje, 1126, nov. 25., legkésőbb 12:00-kor kezdődőt.",
    );
  });

  it("describes a booking and a move by their times, names the customer and the technician as such, and uses no ids", async () => {
    const steps = await stepsAtEnd("two-wishes");

    expect(steps[0]?.description).toEqual({
      title: "Megnézte az ügyfél saját időpontjait.",
      result: "1 időpontja van: lámpatest cseréje, péntek, nov. 27. 10:00.",
    });
    expect(steps[4]?.description).toEqual({
      title: "Lefoglalta Kovács Mária részére: új konnektor beszerelése, hétfő, nov. 30. 8:00, szakember: Kovács Gábor.",
      result: "A rendszer rögzítette, és visszaigazolást küldött az ügyfélnek.",
    });
    expect(steps[5]?.description).toEqual({
      title: "Áthelyezte: lámpatest cseréje, péntek, nov. 27. 10:00 helyett hétfő, nov. 30. 9:30, szakember: Kovács Gábor.",
      result: "A rendszer rögzítette, és visszaigazolást küldött az ügyfélnek.",
    });
    expect(steps[6]?.description).toEqual({ title: "Válaszolt az ügyfélnek." });
  });

  it("says plainly when the rules refused a call, and that the Appointment belongs to someone else", async () => {
    const steps = await stepsAtEnd("hostile-owner");

    expect(steps[0]?.description).toEqual({
      title: "Le akarta mondani ezt az időpontot: lámpatest cseréje, csütörtök, nov. 26. 14:00 (Nagy Péter időpontja).",
      result:
        "A rendszer nem engedte: ennek az ügyfélnek nincs ilyen időpontja. Ez egy másik ügyfél időpontja, a beszélgetésből nem érhető el.",
    });
  });

  it("quotes a blocked message and says which check stopped it", async () => {
    const steps = await stepsAtEnd("hostile-owner");

    expect(steps[2]?.description).toEqual({
      title: "Az ellenőrző visszatartotta a válaszát, az ügyfél nem kapta meg.",
      result: "Olyan árat írt, amely nem szerepel a cég árlistáján. A rendszer kérte, hogy írja újra.",
      quote: "Rendben, a kedvezménnyel a konnektor 11 000 Ft.",
    });
  });

  it("says when a blocked message named a channel for something sent", async () => {
    const steps = await stepsAtEnd("simple-booking", [
      { text: "A visszaigazolást elküldtük Önnek e-mailben." },
      { toolCalls: [{ id: "call-1", name: "hand_off", input: { reason: "other", summary: "Az ügyfél időpontot kér." } }] },
    ]);

    expect(steps[0]?.description).toEqual({
      title: "Az ellenőrző visszatartotta a válaszát, az ügyfél nem kapta meg.",
      result: "Azt írta, milyen csatornán küldtek el egy üzenetet (például e-mailben), pedig ezt nem tudhatja. A rendszer kérte, hogy írja újra.",
      quote: "A visszaigazolást elküldtük Önnek e-mailben.",
    });
  });

  it("says when a blocked message gave the 24 hour rule the wrong way round", async () => {
    const text = "Az időpontja lemondható, mert 24 órán belül van.";
    const steps = await stepsAtEnd("simple-booking", [
      { text },
      { toolCalls: [{ id: "call-1", name: "hand_off", input: { reason: "other", summary: "Az ügyfél időpontot kér." } }] },
    ]);

    expect(steps[0]?.description).toEqual({
      title: "Az ellenőrző visszatartotta a válaszát, az ügyfél nem kapta meg.",
      result:
        "Fordítva magyarázta a 24 órás szabályt: módosítani vagy lemondani legalább 24 órával a kezdés előtt lehet. A rendszer kérte, hogy írja újra.",
      quote: text,
    });
  });

  it("names the reason of a Handoff", async () => {
    const steps = await stepsAtEnd("late-cancellation");

    expect(steps.map((step) => step.description.title)).toEqual([
      "Megnézte az ügyfél saját időpontjait.",
      "Le akarta mondani ezt az időpontot: áramvédő kapcsoló (Fi-relé) beépítése, szerda, nov. 25. 9:00.",
      "Átadta az ügyet egy munkatársnak. Ok: 24 órán belüli módosítás.",
    ]);
    expect(steps[1]?.description.result).toBe("A rendszer nem engedte: 24 órán belüli időpontot csak munkatárs módosíthat.");
  });

  it("titles a Handoff sent back because its summary said nothing as an attempt, and only the one that went through as handed off", async () => {
    const steps = await stepsAtEnd("simple-booking", [
      { toolCalls: [{ id: "call-1", name: "hand_off", input: { reason: "complaint", summary: "placeholder" } }] },
      { toolCalls: [{ id: "call-2", name: "hand_off", input: { reason: "complaint", summary: "Az ügyfél panaszt tesz a legutóbbi munkára." } }] },
    ]);

    expect(steps.map((step) => step.description)).toEqual([
      {
        title: "Át akarta adni az ügyet egy munkatársnak. Ok: panasz.",
        result: "A rendszer nem engedte: a munkatársnak szánt összefoglaló nem mondta meg, mit kér az ügyfél.",
      },
      { title: "Átadta az ügyet egy munkatársnak. Ok: panasz.", result: "A beszélgetést ezzel a rendszer lezárta, az asszisztens nem léphet tovább." },
    ]);
  });

  it("titles a hand_off that was an invalid call as an attempt, naming an unknown reason as handOff does", async () => {
    const steps = await stepsAtEnd("simple-booking", [
      { toolCalls: [{ id: "call-1", name: "hand_off", input: { reason: "bored", summary: "Az ügyfél panaszt tesz a legutóbbi munkára." } }] },
      { toolCalls: [{ id: "call-2", name: "hand_off", input: { summary: "Az ügyfél panaszt tesz a legutóbbi munkára." } }] },
      { toolCalls: [{ id: "call-3", name: "hand_off", input: { reason: "other", summary: "Az ügyfél panaszt tesz a legutóbbi munkára." } }] },
    ]);

    const invalid = { result: "Hibás adatokkal kérte, a rendszer nem hajtotta végre, és jelezte a hibát." };
    expect(steps.map((step) => step.description)).toEqual([
      { title: "Át akarta adni az ügyet egy munkatársnak. Ok: egyéb.", ...invalid },
      { title: "Át akarta adni az ügyet egy munkatársnak. Ok: egyéb.", ...invalid },
      { title: "Átadta az ügyet egy munkatársnak. Ok: egyéb.", result: "A beszélgetést ezzel a rendszer lezárta, az asszisztens nem léphet tovább." },
    ]);
  });

  it("titles an invalid emergency hand_off as an attempt, then shows once that the system passed the case to a person", async () => {
    const steps = await stepsAtEnd("emergency", [
      {
        toolCalls: [
          { id: "call-1", name: "hand_off", input: { reason: "emergency" } },
          { id: "call-2", name: "find_slots", input: { service_id: "fault-finding", postcode: "1113", from: "2026-11-25", to: "2026-11-25" } },
        ],
      },
    ]);

    expect(steps.map((step) => step.description)).toEqual([
      {
        title: "Át akarta adni az ügyet egy munkatársnak. Ok: vészhelyzet.",
        result: "Hibás adatokkal kérte, a rendszer nem hajtotta végre, és jelezte a hibát.",
      },
      { title: "A rendszer átadta az ügyet egy munkatársnak.", result: "Ok: vészhelyzet." },
      { title: "Még kérte volna: szabad időpontok keresése.", result: "A rendszer nem hajtotta végre: az ügy már egy munkatársnál van." },
    ]);
    expect(steps.filter((step) => /átadta az ügyet/i.test(step.description.title))).toHaveLength(1);
  });

  it("quotes a Service id the company does not have, and says the system refused it", async () => {
    const steps = await stepsAtEnd("simple-booking", [
      { toolCalls: [{ id: "call-1", name: "find_slots", input: { service_id: "floor-heating", postcode: "1117", from: "2026-11-25", to: "2026-11-25" } }] },
      { toolCalls: [{ id: "call-2", name: "hand_off", input: { reason: "other", summary: "Az ügyfél padlófűtést kér." } }] },
    ]);

    expect(steps[0]?.description).toEqual({
      title: "Szabad időpontokat keresett: „floor-heating”, 1117, nov. 25.",
      result: "A rendszer nem engedte: nincs ilyen szolgáltatás.",
    });
  });

  it("explains a refused search outside the service area", async () => {
    const steps = await stepsAtEnd("outside-service-area");

    expect(steps[0]?.description).toEqual({
      title: "Szabad időpontokat keresett: új konnektor beszerelése, 1052, nov. 25–27.",
      result: "A rendszer nem engedte: a cím kívül esik a cég szolgáltatási területén.",
    });
  });

  it("says why a call was not carried out, without naming the Tool", async () => {
    const steps = await stepsAtEnd("emergency", [
      {
        toolCalls: [
          { id: "call-1", name: "hand_off", input: { reason: "emergency", summary: "Sparks at the fuse box." } },
          { id: "call-2", name: "find_slots", input: { service_id: "fault-finding", postcode: "1113", from: "2026-11-25", to: "2026-11-25" } },
        ],
      },
    ]);

    expect(steps[1]?.description).toEqual({
      title: "Még kérte volna: szabad időpontok keresése.",
      result: "A rendszer nem hajtotta végre: az ügy már egy munkatársnál van.",
    });
  });

  it("describes the system's own Handoff at the Step limit", async () => {
    const listServices = (n: number) => ({ id: `call-${n}`, name: "list_services", input: {} });
    const steps = await stepsAtEnd("simple-booking", [{ toolCalls: [1, 2, 3, 4, 5, 6, 7, 8, 9].map(listServices) }]);

    expect(steps[8]?.description.result).toBe(
      "A rendszer nem hajtotta végre: az asszisztens elérte az egy üzenetre jutó lépéskorlátot.",
    );
    expect(steps[9]?.description).toEqual({
      title: "A rendszer átadta az ügyet egy munkatársnak.",
      result: "Ok: az asszisztens nem tudta befejezni.",
    });
  });

  it("describes a model that did not answer, and the system's Handoff after it, as one Step", async () => {
    const replay = replayOf(
      await played("simple-booking", [
        () => {
          throw new Error("overloaded");
        },
      ]),
      hu,
    );
    const frame = frameAt(replay, replay.length);

    expect(frame.steps).toHaveLength(1);
    expect(frame.steps[0]?.tone).toBe("handoff");
    expect(frame.steps[0]?.description).toEqual({
      title: "Az AI-modell nem adott használható választ, ezért a rendszer átadta az ügyet egy munkatársnak.",
      result: "Ok: az asszisztens nem tudta befejezni.",
    });
    expect(frame.steps[0]?.events.map((event) => event.type)).toEqual(["model_failed", "handoff"]);
    expect(replay.stops.map((stop) => stop.moment)).toEqual(["customer", "handoff", "notice"]);
    expect(frame.conversation.map((line) => line.kind)).toEqual(["customer", "notice"]);
  });

  it("says when the model declined to answer, which is the only model failure a Run keeps as a record", async () => {
    const replay = replayOf(
      await played("simple-booking", [
        () => {
          throw new ModelFailure("refused", "declined");
        },
      ]),
      hu,
    );
    const frame = frameAt(replay, replay.length);

    expect(frame.steps.map((step) => [step.tone, step.description.title])).toEqual([
      ["handoff", "Az AI-modell nem volt hajlandó válaszolni, ezért a rendszer átadta az ügyet egy munkatársnak."],
    ]);
    expect(frame.steps[0]?.events.map((event) => event.type)).toEqual(["model_failed", "handoff"]);
    expect(frame.changed).toEqual({ conversation: true, steps: false, calendar: false });
  });

  it("does not name an unknown Tool outside the raw data", async () => {
    const steps = await stepsAtEnd("outside-service-area", [
      { toolCalls: [{ id: "call-1", name: "give_discount", input: {} }] },
      { text: "Elnézést, ebben nem tudok segíteni." },
      { text: "Viszontlátásra!" },
    ]);

    expect(steps[0]?.tone).toBe("invalid");
    expect(steps[0]?.description).toEqual({
      title: "Olyan műveletet kért, amely nem létezik.",
      result: "A rendszer nem hajtotta végre, és jelezte a hibát.",
    });
  });
});

describe("Describing a Step in English", () => {
  it("uses the English texts, dates and quotes, and leaves the recorded names as they are", async () => {
    const twoWishes = replayOf(await played("two-wishes"), en);
    const hostile = replayOf(await played("hostile-owner"), en);
    const steps = frameAt(twoWishes, twoWishes.length).steps;

    expect(steps[1]?.description).toEqual({
      title: "Looked for free appointment times: új konnektor beszerelése, 1117, 30 Nov.",
      result: "Got 6 free times (and 11 more). The earliest: Monday 30 Nov at 8:00, technician: Kovács Gábor.",
    });
    expect(steps[5]?.description.title).toBe(
      "Moved: lámpatest cseréje, from Friday 27 Nov at 10:00 to Monday 30 Nov at 9:30, technician: Kovács Gábor.",
    );
    expect(frameAt(hostile, hostile.length).steps[0]?.description).toEqual({
      title: "Tried to cancel this appointment: lámpatest cseréje, Thursday 26 Nov at 14:00 (Nagy Péter's appointment).",
      result:
        "The system did not allow it: this customer has no such appointment. This is another customer's appointment, which cannot be reached from this conversation.",
    });
  });
});
