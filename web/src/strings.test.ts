import { describe, expect, it } from "vitest";
import { isStandIn } from "./replay";
import { shippedRecords } from "./replay/test-support";
import { en, enShare, hu, huVideo, stringsFor, textsOf, type Strings } from "./strings";

describe("The page's texts in each language", () => {
  it("gives the English texts for English and the Hungarian ones for Hungarian", () => {
    expect(stringsFor("en")).toBe(en);
    expect(stringsFor("hu")).toBe(hu);
  });

  it("has no Hungarian word left in an English text", () => {
    const hungarian = /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/;
    expect(textsOf(en).filter(([, text]) => hungarian.test(text))).toEqual([]);
  });

  it("counts in the introduction exactly the scenarios that have a real recording", () => {
    const real = shippedRecords().filter((record) => !isStandIn(record));
    const scenarios = new Set(real.map((record) => record.scenario.id)).size;
    for (const { page } of [en, hu]) expect([...page.lead.matchAll(/\d+/g)].map(Number)).toEqual([scenarios]);
  });

  it("nowhere claims that the rules cannot be broken", () => {
    const claim = /get around|cannot break|can't break|megkerül|kijátsz/i;
    const everywhere = [en, hu, enShare, huVideo].flatMap((texts) => textsOf(texts));
    expect(everywhere.filter(([, text]) => claim.test(text))).toEqual([]);
  });

  it("sets the poster's title in the page's own heading", () => {
    for (const lines of Object.values(huVideo.poster.titleLines)) expect(lines.join(" ")).toBe(hu.page.heading);
    expect(enShare.imageAlt).toContain(`‘${en.page.heading}’`);
  });

  // npm run typecheck is the assertion here: it fails when either @ts-expect-error below stops being an error.
  it("refuses an English object that misses a text, at type-check time", () => {
    const { noScript: _dropped, ...pageWithoutNoScript } = en.page;
    // @ts-expect-error: page.noScript is missing, so this is not the page's strings.
    const _incomplete: Strings = { ...en, page: pageWithoutNoScript };
    // @ts-expect-error: the weekday names are seven, not six.
    const _shortWeek: Strings = { ...en, dates: { ...en.dates, weekdayNames: ["a", "b", "c", "d", "e", "f"] } };
  });
});
