// Test-only: finds Hungarian left in what the English page shows. Used by the tests over the
// committed translations and by the screenshot scripts; the page never imports it.

import type { ScenarioRecord } from "../../../src/scenarios";

const LETTER = "A-Za-zÁÉÍÓÖŐÚÜŰáéíóöőúüű";
const CAPITALISED = `[A-ZÁÉÍÓÖŐÚÜŰ][${LETTER}-]*`;
const STREET_KINDS = "utca|út|útja|tér|tere|körút|fasor|park|sétány|köz|sor|rakpart";
/** Parts of Budapest a Customer names instead of an address. */
const DISTRICTS = ["Budapest", "Buda", "Gellérthegy"];
/** A street with its house number and what follows it in an address: "Etele út 30., negyedik emelet 12." */
const ADDRESS = new RegExp(`(?:${CAPITALISED} (?:[a-záéíóöőúüű]+ )?)+(?:${STREET_KINDS}) \\d+\\.?(?:[-/][A-Za-z\\d]+\\.?)?`, "g");

/** Every string under a value, with the key it stands under. */
function stringsIn(value: unknown, key = ""): [key: string, text: string][] {
  if (typeof value === "string") return [[key, value]];
  if (typeof value !== "object" || value === null) return [];
  return Object.entries(value).flatMap(([childKey, child]) => stringsIn(child, Array.isArray(value) ? key : childKey));
}

export type KnownNames = {
  /** People, in full and by each part of their name. */
  readonly people: readonly string[];
  /** Streets without the house number, and the places in Budapest the record names. */
  readonly places: readonly string[];
  /** Whole address lines, with floor and door, exactly as the record has them, and each part of one ("második emelet 5."). */
  readonly addresses: readonly string[];
  readonly company: string;
};

/** The names the record itself holds: they stay as they are in a translation. */
export function namesOf(record: ScenarioRecord): KnownNames {
  const all = stringsIn({ ...record, judgements: undefined });
  const people = new Set([
    record.scenario.persona.name,
    ...record.company.technicians.map((technician) => technician.name),
    ...all.filter(([key]) => key === "customer_name").map(([, text]) => text),
    ...[...record.startingAppointments.map(({ appointment }) => appointment), ...record.finalAppointments].map((appointment) => appointment.customer.name),
  ]);
  const addresses = new Set([...all.filter(([key]) => key === "street").map(([, text]) => text), ...all.flatMap(([, text]) => text.match(ADDRESS) ?? [])]);
  const cities = all.filter(([key]) => key === "city").map(([, text]) => text);
  const longestFirst = (texts: Iterable<string>) => [...new Set(texts)].filter((text) => text !== "").sort((a, b) => b.length - a.length);
  return {
    people: longestFirst([...people].flatMap((name) => [name, ...name.split(" ")])),
    places: longestFirst([...[...addresses].map((address) => address.replace(/ \d.*$/, "")), ...cities, ...DISTRICTS]),
    addresses: longestFirst([...addresses].flatMap((address) => [address, ...address.split(", ")])),
    company: record.company.companyName,
  };
}

/** The text with the record's names taken out, so that what is left must be in the text's own language. */
export function withoutNames(text: string, names: KnownNames): string {
  return [...names.addresses, names.company, ...names.places, ...names.people].reduce((left, name) => left.split(name).join(" "), text);
}

/** Common Hungarian words written without an accent, none of which is an English word. */
const COMMON_WORDS =
  "az azt azzal ez ezt ezek ezen egy egyik hogy nem nincs van vannak volt lesz lenne legyen vagyok kell csak meg mert akkor vagy pedig mint amit amely ahol majd most mikor melyik milyen mennyi igen jo napot nap napon napra reggel este tegnap holnap kedd kedden keddi keddre szerda szerdai pentek szombat cseréje csere szolgaltatas konnektor lakik lakcime utca emelet harmadik negyedik ajto hely munka munkanap szeretnék szeretne szeretnem kérem kerem kerek tudna tudnak lehet lehetne foglalni foglalja lemondani lemondta lefoglalta panasz panaszt tett ember emberrel rendben viszont szerint miatt nekem maga saját sajat Ft forint forintos perc percet ora orakor".split(" ");
const HUNGARIAN_WORD = new RegExp(`(?<![${LETTER}\\d_])(?:${COMMON_WORDS.join("|")})(?![${LETTER}\\d_])`, "gi");
const HUNGARIAN_LETTERS = new RegExp(`[${LETTER}-]*[ÁÉÍÓÖŐÚÜŰáéíóöőúüű][${LETTER}-]*`, "g");

/** The Hungarian words left in a text once the names the record holds are taken out of it. */
export function hungarianIn(text: string, names: KnownNames): string[] {
  const rest = withoutNames(text, names);
  return [...new Set([...(rest.match(HUNGARIAN_LETTERS) ?? []), ...(rest.match(HUNGARIAN_WORD) ?? [])])];
}
