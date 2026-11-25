import { describe, expect, it } from "vitest";
import { dateWithYear, dollars, percent, wholeNumber } from "./index";

const nbsp = String.fromCharCode(160);

describe("Numbers written the Hungarian way", () => {
  it("groups whole numbers by threes with a no-break space", () => {
    expect(wholeNumber(7)).toBe("7");
    expect(wholeNumber(396)).toBe("396");
    expect(wholeNumber(1320)).toBe(`1${nbsp}320`);
    expect(wholeNumber(1234567)).toBe(`1${nbsp}234${nbsp}567`);
  });

  it("rounds a share to a whole percent", () => {
    expect(percent(0.9725)).toBe("97%");
    expect(percent(1)).toBe("100%");
    expect(percent(0)).toBe("0%");
  });

  it("writes dollars with a decimal comma, and with two decimals from one dollar", () => {
    expect(dollars(0.0312)).toBe("0,0312 dollár");
    expect(dollars(0.0042)).toBe("0,0042 dollár");
    expect(dollars(0.1)).toBe("0,10 dollár");
    expect(dollars(1.5)).toBe("1,50 dollár");
  });

  it("writes a cost below one dollar to a thousandth of a cent, never with fewer than two significant digits (the Owner, 2026-11-25)", () => {
    expect(dollars(0.0086059)).toBe("0,00861 dollár");
    expect(dollars(0.000892)).toBe("0,00089 dollár");
    expect(dollars(0.031)).toBe("0,031 dollár");
    expect(dollars(0.51)).toBe("0,51 dollár");
    expect(dollars(0.02)).toBe("0,020 dollár");
    expect(dollars(0.0000123)).toBe("0,000012 dollár");
  });

  it("writes a date with its year, and leaves anything that is not a date as it is", () => {
    expect(dateWithYear("2026-11-24")).toBe("2026. november 24.");
    expect(dateWithYear("2027-01-05")).toBe("2027. január 5.");
    expect(dateWithYear("soon")).toBe("soon");
  });
});
