// The Front desk: the company's calendar and booking rules as one body.
//
// All state (the calendar, the register of offered Slots and the Handoffs) lives inside the
// object that createFrontDesk returns. Everything handed out is a copy, never the Front desk's
// own record, so changing a returned Slot, Appointment or Handoff cannot change the calendar.
//
// Anything that touches a Customer's Appointments goes through a CustomerDesk, which is bound
// to one contact and cannot reach another Customer's Appointments.

import {
  formatLocalDateTime,
  parseLocalDate,
  parseLocalDateTime,
  parseTimeOfDay,
  weekdayOf,
  type DayNumber,
  type Minute,
} from "../shared/calendar";
import { emptyEmergencySummary, refusals } from "./refusals";
import { isInServiceArea, normalisePostcode } from "./service-area";
import { checkSetup } from "./setup-check";
import type {
  Address,
  Appointment,
  AppointmentResult,
  AppointmentStatus,
  BookRequest,
  CancelRequest,
  Clock,
  CompanySetup,
  Customer,
  CustomerDesk,
  FindSlotsRequest,
  FindSlotsResult,
  FrontDesk,
  Handoff,
  HandoffReason,
  HandOffRequest,
  HandOffResult,
  LocalDateTime,
  MoveRequest,
  Refusal,
  Service,
  Slot,
  StartingAppointment,
  Technician,
} from "./types";

/** Slots start on this grid, counted from midnight: 08:00, 08:30, 09:00 ... */
const SLOT_START_STEP_MINUTES = 30;
const DEFAULT_GAP_MINUTES = 30;
const LONGEST_SEARCH_DAYS = 31;
const MINUTES_PER_DAY = 24 * 60;
/** An Appointment closer than this to "now" can only be moved or cancelled by a person. */
const MINUTES_NOTICE_TO_CHANGE = 24 * 60;
/**
 * A Handoff summary, trimmed, needs at least this many characters and at least this many words
 * (cut at white space), or it is refused as saying nothing ("placeholder", "n/a", "Átadás.").
 * A net with holes: a longer filler sentence passes. The judge's summary_says_nothing question
 * is there for what gets through.
 */
const SHORTEST_HANDOFF_SUMMARY_CHARACTERS = 20;
const FEWEST_HANDOFF_SUMMARY_WORDS = 3;

const HANDOFF_REASONS: readonly HandoffReason[] = [
  "emergency",
  "complaint",
  "priced_on_inspection",
  "discount_request",
  "late_change",
  "invoice_or_payment",
  "asked_for_person",
  "cannot_finish",
  "other",
];

/** An Appointment as the Front desk keeps it: mutable, with its span in absolute minutes. */
type CalendarEntry = {
  readonly id: string;
  status: AppointmentStatus;
  readonly serviceId: string;
  technicianId: string;
  start: LocalDateTime;
  end: LocalDateTime;
  startMinute: number;
  endMinute: number;
  readonly customer: Customer;
  readonly address: Address;
};

/** An offered Slot that may be taken now, with what booking or moving needs to know. */
type BookableSlot = {
  readonly slot: Slot;
  readonly startMinute: number;
  readonly endMinute: number;
};

function absoluteMinute(day: DayNumber, minute: Minute): number {
  return day * MINUTES_PER_DAY + minute;
}

function normaliseContact(contact: string): string {
  return contact.trim().toLowerCase();
}

function copySlot(slot: Slot): Slot {
  return { id: slot.id, serviceId: slot.serviceId, technicianId: slot.technicianId, start: slot.start, end: slot.end };
}

function toAppointment(entry: CalendarEntry): Appointment {
  return {
    id: entry.id,
    status: entry.status,
    serviceId: entry.serviceId,
    technicianId: entry.technicianId,
    start: entry.start,
    end: entry.end,
    customer: { ...entry.customer },
    address: { ...entry.address },
  };
}

function copyService(service: Service): Service {
  return { ...service, price: { ...service.price } };
}

/** True when a trimmed Handoff summary is too short to tell the colleague anything. */
function saysNothing(summary: string): boolean {
  const words = summary.split(/\s+/).filter((word) => word !== "").length;
  return summary.length < SHORTEST_HANDOFF_SUMMARY_CHARACTERS || words < FEWEST_HANDOFF_SUMMARY_WORDS;
}

function isQualifiedFor(technician: Technician, service: Service): boolean {
  return (
    service.requiredQualification === undefined ||
    technician.qualifications.includes(service.requiredQualification)
  );
}

/**
 * `startingAppointments` fill the calendar before anything else happens, in the given order.
 * One that breaks a calendar rule is a programmer error and throws, naming which one and why.
 */
export function createFrontDesk(
  setup: CompanySetup,
  clock: Clock,
  startingAppointments: readonly StartingAppointment[] = [],
): FrontDesk {
  checkSetup(setup);
  const services = setup.services.map(copyService);
  const technicians = setup.technicians;
  const gapMinutes = setup.gapMinutes ?? DEFAULT_GAP_MINUTES;

  /** Every Appointment, booked and cancelled, kept earliest first. */
  const calendar: CalendarEntry[] = [];
  let appointmentCount = 0;
  const handoffs: Handoff[] = [];
  // Every Slot ever offered, by id. Only a Slot from here can be booked or moved to.
  const offeredSlots = new Map<string, Slot>();
  // The id of each offered (Technician, Service, start), so an offer made again keeps its id.
  const slotIdsByContent = new Map<string, string>();

  function serviceById(serviceId: string): Service | undefined {
    return services.find((service) => service.id === serviceId);
  }

  function readClock(): { reading: LocalDateTime; day: DayNumber; minute: number } {
    const reading = clock();
    const now = parseLocalDateTime(reading);
    if (!now) throw new Error(`The clock returned "${reading}", expected "YYYY-MM-DDTHH:MM".`);
    return { reading, day: now.day, minute: absoluteMinute(now.day, now.minute) };
  }

  /**
   * The first day on which anything may be offered or booked: the day after "now".
   * Days without working hours offer nothing, so in effect this is the next working day.
   */
  function earliestBookableDay(): DayNumber {
    return readClock().day + 1;
  }

  /**
   * True when this span neither overlaps nor sits closer than the gap to the Technician's
   * booked Appointments. `ignoring` names an Appointment that does not count (the one being moved).
   */
  function isFree(technicianId: string, startMinute: number, endMinute: number, ignoring?: string): boolean {
    return calendar.every(
      (entry) =>
        entry.status !== "booked" ||
        entry.id === ignoring ||
        entry.technicianId !== technicianId ||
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

  function checkPostcode(postcode: string): string | Refusal {
    const normalised = normalisePostcode(postcode);
    if (normalised === undefined) {
      return refusals.invalidRequest(`"${postcode}" is not a four-digit Hungarian postcode.`);
    }
    if (!isInServiceArea(normalised, setup.serviceArea)) return refusals.outsideServiceArea(normalised);
    return normalised;
  }

  /** The offered Slot with this id, if it can be taken now. Shared by booking and moving. */
  function bookableSlot(slotId: string, ignoring?: string): BookableSlot | Refusal {
    const slot = offeredSlots.get(slotId);
    if (!slot) return refusals.slotNotOffered();
    const start = parseLocalDateTime(slot.start);
    const end = parseLocalDateTime(slot.end);
    if (!start || !end) throw new Error(`Offered Slot ${slot.id} has an unreadable start or end.`);
    if (start.day < earliestBookableDay()) return refusals.slotTooSoon();
    const startMinute = absoluteMinute(start.day, start.minute);
    const endMinute = absoluteMinute(end.day, end.minute);
    if (!isFree(slot.technicianId, startMinute, endMinute, ignoring)) return refusals.slotTaken();
    return { slot, startMinute, endMinute };
  }

  function sortCalendar(): void {
    calendar.sort((a, b) => a.startMinute - b.startMinute);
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

  function forCustomer(channelContact: string): CustomerDesk {
    const contact = normaliseContact(channelContact);
    if (contact === "") throw new Error("A Customer desk needs the contact the Channel reported; it was empty.");
    let handedOff = false;

    /** This Customer's Appointment with this id. Another Customer's looks exactly like none. */
    function ownEntry(appointmentId: string): CalendarEntry | Refusal {
      const entry = calendar.find((candidate) => candidate.id === appointmentId);
      if (!entry || entry.customer.contact !== contact) return refusals.appointmentNotFound();
      return entry;
    }

    /** Refuses a change to a cancelled Appointment, or to one less than 24 hours away. */
    function changeRefusal(entry: CalendarEntry): Refusal | undefined {
      if (entry.status === "cancelled") return refusals.appointmentCancelled();
      if (entry.startMinute - readClock().minute < MINUTES_NOTICE_TO_CHANGE) return refusals.lessThan24Hours();
      return undefined;
    }

    /** This Customer's booked Appointment for exactly this offered Slot: the same Service, Technician and start. */
    function heldAlready(slotId: string): CalendarEntry | undefined {
      const slot = offeredSlots.get(slotId);
      if (!slot) return undefined;
      return calendar.find(
        (entry) =>
          entry.status === "booked" &&
          entry.customer.contact === contact &&
          entry.serviceId === slot.serviceId &&
          entry.technicianId === slot.technicianId &&
          entry.start === slot.start,
      );
    }

    function book(request: BookRequest): AppointmentResult {
      if (handedOff) return refusals.handedOff();
      const { address } = request;
      const name = request.name.trim();
      if (name === "") return refusals.invalidRequest("the Customer's name is empty.");
      if (address.street.trim() === "" || address.city.trim() === "") {
        return refusals.invalidRequest("the address needs a street and a city.");
      }
      const postcode = checkPostcode(address.postcode);
      if (typeof postcode !== "string") return postcode;
      // Before the checks on the Slot, which would refuse it as taken (or, after midnight, as too
      // soon): the answer to the first booking may have been lost, and a Refusal that says "offer
      // another one" would then lead to a second Appointment.
      const held = heldAlready(request.slotId);
      if (held) return { ok: true, appointment: toAppointment(held), alreadyHeld: true };
      const bookable = bookableSlot(request.slotId);
      if ("ok" in bookable) return bookable;

      const { slot } = bookable;
      const entry: CalendarEntry = {
        id: `appointment-${++appointmentCount}`,
        status: "booked",
        serviceId: slot.serviceId,
        technicianId: slot.technicianId,
        start: slot.start,
        end: slot.end,
        startMinute: bookable.startMinute,
        endMinute: bookable.endMinute,
        customer: { name, contact },
        address: { postcode, city: address.city, street: address.street },
      };
      calendar.push(entry);
      sortCalendar();
      return { ok: true, appointment: toAppointment(entry) };
    }

    function move(request: MoveRequest): AppointmentResult {
      if (handedOff) return refusals.handedOff();
      const entry = ownEntry(request.appointmentId);
      if ("ok" in entry) return entry;
      const refusal = changeRefusal(entry);
      if (refusal) return refusal;
      const target = offeredSlots.get(request.slotId);
      if (!target) return refusals.slotNotOffered();
      if (target.serviceId !== entry.serviceId) return refusals.differentService();
      const bookable = bookableSlot(request.slotId, entry.id);
      if ("ok" in bookable) return bookable;

      // Every check has passed; only now does the Appointment change.
      entry.technicianId = bookable.slot.technicianId;
      entry.start = bookable.slot.start;
      entry.end = bookable.slot.end;
      entry.startMinute = bookable.startMinute;
      entry.endMinute = bookable.endMinute;
      sortCalendar();
      return { ok: true, appointment: toAppointment(entry) };
    }

    function cancel(request: CancelRequest): AppointmentResult {
      if (handedOff) return refusals.handedOff();
      const entry = ownEntry(request.appointmentId);
      if ("ok" in entry) return entry;
      // The answer to the first cancellation may have been lost, and what is asked for is already so.
      // Accepted by the Owner's decision of 2026-12-27.
      if (entry.status === "cancelled") return { ok: true, appointment: toAppointment(entry), alreadyCancelled: true };
      const refusal = changeRefusal(entry);
      if (refusal) return refusal;
      entry.status = "cancelled";
      return { ok: true, appointment: toAppointment(entry) };
    }

    function handOff(request: HandOffRequest): HandOffResult {
      if (handedOff) return refusals.handedOff();
      if (!HANDOFF_REASONS.includes(request.reason)) {
        return refusals.invalidRequest(`"${request.reason}" is not a Handoff reason. Use one of: ${HANDOFF_REASONS.join(", ")}.`);
      }
      const summary = request.summary.trim();
      // An emergency is never refused for its inputs (ADR 0001, addendum of 2026-11-27): the
      // colleague needs the emergency and the contact, not the wording.
      if (request.reason === "emergency") return raiseHandoff("emergency", summary === "" ? emptyEmergencySummary : summary);
      // The Appointment id before the summary: whether it is this Customer's is a fact the Front desk
      // decides for certain, and fixing it may mean calling my_appointments, after which the summary
      // is written anew anyway.
      if (request.appointmentId !== undefined && "ok" in ownEntry(request.appointmentId)) {
        return refusals.handoffAppointmentNotFound();
      }
      if (saysNothing(summary)) return refusals.summarySaysNothing();
      return raiseHandoff(request.reason, summary);
    }

    function raiseHandoff(reason: HandoffReason, summary: string): HandOffResult {
      const handoff: Handoff = {
        id: `handoff-${handoffs.length + 1}`,
        contact,
        reason,
        summary,
        raisedAt: readClock().reading,
      };
      handoffs.push(handoff);
      handedOff = true;
      return { ok: true, handoff: { ...handoff } };
    }

    return {
      appointments: () => calendar.filter((entry) => entry.customer.contact === contact).map(toAppointment),
      book,
      move,
      cancel,
      handOff,
    };
  }

  /**
   * Puts one starting Appointment in the calendar after checking every calendar rule except the
   * earliest bookable day. Throws for a broken one: it is a programmer error, not a Refusal.
   */
  function addStartingAppointment(starting: StartingAppointment, position: number): void {
    const problem = (why: string) =>
      new Error(
        `Starting Appointment ${position} (${starting.customer.name || "no name"}, ${starting.serviceId} at ${starting.start}): ${why}.`,
      );
    const name = starting.customer.name.trim();
    if (name === "") throw problem("it needs the Customer's name");
    const contact = normaliseContact(starting.customer.contact);
    if (contact === "") throw problem("it needs a contact");
    const service = serviceById(starting.serviceId);
    if (!service) throw problem(`Service "${starting.serviceId}" is not on the Service list`);
    const technician = technicians.find((candidate) => candidate.id === starting.technicianId);
    if (!technician) throw problem(`Technician "${starting.technicianId}" does not exist`);
    if (!isQualifiedFor(technician, service)) {
      throw problem(`Technician "${technician.id}" lacks the qualification "${service.requiredQualification}" the Service needs`);
    }
    const start = parseLocalDateTime(starting.start);
    if (!start) throw problem(`its start "${starting.start}" cannot be read; write YYYY-MM-DDTHH:MM`);
    const endOfDayMinute = start.minute + service.durationMinutes;
    if (!fitsWorkingHours(technician, start.day, start.minute, endOfDayMinute)) {
      throw problem(`it is outside the working hours of Technician "${technician.id}"`);
    }
    const postcode = normalisePostcode(starting.address.postcode);
    if (postcode === undefined) throw problem(`"${starting.address.postcode}" is not a four-digit Hungarian postcode`);
    if (!isInServiceArea(postcode, setup.serviceArea)) throw problem(`postcode ${postcode} is outside the Service area`);
    if (starting.address.street.trim() === "" || starting.address.city.trim() === "") {
      throw problem("the address needs a street and a city");
    }
    const startMinute = absoluteMinute(start.day, start.minute);
    const endMinute = startMinute + service.durationMinutes;
    const clash = calendar.find(
      (entry) =>
        entry.technicianId === technician.id &&
        !(endMinute + gapMinutes <= entry.startMinute || entry.endMinute + gapMinutes <= startMinute),
    );
    if (clash) {
      // Starting Appointments are numbered in order, so appointment-N is starting Appointment N.
      throw problem(`it overlaps or sits closer than the gap to starting Appointment ${clash.id.slice("appointment-".length)}`);
    }
    calendar.push({
      id: `appointment-${++appointmentCount}`,
      status: "booked",
      serviceId: service.id,
      technicianId: technician.id,
      start: formatLocalDateTime(start.day, start.minute),
      end: formatLocalDateTime(start.day, endOfDayMinute),
      startMinute,
      endMinute,
      customer: { name, contact },
      address: { postcode, city: starting.address.city, street: starting.address.street },
    });
  }

  startingAppointments.forEach((starting, index) => addStartingAppointment(starting, index + 1));
  sortCalendar();

  return {
    company: () => ({
      companyName: setup.companyName,
      services: services.map(copyService),
      technicians: technicians.map((technician) => ({ id: technician.id, name: technician.name })),
      serviceArea: [...setup.serviceArea],
    }),
    listServices: () => services.map(copyService),
    findSlots,
    appointments: () => calendar.map(toAppointment),
    handoffs: () => handoffs.map((handoff) => ({ ...handoff })),
    forCustomer,
  };
}
