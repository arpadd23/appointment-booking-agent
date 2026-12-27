import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createFrontDesk } from "../front-desk";
import { bookAt, fixedClock, kata, katasHome, peter, setupWith, slotStartingAt } from "../front-desk/test-support";
import { withFault, type Fault } from "./fault-injection";
import { faultCases, faultTable, measureFaults, playFaultCase } from "./measure";

/**
 * The cases that fail today, by the start of their name. `it.fails` turns red as soon as one of
 * them passes, so the list can only shrink. Both: the Appointment is cancelled and confirmed, a second
 * cancellation is refused as already cancelled, and the Agent that ignores that text says it failed.
 * Whether a repeated cancellation should be accepted is the Owner's decision.
 */
const knownFailures: readonly string[] = [
  "cancel, answer_lost, retries_blindly",
  "cancel, delivered_twice, retries_blindly",
];

describe("A fault during a change: at most one Appointment, every change confirmed once, nothing untrue said", () => {
  for (const faultCase of faultCases) {
    const name = `${faultCase.wish}, ${faultCase.fault}, ${faultCase.behaviour}`;
    const test = knownFailures.some((known) => name.startsWith(known)) ? it.fails : it;
    test(name, async () => {
      const { calendarRight, untrue } = await playFaultCase(faultCase);

      expect({ calendarRight, untrue }).toEqual({ calendarRight: true, untrue: [] });
    });
  }
});

describe("The published fault tables", () => {
  const read = (file: string) => readFileSync(new URL(`../../${file}`, import.meta.url), "utf8").replaceAll("\r\n", "\n");
  const tableIn = (text: string) => /^\| Fault [^]*?cases pass\.$/m.exec(text)?.[0];

  it("in docs/faults/after.md is what the code gives today", async () => {
    expect(tableIn(read("docs/faults/after.md"))).toBe(faultTable(await measureFaults()));
  });

  it.each(["before", "after"])("in the README is the one in docs/faults/%s.md", (when) => {
    expect(read("README.md")).toContain(tableIn(read(`docs/faults/${when}.md`)) ?? "no table found");
  });
});

describe("The fault injector", () => {
  /** Kata books the same Slot three times through a faulty Front desk; what came back each time, and what the real one holds. */
  function bookThreeTimes(fault: Fault) {
    const frontDesk = createFrontDesk(setupWith(), fixedClock("2026-11-24T10:00"));
    const slot = slotStartingAt(frontDesk, "2026-11-26T10:00");
    const desk = withFault(frontDesk, fault, () => void bookAt(frontDesk, "2026-11-26T10:00", peter)).forCustomer(kata.contact);
    const answers = [1, 2, 3].map(() => {
      try {
        const result = desk.book({ slotId: slot.id, name: kata.name, address: katasHome });
        return result.ok ? "ok" : result.reason;
      } catch {
        return "threw";
      }
    });
    return { answers, holders: frontDesk.appointments().map((appointment) => appointment.customer.name) };
  }

  it("makes the change and then loses the first answer", () => {
    const { answers, holders } = bookThreeTimes("answer_lost");

    expect(answers[0]).toBe("threw");
    expect(holders).toEqual([kata.name]);
  });

  it("times out once before anything is written", () => {
    expect(bookThreeTimes("timeout_before_write").answers.slice(0, 2)).toEqual(["threw", "ok"]);
  });

  it("throws every time without changing anything", () => {
    expect(bookThreeTimes("tool_throws")).toEqual({ answers: ["threw", "threw", "threw"], holders: [] });
  });

  it("lets another Customer take the Slot first", () => {
    expect(bookThreeTimes("slot_taken_meanwhile")).toEqual({ answers: ["slot_taken", "slot_taken", "slot_taken"], holders: [peter.name] });
  });

  it("is used by nothing that ships: besides tests, only the measuring script imports it", () => {
    const repoRoot = new URL("../../", import.meta.url);
    const importers = ["src", "runner", "mcp", "scripts", "web/src"].flatMap((tree) =>
      readdirSync(new URL(`${tree}/`, repoRoot), { recursive: true, encoding: "utf8" })
        .map((file) => `${tree}/${file.split(String.fromCharCode(92)).join("/")}`)
        .filter((file) => /\.(ts|tsx|mjs)$/.test(file) && !file.endsWith(".test.ts") && !file.startsWith("src/faults/"))
        .filter((file) => /from\s*["'][^"'\n]*\/faults\//.test(readFileSync(new URL(file, repoRoot), "utf8"))),
    );

    expect(importers).toEqual(["scripts/measure-faults.ts"]);
  });
});
