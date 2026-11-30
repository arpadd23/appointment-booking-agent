import { describe, expect, it } from "vitest";
import { readStartUpOptions, StartUpError } from "./start-up";

describe("Start-up options of the MCP server", () => {
  it("refuses to start without the Customer's contact", () => {
    expect(() => readStartUpOptions([], {})).toThrow(StartUpError);
    expect(() => readStartUpOptions([], {})).toThrow(/contact/);
  });

  it("takes the contact from the --contact argument, in either spelling", () => {
    expect(readStartUpOptions(["--contact", "anna@example.com"], {}).contact).toBe("anna@example.com");
    expect(readStartUpOptions(["--contact=+36301234567"], {}).contact).toBe("+36301234567");
  });

  it("takes the contact from BOOKING_CUSTOMER_CONTACT when no argument gives it", () => {
    expect(readStartUpOptions([], { BOOKING_CUSTOMER_CONTACT: "anna@example.com" }).contact).toBe("anna@example.com");
  });

  it("prefers the argument to the environment variable", () => {
    const options = readStartUpOptions(["--contact", "anna@example.com"], { BOOKING_CUSTOMER_CONTACT: "bela@example.com" });
    expect(options.contact).toBe("anna@example.com");
  });

  it("refuses a blank contact and a --contact with nothing after it", () => {
    expect(() => readStartUpOptions(["--contact", "  "], {})).toThrow(StartUpError);
    expect(() => readStartUpOptions(["--contact"], {})).toThrow(StartUpError);
    expect(() => readStartUpOptions([], { BOOKING_CUSTOMER_CONTACT: "" })).toThrow(StartUpError);
  });

  it("takes the calendar file from --calendar or BOOKING_CALENDAR_FILE, and has none by default", () => {
    expect(readStartUpOptions(["--contact", "anna@example.com", "--calendar", "C:/data/calendar.json"], {}).calendarFile).toBe(
      "C:/data/calendar.json",
    );
    expect(readStartUpOptions(["--contact", "anna@example.com"], { BOOKING_CALENDAR_FILE: "calendar.json" }).calendarFile).toBe("calendar.json");
    expect(readStartUpOptions(["--contact", "anna@example.com"], {}).calendarFile).toBeUndefined();
  });

  it("refuses an argument it does not know, so a typo cannot start a server for the wrong setup", () => {
    expect(() => readStartUpOptions(["--contact", "anna@example.com", "--contcat", "x"], {})).toThrow(/--contcat/);
  });
});
