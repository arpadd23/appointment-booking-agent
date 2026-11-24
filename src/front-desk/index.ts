// The Front desk's public interface. Everything other code may use is exported here;
// the calendar arithmetic behind it is not.
export { createFrontDesk } from "./front-desk";
export type {
  Address,
  Appointment,
  BookRequest,
  BookResult,
  Clock,
  CompanySetup,
  Customer,
  DailyHours,
  FindSlotsRequest,
  FindSlotsResult,
  FrontDesk,
  LocalDate,
  LocalDateTime,
  Price,
  Refusal,
  RefusalReason,
  Service,
  Slot,
  Technician,
  TimeOfDay,
  Weekday,
  WorkingHours,
} from "./types";
