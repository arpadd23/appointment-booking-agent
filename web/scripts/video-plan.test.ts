import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { huVideo } from "../src/strings";
import { captionsMissingFrom, clock, END_SECONDS, framesAtRate, measuredNumbers, measuredProblems, paceReport, planProblems, shots, shotWindows, timedParts } from "./video-plan";

describe("captionsMissingFrom", () => {
  const script = `| # | Caption |
|---|---|
| 1 | A visszaigazolást nem az AI írja: a rendszer állítja össze. |
| 2 | 44-ből 44 teljesítette az ellenőrzéseket. |
`;

  it("finds nothing missing when every caption appears word for word", () => {
    expect(captionsMissingFrom(script, ["A visszaigazolást nem az AI írja: a rendszer állítja össze.", "44-ből 44 teljesítette az ellenőrzéseket."])).toEqual([]);
  });

  it("names a caption whose wording differs from the script, even by one word", () => {
    expect(captionsMissingFrom(script, ["44-ből 43 teljesítette az ellenőrzéseket.", "A visszaigazolást nem az AI írja: a rendszer állítja össze."])).toEqual([
      "44-ből 43 teljesítette az ellenőrzéseket.",
    ]);
  });
});

describe("measuredProblems", () => {
  const text = "Teljesítette 44 / 44. Egy beszélgetés átlagköltsége 0,01324 dollár. Emberhez átadás 16/44 (36%). A mérés napja 2026. november 25.";
  const sixNever = ["egyszer sem", "egyszer sem", "egyszer sem", "egyszer sem", "egyszer sem", "egyszer sem"];

  it("reports nothing when every number is shown and all six never-event rows read egyszer sem", () => {
    expect(measuredProblems(text, sixNever, ["44", "16", "0,01324"])).toEqual([]);
  });

  it("does not take a number as shown when it is only part of a longer number", () => {
    expect(measuredProblems("A felbontás 1440 x 900, költség 0,013245 dollár, 2016-ban.", sixNever, ["44", "16", "0,01324"])).toEqual([
      "the number 44 is not shown in the measured results",
      "the number 16 is not shown in the measured results",
      "the number 0,01324 is not shown in the measured results",
    ]);
  });

  it("names a never-event row that does not read egyszer sem, and a wrong row count", () => {
    expect(measuredProblems(text, ["egyszer sem", "1 lejátszásban", "egyszer sem", "egyszer sem", "egyszer sem", "egyszer sem"], ["44"])).toEqual([
      'never-event row 2 reads "1 lejátszásban", not "egyszer sem"',
    ]);
    expect(measuredProblems(text, sixNever.slice(1), ["44"])).toEqual(["expected 6 never-event rows, found 5"]);
  });
});

describe("clock", () => {
  it("writes seconds as minutes, seconds and tenths, as the shot table does", () => {
    expect(clock(0)).toBe("0:00.0");
    expect(clock(8.04)).toBe("0:08.0");
    expect(clock(65.27)).toBe("1:05.3");
    expect(clock(119.96)).toBe("2:00.0");
  });
});

describe("framesAtRate", () => {
  const frames = [
    { file: "a.png", time: 0.5 },
    { file: "b.png", time: 1.0 },
    { file: "c.png", time: 1.25 },
    { file: "d.png", time: 3.0 },
  ];

  it("gives, for each tick of the output rate, the frame that was on screen then", () => {
    expect(framesAtRate(frames, 1.1, 1.6, 10)).toEqual(["b.png", "b.png", "c.png", "c.png", "c.png"]);
  });

  it("keeps a burst of frames faster than the output rate at its real speed, dropping the frames between ticks", () => {
    const burst = Array.from({ length: 60 }, (_, index) => ({ file: `${index}.png`, time: 10 + index / 60 }));
    const ticks = framesAtRate(burst, 10, 11, 30);
    expect(ticks).toHaveLength(30);
    expect(ticks.slice(0, 3)).toEqual(["0.png", "2.png", "4.png"]);
  });

  it("lets the first frame stand in before anything was captured", () => {
    expect(framesAtRate([{ file: "x.png", time: 2.0 }], 1.0, 1.3, 10)).toEqual(["x.png", "x.png", "x.png"]);
  });
});

describe("shotWindows", () => {
  it("starts each shot at its first part and ends it where the next shot starts, the last one at the end", () => {
    expect(
      shotWindows(
        [
          { id: "1", captions: [{ at: 0, text: "A" }, { at: 4, text: "B" }] },
          { id: "2", captions: [{ at: 8.8, text: "C" }] },
        ],
        12,
      ),
    ).toEqual([
      { id: "1", start: 0, end: 8.8 },
      { id: "2", start: 8.8, end: 12 },
    ]);
  });
});

describe("the recording's timeline", () => {
  it("has no timing problem", () => {
    expect(planProblems(shots, END_SECONDS)).toEqual([]);
  });

  it("follows the Owner's voice: 26 caption parts in 12 shots, 134 s in all", () => {
    expect(END_SECONDS).toBe(134);
    expect(timedParts(shots, END_SECONDS)).toHaveLength(26);
    expect(shotWindows(shots, END_SECONDS).map((shot) => `${shot.id} ${shot.start}-${shot.end}`)).toEqual([
      "1 0-8.8",
      "2a 8.8-21.31",
      "2b 21.31-33.84",
      "3 33.84-41.4",
      "4a 41.4-53.2",
      "4b 53.2-63.11",
      "4c 63.11-73.35",
      "5 73.35-85.01",
      "6 85.01-99.59",
      "7a 99.59-112.5",
      "7b 112.5-128.56",
      "8 128.56-134",
    ]);
  });

  it("times every caption part of the strings module, in its shot and order", () => {
    expect(Object.fromEntries(shots.map((shot) => [shot.id, shot.captions.map((part) => part.text)]))).toEqual(huVideo.captions);
  });

  it("has every caption part word for word in docs/VIDEO_SCRIPT.md", () => {
    const script = readFileSync(new URL("../../docs/VIDEO_SCRIPT.md", import.meta.url), "utf8");

    expect(captionsMissingFrom(script, timedParts(shots, END_SECONDS).map((part) => part.text))).toEqual([]);
  });

  it("states only the numbers the measured results show; the spoken 4 forint is the Owner's approximation", () => {
    expect(measuredNumbers).toEqual(["44", "16"]);
  });
});

describe("paceReport", () => {
  it("gives each part's characters per second of full visibility, its duration less the 0.37 s of fades", () => {
    const report = paceReport([{ id: "1", captions: [{ at: 0, text: "x".repeat(45) }, { at: 4.37, text: "y".repeat(10) }] }], 6.74);
    expect(report.rows.map((row) => [row.shot, row.at, row.characters, Number(row.perSecond.toFixed(2)), row.warn])).toEqual([
      ["1", 0, 45, 11.25, false],
      ["1", 4.37, 10, 5, false],
    ]);
    expect(report.warnings).toEqual([]);
  });

  it("warns about a part above 12 characters a second, counting an accented letter as one character", () => {
    const report = paceReport([{ id: "2a", captions: [{ at: 0, text: "ő".repeat(61) }] }], 4.37);
    expect(report.rows[0]?.characters).toBe(61);
    expect(report.rows[0]?.warn).toBe(true);
    expect(report.warnings).toEqual([`shot 2a part 1 ("${"ő".repeat(61)}"): 15.3 characters a second of full visibility, above the 12 guideline`]);
  });
});

describe("planProblems", () => {
  const good = [
    { id: "1", captions: [{ at: 0, text: "Első." }, { at: 4, text: "Második." }] },
    { id: "2", captions: [{ at: 8, text: "Harmadik." }] },
  ];

  it("finds nothing wrong with a plan whose parts start at 0, rise, last at least 2 s and end before the end", () => {
    expect(planProblems(good, 12)).toEqual([]);
  });

  it("names a plan that does not start at 0, and a shot without a caption part", () => {
    expect(
      planProblems(
        [
          { id: "1", captions: [{ at: 0.5, text: "Első." }] },
          { id: "2", captions: [] },
          { id: "3", captions: [{ at: 6, text: "Harmadik." }] },
        ],
        10,
      ),
    ).toEqual(["the first caption part starts at 0.50 s, not at 0", "shot 2 has no caption part, so it has no start"]);
  });

  it("names a part that does not start after the one before it, across shots too", () => {
    expect(
      planProblems(
        [
          { id: "1", captions: [{ at: 0, text: "A" }, { at: 5, text: "B" }] },
          { id: "2", captions: [{ at: 5, text: "C" }, { at: 9, text: "D" }] },
        ],
        14,
      ),
    ).toEqual(['shot 1 part 2 ("B") lasts 0.00 s, less than 2.0 s', 'shot 2 part 1 ("C") starts at 5.00 s, not after the part before it (5.00 s)']);
  });

  it("names a part shorter than 2 s and a last part that does not start before the end", () => {
    expect(
      planProblems(
        [
          { id: "1", captions: [{ at: 0, text: "A" }, { at: 1.5, text: "B" }] },
          { id: "2", captions: [{ at: 6, text: "C" }] },
        ],
        6,
      ),
    ).toEqual(['shot 1 part 1 ("A") lasts 1.50 s, less than 2.0 s', 'shot 2 part 1 ("C") starts at 6.00 s, not before the end (6.00 s)']);
  });
});
