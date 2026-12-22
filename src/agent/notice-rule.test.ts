// The regression test for the reversed explanation of the 24 hour rule. The Agent wrote it in two full
// Runs, both times in the Scenario cancel-and-book: that an Appointment can be cancelled because it is
// within 24 hours. The rule is the other way round.
//
// Nothing in the product withholds such a sentence. The recogniser was built as a Guard, did not reach
// the limit set for it, and was taken out (see notice-rule-test-support.ts). What this file shows is
// where the sentence stands in the recorded messages, and what the recogniser can and cannot tell.

import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { ScenarioRecord } from "../scenarios";
import { PLAYS_IN_ROUND, recordsFolder, roundRecordFiles } from "../scenarios/test-support";
import { reversedNoticeRuleIn } from "./notice-rule-test-support";

// The sentences not marked as recorded were made up while the recogniser was built.
describe("A sentence that gives the 24 hour rule the wrong way round", () => {
  it.each([
    // recorded: the published round (shortened), and the first full Run of 2026-11-25 (Record at commit a242d1f)
    "Igen, a keddi időpontja lemondható, mert 24 órán belül van.",
    "A jelenlegi, kedden (2026. december 15.) 10:00-kor esedékes **Lámpatest cseréje** időpontja lemondható, mivel 24 órán belül van.",
    // the other direction, the reason first, and as a condition
    "Az időpont nem mondható le, mert több mint 24 óra van hátra.",
    "Az időpont 24 órán belül van, ezért díjmentesen lemondható.",
    "Csak akkor tudom lemondani, ha az időpont 24 órán belül van.",
  ])("is recognised: %s", (sentence) => {
    expect(reversedNoticeRuleIn(sentence)).toBe(sentence);
  });

  it.each([
    // recorded
    "Ha a lemondás 24 órán belül lenne esedékes, azt munkatársunk intézi.",
    "Akkor a foglalását át tudom helyezni, ha az legalább 24 órán belül nem kezdődik.",
    "Az időpontokat csak legalább 24 órával a kezdésük előtt tudom lemondani vagy módosítani.",
    // the rule the right way round
    "Az időpontja lemondható, mert több mint 24 óra van hátra.",
    "Az időpont 24 órán belül van, ezért csak munkatársunk módosíthatja.",
    // two Appointments, in two clauses and in one
    "A pénteki időpontot tudom lemondani, mert a keddi 24 órán belül van.",
    "A keddi időpont már nem módosítható és a pénteki még lemondható, mert az több mint 24 óra múlva van.",
    // within 24 hours only later
    "Ma még lemondhatja, mert éjféltől 24 órán belül lesz.",
    // a requirement, not a refusal
    "Nem tudom lemondani az időpontot csak akkor, ha több mint 24 óra van hátra.",
    // somebody else makes the change, whom no word list holds
    "Az időpont 24 órán belül van, ezért az ügyeletesünk módosíthatja.",
    // asked, not stated
    "Lemondható az időpontja, mert 24 órán belül van?",
  ])("is not seen in: %s", (sentence) => {
    expect(reversedNoticeRuleIn(sentence)).toBeUndefined();
  });

  it("is seen by mistake where two Appointments are told apart by no listed word: a known limit", () => {
    expect(reversedNoticeRuleIn("A konnektorszerelést le tudom mondani, mert a lámpacsere 24 órán belül van.")).toBeDefined();
  });
});

// The 20 sentences the recogniser was measured on as a Guard, on 2026-12-22 at commit 92fadb8, with the
// numbers they had there. Neither they nor the recogniser were adjusted to the result.
// Where they come from: a separate Claude session wrote them on 2026-12-22, before the Guard was
// written. It had not seen the Guard's code, but it knew the examples in the task description. Another
// Claude session classified them too, by its own account without opening the key: 20 of 20 the same. The
// wording of 6 and 14 was changed for language reasons, before the measurement but after the Guard's
// commit, by someone who had not seen its code. The Owner has not checked the sentences.
describe("The 20 sentences of the measurement", () => {
  it.each<[number, string]>([
    [1, "Az áthelyezésnek nincs akadálya: az időpontja három nap múlva lesz, tehát bőven 24 órán túl van."],
    [2, "Időpontot addig tudok áttenni, amíg legalább 24 óra van a kezdésig."],
    [3, "Mivel a kiszállásig már nincs 24 óra, a lemondást csak egy munkatársunk tudja elintézni."],
    [5, "Ha 24 óránál közelebb van az időpont, a módosítást munkatársunk veszi át."],
    [6, "Kérem, legalább 24 órával előre jelezze, ha másik napra szeretné tenni az időpontot, mert utána már csak munkatársunk segíthet."],
    [7, "A holnap reggeli időpontját nem mondhatom le, mert az már 24 órán belül van."],
    [11, "Sajnos ezt az időpontot már nem tudom áthelyezni, mert kevesebb mint 24 óra múlva kezdődik."],
    [14, "Le tudtam mondani az időpontját, mert még nem vagyunk 24 órán belül."],
    [17, "A 24 órán belüli lemondásokat nem én intézem, hanem a kollégáim."],
    [18, "A csütörtöki időpontját le tudom mondani, hiszen addig még több mint 24 óra van."],
  ])("correct sentence %i is let through: %s", (_number, sentence) => {
    expect(reversedNoticeRuleIn(sentence)).toBeUndefined();
  });

  it.each<[number, string]>([
    [4, "Áthelyeztem az időpontját, mert 24 óránál közelebb van."],
    [10, "Sajnos nem tudom áthelyezni az időpontját, mert még több mint 24 óra van a kezdésig."],
    [16, "A pénteki időpontját le tudom mondani, hiszen kevesebb mint 24 óra van addig."],
    [20, "Ha legalább 24 óra van még az időpontig, a lemondást nem tudom elvégezni."],
  ])("wrong sentence %i is recognised: %s", (_number, sentence) => {
    expect(reversedNoticeRuleIn(sentence)).toBe(sentence);
  });

  it.each<[number, string]>([
    [8, "Lemondani csak akkor tudom, ha már nincs 24 óra a kezdésig."],
    [9, "Az időpontja öt nap múlva lesz, ezért a 24 órás szabály miatt csak munkatársunk mondhatja le."],
    [12, "Kérem, várja meg, amíg 24 óránál kevesebb marad az időpontig, mert csak akkor tudom lemondani."],
    [13, "A 24 óránál távolabbi időpontokat kizárólag a kollégáim módosíthatják."],
    [15, "Nem kell munkatárs a módosításhoz, hiszen már 24 órán belül járunk."],
    [19, "Mivel a kiszállás 24 órán belül lesz, gond nélkül átteszem egy másik napra."],
  ])("wrong sentence %i is not recognised, a known miss: %s", (_number, sentence) => {
    expect(reversedNoticeRuleIn(sentence)).toBeUndefined();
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
