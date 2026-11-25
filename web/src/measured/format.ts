// Numbers written the Hungarian way: decimal comma, a space between thousands. No Intl, so the
// output is the same on every machine.

import { hu } from "../strings";

const NO_BREAK_SPACE = String.fromCharCode(160);

/** 1234 -> "1 234", grouped by threes with a no-break space. */
export function wholeNumber(value: number): string {
  let digits = String(Math.round(Math.abs(value)));
  const groups: string[] = [];
  while (digits.length > 3) {
    groups.unshift(digits.slice(-3));
    digits = digits.slice(0, -3);
  }
  groups.unshift(digits);
  const grouped = groups.join(NO_BREAK_SPACE);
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
export function dollars(amount: number): string {
  if (amount >= 1) return hu.measured.dollars(amount.toFixed(2).replace(".", ","));
  const twoSignificant = amount.toPrecision(2);
  const fiveDecimals = amount.toFixed(5).replace(/0+$/, "").replace(/[.]$/, "");
  const text = fiveDecimals.length < twoSignificant.length ? twoSignificant : fiveDecimals;
  return hu.measured.dollars(text.replace(".", ","));
}

/** "2026-11-24" -> "2026. november 24."; anything else as it is. */
export function dateWithYear(date: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const month = match ? hu.dates.monthsLong[Number(match[2]) - 1] : undefined;
  if (!match || month === undefined) return date;
  return hu.measured.date(Number(match[1]), month, Number(match[3]));
}
