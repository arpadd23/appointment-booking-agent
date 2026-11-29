import { describe, expect, it } from "vitest";
import { en, hu, stringsFor, textsOf, type Strings } from "./strings";

describe("The page's texts in each language", () => {
  it("gives the English texts for English and the Hungarian ones for Hungarian", () => {
    expect(stringsFor("en")).toBe(en);
    expect(stringsFor("hu")).toBe(hu);
    expect(stringsFor("en").lang).toBe("en");
    expect(stringsFor("hu").lang).toBe("hu");
  });

  it("has no Hungarian word left in an English text", () => {
    const hungarian = /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/;
    expect(textsOf(en).filter(([, text]) => hungarian.test(text))).toEqual([]);
  });

  it("refuses an English object that misses a text, at type-check time (npm run typecheck)", () => {
    const { noScript: _dropped, ...pageWithoutNoScript } = en.page;
    // @ts-expect-error: page.noScript is missing, so this is not the page's strings.
    const incomplete: Strings = { ...en, page: pageWithoutNoScript };
    // @ts-expect-error: the weekday names are seven, not six.
    const shortWeek: Strings = { ...en, dates: { ...en.dates, weekdayNames: ["a", "b", "c", "d", "e", "f"] } };
    expect([incomplete, shortWeek]).toHaveLength(2);
  });
});
