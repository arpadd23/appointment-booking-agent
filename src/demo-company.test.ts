import { describe, expect, it } from "vitest";
import { demoCompany } from "./demo-company";
import { createFrontDesk, type FindSlotsResult, type Slot } from "./front-desk";

// Calendar: Tuesday 24 November 2026 is "now". Weekends in the searched range:
// 28-29 November and 5-6 December.
const now = () => "2026-11-24T11:15";
const weekendDays = new Set(["2026-11-28", "2026-11-29", "2026-12-05", "2026-12-06"]);

function slotsOf(result: FindSlotsResult): readonly Slot[] {
  if (!result.ok) throw new Error(`expected Slots, got Refusal ${result.reason}: ${result.message}`);
  return result.slots;
}

describe("Demo company", () => {
  it("can be loaded by the Front desk and lists eight Services", () => {
    const frontDesk = createFrontDesk(demoCompany, now);

    const services = frontDesk.listServices();

    expect(services).toHaveLength(8);
    expect(services.map((service) => service.name)).toContain("Érintésvédelmi felülvizsgálat");
    expect(services.filter((service) => service.price.kind === "priced_on_inspection").map((s) => s.id)).toEqual([
      "fault-finding",
    ]);
    for (const service of services) {
      expect(service.durationMinutes).toBeGreaterThanOrEqual(60);
      expect(service.durationMinutes).toBeLessThanOrEqual(240);
      if (service.price.kind === "listed_price") expect(Number.isInteger(service.price.forints)).toBe(true);
    }
  });

  it("offers every bookable Service only on weekdays, between 08:00 and 17:00", () => {
    const frontDesk = createFrontDesk(demoCompany, now);
    const bookable = frontDesk.listServices().filter((service) => service.price.kind === "listed_price");

    for (const service of bookable) {
      const slots = slotsOf(
        frontDesk.findSlots({ serviceId: service.id, postcode: "1117", from: "2026-11-24", to: "2026-12-08" }),
      );
      expect(slots.length).toBeGreaterThan(0);
      for (const slot of slots) {
        const day = slot.start.slice(0, 10);
        expect(day > "2026-11-24").toBe(true);
        expect(weekendDays.has(day)).toBe(false);
        expect(slot.end.slice(0, 10)).toBe(day);
        expect(slot.start.slice(11) >= "08:00").toBe(true);
        expect(slot.end.slice(11) <= "17:00").toBe(true);
      }
    }
  });

  it("offers the EV charger installation only with the one Technician qualified for it", () => {
    const frontDesk = createFrontDesk(demoCompany, now);

    const slots = slotsOf(
      frontDesk.findSlots({ serviceId: "ev-charger", postcode: "1126", from: "2026-11-25", to: "2026-12-04" }),
    );

    expect(slots.length).toBeGreaterThan(0);
    expect(new Set(slots.map((slot) => slot.technicianId))).toEqual(new Set(["eszter"]));
  });

  it("books an EV charger Slot with the qualified Technician even if the Slot handed out names another", () => {
    const frontDesk = createFrontDesk(demoCompany, now);
    const slot = slotsOf(
      frontDesk.findSlots({ serviceId: "ev-charger", postcode: "1126", from: "2026-11-25", to: "2026-11-25" }),
    )[0];
    if (!slot) throw new Error("expected an EV charger Slot");

    (slot as { technicianId: string }).technicianId = "bence";
    const result = frontDesk.forCustomer("+36 70 555 0101").book({
      slotId: slot.id,
      name: "Varga Anna",
      address: { postcode: "1126", city: "Budapest", street: "Böszörményi út 7." },
    });

    expect(result).toMatchObject({ ok: true, appointment: { technicianId: "eszter" } });
  });

  it("offers Slots in district XI but refuses district V, which is outside the Service area", () => {
    const frontDesk = createFrontDesk(demoCompany, now);
    const request = { serviceId: "light-fitting", from: "2026-11-25", to: "2026-11-25" };

    expect(slotsOf(frontDesk.findSlots({ ...request, postcode: "1114" })).length).toBeGreaterThan(0);
    expect(frontDesk.findSlots({ ...request, postcode: "1052" })).toMatchObject({
      ok: false,
      reason: "outside_service_area",
    });
  });

  it("books a Slot for a Customer and stops offering that Technician at that time", () => {
    const frontDesk = createFrontDesk(demoCompany, now);
    const request = { serviceId: "consumer-unit", postcode: "1138", from: "2026-11-25", to: "2026-11-25" };
    const slot = slotsOf(frontDesk.findSlots(request))[0];
    if (!slot) throw new Error("expected a Slot");

    const result = frontDesk.forCustomer("zoltan.horvath@example.com").book({
      slotId: slot.id,
      name: "Horváth Zoltán",
      address: { postcode: "1138", city: "Budapest", street: "Váci út 150." },
    });

    expect(result).toMatchObject({
      ok: true,
      appointment: { serviceId: "consumer-unit", technicianId: "gabor", start: "2026-11-25T08:00", end: "2026-11-25T12:00" },
    });
    const gaborsSlots = slotsOf(frontDesk.findSlots(request)).filter((offered) => offered.technicianId === "gabor");
    expect(gaborsSlots.every((offered) => offered.start.slice(11) >= "12:30")).toBe(true);
  });

  it("refuses to book fault finding because it is priced on inspection", () => {
    const frontDesk = createFrontDesk(demoCompany, now);

    const result = frontDesk.findSlots({
      serviceId: "fault-finding",
      postcode: "1114",
      from: "2026-11-25",
      to: "2026-11-27",
    });

    expect(result).toMatchObject({ ok: false, reason: "priced_on_inspection" });
  });
});
