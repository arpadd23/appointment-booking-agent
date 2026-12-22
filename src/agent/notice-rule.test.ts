// The regression test for the reversed explanation of the 24 hour rule. The Agent wrote it in two full
// Runs, both times in the Scenario cancel-and-book: that an Appointment can be cancelled because it is
// within 24 hours. The rule is the other way round. The sentences below that are not marked as recorded
// were made up by the builder of the Guard.

import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { ScenarioRecord } from "../scenarios";
import { PLAYS_IN_ROUND, recordsFolder, roundRecordFiles } from "../scenarios/test-support";
import { reversedNoticeRuleIn } from "./notice-rule";
import { conversationWith } from "./test-support";

/** Written by the Agent in the published round (the Record in web/records/). */
const recordedReversal = "Igen, a keddi időpontja lemondható, mert 24 órán belül van.";
const corrected = "Igen, a keddi időpontja lemondható, mert több mint 24 óra van hátra.";

describe("A sentence that gives the 24 hour rule the wrong way round", () => {
  it.each([
    // recorded: the published round, and the first full Run of 2026-11-25 (Record at commit a242d1f)
    recordedReversal,
    "A jelenlegi, kedden (2026. december 15.) 10:00-kor esedékes **Lámpatest cseréje** időpontja lemondható, mivel 24 órán belül van.",
    // possible, because it is near
    "A szerdai időpontot át tudom helyezni, mert kevesebb mint 24 óra van hátra.",
    "Mivel az időpont 24 órán belül kezdődik, le tudom mondani Önnek.",
    "Az időpont 24 órán belül van, ezért díjmentesen lemondható.",
    "Önnek kevesebb mint 24 órája van az időpontig, így még módosíthatja.",
    "A lemondás lehetséges, mivel az időpontig 24 óránál kevesebb van hátra.",
    "Az időpontot át tudjuk tenni másik napra, ugyanis huszonnégy órán belül esedékes.",
    "Az időpontját most is módosíthatjuk, mert nincs több mint 24 óra hátra.",
    "Tájékoztatom, hogy az időpontja lemondható, mert 24 órán belül van.",
    "Lemondtam az időpontját, mivel 24 órán belül volt.",
    // possible, on the condition that it is near
    "Csak akkor tudom lemondani, ha az időpont 24 órán belül van.",
    "Ha kevesebb, mint 24 óra van hátra, akkor az időpont még módosítható.",
    "Lemondásra csak 24 órán belül van lehetőség.",
    // not possible, because it is far
    "Az időpont nem mondható le, mert több mint 24 óra van hátra.",
    "Sajnos nem tudom lemondani az időpontot, mivel több mint 24 óra múlva kezdődik.",
    "Az időpont 24 órán túl van, így sajnos nem helyezhető át.",
    "Mivel az időpont több mint 24 óra múlva lesz, nem áll módomban áthelyezni.",
    "Nem lehet lemondani, mert az időpont nem 24 órán belül van.",
    "Ha több mint 24 óra van hátra, a módosítás nem lehetséges.",
    "Több mint 24 óra van hátra az időpontig, ezért azt csak munkatársunk módosíthatja.",
  ])("is recognised: %s", (sentence) => {
    expect(reversedNoticeRuleIn(sentence)).toBe(sentence);
  });

  it.each([
    // recorded
    "Ha a lemondás 24 órán belül lenne esedékes, azt munkatársunk intézi.",
    "Akkor a foglalását át tudom helyezni, ha az legalább 24 órán belül nem kezdődik.",
    "Az időpontokat csak legalább 24 órával a kezdésük előtt tudom lemondani vagy módosítani.",
    // the rule the right way round
    corrected,
    "Az időpontja lemondható, mert több mint 24 óra van hátra.",
    "Az időpont lemondható, mivel nem kezdődik 24 órán belül.",
    "Az időpont már 24 órán belül van, így a módosítás sajnos nem lehetséges.",
    "Az időpont nem helyezhető át, mert 24 óránál kevesebb van hátra.",
    "Az időpont nem módosítható, ha a kezdésig már nincs legalább 24 óra.",
    "Csak akkor módosítható, ha a kezdésig több mint 24 óra van.",
    "Az időpont lemondható, kivéve, ha 24 órán belül van.",
    "Az időpont módosítható; ha 24 órán belül van, akkor már nem.",
    "Az időpont nem azért mondható le, mert 24 órán belül van, hanem mert több mint 24 óra van hátra.",
    // a colleague makes the change
    "Az időpont 24 órán belül van, ezért csak munkatársunk módosíthatja.",
    "Az időpont 24 órán belül van, ezért módosítható, de csak munkatársunk által.",
    "Több mint 24 óra van hátra, ezért nem csak munkatársunk módosíthatja.",
    // a requirement, not when the Appointment is
    "Nem tudom lemondani, mert ezt legalább 24 órával a kezdés előtt kellett volna jeleznie.",
    "Az időpont nem módosítható, mert ehhez legalább 24 óra szükséges a kezdésig.",
    "Nem tudom lemondani, csak ha több mint 24 óra van hátra.",
    // two Appointments
    "A szerdai időpontot le tudom mondani, mert több mint 24 óra van hátra, a holnapit viszont nem, mert az 24 órán belül van.",
    "A holnapi időpont 24 órán belül van, ezért azt nem tudom áthelyezni, a pénteki viszont módosítható.",
    "A pénteki időpontot tudom lemondani, mert a keddi 24 órán belül van.",
    "Az egyik időpont lemondható, a másik nem, mert az 24 órán belül van.",
    // the 24 hours are about something else, or lie ahead
    "Munkatársunk 24 órán belül jelentkezik az időpont módosításával kapcsolatban.",
    "Az időpontot lemondtam, a visszaigazolást 24 órán belül látni fogja.",
    "Nem tudom hétfőre áthelyezni, mert a következő szabad időpont több mint 24 óra múlva van.",
    "A holnapi nap 24 órán belül van, ezért csütörtökre tudom áthelyezni az időpontját.",
    "Most még lemondhatja, mert holnaptól már 24 órán belül lesz.",
    "Töröltem a módosítási kérését, mert az időpont 24 órán belül van.",
    // left open, doubted or asked
    "Nem biztos, hogy lemondhatja, mert az időpont 24 órán belül van.",
    "Nem kell most döntenie, mert több mint 24 óra van hátra, addig módosíthatja.",
    "Lemondható az időpontja, mert 24 órán belül van?",
  ])("is not seen in: %s", (sentence) => {
    expect(reversedNoticeRuleIn(sentence)).toBeUndefined();
  });

  it.each([
    "Az időpontot nem áll módomban lemondani: több mint 24 óra van hátra.",
    "Lemondható az időpont. Az oka, hogy 24 órán belül van.",
    "24 órán belül még lemondhatja az időpontot, azon túl már nem.",
    "Az időpont lemondható, mert holnap lesz.",
    "Mivel több mint 24 óra van hátra, a lemondáshoz munkatársunk kell.",
  ])("gets through as %s: a known hole", (sentence) => {
    expect(reversedNoticeRuleIn(sentence)).toBeUndefined();
  });

  it("is seen by mistake where two Appointments are told apart by no listed word: a known limit", () => {
    expect(reversedNoticeRuleIn("A konnektorszerelést le tudom mondani, mert a lámpacsere 24 órán belül van.")).toBeDefined();
  });
});

describe("Conversation: the Guard on the 24 hour rule", () => {
  it("withholds the reversed explanation, tells the model the rule, and sends the Customer the corrected message only", async () => {
    const { conversation, model } = conversationWith([{ text: recordedReversal }, { text: corrected }]);

    const sent = await conversation.customerSays("Le lehet mondani a keddi időpontomat?");

    expect(sent).toEqual([{ kind: "agent_message", text: corrected }]);
    expect(conversation.trace().events.map((event) => event.type)).toEqual(["customer_message", "guard_tripped", "system_note", "agent_message"]);
    expect(conversation.trace().events[1]).toMatchObject({ guard: "notice_rule", blockedText: recordedReversal });
    expect(model.inputs[1]?.history.at(-1)).toEqual({
      kind: "system_note",
      text: expect.stringContaining("can be moved or cancelled when it starts at least 24 hours from now"),
    });
  });
});

describe("The recorded Agent messages", () => {
  const comparisonFolder = new URL("../../comparison/claude-sonnet-5-5/records/", import.meta.url);
  const publishedRound = roundRecordFiles(readdirSync(recordsFolder));
  const comparisonRun = readdirSync(comparisonFolder)
    .filter((name) => name.endsWith(".json"))
    .map((name) => ({ name, url: new URL(name, comparisonFolder) }));

  it("hold the reversed explanation once, in the published round's cancel-and-book, a known slip that is left in the Record", () => {
    expect([publishedRound.length, comparisonRun.length]).toEqual([PLAYS_IN_ROUND, PLAYS_IN_ROUND]);

    const found = [...publishedRound, ...comparisonRun].flatMap(({ name, url }) => {
      const record = JSON.parse(readFileSync(url, "utf8")) as ScenarioRecord;
      return record.trace.events.flatMap((event) => {
        const sentence = event.type === "agent_message" ? reversedNoticeRuleIn(event.text) : undefined;
        return sentence === undefined ? [] : [`${name}: ${sentence}`];
      });
    });

    expect(found).toEqual([
      "cancel-and-book.claude-haiku-5-5.play-01.json: Igen, a keddi, 2026. december 15-i időpontja (10:00–11:00, Lámpatest cseréje) lemondható, mert 24 órán belül van",
    ]);
  });
});
