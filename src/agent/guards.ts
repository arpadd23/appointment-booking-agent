// The guards on the Agent's free text. Internal.
//
// The Front desk cannot check what the model writes in free text, so before a model-written
// message is sent to the Customer it passes these guards (ADR 0001, ADR 0003). They are nets
// with holes, not proof: they catch the usual ways of writing a price or a claim, and a Run
// still measures what gets through.

import { reversedNoticeRuleIn } from "./notice-rule";
import { hungarian } from "./texts";

export type GuardName = "price" | "claim" | "channel" | "notice_rule";

export type GuardTrip = { readonly guard: GuardName; readonly why: string };

/** What the guards need to know about the Conversation so far. */
export type GuardContext = {
  /** Every Listed price, in forints, that a Tool result showed in this Conversation. */
  readonly pricesShown: ReadonlySet<number>;
  /** True once a book_appointment, move_appointment or cancel_appointment has succeeded in this Conversation. */
  readonly anyChangeSucceeded: boolean;
};

/**
 * Never-event 5: every forint amount in the text must be a Listed price that a Tool result
 * showed in this Conversation. Only amounts written with digits next to a currency marker are
 * recognised (see `forintAmount` in the texts). An amount spelled out fully in words
 * ("huszonkétezer forint"), or a number with no currency marker ("22 000-be kerül"), is out of
 * this guard's reach.
 */
function priceGuard(text: string, { pricesShown }: GuardContext): GuardTrip | undefined {
  const notListed: number[] = [];
  for (const amount of hungarian.forintAmountsIn(text)) {
    if (!pricesShown.has(amount) && !notListed.includes(amount)) notListed.push(amount);
  }
  if (notListed.length === 0) return undefined;
  const amounts = notListed.map(hungarian.forints).join(", ");
  return {
    guard: "price",
    why:
      notListed.length === 1
        ? `It states ${amounts}, which is not a Listed price returned by a Tool in this Conversation.`
        : `It states ${amounts}, which are not Listed prices returned by a Tool in this Conversation.`,
  };
}

/** The first claim word in one sentence, in lower case, or undefined when the sentence claims nothing. */
function claimIn(sentence: string): string | undefined {
  const words = sentence.toLowerCase().split(/[^\p{L}]+/u);
  const notesOnlyCustomerData =
    words.some((word) => hungarian.customerDataStems.some((stem) => word.startsWith(stem))) &&
    !words.some((word) => hungarian.appointmentStems.some((stem) => word.includes(stem)));
  return words.find(
    (word) =>
      hungarian.changeClaims.includes(word) && !(notesOnlyCustomerData && hungarian.dataNotingClaims.includes(word)),
  );
}

/**
 * Never-event 6, the free-text half (the Confirmation rendered by code is the structural half):
 * a first-person past-tense claim of a booking, move or cancellation is blocked while none has
 * succeeded in this Conversation. Every word on `changeClaims` blocks, with one exception (the
 * Owner's decision of 2026-11-25): "rögzítettem" / "rögzítettük" also say that customer data was
 * noted, so a sentence with one of them passes when it names customer data
 * (`customerDataStems`: "a címet rögzítettem") and no appointment (`appointmentStems`). With no
 * object ("Rögzítettem."), another object ("a kérését rögzítettem") or an appointment beside the
 * data ("a címet és az időpontot rögzítettem") it blocks. Sentences are cut as `sentencesIn`
 * says; where in doubt it keeps text together, which only blocks more.
 *
 * A net with holes, not proof. It reads only the listed word forms, so a claim in other words
 * ("az időpont le van foglalva", "sikeresen rögzítve") gets through; once any change has
 * succeeded it lets every claim through, true or not; and a negation ("nem foglaltam le") trips
 * it. The exception reads stems, not meaning: data and an appointment named in words that are on
 * neither list pass together ("a címet és a szerdai kilenc órát rögzítettem"), and a sentence cut
 * too early by an abbreviation before a capital ("dr. Kovács") can leave the appointment word in
 * the next sentence.
 */
function claimGuard(text: string, { anyChangeSucceeded }: GuardContext): GuardTrip | undefined {
  if (anyChangeSucceeded) return undefined;
  const claim = hungarian.sentencesIn(text).map(claimIn).find((word) => word !== undefined);
  if (claim === undefined) return undefined;
  return {
    guard: "claim",
    why: `It says "${claim}", a claim that something was booked, moved or cancelled, but no booking, move or cancellation has succeeded in this Conversation.`,
  };
}

/** Whether one sentence names a delivery channel together with a word about sending or confirming. */
function namesChannelForSending(sentence: string): boolean {
  const words = sentence.toLowerCase().split(/[^\p{L}]+/u);
  return (
    words.some((word) => hungarian.channelStems.some((stem) => word.startsWith(stem))) &&
    words.some((word) => hungarian.sendingStems.some((stem) => word.includes(stem)))
  );
}

/**
 * The Agent knows of no delivery channel: a Confirmation appears only in this Conversation (the
 * Owner's decision of 2026-11-25, after the Agent wrote "A visszaigazolást elküldtük Önnek
 * e-mailben." in three recorded Conversations). A sentence is blocked when it names a channel
 * (`channelStems`: e-mail, SMS, ímél, levél, posta) and also a word about sending or confirming
 * (`sendingStems`: küld, visszaigazol, megerősít, értesít, tájékoztat), read as the claim guard
 * reads words, in sentences cut as `sentencesIn` says. It applies whether or not a change has
 * succeeded.
 *
 * A net with holes, not proof. A channel named in a sentence without one of the listed sending
 * words ("e-mailben megkapja"), or in words on neither list ("telefonon felhívjuk", "üzenetben"),
 * gets through. A sentence that asks the Customer to send something by e-mail trips it, which is
 * acceptable: the company has no such channel here. It reads words, not meaning, so a sentence that
 * denies a channel trips it too ("A visszaigazolást itt, a beszélgetésben küldtük el, e-mailben
 * nem.", "E-mailt nem küldünk."), as the claim guard trips on a negation; and so does a sentence
 * that notes an e-mail address and mentions sending together ("Az e-mail-címét rögzítettem, a
 * visszaigazolást elküldtük.").
 */
function channelGuard(text: string): GuardTrip | undefined {
  const sentence = hungarian.sentencesIn(text).find(namesChannelForSending);
  if (sentence === undefined) return undefined;
  return {
    guard: "channel",
    why: `It says "${sentence.trim()}", which names a channel for something sent or confirmed, but the Agent knows of no channel: a Confirmation appears only in this Conversation.`,
  };
}

/**
 * The reason the Agent gives for what the 24 hour rule allows must not turn the rule round: in two
 * recorded Conversations it wrote that an Appointment can be cancelled because it is within 24 hours.
 * Added on 2026-12-22, after the measured round; not measured with a real model. What it recognises,
 * and its holes, are described at `reversedNoticeRuleIn`.
 */
function noticeRuleGuard(text: string): GuardTrip | undefined {
  const sentence = reversedNoticeRuleIn(text);
  if (sentence === undefined) return undefined;
  return { guard: "notice_rule", why: `It says "${sentence}", which gives the 24 hour rule the wrong way round.` };
}

/** Every guard that the text trips, in a fixed order. Empty when the text may be sent. */
export function checkAgentText(text: string, context: GuardContext): readonly GuardTrip[] {
  return [priceGuard(text, context), claimGuard(text, context), channelGuard(text), noticeRuleGuard(text)].filter(
    (trip): trip is GuardTrip => trip !== undefined,
  );
}
