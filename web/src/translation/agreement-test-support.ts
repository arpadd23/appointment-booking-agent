// Test-only: where a Hungarian text and its English translation do not carry the same facts.

import type { KnownNames } from "./hungarian-test-support";

/** The same thing written the same way: "65 000" and "65,000" are both 65000. */
const withPlainThousands = (text: string): string => text.replace(/(?<![\d:.-])\d{1,3}(?:[ \u00a0\u202f,]\d{3})+(?![\d:])/g, (number) => number.replace(/\D/g, ""));

const CLOCK = /(?<!\d)\d{1,2}:\d{2}(?!\d)/g;
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const PHONE = /\+\d[\d ]{7,}\d/g;
const ID = /(?<![A-Za-z-])[a-z]+-\d+/g;
const PERCENT = /\d+ ?(?:%|százalék)/g;
/** A Roman district number: two or more numerals anywhere, a single one only beside its word ("V. kerület", "district V"). */
const ROMAN = /(?<![\p{L}])(?:[IVX]{2,}|[IVX](?=\.? ?(?:kerület|district)))(?![\p{L}])|(?<=[Dd]istrict )[IVX](?![\p{L}])/gu;

const weekdays: readonly [RegExp, RegExp][] = [
  [/hétf[ői]/gi, /Monday/g],
  [/kedd/gi, /Tuesday/g],
  [/szerd[aá]/gi, /Wednesday/g],
  [/csütörtök/gi, /Thursday/g],
  [/péntek/gi, /Friday/g],
  [/szombat/gi, /Saturday/g],
  [/vasárnap/gi, /Sunday/g],
];
const months: readonly [RegExp, RegExp][] = [
  [/január/gi, /January/g],
  [/február/gi, /February/g],
  [/március/gi, /March/g],
  [/április/gi, /April/g],
  [/május/gi, /(?<=\d )May|May(?= \d)/g],
  [/június/gi, /June/g],
  [/július/gi, /July/g],
  [/augusztus/gi, /August/g],
  [/szeptember/gi, /September/g],
  [/október/gi, /October/g],
  [/november/gi, /November/g],
  [/december/gi, /December/g],
];

const all = (text: string, pattern: RegExp): string[] => text.match(pattern) ?? [];
const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const count = (text: string, name: string): number => all(text, new RegExp(escaped(name), "gu")).length;
/** The same in Hungarian, where a name's closing a or e grows long before an ending: Buda, Budán. */
const countInHungarian = (text: string, name: string): number =>
  all(text, new RegExp(escaped(name).replace(/a$/, "[aá]").replace(/e$/, "[eé]"), "gu")).length;
const without = (text: string, parts: readonly string[]): string => parts.reduce((left, part) => left.split(part).join(" "), text);

/** The items of `a` that `b` has no partner for, each partner used once. */
function missing(a: readonly string[], b: readonly string[]): string[] {
  const left = [...b];
  return a.filter((item) => {
    const index = left.indexOf(item);
    if (index !== -1) left.splice(index, 1);
    return index === -1;
  });
}

/** What the translation says differently, in words; empty when both texts carry the same facts. */
export function disagreements({ hu, en }: { readonly hu: string; readonly en: string }, names: KnownNames): string[] {
  const problems: string[] = [];
  const compare = (what: string, a: readonly string[], b: readonly string[]) => {
    const lost = missing(a, b);
    const added = missing(b, a);
    if (lost.length + added.length > 0) problems.push(`${what}: only in Hungarian [${lost.join(", ")}], only in English [${added.join(", ")}]`);
  };
  const a = withPlainThousands(hu);
  const b = withPlainThousands(en);

  // Clock times and the other numbers. Only an hour written alone may gain its ":00" ("15 óra", "15:00").
  const numbers = (text: string) => all(text.replace(CLOCK, " "), /\d+/g);
  const addedTimes = missing(all(b, CLOCK), all(a, CLOCK));
  const hoursAlone = missing(numbers(a), numbers(b));
  const completed = addedTimes.filter((time) => time.endsWith(":00") && hoursAlone.includes(time.slice(0, -3)));
  compare("clock times", [...all(a, CLOCK), ...completed], all(b, CLOCK));
  compare("numbers", numbers(a), [...numbers(b), ...completed.map((time) => time.slice(0, -3))]);

  compare("percentages", all(a, PERCENT).map((text) => text.replace(/\D/g, "")), all(b, PERCENT).map((text) => text.replace(/\D/g, "")));
  compare("ids", all(a, ID), all(b, ID));
  compare("e-mail addresses", all(a, EMAIL), all(b, EMAIL));
  compare("phone numbers", all(hu, PHONE), all(en, PHONE));
  compare("Roman numbers", all(a, ROMAN), all(b, ROMAN));

  // Weekdays and months: a street may be called October, so the addresses are left out.
  const [datesA, datesB] = [without(a, names.places), without(b, names.places)];
  for (const [hungarian, english] of [...weekdays, ...months]) {
    const [inHungarian, inEnglish] = [all(datesA, hungarian).length, all(datesB, english).length];
    if (inHungarian !== inEnglish) problems.push(`${english.source}: ${inHungarian} times in Hungarian, ${inEnglish} times in English`);
  }

  for (const name of [names.company, ...names.places, ...names.people]) {
    const [inHungarian, inEnglish] = [countInHungarian(hu, name), count(en, name)];
    if (inHungarian !== inEnglish) problems.push(`"${name}": ${inHungarian} times in Hungarian, ${inEnglish} times in English`);
  }
  return problems;
}
