// The Front desk: the company's calendar and booking rules as one body.
//
// All state (the Appointments and the register of offered Slots) lives inside the object
// that createFrontDesk returns. Everything handed out is a copy, never the Front desk's own
// record, so changing a returned Slot or Appointment cannot change the calendar.

import {
  formatLocalDateTime,
  parseLocalDate,
  parseLocalDateTime,
  parseTimeOfDay,
  weekdayOf,
  type DayNumber,
  type Minute,
} from "./calendar";
import { refusals } from "./refusals";
import { isInServiceArea, normalisePostcode } from "./service-area";
import { checkSetup } from "./setup-check";
import type {
  Appointment,
  BookRequest,
  BookResult,
  Clock,
  CompanySetup,
  FindSlotsRequest,
  FindSlotsResult,
  FrontDesk,
  Refusal,
  Service,
  Slot,
  Technician,
} from "./types";

/** Slots start on this grid, counted from midnight: 08:00, 08:30, 09:00 ... */
const SLOT_START_STEP_MINUTES = 30;
const DEFAULT_GAP_MINUTES = 30;
const LONGEST_SEARCH_DAYS = 31;
const MINUTES_PER_DAY = 24 * 60;

/** An Appointment as the Front desk keeps it: the public record plus its span in absolute minutes. */
type CalendarEntry = {
  readonly appointment: Appointment;
  readonly startMinute: number;
  readonly endMinute: number;
};

function absoluteMinute(day: DayNumber, minute: Minute): number {
  return day * MINUTES_PER_DAY + minute;
}

function copySlot(slot: Slot): Slot {
  return {
    id: slot.id,
    serviceId: slot.serviceId,
    technicianId: slot.technicianId,
    start: slot.start,
    end: slot.end,
  };
}

function copyAppointment(appointment: Appointment): Appointment {
  return {
    ...appointment,
    customer: { ...appointment.customer },
    address: { ...appointment.address },
  };
}

function copyService(service: Service): Service {
  return { ...service, price: { ...service.price } };
}

function isQualifiedFor(technician: Technician, service: Service): boolean {
  return (
    service.requiredQualification === undefined ||
    technician.qualifications.includes(service.requiredQualification)
  );
}

export function createFrontDesk(setup: CompanySetup, clock: Clock): FrontDesk {
  checkSetup(setup);
  const services = setup.services.map(copyService);
  const technicians = setup.technicians;
  const gapMinutes = setup.gapMinutes ?? DEFAULT_GAP_MINUTES;

  const calendar: CalendarEntry[] = [];
  let appointmentCount = 0;
  // Every Slot ever offered, by id. book() accepts only an exact match from here.
  const offeredSlots = new Map<string, Slot>();
  // The id of each offered (Technician, Service, start), so an offer made again keeps its id.
  const slotIdsByContent = new Map<string, string>();

  function serviceById(serviceId: string): Service | undefined {
    return services.find((service) => service.id === serviceId);
  }

  /**
   * The first day on which anything may be offered or booked: the day after "now".
   * Days without working hours offer nothing, so in effect this is the next working day.
   */
  function earliestBookableDay(): DayNumber {
    const reading = clock();
    const now = parseLocalDateTime(reading);
    if (!now) throw new Error(`The clock returned "${reading}", expected "YYYY-MM-DDTHH:MM".`);
    return now.day + 1;
  }

  /** True when this span neither overlaps nor sits closer than the gap to the Technician's Appointments. */
  function isFree(technicianId: string, startMinute: number, endMinute: number): boolean {
    return calendar.every(
      (entry) =>
        entry.appointment.technicianId !== technicianId ||
        endMinute + gapMinutes <= entry.startMinute ||
        entry.endMinute + gapMinutes <= startMinute,
    );
  }

  /** True when the Technician works this day and the whole span fits inside their hours. */
  function fitsWorkingHours(technician: Technician, day: DayNumber, start: Minute, end: Minute): boolean {
    const hours = technician.workingHours[weekdayOf(day)];
    if (!hours) return false;
    const dayStart = parseTimeOfDay(hours.start);
    const dayEnd = parseTimeOfDay(hours.end);
    return dayStart !== undefined && dayEnd !== undefined && dayStart <= start && end <= dayEnd;
  }

  function offer(service: Service, technician: Technician, day: DayNumber, start: Minute): Slot {
    const startText = formatLocalDateTime(day, start);
    const contentKey = `${technician.id}|${service.id}|${startText}`;
    const knownId = slotIdsByContent.get(contentKey);
    const known = knownId === undefined ? undefined : offeredSlots.get(knownId);
    if (known) return copySlot(known);
    const slot: Slot = {
      id: `slot-${offeredSlots.size + 1}`,
      serviceId: service.id,
      technicianId: technician.id,
      start: startText,
      end: formatLocalDateTime(day, start + service.durationMinutes),
    };
    offeredSlots.set(slot.id, slot);
    slotIdsByContent.set(contentKey, slot.id);
    return copySlot(slot);
  }

  function wasOffered(slot: Slot): boolean {
    const offered = offeredSlots.get(slot.id);
    return (
      offered !== undefined &&
      offered.serviceId === slot.serviceId &&
      offered.technicianId === slot.technicianId &&
      offered.start === slot.start &&
      offered.end === slot.end
    );
  }

  function checkPostcode(postcode: string): string | Refusal {
    const normalised = normalisePostcode(postcode);
    if (normalised === undefined) {
      return refusals.invalidRequest(`"${postcode}" is not a four-digit Hungarian postcode.`);
    }
    if (!isInServiceArea(normalised, setup.serviceArea)) return refusals.outsideServiceArea(normalised);
    return normalised;
  }

  function findSlots(request: FindSlotsRequest): FindSlotsResult {
    const service = serviceById(request.serviceId);
    if (!service) return refusals.unknownService(request.serviceId);
    if (service.price.kind === "priced_on_inspection") return refusals.pricedOnInspection(service.name);

    const from = parseLocalDate(request.from);
    const to = parseLocalDate(request.to);
    if (from === undefined || to === undefined) {
      return refusals.invalidRequest(`days must be written as YYYY-MM-DD, got "${request.from}" and "${request.to}".`);
    }
    if (to < from) return refusals.invalidRequest("the last day is before the first day.");
    if (to - from > LONGEST_SEARCH_DAYS) {
      return refusals.invalidRequest(`a search may cover at most ${LONGEST_SEARCH_DAYS} days after the first day.`);
    }

    const postcode = checkPostcode(request.postcode);
    if (typeof postcode !== "string") return postcode;

    const qualified = technicians.filter((technician) => isQualifiedFor(technician, service));
    const slots: Slot[] = [];
    for (let day = Math.max(from, earliestBookableDay()); day <= to; day++) {
      for (let start = 0; start + service.durationMinutes <= MINUTES_PER_DAY; start += SLOT_START_STEP_MINUTES) {
        const end = start + service.durationMinutes;
        // One Slot per start time: the first Technician, in setup order, who can take it.
        const technician = qualified.find(
          (candidate) =>
            fitsWorkingHours(candidate, day, start, end) &&
            isFree(candidate.id, absoluteMinute(day, start), absoluteMinute(day, end)),
        );
        if (technician) slots.push(offer(service, technician, day, start));
      }
    }
    return { ok: true, slots };
  }

  function book(request: BookRequest): BookResult {
    const { slot, customer, address } = request;
    if (customer.name.trim() === "" || customer.contact.trim() === "") {
      return refusals.invalidRequest("the Customer needs a name and a contact detail.");
    }
    if (address.street.trim() === "" || address.city.trim() === "") {
      return refusals.invalidRequest("the address needs a street and a city.");
    }

    const service = serviceById(slot.serviceId);
    if (!service) return refusals.slotNotOffered();
    if (service.price.kind === "priced_on_inspection") return refusals.pricedOnInspection(service.name);
    if (!wasOffered(slot)) return refusals.slotNotOffered();

    const postcode = checkPostcode(address.postcode);
    if (typeof postcode !== "string") return postcode;

    const start = parseLocalDateTime(slot.start);
    if (!start) throw new Error(`Offered Slot ${slot.id} has an unreadable start "${slot.start}".`);
    if (start.day < earliestBookableDay()) return refusals.slotTooSoon();

    const startMinute = absoluteMinute(start.day, start.minute);
    const endMinute = startMinute + service.durationMinutes;
    if (!isFree(slot.technicianId, startMinute, endMinute)) return refusals.slotTaken();

    const appointment: Appointment = {
      id: `appointment-${++appointmentCount}`,
      serviceId: slot.serviceId,
      technicianId: slot.technicianId,
      start: slot.start,
      end: slot.end,
      customer: { name: customer.name, contact: customer.contact },
      address: { postcode, city: address.city, street: address.street },
    };
    calendar.push({ appointment, startMinute, endMinute });
    calendar.sort((a, b) => a.startMinute - b.startMinute);
    return { ok: true, appointment: copyAppointment(appointment) };
  }

  return {
    listServices: () => services.map(copyService),
    findSlots,
    book,
    appointments: () => calendar.map((entry) => copyAppointment(entry.appointment)),
  };
}
