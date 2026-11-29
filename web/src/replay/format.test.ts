import { describe, expect, it } from "vitest";
import { dateRange, dayAndTime, dayWithWeekday, longDate, shortDate, timeRange } from "./index";

describe("Hungarian dates from the core's wall-clock strings", () => {
  it.each([
    ["2026-11-30", "nov. 30."],
    ["2026-01-05", "jan. 5."],
    ["2026-13-01", "2026-13-01"],
    ["holnap", "holnap"],
  ])("writes %s as the short date %s", (date, expected) => {
    expect(shortDate(date)).toBe(expected);
  });

  it.each([
    ["2026-11-30", "november 30."],
    ["2026-03-09", "március 9."],
    ["2026-02-30", "2026-02-30"],
  ])("writes %s as the long date %s", (date, expected) => {
    expect(longDate(date)).toBe(expected);
  });

  it.each([
    ["2026-11-30", "hétfő, nov. 30."],
    ["2026-11-26", "csütörtök, nov. 26."],
    ["2026-11-31", "2026-11-31"],
  ])("writes %s with its weekday as %s", (date, expected) => {
    expect(dayWithWeekday(date)).toBe(expected);
  });

  it.each([
    ["2026-11-30T08:00", "hétfő, nov. 30. 8:00"],
    ["2026-11-27T14:30", "péntek, nov. 27. 14:30"],
    ["2026-11-31T10:00", "2026-11-31 10:00"],
  ])("writes %s as the day and time %s", (dateTime, expected) => {
    expect(dayAndTime(dateTime)).toBe(expected);
  });

  it.each([
    ["08:00", "10:00", "8:00–10:00"],
    ["13:30", "15:00", "13:30–15:00"],
    ["", "", "–"],
  ])("writes the time range from %s to %s as %s", (from, to, expected) => {
    expect(timeRange(from, to)).toBe(expected);
  });

  it.each([
    ["2026-11-30", "2026-11-30", "nov. 30."],
    ["2026-11-25", "2026-11-27", "nov. 25–27."],
    ["2026-11-30", "2026-12-02", "nov. 30. – dec. 2."],
    ["2026-12-30", "2027-01-04", "dec. 30. – jan. 4."],
    ["2025-11-25", "2026-11-27", "nov. 25. – nov. 27."],
    ["soon", "soon", "soon"],
    ["2026-11-30", "later", "2026-11-30 – later"],
  ])("writes the range from %s to %s as %s", (from, to, expected) => {
    expect(dateRange(from, to)).toBe(expected);
  });
});
