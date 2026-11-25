import { describe, expect, it } from "vitest";
import { captionsMissingFrom, clock, framesAtRate, measuredProblems, readingSeconds, rowsTooShort, shots, shotSeconds } from "./video-plan";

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

describe("readingSeconds", () => {
  it("gives one second plus a second per 12 characters, spaces included, rounded up to half a second", () => {
    expect(readingSeconds("x".repeat(53))).toBe(5.5);
    expect(readingSeconds("x".repeat(115))).toBe(11);
    expect(readingSeconds("x".repeat(120))).toBe(11);
    expect(readingSeconds("x".repeat(264))).toBe(23);
  });

  it("counts an accented Hungarian letter as one character", () => {
    expect(readingSeconds("ő".repeat(6) + " ".repeat(6))).toBe(2);
  });
});

describe("shotSeconds", () => {
  it("adds half a second for the caption's fade to its reading time, so the text is fully visible for the whole reading time", () => {
    expect(shotSeconds("x".repeat(115))).toBe(11.5);
    expect(shotSeconds("x".repeat(53))).toBe(6);
  });
});

describe("rowsTooShort", () => {
  it("names each row whose fully visible caption is on screen for less than its reading time", () => {
    const rows = [
      { id: "1", seconds: 11.5, caption: "x".repeat(115) },
      { id: "2", seconds: 5.5, caption: "x".repeat(53) },
    ];
    expect(rowsTooShort(rows)).toEqual(["shot 2 lasts 5.5 s, its caption needs at least 6.0 s (5.5 s to read and 0.5 s for the fade)"]);
  });
});

describe("the shot plan", () => {
  it("gives every caption at least the time it needs to be read aloud", () => {
    expect(rowsTooShort(shots)).toEqual([]);
  });
});
