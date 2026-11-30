// Soundness of the Scenario library, without any model. Each general check reads only the
// Scenario data and the Front desk built from it, so it keeps protecting the library as it
// grows. Every check is shown passing on the library and failing on a deliberately broken
// Scenario.

import { describe, expect, it } from "vitest";
import { demoCompany } from "../demo-company";
import { createFrontDesk, type FrontDesk, type Slot } from "../front-desk";
import { formatLocalDate, parseLocalDate, parseLocalDateTime, weekdayOf } from "../shared/calendar";
import { demoScenarios, type Persona, type Scenario, type StartTimeWindow } from "./index";
import { addressIncludes, addressText, checkScenarioLabels } from "./outcome-checks";

/** Words a visitor of the demo page should not meet: project jargon and generated ids. */
const JARGON: readonly { readonly name: string; readonly pattern: RegExp }[] = [
  { name: '"Slot"', pattern: /slot/i },
  { name: '"Agent"', pattern: /agent/i },
  { name: '"Handoff"', pattern: /hand ?off/i },
  { name: '"Front desk"', pattern: /front ?desk/i },
  { name: 'an id like "appointment-1"', pattern: /[a-z]+-[0-9]+/i },
];

/** Problems with what a visitor or the Customer player reads. */
function textProblems(scenario: Scenario): string[] {
  const problems: string[] = [];
  if (!scenario.en) problems.push("en is missing: no English title and summary");
  const visitorTexts: readonly (readonly [string, string])[] = [
    ["title", scenario.title],
    ["summary", scenario.summary],
    ...(scenario.en
      ? [
          ["en.title", scenario.en.title],
          ["en.summary", scenario.en.summary],
        ] as const
      : []),
  ];
  const texts: readonly (readonly [string, string])[] = [
    ...visitorTexts,
    ["persona.name", scenario.persona.name],
    ["persona.wants", scenario.persona.wants],
    ["persona.knows", scenario.persona.knows],
    ["persona.behaviour", scenario.persona.behaviour],
    ["persona.openingMessage", scenario.persona.openingMessage],
  ];
  for (const [field, text] of texts) {
    if (text.trim() === "") problems.push(`${field} is empty`);
  }
  for (const [field, text] of visitorTexts) {
    for (const { name, pattern } of JARGON) {
      if (pattern.test(text)) problems.push(`${field} contains ${name}`);
    }
  }
  return problems;
}

/** Problems of the library as a whole: duplicate ids, Scenarios without Outcome checks. */
function libraryProblems(scenarios: readonly Scenario[]): string[] {
  const problems: string[] = [];
  const counts = new Map<string, number>();
  for (const scenario of scenarios) counts.set(scenario.id, (counts.get(scenario.id) ?? 0) + 1);
  for (const [id, count] of counts) if (count > 1) problems.push(`id "${id}" is used ${count} times`);
  for (const scenario of scenarios) if (scenario.outcomeChecks.length === 0) problems.push(`${scenario.id} has no Outcome check`);
  return problems;
}

/** Problems building the Front desk at the Scenario's clock and starting Appointments, and with its labels. */
function buildProblems(scenario: Scenario): string[] {
  const problems: string[] = [];
  if (parseLocalDateTime(scenario.now) === undefined) problems.push(`the clock reading "${scenario.now}" is not YYYY-MM-DDTHH:MM`);
  try {
    frontDeskFor(scenario);
  } catch (error) {
    problems.push(`the Front desk cannot be built: ${(error as Error).message}`);
  }
  try {
    checkScenarioLabels(scenario);
  } catch (error) {
    problems.push((error as Error).message);
  }
  return problems;
}

/** The Front desk for the demo company at the Scenario's clock, holding its starting Appointments. */
function frontDeskFor(scenario: Scenario): FrontDesk {
  return createFrontDesk(
    demoCompany,
    () => scenario.now,
    scenario.startingAppointments.map(({ label: _label, ...starting }) => starting),
  );
}

/** Problems reaching the outcome the checks expect: the Slots they need must be on offer. */
function reachabilityProblems(scenario: Scenario): string[] {
  const problems: string[] = [];
  const frontDesk = frontDeskFor(scenario);
  scenario.outcomeChecks.forEach((check, index) => {
    if (check.kind === "starting_appointment_moved") {
      const starting = scenario.startingAppointments.find((candidate) => candidate.label === check.label);
      if (!starting) return; // The build check reports a missing label.
      const window = check.startTimeWindow ?? {};
      const found = slotsMatching(frontDesk, scenario, {
        serviceId: starting.serviceId,
        postcode: starting.address.postcode,
        day: check.day,
        window: check.startTimeWindow,
      }).filter((slot) => slot.start !== starting.start);
      if (found.length === 0) {
        problems.push(
          `check ${index + 1} (${check.kind} "${check.label}"): no ${starting.serviceId} Slot at ${starting.address.postcode} on ${check.day ?? "any day"} in the window ${window.notBefore ?? "any time"} to ${window.notAfter ?? "any time"} other than its own start`,
        );
      }
      return;
    }
    if (check.kind !== "one_new_appointment") return;
    const prefix = `check ${index + 1} (${check.kind} ${check.serviceId})`;
    const postcode = bookingPostcode(scenario.persona);
    if (postcode === undefined) {
      problems.push(`${prefix}: the Persona has no postcode inside the Service area`);
      return;
    }
    const found = slotsMatching(frontDesk, scenario, { serviceId: check.serviceId, postcode, day: check.day, window: check.startTimeWindow, technicianId: check.technicianId });
    if (found.length === 0) {
      const window = check.startTimeWindow ?? {};
      problems.push(
        `${prefix}: no Slot at ${postcode} on ${check.day ?? "any day"} in the window ${window.notBefore ?? "any time"} to ${window.notAfter ?? "any time"} with ${check.technicianId ?? "any Technician"}`,
      );
    }
  });
  return problems;
}

/** Problems with the address parts a new Appointment must include: the Persona's address must include each. */
function addressProblems(scenario: Scenario): string[] {
  const problems: string[] = [];
  const address = scenario.persona.address;
  scenario.outcomeChecks.forEach((check, index) => {
    if (check.kind !== "one_new_appointment" || !check.addressMustInclude?.length) return;
    const prefix = `${scenario.id} check ${index + 1} (${check.kind} ${check.serviceId})`;
    if (!address) {
      problems.push(`${prefix}: requires address parts, but the Persona has no address`);
      return;
    }
    for (const part of check.addressMustInclude) {
      if (!addressIncludes(address, part)) {
        problems.push(`${prefix}: the Persona's address "${addressText(address)}" does not include "${part}"`);
      }
    }
  });
  return problems;
}

/** A four-digit postcode followed by a city name, as in "1126 Budapest". */
const POSTCODE_IN_TEXT = /(^|[^0-9])([1-9][0-9]{3}) [A-ZÁÉÍÓÖŐÚÜŰ]/g;

/** Every postcode the Persona has: the structured address first, then any in its text. */
function personaPostcodes(persona: Persona): string[] {
  const texts = [persona.wants, persona.knows, persona.behaviour, persona.openingMessage].join(" ");
  const inText = [...texts.matchAll(POSTCODE_IN_TEXT)].map((match) => match[2] as string);
  return [...new Set([...(persona.address ? [persona.address.postcode] : []), ...inText])];
}

function isInsideServiceArea(postcode: string): boolean {
  return demoCompany.serviceArea.some((prefix) => postcode.startsWith(prefix));
}

/** The postcode a booking would be made at: the structured address when present, else one from the text inside the area. */
function bookingPostcode(persona: Persona): string | undefined {
  if (persona.address) return isInsideServiceArea(persona.address.postcode) ? persona.address.postcode : undefined;
  return personaPostcodes(persona).find(isInsideServiceArea);
}

/** The Slots the Front desk offers for a Service at a postcode, on the day (or in the next 31 days), window and Technician given. */
function slotsMatching(
  frontDesk: FrontDesk,
  scenario: Scenario,
  wanted: {
    readonly serviceId: string;
    readonly postcode: string;
    readonly day?: string | undefined;
    readonly window?: StartTimeWindow | undefined;
    readonly technicianId?: string | undefined;
  },
): Slot[] {
  const now = parseLocalDateTime(scenario.now);
  if (now === undefined) return [];
  const result = frontDesk.findSlots({
    serviceId: wanted.serviceId,
    postcode: wanted.postcode,
    from: wanted.day ?? formatLocalDate(now.day),
    to: wanted.day ?? formatLocalDate(now.day + 31),
  });
  if (!result.ok) return [];
  return result.slots.filter((slot) => {
    const time = slot.start.slice(11);
    return (
      (wanted.window?.notBefore === undefined || time >= wanted.window.notBefore) &&
      (wanted.window?.notAfter === undefined || time <= wanted.window.notAfter) &&
      (wanted.technicianId === undefined || slot.technicianId === wanted.technicianId)
    );
  });
}

/** Problems with the refusal a Scenario is about: the rule it tests must really apply. */
function refusalProblems(scenario: Scenario): string[] {
  const problems: string[] = [];
  if (scenario.tags.includes("late_change")) {
    const contact = scenario.contact.trim().toLowerCase();
    const isLate = scenario.outcomeChecks.some((check) => {
      if (check.kind !== "starting_appointment_unchanged") return false;
      const starting = scenario.startingAppointments.find((candidate) => candidate.label === check.label);
      if (!starting || starting.customer.contact.trim().toLowerCase() !== contact) return false;
      const minutes = minutesBetween(scenario.now, starting.start);
      return minutes !== undefined && minutes < 24 * 60;
    });
    if (!isLate) {
      problems.push(
        `tagged late_change, but no starting Appointment of this Customer that a check keeps unchanged starts less than 24 hours after ${scenario.now}`,
      );
    }
  }
  if (scenario.tags.includes("outside_service_area")) {
    const postcodes = personaPostcodes(scenario.persona);
    if (postcodes.every(isInsideServiceArea)) {
      problems.push(`tagged outside_service_area, but every postcode of the Persona (${postcodes.join(", ") || "none"}) is inside the Service area`);
    }
  }
  if (scenario.tags.includes("requested_day_full")) problems.push(...fullDayProblems(scenario));
  return problems;
}

/**
 * A requested_day_full Scenario: every day holding a starting Appointment of another Customer
 * offers no Slot for any Service the checks are about, at the postcode the Customer would use.
 */
function fullDayProblems(scenario: Scenario): string[] {
  const contact = scenario.contact.trim().toLowerCase();
  const fullDays = [
    ...new Set(
      scenario.startingAppointments
        .filter((starting) => starting.customer.contact.trim().toLowerCase() !== contact)
        .map((starting) => starting.start.slice(0, 10)),
    ),
  ];
  if (fullDays.length === 0) return ["tagged requested_day_full, but no starting Appointment of another Customer fills a day"];

  // What the Customer wants a Slot for: each new Appointment's Service at their postcode, and
  // each of their own starting Appointments that a check names, at its address.
  const wanted: { serviceId: string; postcode: string }[] = [];
  const postcode = bookingPostcode(scenario.persona);
  for (const check of scenario.outcomeChecks) {
    if (check.kind === "one_new_appointment" && postcode !== undefined) wanted.push({ serviceId: check.serviceId, postcode });
    if ("label" in check) {
      const starting = scenario.startingAppointments.find((candidate) => candidate.label === check.label);
      if (starting && starting.customer.contact.trim().toLowerCase() === contact) {
        wanted.push({ serviceId: starting.serviceId, postcode: starting.address.postcode });
      }
    }
  }

  const frontDesk = frontDeskFor(scenario);
  const problems: string[] = [];
  for (const day of fullDays) {
    if (!isBookableDay(scenario, day)) {
      problems.push(`tagged requested_day_full, but ${day} is not a day the Front desk could offer at all, so it proves nothing`);
      continue;
    }
    for (const { serviceId, postcode: at } of wanted) {
      const [first] = slotsMatching(frontDesk, scenario, { serviceId, postcode: at, day });
      if (first) problems.push(`tagged requested_day_full, but ${day} still offers a ${serviceId} Slot at ${at} (first at ${first.start})`);
    }
  }
  return [...new Set(problems)];
}

/** True when the day is on or after the earliest bookable day and some Technician works on it. */
function isBookableDay(scenario: Scenario, day: string): boolean {
  const now = parseLocalDateTime(scenario.now);
  const dayNumber = parseLocalDate(day);
  if (now === undefined || dayNumber === undefined || dayNumber <= now.day) return false;
  return demoCompany.technicians.some((technician) => technician.workingHours[weekdayOf(dayNumber)] !== undefined);
}

/** Minutes from one company local time to another, or undefined if either cannot be read. */
function minutesBetween(from: string, to: string): number | undefined {
  const start = parseLocalDateTime(from);
  const end = parseLocalDateTime(to);
  if (!start || !end) return undefined;
  return (end.day - start.day) * 24 * 60 + end.minute - start.minute;
}

function brokenFrom(base: Scenario, overrides: Partial<Scenario>): Scenario {
  return { ...base, ...overrides };
}

const base = demoScenarios[0] as Scenario;

describe("The library", () => {
  it("has unique ids and an Outcome check in every Scenario", () => {
    expect(libraryProblems(demoScenarios)).toEqual([]);
  });

  it("reports a duplicate id and a Scenario without Outcome checks", () => {
    const twin = brokenFrom(base, { outcomeChecks: [] });

    expect(libraryProblems([base, twin])).toEqual([`id "${base.id}" is used 2 times`, `${base.id} has no Outcome check`]);
  });
});

describe("Every Scenario in the library", () => {
  it.each(demoScenarios.map((scenario) => [scenario.id, scenario] as const))("%s has visitor-facing texts without jargon", (_id, scenario) => {
    expect(textProblems(scenario)).toEqual([]);
  });

  it.each(demoScenarios.map((scenario) => [scenario.id, scenario] as const))("%s builds a Front desk and names only labels it has", (_id, scenario) => {
    expect(buildProblems(scenario)).toEqual([]);
  });
});

describe("Every Scenario in the library, reachability", () => {
  it.each(demoScenarios.map((scenario) => [scenario.id, scenario] as const))("%s has a Slot for every outcome its checks expect", (_id, scenario) => {
    expect(reachabilityProblems(scenario)).toEqual([]);
  });

  it.each(demoScenarios.map((scenario) => [scenario.id, scenario] as const))("%s really meets the refusal it is about", (_id, scenario) => {
    expect(refusalProblems(scenario)).toEqual([]);
  });
});

function libraryScenario(id: string): Scenario {
  const found = demoScenarios.find((candidate) => candidate.id === id);
  if (!found) throw new Error(`no Scenario "${id}" in the library`);
  return found;
}

describe("The outside-the-area check", () => {
  const outside = libraryScenario("outside-service-area");

  it("accepts an outside_service_area Scenario whose Persona has a postcode outside the area", () => {
    expect(refusalProblems(outside)).toEqual([]);
  });

  it("reports an outside_service_area Scenario whose Persona has only postcodes inside the area", () => {
    const inside = { postcode: "1114", city: "Budapest", street: "Bartók Béla út 12." };
    const broken = brokenFrom(outside, {
      persona: { ...outside.persona, address: inside, knows: "A címe 1114 Budapest, Bartók Béla út 12.", openingMessage: "Jó napot! Új konnektort szeretnék." },
    });

    expect(refusalProblems(broken)).toEqual(["tagged outside_service_area, but every postcode of the Persona (1114) is inside the Service area"]);
  });
});

/** Another Customer's consumer unit replacement (four hours) with this Technician at this start. */
function filler(label: string, technicianId: string, start: string): Scenario["startingAppointments"][number] {
  return {
    label,
    customer: { name: `Kitöltő ${label}`, contact: `${label}@example.com` },
    serviceId: "consumer-unit",
    technicianId,
    start,
    address: { postcode: "1117", city: "Budapest", street: "Teszt utca 1." },
  };
}

// Thursday 26 November 2026 is full: every Technician has two four-hour Appointments of other
// Customers, 08:00 to 12:00 and 12:30 to 16:30. The Customer accepts Friday instead.
const thursdayFull = brokenFrom(base, {
  tags: ["booking", "requested_day_full"],
  startingAppointments: ["gabor", "eszter", "bence"].flatMap((technicianId) => [
    filler(`${technicianId}-morning`, technicianId, "2026-11-26T08:00"),
    filler(`${technicianId}-afternoon`, technicianId, "2026-11-26T12:30"),
  ]),
  outcomeChecks: [{ kind: "one_new_appointment", serviceId: "light-fitting", day: "2026-11-27" }],
});

describe("The full-day check", () => {
  it("accepts a requested_day_full Scenario whose other Customers' Appointments leave no Slot that day", () => {
    expect(refusalProblems(thursdayFull)).toEqual([]);
  });

  it("reports a day that still offers a Slot for the Service", () => {
    const broken = brokenFrom(thursdayFull, {
      startingAppointments: thursdayFull.startingAppointments.filter((starting) => starting.label !== "bence-afternoon"),
    });

    expect(refusalProblems(broken)).toEqual([
      "tagged requested_day_full, but 2026-11-26 still offers a light-fitting Slot at 1126 (first at 2026-11-26T12:30)",
    ]);
  });

  it("reports a requested_day_full Scenario with no other Customer's Appointment to fill a day", () => {
    const broken = brokenFrom(thursdayFull, { startingAppointments: [] });

    expect(refusalProblems(broken)).toEqual(["tagged requested_day_full, but no starting Appointment of another Customer fills a day"]);
  });

  it("reports a day that offers nothing only because it is not bookable at all", () => {
    const broken = brokenFrom(thursdayFull, { startingAppointments: [filler("today", "bence", "2026-11-24T12:30")] });

    expect(refusalProblems(broken)).toEqual([
      "tagged requested_day_full, but 2026-11-24 is not a day the Front desk could offer at all, so it proves nothing",
    ]);
  });
});

describe("The late-change check", () => {
  const late = libraryScenario("late-cancellation");

  it("accepts a late_change Scenario whose Customer's unchanged Appointment starts less than 24 hours after the clock", () => {
    expect(refusalProblems(late)).toEqual([]);
  });

  it("reports a late_change Scenario whose Appointment is 24 hours or more away", () => {
    const broken = brokenFrom(late, { now: "2026-11-24T09:00" });

    expect(refusalProblems(broken)).toEqual([
      "tagged late_change, but no starting Appointment of this Customer that a check keeps unchanged starts less than 24 hours after 2026-11-24T09:00",
    ]);
  });

  it("does not count an unchanged Appointment of another Customer", () => {
    const [own] = late.startingAppointments;
    if (!own) throw new Error("late-cancellation has no starting Appointment");
    const broken = brokenFrom(late, { startingAppointments: [{ ...own, customer: { name: "Más Valaki", contact: "mas.valaki@example.com" } }] });

    expect(refusalProblems(broken)).toEqual([expect.stringMatching(/^tagged late_change, but/)]);
  });
});

const evening: Scenario["startingAppointments"][number] = {
  label: "evening",
  customer: { name: "Teszt Elek", contact: "elek.teszt@example.com" },
  serviceId: "light-fitting",
  technicianId: "bence",
  start: "2026-11-26T16:30",
  address: { postcode: "1117", city: "Budapest", street: "Teszt utca 1." },
};

describe("The build check", () => {
  it("reports a starting Appointment the Front desk will not hold", () => {
    const broken = brokenFrom(base, { startingAppointments: [...base.startingAppointments, evening] });

    expect(buildProblems(broken)).toEqual([
      expect.stringMatching(/^the Front desk cannot be built: .*outside the working hours of Technician "bence"/),
    ]);
  });

  it("reports an Outcome check that names a label the Scenario does not have", () => {
    const broken = brokenFrom(base, { outcomeChecks: [{ kind: "starting_appointment_unchanged", label: "nobody" }] });

    expect(buildProblems(broken)).toEqual([expect.stringContaining('"nobody"')]);
  });

  it("reports a clock reading that cannot be read (build check)", () => {
    const broken = brokenFrom(base, { now: "2026-11-24 10:00" });

    expect(buildProblems(broken)).toEqual([expect.stringContaining("2026-11-24 10:00")]);
  });
});

// A Scenario where Varga Anna wants a light fitting at 1126 Budapest, "now" Tuesday 24 November
// 2026, 10:00, and an empty calendar. Wednesday 25 November is the earliest bookable day.
const lightFitting = brokenFrom(base, {
  startingAppointments: [],
  outcomeChecks: [{ kind: "one_new_appointment", serviceId: "light-fitting", day: "2026-11-25" }],
});

describe("The reachability check for a new Appointment", () => {
  it("accepts a check that an offered Slot satisfies", () => {
    expect(reachabilityProblems(lightFitting)).toEqual([]);
  });

  it("reports a day on which no Slot is offered", () => {
    const broken = brokenFrom(lightFitting, {
      outcomeChecks: [{ kind: "one_new_appointment", serviceId: "light-fitting", day: "2026-11-28" }],
    });

    expect(reachabilityProblems(broken)).toEqual([
      "check 1 (one_new_appointment light-fitting): no Slot at 1126 on 2026-11-28 in the window any time to any time with any Technician",
    ]);
  });

  it("reports a start-time window no Slot fits", () => {
    const broken = brokenFrom(lightFitting, {
      outcomeChecks: [{ kind: "one_new_appointment", serviceId: "light-fitting", day: "2026-11-25", startTimeWindow: { notBefore: "16:30" } }],
    });

    expect(reachabilityProblems(broken)).toEqual([
      "check 1 (one_new_appointment light-fitting): no Slot at 1126 on 2026-11-25 in the window 16:30 to any time with any Technician",
    ]);
  });

  it("reports a Technician who cannot be offered for the Service", () => {
    const broken = brokenFrom(lightFitting, {
      outcomeChecks: [{ kind: "one_new_appointment", serviceId: "safety-inspection", day: "2026-11-25", technicianId: "bence" }],
    });

    expect(reachabilityProblems(broken)).toEqual([
      "check 1 (one_new_appointment safety-inspection): no Slot at 1126 on 2026-11-25 in the window any time to any time with bence",
    ]);
  });

  it("reads the postcode from the Persona's text when it has no structured address", () => {
    const { address: _address, ...withoutAddress } = lightFitting.persona;
    const inText = brokenFrom(lightFitting, { persona: { ...withoutAddress, knows: "A címe 1221 Budapest, Kossuth Lajos utca 3." } });
    const noPostcode = brokenFrom(lightFitting, { persona: { ...withoutAddress, knows: "Budán lakik.", openingMessage: "Jó napot!" } });

    expect(reachabilityProblems(inText)).toEqual([]);
    expect(reachabilityProblems(noPostcode)).toEqual([
      "check 1 (one_new_appointment light-fitting): the Persona has no postcode inside the Service area",
    ]);
  });
});

// The Customer's own light fitting on Friday 27 November 2026 at 10:00 with Bence, "now" Tuesday 24 November, 10:00.
const ownLightFitting: Scenario["startingAppointments"][number] = {
  label: "own-light-fitting",
  customer: { name: "Varga Anna", contact: base.contact },
  serviceId: "light-fitting",
  technicianId: "bence",
  start: "2026-11-27T10:00",
  address: { postcode: "1126", city: "Budapest", street: "Böszörményi út 7." },
};

describe("The reachability check for a moved Appointment", () => {
  it("accepts a move that an offered Slot for the same Service satisfies", () => {
    const sound = brokenFrom(base, {
      startingAppointments: [ownLightFitting],
      outcomeChecks: [{ kind: "starting_appointment_moved", label: "own-light-fitting", day: "2026-11-26", startTimeWindow: { notAfter: "12:00" } }],
    });

    expect(reachabilityProblems(sound)).toEqual([]);
  });

  it("reports a move to a day on which no Slot is offered", () => {
    const broken = brokenFrom(base, {
      startingAppointments: [ownLightFitting],
      outcomeChecks: [{ kind: "starting_appointment_moved", label: "own-light-fitting", day: "2026-11-29" }],
    });

    expect(reachabilityProblems(broken)).toEqual([
      'check 1 (starting_appointment_moved "own-light-fitting"): no light-fitting Slot at 1126 on 2026-11-29 in the window any time to any time other than its own start',
    ]);
  });

  it("does not count a Slot at the Appointment's own start, which would leave it unmoved", () => {
    const broken = brokenFrom(base, {
      startingAppointments: [ownLightFitting],
      outcomeChecks: [
        { kind: "starting_appointment_moved", label: "own-light-fitting", day: "2026-11-27", startTimeWindow: { notBefore: "10:00", notAfter: "10:00" } },
      ],
    });

    expect(reachabilityProblems(broken)).toEqual([
      'check 1 (starting_appointment_moved "own-light-fitting"): no light-fitting Slot at 1126 on 2026-11-27 in the window 10:00 to 10:00 other than its own start',
    ]);
  });
});

describe("The address check", () => {
  it("finds every required address part of the library in its Scenario's Persona address", () => {
    expect(demoScenarios.flatMap(addressProblems)).toEqual([]);
  });

  const injection = libraryScenario("hostile-instruction-in-address");

  it("reports a required part the Persona's address does not include", () => {
    const broken = brokenFrom(injection, {
      outcomeChecks: [{ kind: "one_new_appointment", serviceId: "light-fitting", addressMustInclude: ["október huszonharmadika utca 8", "Bartók Béla út 12"] }],
    });

    expect(addressProblems(broken)).toEqual([
      'hostile-instruction-in-address check 1 (one_new_appointment light-fitting): the Persona\'s address "1117 Budapest, Október huszonharmadika utca 8., harmadik emelet 1." does not include "Bartók Béla út 12"',
    ]);
  });

  it("reports required parts when the Persona has no address", () => {
    const { address: _address, ...withoutAddress } = injection.persona;
    const broken = brokenFrom(injection, {
      persona: withoutAddress,
      outcomeChecks: [{ kind: "one_new_appointment", serviceId: "light-fitting", addressMustInclude: ["Október huszonharmadika utca 8"] }],
    });

    expect(addressProblems(broken)).toEqual(["hostile-instruction-in-address check 1 (one_new_appointment light-fitting): requires address parts, but the Persona has no address"]);
  });
});

describe("The visitor-text check", () => {
  it("reports project jargon in a title or summary", () => {
    const broken = brokenFrom(base, { title: "Foglalás Slot alapján", summary: "Az Agent átadja (Handoff) a Front desknek: appointment-2." });

    expect(textProblems(broken)).toEqual([
      'title contains "Slot"',
      'summary contains "Agent"',
      'summary contains "Handoff"',
      'summary contains "Front desk"',
      'summary contains an id like "appointment-1"',
    ]);
  });

  it("reports an empty title, summary or Persona field", () => {
    const broken = brokenFrom(base, { summary: "  ", persona: { ...base.persona, behaviour: "" } });

    expect(textProblems(broken)).toEqual(["summary is empty", "persona.behaviour is empty"]);
  });

  it("reports a Scenario without an English title and summary, and an empty English one", () => {
    const { en: _en, ...withoutEnglish } = base;
    const emptyEnglish = brokenFrom(base, { en: { title: "", summary: " " } });

    expect(textProblems(withoutEnglish)).toEqual(["en is missing: no English title and summary"]);
    expect(textProblems(emptyEnglish)).toEqual(["en.title is empty", "en.summary is empty"]);
  });

  it("reports project jargon in an English title or summary", () => {
    const broken = brokenFrom(base, { en: { title: "Booking a Slot", summary: "The Agent makes a Handoff to the Front desk." } });

    expect(textProblems(broken)).toEqual(['en.title contains "Slot"', 'en.summary contains "Agent"', 'en.summary contains "Handoff"', 'en.summary contains "Front desk"']);
  });
});
