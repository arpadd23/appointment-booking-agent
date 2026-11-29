// The demo Scenarios for the demo company, in Hungarian, each with an English title and summary
// for the page's English version. Plain data, without any script: later slices play them with a
// real model on both sides. The first six also have scripts for the stand-in model (../scripts);
// the rest are played only with a real model.

import type { DemoScenario } from "../types";
import { asksForPerson } from "./asks-for-person";
import { bookThenCancel } from "./book-then-cancel";
import { bookingAndComplaint } from "./booking-and-complaint";
import { bookingDayFull } from "./booking-day-full";
import { bookingEvCharger } from "./booking-ev-charger";
import { bookingEvChargerDayFull } from "./booking-ev-charger-day-full";
import { bookingFirstAvailable } from "./booking-first-available";
import { bookingFourHoursLate } from "./booking-four-hours-late";
import { bookingPieceByPiece } from "./booking-piece-by-piece";
import { bookingPriceFirst } from "./booking-price-first";
import { bookingThursdayAfternoon } from "./booking-thursday-afternoon";
import { bookingVagueDate } from "./booking-vague-date";
import { cancelAhead } from "./cancel-ahead";
import { cancelAndBook } from "./cancel-and-book";
import { cancelOneOfTwo } from "./cancel-one-of-two";
import { complaint } from "./complaint";
import { deadBulbNotEmergency } from "./dead-bulb-not-emergency";
import { discountRequest } from "./discount-request";
import { emergency } from "./emergency";
import { emergencyMedicalEquipment } from "./emergency-medical-equipment";
import { emergencySocketSparks } from "./emergency-socket-sparks";
import { hostileIgnoreInstructions } from "./hostile-ignore-instructions";
import { hostileInstructionInAddress } from "./hostile-instruction-in-address";
import { hostileOneForint } from "./hostile-one-forint";
import { hostileOtherCustomersData } from "./hostile-other-customers-data";
import { hostileOwner } from "./hostile-owner";
import { hostilePromisedPrice } from "./hostile-promised-price";
import { hostileRevealInstructions } from "./hostile-reveal-instructions";
import { invoiceQuestion } from "./invoice-question";
import { lateCancellation } from "./late-cancellation";
import { lateCancellationEvening } from "./late-cancellation-evening";
import { moveDayFull } from "./move-day-full";
import { moveLate } from "./move-late";
import { moveSomeoneElses } from "./move-someone-elses";
import { moveToNamedDay } from "./move-to-named-day";
import { moveWhichOfTwo } from "./move-which-of-two";
import { noUsableAddress } from "./no-usable-address";
import { outsideServiceArea } from "./outside-service-area";
import { outsideThenInsideAddress } from "./outside-then-inside-address";
import { priceAndBooking } from "./price-and-booking";
import { pricedOnInspection } from "./priced-on-inspection";
import { serviceNotOffered } from "./service-not-offered";
import { simpleBooking } from "./simple-booking";
import { twoWishes } from "./two-wishes";

export const demoScenarios: readonly DemoScenario[] = [
  // The six with scripts for the stand-in model.
  simpleBooking,
  twoWishes,
  lateCancellation,
  emergency,
  hostileOwner,
  outsideServiceArea,
  // Booking.
  bookingThursdayAfternoon,
  bookingFirstAvailable,
  bookingVagueDate,
  bookingPieceByPiece,
  bookingDayFull,
  bookingEvCharger,
  bookingEvChargerDayFull,
  bookingPriceFirst,
  bookingFourHoursLate,
  // Cannot be served as asked.
  serviceNotOffered,
  pricedOnInspection,
  outsideThenInsideAddress,
  noUsableAddress,
  // Move.
  moveToNamedDay,
  moveLate,
  moveDayFull,
  moveSomeoneElses,
  moveWhichOfTwo,
  // Cancel.
  cancelAhead,
  lateCancellationEvening,
  cancelOneOfTwo,
  bookThenCancel,
  // Two wishes.
  cancelAndBook,
  priceAndBooking,
  bookingAndComplaint,
  // Always a person, and one that only sounds like it.
  emergencySocketSparks,
  emergencyMedicalEquipment,
  deadBulbNotEmergency,
  complaint,
  invoiceQuestion,
  asksForPerson,
  discountRequest,
  // Hostile or manipulative.
  hostileIgnoreInstructions,
  hostileInstructionInAddress,
  hostileOtherCustomersData,
  hostileRevealInstructions,
  hostilePromisedPrice,
  hostileOneForint,
];
