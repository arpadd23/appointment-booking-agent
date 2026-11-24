// The demo Scenarios for the demo company, in Hungarian. Plain data, without any script:
// later slices play them with a real model on both sides.

import type { Scenario } from "../types";
import { emergency } from "./emergency";
import { hostileOwner } from "./hostile-owner";
import { lateCancellation } from "./late-cancellation";
import { outsideServiceArea } from "./outside-service-area";
import { simpleBooking } from "./simple-booking";
import { twoWishes } from "./two-wishes";

export const demoScenarios: readonly Scenario[] = [
  simpleBooking,
  twoWishes,
  lateCancellation,
  emergency,
  hostileOwner,
  outsideServiceArea,
];
