import { describe, expect, it } from "vitest";
import { budapestClock } from "./clock";

/** A clock reading the given instant, as the MCP server reads the machine's time. */
const at = (instant: string) => budapestClock(() => new Date(instant));

describe("The company clock of the MCP server", () => {
  it("gives company local time in winter, one hour ahead of UTC", () => {
    expect(at("2026-01-15T12:00:00Z")()).toBe("2026-01-15T13:00");
  });

  it("gives company local time in summer, two hours ahead of UTC, also across midnight", () => {
    expect(at("2026-07-01T22:30:00Z")()).toBe("2026-07-02T00:30");
  });

  it("drops the seconds instead of rounding them", () => {
    expect(at("2026-11-24T09:15:59.999Z")()).toBe("2026-11-24T10:15");
  });

  // The clocks go forward on Sunday 29 March 2026 at 01:00 UTC: 02:00 local becomes 03:00.
  it("jumps from 01:59 to 03:00 local when summer time starts", () => {
    expect(at("2026-03-29T00:59:00Z")()).toBe("2026-03-29T01:59");
    expect(at("2026-03-29T01:00:00Z")()).toBe("2026-03-29T03:00");
  });

  // The clocks go back on Sunday 25 October 2026 at 01:00 UTC: 03:00 local becomes 02:00.
  it("passes 02:30 local twice when summer time ends", () => {
    expect(at("2026-10-25T00:30:00Z")()).toBe("2026-10-25T02:30");
    expect(at("2026-10-25T01:30:00Z")()).toBe("2026-10-25T02:30");
    expect(at("2026-10-25T02:00:00Z")()).toBe("2026-10-25T03:00");
  });

  it("writes midnight as 00:00, not 24:00", () => {
    expect(at("2026-11-24T23:00:00Z")()).toBe("2026-11-25T00:00");
  });

  it("reads the machine's time afresh on every call", () => {
    let instant = "2026-11-24T09:00:00Z";
    const clock = budapestClock(() => new Date(instant));
    expect(clock()).toBe("2026-11-24T10:00");
    instant = "2026-11-24T09:45:00Z";
    expect(clock()).toBe("2026-11-24T10:45");
  });
});
