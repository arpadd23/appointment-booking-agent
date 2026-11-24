// Which days the calendar pane shows for a replay.

import type { LocalDate } from "../../../src/front-desk";
import { formatLocalDate, parseLocalDate, weekdayOf } from "../../../src/shared/calendar";
import type { Replay } from "./replay";

const WORKING_DAYS_PER_WEEK = 5;
const DAYS_FROM_MONDAY = { monday: 0, tuesday: 1, wednesday: 2, thursday: 3, friday: 4, saturday: 5, sunday: 6 } as const;

/** The day number of the Monday of the week that holds this day. */
function mondayOf(dayNumber: number): number {
  return dayNumber - DAYS_FROM_MONDAY[weekdayOf(dayNumber)];
}

/** The first Monday-to-Friday day after this day. */
function nextWorkingDay(dayNumber: number): number {
  let day = dayNumber + 1;
  while (DAYS_FROM_MONDAY[weekdayOf(day)] >= WORKING_DAYS_PER_WEEK) day++;
  return day;
}

/** Every day that holds an Appointment, in any of its versions, at any point of the replay. */
export function daysWithAppointments(replay: Replay): Set<LocalDate> {
  const days = new Set<LocalDate>();
  for (const appointment of replay.firstSeen.values()) days.add(appointment.start.slice(0, 10));
  for (const stop of replay.stops) {
    for (const appointment of stop.calendarAfter.values()) days.add(appointment.start.slice(0, 10));
  }
  return days;
}

/**
 * The days the calendar shows, earliest first: Monday to Friday of every week that holds an
 * Appointment at any point of the replay. With no Appointment at all, the week of the next
 * working day after the Scenario's clock.
 */
export function calendarDays(replay: Replay): LocalDate[] {
  const days = new Set<number>();
  for (const date of daysWithAppointments(replay)) {
    const day = parseLocalDate(date);
    if (day !== undefined) days.add(day);
  }
  if (days.size === 0) {
    const today = parseLocalDate(replay.record.scenario.now.slice(0, 10));
    if (today === undefined) return [];
    days.add(nextWorkingDay(today));
  }
  const mondays = [...new Set([...days].map(mondayOf))].sort((a, b) => a - b);
  return mondays.flatMap((monday) =>
    Array.from({ length: WORKING_DAYS_PER_WEEK }, (_unused, offset) => formatLocalDate(monday + offset)),
  );
}
