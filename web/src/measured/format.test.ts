import { describe, expect, it } from "vitest";
import { dateWithYear, dollars, percent, wholeNumber } from "./index";
import { en, hu } from "../strings";

const nbsp = String.fromCharCode(160);

describe("Numbers written the Hungarian way", () => {
  it("groups whole numbers by threes with a no-break space", () => {
    expect(wholeNumber(7, hu)).toBe("7");
    expect(wholeNumber(396, hu)).toBe("396");
    expect(wholeNumber(1320, hu)).toBe(`1${nbsp}320`);
    expect(wholeNumber(1234567, hu)).toBe(`1${nbsp}234${nbsp}567`);
  });

  it("rounds a share to a whole percent", () => {
    expect(percent(0.9725)).toBe("97%");
    expect(percent(1)).toBe("100%");
    expect(percent(0)).toBe("0%");
  });

  it("writes dollars with a decimal comma, and with two decimals from one dollar", () => {
    expect(dollars(0.0312, hu)).toBe("0,0312 dollár");
    expect(dollars(0.0042, hu)).toBe("0,0042 dollár");
    expect(dollars(0.1, hu)).toBe("0,10 dollár");
    expect(dollars(1.5, hu)).toBe("1,50 dollár");
  });

  it("writes a cost below one dollar to a thousandth of a cent, never with fewer than two significant digits (the Owner, 2026-11-25)", () => {
    expect(dollars(0.0086059, hu)).toBe("0,00861 dollár");
    expect(dollars(0.000892, hu)).toBe("0,00089 dollár");
    expect(dollars(0.031, hu)).toBe("0,031 dollár");
    expect(dollars(0.51, hu)).toBe("0,51 dollár");
    expect(dollars(0.02, hu)).toBe("0,020 dollár");
    expect(dollars(0.0000123, hu)).toBe("0,000012 dollár");
  });

  it("writes a date with its year, and leaves anything that is not a date as it is", () => {
    expect(dateWithYear("2026-11-24", hu)).toBe("2026. november 24.");
    expect(dateWithYear("2027-01-05", hu)).toBe("2027. január 5.");
    expect(dateWithYear("soon", hu)).toBe("soon");
  });
});

describe("Numbers written the English way", () => {
  it("groups thousands with a comma and writes dollars with the dollar sign and a decimal point", () => {
    expect(wholeNumber(1320, en)).toBe("1,320");
    expect(wholeNumber(1234567, en)).toBe("1,234,567");
    expect(dollars(0.0086059, en)).toBe("$0.00861");
    expect(dollars(0.02, en)).toBe("$0.020");
    expect(dollars(1.5, en)).toBe("$1.50");
  });

  it("writes a date with its year, day first", () => {
    expect(dateWithYear("2026-11-24", en)).toBe("24 November 2026");
  });
});
