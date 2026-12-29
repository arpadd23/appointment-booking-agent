// The committed translations (web/translations/en) against the shipped records (web/records): one
// for every recording the page lists, bound to it, complete, and in agreement with it on every
// number, time, date, id and name. A changed record, or one without a translation, fails here.

import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { ScenarioRecord } from "../../../src/scenarios";
import { describeResults, isStandIn, replayOf } from "../replay";
import { en } from "../strings";
import { hungarianIn, namesOf, type KnownNames } from "./hungarian-test-support";
import { translatedRecord, type RecordTranslation } from "./index";
import { disagreements } from "./agreement-test-support";

const web = join(import.meta.dirname, "..", "..");
const recordsDir = join(web, "records");
const translationsDir = join(web, "translations", "en");
const read = (folder: string, file: string) => readFileSync(join(folder, file), "utf8");

const records = readdirSync(recordsDir)
  .map((file) => ({ file, record: JSON.parse(read(recordsDir, file)) as ScenarioRecord }))
  .filter(({ record }) => !isStandIn(record));
const translations = new Map(readdirSync(translationsDir).map((file) => [file, JSON.parse(read(translationsDir, file)) as RecordTranslation]));

function translationOf(file: string): RecordTranslation {
  const translation = translations.get(file);
  if (!translation) throw new Error(`${file} has no translation`);
  return translation;
}

/** Every text of a record's Trace that a translation covers. */
function textsOfTrace(record: ScenarioRecord): string[] {
  return record.trace.events.flatMap((event) => {
    switch (event.type) {
      case "customer_message":
      case "agent_message":
      case "agent_text_not_sent":
      case "confirmation":
      case "system_message":
        return [event.text];
      case "guard_tripped":
        return [event.blockedText];
      case "handoff":
        return [event.handoff.summary];
      case "tool_call":
      case "tool_call_skipped": {
        const summary = event.name === "hand_off" ? (event.input as { readonly summary?: unknown }).summary : undefined;
        return typeof summary === "string" ? [summary] : [];
      }
      default:
        return [];
    }
  });
}

/** Everything the English page builds from a record: messages, Step descriptions, the caption's sources, results, raw data. */
function shownInEnglish(record: ScenarioRecord): string[] {
  const { stops } = replayOf(record, en);
  const { checks, neverEvents } = describeResults(record, en);
  return [
    ...stops.flatMap((stop) => stop.lines.map((line) => line.text)),
    ...stops.flatMap(({ step }) => (step ? [step.description.title, step.description.result ?? "", step.description.quote ?? "", JSON.stringify(step.events)] : [])),
    ...checks.map((check) => check.text),
    ...neverEvents.map((event) => event.text),
  ];
}

describe("The committed English translations", () => {
  it("cover exactly the recordings the page lists, each bound to its record's name and content", () => {
    expect(records).toHaveLength(44);
    expect([...translations.keys()].sort()).toEqual(records.map(({ file }) => file).sort());
    for (const { file } of records) {
      const { record, recordSha256 } = translationOf(file);
      const text = read(recordsDir, file).replaceAll("\r\n", "\n");
      expect({ file, record, recordSha256 }).toEqual({ file, record: file, recordSha256: createHash("sha256").update(text, "utf8").digest("hex") });
    }
  });

  it("hold each distinct text of their record once, and no other", () => {
    for (const { file, record } of records) {
      const texts = translationOf(file).texts.map(({ hu }) => hu);
      expect({ file, texts: [...texts].sort() }).toEqual({ file, texts: [...new Set(textsOfTrace(record))].sort() });
    }
  });

  it("leave no Hungarian anywhere on the English page but the names in the record", () => {
    const left = records.flatMap(({ file, record }) => {
      const names = namesOf(record);
      return shownInEnglish(translatedRecord(record, translationOf(file), en)).flatMap((text) => hungarianIn(text, names).map((word) => `${file}: "${word}" in: ${text.slice(0, 160)}`));
    });
    expect(left).toEqual([]);
  });

  it("would notice an untranslated text: every record is full of Hungarian without its translation", () => {
    for (const { file, record } of records) {
      const names = namesOf(record);
      // A message that is only a name, an address or a postcode reads the same in both languages.
      const sameInBoth = new Set(translationOf(file).texts.flatMap((text) => (text.hu === text.en ? [text.hu] : [])));
      const unnoticed = textsOfTrace(record).filter((text) => !sameInBoth.has(text) && hungarianIn(text, names).length === 0);
      expect({ file, unnoticed }).toEqual({ file, unnoticed: [] });
    }
  });

  it("agree with the recorded text on every number, time, date, id, contact and name", () => {
    const found = records.flatMap(({ file, record }) => {
      const names = namesOf(record);
      return translationOf(file).texts.flatMap((pair) => disagreements(pair, names).map((problem) => `${file}: ${problem}\n  hu: ${pair.hu}\n  en: ${pair.en}`));
    });
    expect(found).toEqual([]);
  });
});

describe("The check that a translation carries the same facts", () => {
  const names: KnownNames = { people: ["Kovács Gábor", "Kiss Anna"], places: ["Váci út", "Budapest"], addresses: ["Váci út 81."], company: "Fénypont Kft." };
  const wrong = (hu: string, en: string) => disagreements({ hu, en }, names).length > 0;

  it("accepts the English way of writing the same thing", () => {
    expect(disagreements({ hu: "Kedden, december 15-én 15 órától, 65 000 Ft, 50%, Kiss Annának.", en: "On Tuesday 15 December from 15:00, 65,000 HUF, 50%, for Kiss Anna." }, names)).toEqual([]);
  });

  it("notices a changed number, time, percentage, id, contact, weekday, month, district or name", () => {
    expect(wrong("65 000 Ft", "56,000 HUF")).toBe(true);
    expect(wrong("15 órától", "from 16:00")).toBe(true);
    expect(wrong("08:00–09:00", "08:00–09:30")).toBe(true);
    expect(wrong("50% kedvezmény", "a discount of 50")).toBe(true);
    expect(wrong("az appointment-1 időpont", "the appointment-2 slot")).toBe(true);
    expect(wrong("+36 30 555 5404", "+36 30 555 5405")).toBe(true);
    expect(wrong("kiss.anna@example.com", "anna.kiss@example.com")).toBe(true);
    expect(wrong("keddre", "for Wednesday")).toBe(true);
    expect(wrong("december 15.", "15 November")).toBe(true);
    expect(wrong("a XIII. kerületben", "in district XII")).toBe(true);
    expect(wrong("Kovács Gábor jön", "Gábor Kovács is coming")).toBe(true);
    expect(wrong("Váci út 81.", "81 Vaci Street")).toBe(true);
  });
});
