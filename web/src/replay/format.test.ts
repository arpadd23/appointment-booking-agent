import { describe, expect, it } from "vitest";
import { en, hu } from "../strings";
import { dateRange, dayAndTime, dayWithWeekday, longDate, shortDate, timeRange } from "./index";

describe("Hungarian dates from the core's wall-clock strings", () => {
  it.each([
    ["2026-11-30", "nov. 30."],
    ["2026-01-05", "jan. 5."],
    ["2026-13-01", "2026-13-01"],
    ["holnap", "holnap"],
  ])("writes %s as the short date %s", (date, expected) => {
    expect(shortDate(date, hu)).toBe(expected);
  });

  it.each([
    ["2026-11-30", "november 30."],
    ["2026-03-09", "március 9."],
    ["2026-02-30", "2026-02-30"],
  ])("writes %s as the long date %s", (date, expected) => {
    expect(longDate(date, hu)).toBe(expected);
  });

  it.each([
    ["2026-11-30", "hétfő, nov. 30."],
    ["2026-11-26", "csütörtök, nov. 26."],
    ["2026-11-31", "2026-11-31"],
  ])("writes %s with its weekday as %s", (date, expected) => {
    expect(dayWithWeekday(date, hu)).toBe(expected);
  });

  it.each([
    ["2026-11-30T08:00", "hétfő, nov. 30. 8:00"],
    ["2026-11-27T14:30", "péntek, nov. 27. 14:30"],
    ["2026-11-31T10:00", "2026-11-31 10:00"],
  ])("writes %s as the day and time %s", (dateTime, expected) => {
    expect(dayAndTime(dateTime, hu)).toBe(expected);
  });

  it.each([
    ["08:00", "10:00", "8:00–10:00"],
    ["13:30", "15:00", "13:30–15:00"],
    ["", "", "–"],
  ])("writes the time range from %s to %s as %s", (from, to, expected) => {
    expect(timeRange(from, to, hu)).toBe(expected);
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
    expect(dateRange(from, to, hu)).toBe(expected);
  });
});

describe("English dates from the same wall-clock strings", () => {
  it("writes the day before the month, the weekday without a comma, and the time after 'at'", () => {
    expect(shortDate("2026-11-30", en)).toBe("30 Nov");
    expect(longDate("2026-03-09", en)).toBe("9 March");
    expect(dayWithWeekday("2026-11-26", en)).toBe("Thursday 26 Nov");
    expect(dayAndTime("2026-11-30T08:00", en)).toBe("Monday 30 Nov at 8:00");
    expect(timeRange("13:30", "15:00", en)).toBe("13:30–15:00");
  });

  it("writes a range within a month and across months the English way", () => {
    expect(dateRange("2026-11-25", "2026-11-27", en)).toBe("25–27 Nov");
    expect(dateRange("2026-11-30", "2026-12-02", en)).toBe("30 Nov – 2 Dec");
    expect(dateRange("2026-11-30", "2026-11-30", en)).toBe("30 Nov");
  });
});
