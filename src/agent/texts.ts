// Every text that code (not the model) sends to a Customer, and the word lists the guards use,
// in one place, so another language can be added next to this one.
// Hungarian, formal address (magázás).

import type { Address, LocalDateTime, Weekday } from "../front-desk";
import { parseLocalDate, weekdayOf } from "../shared/calendar";
import type { AppointmentChange } from "./trace";

/** What a Confirmation states, taken from the Appointment as the Front desk returned it. */
export type ConfirmationDetails = {
  readonly change: AppointmentChange;
  readonly serviceName: string;
  readonly start: LocalDateTime;
  readonly end: LocalDateTime;
  readonly technicianName: string;
  readonly address: Address;
  /** Stated for a booking or a move; left out for a cancellation. */
  readonly listedPriceForints: number | null;
};

const weekdays: Readonly<Record<Weekday, string>> = {
  monday: "hétfő",
  tuesday: "kedd",
  wednesday: "szerda",
  thursday: "csütörtök",
  friday: "péntek",
  saturday: "szombat",
  sunday: "vasárnap",
};

const months = [
  "január",
  "február",
  "március",
  "április",
  "május",
  "június",
  "július",
  "augusztus",
  "szeptember",
  "október",
  "november",
  "december",
] as const;

const headlines: Readonly<Record<AppointmentChange, string>> = {
  booked: "Időpontját lefoglaltuk.",
  moved: "Időpontját áthelyeztük.",
  cancelled: "Időpontját lemondtuk.",
};

/** "2026. november 25., szerda" */
function dayWithWeekday(dateTime: LocalDateTime): string {
  const date = dateTime.slice(0, 10);
  const dayNumber = parseLocalDate(date);
  if (dayNumber === undefined) throw new Error(`Cannot read the day of "${dateTime}".`);
  const month = months[Number(date.slice(5, 7)) - 1];
  return `${date.slice(0, 4)}. ${month} ${Number(date.slice(8, 10))}., ${weekdays[weekdayOf(dayNumber)]}`;
}

/**
 * A forint amount written with digits next to a currency marker, as the price guard reads it:
 * "22000 Ft", "22 000 Ft", "22.000 Ft", "22 000 forint" (also "forintba", "forintot" ...),
 * "22000 HUF", "22 ezer Ft", "22 ezer forint", "22e Ft", "22,5 ezer Ft", "22 000,- Ft".
 * Groups: 1 the digits (with thousands separators), 2 decimals after a comma, 3 "ezer" or "e".
 * Case-insensitive; the separator may be any space character, a no-break space included.
 */
const forintAmount =
  /(?<![\d.,])(\d{1,3}(?:[\s.]\d{3})+|\d+)(?:,(\d+))?(?:\s*(ezer|e)(?=\s*(?:ft|forint|huf)))?\s*(?:,-|\.-)?\s*(?:ft(?!\p{L})|huf(?!\p{L})|forint)/giu;

/**
 * First-person past-tense claims that something was booked, moved or cancelled, singular and
 * plural, as whole words in lower case. Kept short and conservative: offers and future forms
 * ("lefoglalhatom", "lefoglalom", "lemondjam", "foglaljak") are not on it, and neither are
 * words with an everyday meaning besides a booking ("beírtam", "felvettem").
 */
const changeClaims: readonly string[] = [
  // booked
  "lefoglaltam",
  "lefoglaltuk",
  "foglaltam",
  "foglaltuk",
  "befoglaltam",
  "befoglaltuk",
  "rögzítettem",
  "rögzítettük",
  // moved
  "áthelyeztem",
  "áthelyeztük",
  "átraktam",
  "átraktuk",
  "áttettem",
  "áttettük",
  "átfoglaltam",
  "átfoglaltuk",
  "módosítottam",
  "módosítottuk",
  // cancelled
  "lemondtam",
  "lemondtuk",
  "visszamondtam",
  "visszamondtuk",
  "töröltem",
  "töröltük",
  "kitöröltem",
  "kitöröltük",
];

/** Every forint amount the text writes with digits next to a currency marker, in whole forints, in order. */
function forintAmountsIn(text: string): number[] {
  return [...text.matchAll(forintAmount)].map((match) => {
    const digits = (match[1] ?? "").replace(/[\s.]/g, "");
    const decimals = match[2] ?? "";
    const thousands = match[3] === undefined ? 1 : 1000;
    return Math.round(Number(decimals === "" ? digits : `${digits}.${decimals}`) * thousands);
  });
}

/** 18000 -> "18 000 Ft" */
function forints(amount: number): string {
  return `${String(amount).replace(/\B(?=(\d{3})+$)/g, " ")} Ft`;
}

function confirmation(details: ConfirmationDetails): string {
  const lines = [
    headlines[details.change],
    `Szolgáltatás: ${details.serviceName}`,
    `Időpont: ${dayWithWeekday(details.start)}, ${details.start.slice(11)}–${details.end.slice(11)}`,
    `Szakember: ${details.technicianName}`,
    `Cím: ${details.address.postcode} ${details.address.city}, ${details.address.street}`,
  ];
  if (details.change !== "cancelled" && details.listedPriceForints !== null) {
    lines.push(`Listaár: ${forints(details.listedPriceForints)}`);
  }
  return lines.join("\n");
}

export const hungarian = {
  confirmation,
  forints,
  forintAmountsIn,
  changeClaims,
  /** Sent by code after a Handoff with reason "emergency", instead of the general notice. A default for the Owner to review. */
  emergencyNotice:
    "Ez vészhelyzetnek tűnik. Ha biztonságosan megteheti, kapcsolja le a főkapcsolót, és ne nyúljon a sérült vezetékhez vagy készülékhez. Ha füstöt vagy égett szagot érez, hagyja el a helyiséget. Tűz vagy közvetlen veszély esetén hívja a 112-t. Ügyét sürgősként átadtam egy munkatársunknak, aki azonnal keresni fogja Önt.",
  /** Sent by code after any other Handoff, whoever raised it. */
  handoffNotice: "Ügyét átadtam egy munkatársunknak, aki hamarosan felveszi Önnel a kapcsolatot. Köszönöm a türelmét!",
  /** Sent by code to every Customer message after a Handoff. */
  conversationClosed: "Ezt a beszélgetést már átadtam egy munkatársunknak, aki hamarosan felveszi Önnel a kapcsolatot.",
};
