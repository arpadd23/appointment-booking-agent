// Checks a company setup once, when the Front desk is created. A broken setup is a
// programmer error, so this throws instead of answering with a Refusal.
// Internal: not exported from the package.

import { parseTimeOfDay } from "../shared/calendar";
import type { CompanySetup, Weekday } from "./types";

const WEEKDAYS: readonly Weekday[] = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
];

const POSTCODE_PREFIX = /^\d{1,4}$/;

export function checkSetup(setup: CompanySetup): void {
  const problems: string[] = [];

  const serviceIds = new Set<string>();
  for (const service of setup.services) {
    if (serviceIds.has(service.id)) problems.push(`Service id "${service.id}" is used twice`);
    serviceIds.add(service.id);
    if (!Number.isInteger(service.durationMinutes) || service.durationMinutes <= 0) {
      problems.push(`Service "${service.id}" needs a whole, positive number of minutes`);
    }
    if (
      service.price.kind === "listed_price" &&
      (!Number.isInteger(service.price.forints) || service.price.forints < 0)
    ) {
      problems.push(`Service "${service.id}" needs a Listed price in whole forints`);
    }
  }

  const technicianIds = new Set<string>();
  for (const technician of setup.technicians) {
    if (technicianIds.has(technician.id)) {
      problems.push(`Technician id "${technician.id}" is used twice`);
    }
    technicianIds.add(technician.id);
    for (const weekday of WEEKDAYS) {
      const hours = technician.workingHours[weekday];
      if (!hours) continue;
      const start = parseTimeOfDay(hours.start);
      const end = parseTimeOfDay(hours.end);
      if (start === undefined || end === undefined || start >= end) {
        problems.push(
          `Technician "${technician.id}" has unreadable working hours on ${weekday}: ${hours.start} to ${hours.end}`,
        );
      }
    }
  }

  if (setup.serviceArea.length === 0) problems.push("the Service area is empty");
  for (const prefix of setup.serviceArea) {
    if (!POSTCODE_PREFIX.test(prefix)) {
      problems.push(`Service area prefix "${prefix}" is not one to four digits`);
    }
  }

  if (
    setup.gapMinutes !== undefined &&
    (!Number.isInteger(setup.gapMinutes) || setup.gapMinutes < 0)
  ) {
    problems.push("the gap between Appointments needs a whole, non-negative number of minutes");
  }

  if (problems.length > 0) {
    throw new Error(`Invalid company setup: ${problems.join("; ")}.`);
  }
}
