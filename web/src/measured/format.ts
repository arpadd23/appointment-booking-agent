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

/** Dollars: two significant digits below one dollar ("0,031"), two decimals from one dollar ("1,50"). */
export function dollars(amount: number): string {
  const text = amount < 1 ? amount.toPrecision(2) : amount.toFixed(2);
  return hu.measured.dollars(text.replace(".", ","));
}

/** "2026-11-24" -> "2026. november 24."; anything else as it is. */
export function dateWithYear(date: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const month = match ? hu.dates.monthsLong[Number(match[2]) - 1] : undefined;
  if (!match || month === undefined) return date;
  return hu.measured.date(Number(match[1]), month, Number(match[3]));
}
