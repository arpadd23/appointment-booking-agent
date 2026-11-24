// The demo company: a fictional Hungarian electrical contractor doing home visits in Budapest.
// Plain data. Names are invented; any likeness to a real firm or person is accidental.
// Customer-facing text (Service and Technician names) is Hungarian; ids stay English.

import type { CompanySetup, WorkingHours } from "./front-desk";

const mondayToFriday: WorkingHours = {
  monday: { start: "08:00", end: "17:00" },
  tuesday: { start: "08:00", end: "17:00" },
  wednesday: { start: "08:00", end: "17:00" },
  thursday: { start: "08:00", end: "17:00" },
  friday: { start: "08:00", end: "17:00" },
};

export const demoCompany: CompanySetup = {
  companyName: "Fénypont Villanyszerelés Kft.",
  services: [
    {
      id: "extra-socket",
      name: "Új konnektor beszerelése",
      durationMinutes: 60,
      price: { kind: "listed_price", forints: 22000 },
    },
    {
      id: "light-fitting",
      name: "Lámpatest cseréje",
      durationMinutes: 60,
      price: { kind: "listed_price", forints: 15000 },
    },
    {
      id: "rcd-installation",
      name: "Áramvédő kapcsoló (Fi-relé) beépítése",
      durationMinutes: 120,
      price: { kind: "listed_price", forints: 45000 },
    },
    {
      id: "outdoor-lighting",
      name: "Kültéri világítás szerelése",
      durationMinutes: 180,
      price: { kind: "listed_price", forints: 65000 },
    },
    {
      id: "safety-inspection",
      name: "Érintésvédelmi felülvizsgálat",
      durationMinutes: 180,
      price: { kind: "listed_price", forints: 55000 },
      requiredQualification: "safety-inspection",
    },
    {
      id: "consumer-unit",
      name: "Biztosítéktábla cseréje",
      durationMinutes: 240,
      price: { kind: "listed_price", forints: 180000 },
    },
    {
      id: "ev-charger",
      name: "Elektromosautó-töltő telepítése",
      durationMinutes: 240,
      price: { kind: "listed_price", forints: 160000 },
      requiredQualification: "ev-charger-installation",
    },
    {
      id: "fault-finding",
      name: "Hibakeresés",
      durationMinutes: 120,
      price: { kind: "priced_on_inspection" },
    },
  ],
  technicians: [
    {
      id: "gabor",
      name: "Kovács Gábor",
      workingHours: mondayToFriday,
      qualifications: ["safety-inspection"],
    },
    {
      id: "eszter",
      name: "Szabó Eszter",
      workingHours: mondayToFriday,
      qualifications: ["safety-inspection", "ev-charger-installation"],
    },
    {
      id: "bence",
      name: "Tóth Bence",
      workingHours: mondayToFriday,
      qualifications: [],
    },
  ],
  // Budapest districts XI (111x), XII (112x), XIII (113x) and XXII (122x).
  serviceArea: ["111", "112", "113", "122"],
  gapMinutes: 30,
};
