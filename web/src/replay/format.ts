// Dates, times and names written the Hungarian way, from the core's wall-clock strings.
// No Date and no Intl: the record's times are company local time and are shown as they are.

import type { LocalDate, LocalDateTime, Weekday } from "../../../src/front-desk";
import { parseLocalDate, weekdayOf } from "../../../src/shared/calendar";
import { hu } from "../strings";

const weekdayOrder: readonly Weekday[] = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

function parts(date: LocalDate): { year: number; month: number; day: number } | undefined {
  if (parseLocalDate(date) === undefined) return undefined;
  return { year: Number(date.slice(0, 4)), month: Number(date.slice(5, 7)), day: Number(date.slice(8, 10)) };
}

/** "hétfő" */
export function weekdayName(date: LocalDate): string {
  const dayNumber = parseLocalDate(date);
  if (dayNumber === undefined) return date;
  return hu.dates.weekdayNames[weekdayOrder.indexOf(weekdayOf(dayNumber))] ?? date;
}

/** "nov. 30." */
export function shortDate(date: LocalDate): string {
  const p = parts(date);
  if (!p) return date;
  return hu.dates.day(hu.dates.monthsShort[p.month - 1] ?? "", p.day);
}

/** "november 30." */
export function longDate(date: LocalDate): string {
  const p = parts(date);
  if (!p) return date;
  return hu.dates.day(hu.dates.monthsLong[p.month - 1] ?? "", p.day);
}

/** "hétfő, nov. 30." */
export function dayWithWeekday(date: LocalDate): string {
  return parts(date) ? hu.dates.withWeekday(weekdayName(date), shortDate(date)) : date;
}

/** "08:00" -> "8:00" */
export function time(timeOfDay: string): string {
  return /^0\d:/.test(timeOfDay) ? timeOfDay.slice(1) : timeOfDay;
}

/** "08:00", "10:00" -> "8:00–10:00" */
export function timeRange(from: string, to: string): string {
  return hu.dates.timeRange(time(from), time(to));
}

/** "hétfő, nov. 30. 8:00" */
export function dayAndTime(dateTime: LocalDateTime): string {
  return hu.dates.withTime(dayWithWeekday(dateTime.slice(0, 10)), time(dateTime.slice(11, 16)));
}

/** "nov. 30.", "nov. 25–27." or "nov. 30. – dec. 2." */
export function dateRange(from: LocalDate, to: LocalDate): string {
  const a = parts(from);
  const b = parts(to);
  if (!a || !b) return from === to ? from : hu.dates.range(from, to);
  if (from === to) return shortDate(from);
  if (a.year === b.year && a.month === b.month) return hu.dates.daysInMonth(hu.dates.monthsShort[a.month - 1] ?? "", a.day, b.day);
  return hu.dates.range(shortDate(from), shortDate(to));
}

/** A name used inside a sentence: "Új konnektor beszerelése" -> "új konnektor beszerelése". */
export function inSentence(name: string): string {
  return name.charAt(0).toLocaleLowerCase("hu") + name.slice(1);
}
