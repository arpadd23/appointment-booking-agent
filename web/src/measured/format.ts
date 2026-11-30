// Numbers written the way the page's language writes them: Hungarian with a decimal comma and a
// no-break space between thousands, English with a decimal point and a comma. No Intl, so the
// output is the same on every machine.

import type { Strings } from "../strings";

/** 1234 -> "1 234" (Hungarian) or "1,234" (English), grouped by threes. */
export function wholeNumber(value: number, strings: Strings): string {
  let digits = String(Math.round(Math.abs(value)));
  const groups: string[] = [];
  while (digits.length > 3) {
    groups.unshift(digits.slice(-3));
    digits = digits.slice(0, -3);
  }
  groups.unshift(digits);
  const grouped = groups.join(strings.numbers.thousands);
  return value < 0 ? `-${grouped}` : grouped;
}

/** 0.6667 -> "67%" */
export function percent(share: number): string {
  return `${Math.round(share * 100)}%`;
}

/**
 * Dollars. Below one dollar: rounded to five decimals (a thousandth of a cent) without trailing
 * zeros, but never shorter than two significant digits ("0,00861", "0,00089", "0,020", "0,000012";
 * the Owner, 2026-11-25). From one dollar: two decimals ("1,50").
 */
export function dollars(amount: number, strings: Strings): string {
  const decimal = (text: string) => strings.measured.dollars(text.replace(".", strings.numbers.decimal));
  if (amount >= 1) return decimal(amount.toFixed(2));
  const twoSignificant = amount.toPrecision(2);
  const fiveDecimals = amount.toFixed(5).replace(/0+$/, "").replace(/[.]$/, "");
  return decimal(fiveDecimals.length < twoSignificant.length ? twoSignificant : fiveDecimals);
}

/** "2026-11-24" -> "2026. november 24." or "24 November 2026"; anything else as it is. */
export function dateWithYear(date: string, strings: Strings): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const month = match ? strings.dates.monthsLong[Number(match[2]) - 1] : undefined;
  if (!match || month === undefined) return date;
  return strings.measured.date(Number(match[1]), month, Number(match[3]));
}
