// Calendar arithmetic shared by the Front desk and the Agent. Internal: not part of either
// public interface.
//
// A day is an integer day number (0 = 1970-01-01) and a time of day is minutes after
// midnight, both in company local time. The arithmetic is pure integer maths on the
// proleptic Gregorian calendar, so nothing here can read the machine's clock or time zone.

import type { LocalDate, LocalDateTime, TimeOfDay, Weekday } from "../front-desk/types";

export type DayNumber = number;
export type Minute = number;

const WEEKDAYS: readonly Weekday[] = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
];

// Days from civil date, after Howard Hinnant's algorithm.
function dayNumberFromCivil(year: number, month: number, day: number): DayNumber {
  const y = month <= 2 ? year - 1 : year;
  const era = Math.floor(y / 400);
  const yearOfEra = y - era * 400;
  const dayOfYear = Math.floor((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + day - 1;
  const dayOfEra =
    yearOfEra * 365 + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100) + dayOfYear;
  return era * 146097 + dayOfEra - 719468;
}

function civilFromDayNumber(dayNumber: DayNumber): { year: number; month: number; day: number } {
  const z = dayNumber + 719468;
  const era = Math.floor(z / 146097);
  const dayOfEra = z - era * 146097;
  const yearOfEra = Math.floor(
    (dayOfEra -
      Math.floor(dayOfEra / 1460) +
      Math.floor(dayOfEra / 36524) -
      Math.floor(dayOfEra / 146096)) /
      365,
  );
  const dayOfYear =
    dayOfEra - (365 * yearOfEra + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100));
  const monthIndex = Math.floor((5 * dayOfYear + 2) / 153);
  const day = dayOfYear - Math.floor((153 * monthIndex + 2) / 5) + 1;
  const month = monthIndex < 10 ? monthIndex + 3 : monthIndex - 9;
  const year = yearOfEra + era * 400 + (month <= 2 ? 1 : 0);
  return { year, month, day };
}

const LOCAL_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_OF_DAY = /^(\d{2}):(\d{2})$/;

/** Parses "YYYY-MM-DD". Returns undefined for anything else, including 2026-02-30. */
export function parseLocalDate(text: LocalDate): DayNumber | undefined {
  const match = LOCAL_DATE.exec(text);
  if (!match) return undefined;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1) return undefined;
  const dayNumber = dayNumberFromCivil(year, month, day);
  const roundTrip = civilFromDayNumber(dayNumber);
  if (roundTrip.year !== year || roundTrip.month !== month || roundTrip.day !== day) {
    return undefined;
  }
  return dayNumber;
}

export function formatLocalDate(dayNumber: DayNumber): LocalDate {
  const { year, month, day } = civilFromDayNumber(dayNumber);
  return `${String(year).padStart(4, "0")}-${pad2(month)}-${pad2(day)}`;
}

/** Parses "HH:MM" from 00:00 to 24:00. 24:00 is allowed so a working day can end at midnight. */
export function parseTimeOfDay(text: TimeOfDay): Minute | undefined {
  const match = TIME_OF_DAY.exec(text);
  if (!match) return undefined;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (minutes > 59) return undefined;
  const total = hours * 60 + minutes;
  return total <= 24 * 60 ? total : undefined;
}

export function formatTimeOfDay(minute: Minute): TimeOfDay {
  return `${pad2(Math.floor(minute / 60))}:${pad2(minute % 60)}`;
}

/** Parses "YYYY-MM-DDTHH:MM" with a time before 24:00. */
export function parseLocalDateTime(
  text: LocalDateTime,
): { day: DayNumber; minute: Minute } | undefined {
  const [datePart, timePart, ...rest] = text.split("T");
  if (datePart === undefined || timePart === undefined || rest.length > 0) return undefined;
  const day = parseLocalDate(datePart);
  const minute = parseTimeOfDay(timePart);
  if (day === undefined || minute === undefined || minute >= 24 * 60) return undefined;
  return { day, minute };
}

export function formatLocalDateTime(day: DayNumber, minute: Minute): LocalDateTime {
  return `${formatLocalDate(day)}T${formatTimeOfDay(minute)}`;
}

export function weekdayOf(dayNumber: DayNumber): Weekday {
  const index = (((dayNumber + 4) % 7) + 7) % 7; // day 0, 1970-01-01, was a Thursday
  const weekday = WEEKDAYS[index];
  if (weekday === undefined) throw new Error(`no weekday for day number ${dayNumber}`);
  return weekday;
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}
