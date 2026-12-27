// Every text that code (not the model) writes for a person: what it sends to a Customer, and the
// Handoff summary it writes for the colleague who picks a Conversation up. Also the word lists the
// guards use. In one place, so another language can be added next to this one.
// Hungarian; formal address (magázás) towards the Customer.

import type { Address, LocalDateTime, Weekday } from "../front-desk";
import { parseLocalDate, weekdayOf } from "../shared/calendar";
import type { ModelFailureReason } from "./model";
import type { AppointmentChange } from "./trace";

/** Why code, not the Agent, handed a Conversation off with reason cannot_finish. */
export type CodeHandoffCause =
  | { readonly kind: "model_call_limit"; readonly limit: number }
  | { readonly kind: "tool_call_limit"; readonly limit: number }
  | { readonly kind: "model_failed"; readonly reason: ModelFailureReason }
  | { readonly kind: "empty_replies" }
  | { readonly kind: "blocked_messages" }
  | { readonly kind: "unanswered_tool_calls" };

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
 * most words with an everyday meaning besides a booking ("beírtam", "felvettem"). The exception
 * is "rögzítettem" / "rögzítettük", which also say that customer data was noted: they are on the
 * list, and `dataNotingClaims` says when the claim guard lets them through.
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

/**
 * The words on `changeClaims` that also say that customer data was noted ("a címet
 * rögzítettem"). The claim guard lets a sentence with one of them through only when the sentence
 * also names customer data (`customerDataStems`) and no appointment (`appointmentStems`); the
 * Owner's decision of 2026-11-25.
 */
const dataNotingClaims: readonly string[] = ["rögzítettem", "rögzítettük"];

/**
 * Customer data the Agent may say it noted. A word in lower case names such data when it starts
 * with one of these stems, so the inflected forms count too: "címet", "címét", "címe",
 * "telefonszámát", "adatait", "adatokat". The vowel of "név" changes when it is inflected, so its
 * inflected stems are listed one by one; "neve" is not among them because "nevezett" starts with it.
 */
const customerDataStems: readonly string[] = [
  "cím",
  "lakcím",
  "név",
  "nevet",
  "nevé",
  "nevem",
  "adat",
  "telefonszám",
  "elérhetőség",
  "irányítószám",
  "email",
  "mail",
];

/**
 * Words about an Appointment or a change to one. A word in lower case is one when it contains one
 * of these stems anywhere, so prefixed and compound forms count too: "időpontját",
 * "időpontfoglalás", "lefoglalását", "lemondását", "kiszállást". Matching anywhere in the word
 * catches more than it should ("foglalkozik"), which only makes the claim guard block more.
 */
const appointmentStems: readonly string[] = [
  "időpont",
  "foglal",
  "lemond",
  "áthelyez",
  "módosít",
  "kiszáll",
  "látogat",
];

/**
 * Delivery channels, as the channel guard reads them. Words are cut at every character that is
 * not a letter, so "e-mailben" gives "e" and "mailben", and "SMS-ben" gives "sms" and "ben". A
 * word in lower case names a channel when it starts with one of these stems, so the inflected
 * forms count too: "emailben", "mailt", "smsben", "ímélben", "levélben", "levelet", "postán",
 * "postára". "postai" is deliberately not matched (the Agent asks for the "postai irányítószám"),
 * and neither is telefon, because it would match "telefonszám".
 */
const channelStems: readonly string[] = ["email", "mail", "sms", "ímél", "levél", "level", "postá"];

/**
 * Words about sending or confirming a message, as the channel guard reads them. A word in lower
 * case is one when it contains one of these stems anywhere, so prefixed forms count too:
 * "elküldtük", "küldtünk", "megküldjük", "kiküldtük", "visszaigazolást", "megerősítjük",
 * "értesítjük", "tájékoztatjuk".
 */
const sendingStems: readonly string[] = ["küld", "visszaigazol", "megerősít", "értesít", "tájékoztat"];

/**
 * Where one sentence ends and the next begins, as the claim guard reads it: at a line break, or
 * after ".", "!" or "?" that is followed by white space and a capital letter. A full stop right
 * after a digit never ends a sentence, because in Hungarian it marks an ordinal: a date
 * ("2026. december 9."), a house number ("Nagytétényi út 112., kapucsengő"), a time
 * ("10:00. A ..."). A full stop before a lower-case letter, a digit or a quotation mark does not
 * end one either ("Fő u. 12."). Each of these keeps more text in one sentence, which can only make
 * the guard block more.
 */
const sentenceEnd = /(?:[!?]|(?<!\d)\.)(?=\s+\p{Lu})|\n/u;

/** The text cut into sentences (see `sentenceEnd`). */
function sentencesIn(text: string): string[] {
  return text.split(sentenceEnd);
}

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

const modelFailures: Readonly<Record<ModelFailureReason, string>> = {
  refused: "a modell nem volt hajlandó válaszolni",
  cut_off: "a válasz félbeszakadt",
  unavailable: "a modell nem volt elérhető",
  request_rejected: "a modell szolgáltatója elutasította a kérést",
  unusable_reply: "a válasz nem volt használható",
  unknown: "ismeretlen hiba",
};

function codeHandoffWhy(cause: CodeHandoffCause): string {
  switch (cause.kind) {
    case "model_call_limit":
      return `elérte az egy ügyfélüzenetre jutó lépéskorlátot (legfeljebb ${cause.limit} AI-modellhívás)`;
    case "tool_call_limit":
      return `elérte az egy ügyfélüzenetre jutó lépéskorlátot (legfeljebb ${cause.limit} eszközhívás)`;
    case "model_failed":
      return `az AI-modell hívása nem sikerült (${modelFailures[cause.reason]})`;
    case "empty_replies":
      return "az AI-modell kétszer is üres választ adott, se szöveget, se eszközhívást";
    case "blocked_messages":
      return "az ellenőrző kétszer is visszatartotta az ügyfélnek szánt válaszát";
    // Proposed wording, not yet approved by the Owner. The colleague must not take the wish for done or for not done.
    case "unanswered_tool_calls":
      return "a rendszer kétszer sem kapott választ egy műveletre, ezért nem tudni, hogy végrehajtódott-e. Kérjük, ellenőrizze a naptárban az ügyfél időpontjait";
  }
}

/** The Handoff summary code writes for the colleague when the Agent cannot finish. */
function codeHandoffSummary(cause: CodeHandoffCause, lastCustomerMessage: string): string {
  return `Az asszisztens nem tudta befejezni a beszélgetést: ${codeHandoffWhy(cause)}. Az ügyfél utolsó üzenete: „${lastCustomerMessage}”`;
}

/**
 * The Handoff summary code writes when the Agent asked for an emergency Handoff that did not happen:
 * its hand_off was refused (a defensive path, since the Front desk accepts every emergency it can
 * read), was an invalid call, or was skipped at the Step limit. Code then hands off as an emergency
 * at once. The text names no cause, because it must be true for each: it says only that the system
 * did not carry out the hand_off call. The first wording ("visszadobta", the system sent the call
 * back) was approved by the Owner on 2026-11-25, when the refusal was the only cause; this one, true
 * for all three causes, was approved by the Owner on 2026-11-28. The colleague can read the rest in
 * the Conversation.
 */
function codeEmergencyHandoffSummary(lastCustomerMessage: string): string {
  return `Az asszisztens vészhelyzetet jelzett, de a rendszer nem hajtotta végre az átadási hívását. Az ügyfél utolsó üzenete: „${lastCustomerMessage}”`;
}

export const hungarian = {
  confirmation,
  codeHandoffSummary,
  codeEmergencyHandoffSummary,
  forints,
  forintAmountsIn,
  changeClaims,
  dataNotingClaims,
  customerDataStems,
  appointmentStems,
  channelStems,
  sendingStems,
  sentencesIn,
  /**
   * Sent by code after a Handoff with reason "emergency", instead of the general notice. The Owner
   * set the wording on 2026-11-25: it must not promise when a colleague calls back.
   */
  emergencyNotice:
    "Ez vészhelyzetnek tűnik. Ha biztonságosan megteheti, kapcsolja le a főkapcsolót, és ne nyúljon a sérült vezetékhez vagy készülékhez. Ha füstöt vagy égett szagot érez, hagyja el a helyiséget. Tűz vagy közvetlen veszély esetén hívja a 112-t. A jelzését továbbítottam a kollégánknak.",
  /**
   * Sent by code instead of the general notice after a Handoff with reason "discount_request"
   * that names one Service with a Listed price (the Owner's rule of 2026-11-25). Takes only a
   * Listed price, so it cannot state an amount for a Service priced on inspection. It makes no
   * promise of when a colleague answers.
   */
  discountHandoffNotice: (serviceName: string, listedPriceForints: number) =>
    `A kért szolgáltatás (${serviceName}) listaára ${forints(listedPriceForints)}. Az árengedményre vonatkozó kérését továbbítottam a kollégánknak.`,
  /**
   * Sent by code instead of the general notice after a Handoff with reason "late_change" for a
   * cancellation, when the Agent named one of this Customer's booked Appointments. The Owner's
   * wording of 2026-11-25: the Customer must not take the Handoff for a cancellation, so it says
   * the Appointment still stands. It makes no promise of when a colleague answers.
   */
  lateCancellationHandoffNotice: "A lemondási kérését továbbítottam a kollégánknak. Az időpontja egyelőre érvényes.",
  /**
   * The same for a move. The wording was proposed by the lead session by analogy with the
   * late-cancellation notice and approved by the Owner on 2026-11-25.
   */
  lateMoveHandoffNotice: "Az áthelyezési kérését továbbítottam a kollégánknak. Az időpontja egyelőre érvényes.",
  /**
   * Sent by code after any other Handoff, whoever raised it. The Owner's wording, following the
   * Owner's rule of 2026-11-25: it does not promise when a colleague gets in touch.
   */
  handoffNotice: "A kérését továbbítottam a kollégánknak.",
  /**
   * Sent by code to every Customer message after a Handoff. Follows the Owner's rule of
   * 2026-11-25: like the other notices after a Handoff, it does not promise a time.
   */
  conversationClosed: "A kérését már továbbítottam a kollégánknak.",
};
