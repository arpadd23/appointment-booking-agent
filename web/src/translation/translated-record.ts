// A record as the English page shows it: the recorded Hungarian texts replaced by their
// translations, everything else as recorded.

import type { JsonValue, TraceEvent } from "../../../src/agent";
import type { ScenarioRecord } from "../../../src/scenarios";
import { recordedServiceName } from "../replay";
import type { Strings } from "../strings";

/** One file of web/translations/en. */
export type RecordTranslation = {
  /** The record's file name in web/records. */
  readonly record: string;
  /** The SHA-256 of that file's text with LF line ends: a changed record no longer matches. */
  readonly recordSha256: string;
  /** Each distinct message, Confirmation, system notice and Handoff summary of the record, once. */
  readonly texts: readonly { readonly hu: string; readonly en: string }[];
};

type Translate = (text: string) => string;

const isObject = (value: JsonValue): value is { readonly [key: string]: JsonValue } => typeof value === "object" && value !== null && !Array.isArray(value);

/** A hand_off call's input with its summary translated; any other input as it is. */
function inputOf(name: string, input: JsonValue, translate: Translate): JsonValue {
  if (name !== "hand_off" || !isObject(input) || typeof input["summary"] !== "string") return input;
  return { ...input, summary: translate(input["summary"]) };
}

/**
 * A Tool's output with the Services in it named by `serviceName`: `service` of an Appointment, and
 * `name` of each entry of the price list. Nothing else in an output is Hungarian text of ours.
 */
function outputOf(output: JsonValue, serviceName: Translate): JsonValue {
  if (Array.isArray(output)) return output.map((item: JsonValue) => outputOf(item, serviceName));
  if (!isObject(output)) return output;
  return Object.fromEntries(
    Object.entries(output).map(([key, value]): [string, JsonValue] => {
      if (key === "service" && typeof value === "string") return [key, serviceName(value)];
      if (key === "services" && Array.isArray(value)) {
        return [key, value.map((item: JsonValue) => (isObject(item) && typeof item["name"] === "string" ? { ...item, name: serviceName(item["name"]) } : item))];
      }
      return [key, outputOf(value, serviceName)];
    }),
  );
}

function translatedEvent(event: TraceEvent, translate: Translate, serviceName: Translate): TraceEvent {
  switch (event.type) {
    case "customer_message":
    case "agent_message":
    case "agent_text_not_sent":
    case "confirmation":
    case "system_message":
      return { ...event, text: translate(event.text) };
    case "guard_tripped":
      return { ...event, blockedText: translate(event.blockedText) };
    case "tool_call":
    case "tool_call_skipped":
      return { ...event, input: inputOf(event.name, event.input, translate) };
    case "tool_result":
      return { ...event, output: outputOf(event.output, serviceName) };
    case "handoff":
      return { ...event, handoff: { ...event.handoff, summary: translate(event.handoff.summary) } };
    case "model_failed":
    case "system_note":
      return event;
  }
}

/**
 * The record with its texts translated and its Services named as `strings` names them. A text the
 * translation does not have stays as recorded. The record given is not changed.
 */
export function translatedRecord(record: ScenarioRecord, translation: RecordTranslation, strings: Strings): ScenarioRecord {
  const english = new Map(translation.texts.map(({ hu, en }) => [hu, en]));
  const translate: Translate = (text) => english.get(text) ?? text;
  const serviceName: Translate = (name) => recordedServiceName(record.company.services, name, strings);
  return { ...record, trace: { ...record.trace, events: record.trace.events.map((event) => translatedEvent(event, translate, serviceName)) } };
}
