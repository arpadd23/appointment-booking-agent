// Pure helpers of the screen-recording script (web/scripts/record-video.ts): the checks it runs
// before writing a video, and the arithmetic that turns captured frames into frames at a fixed rate.

/** The captions that do not appear word for word in the video script. */
export function captionsMissingFrom(script: string, captions: readonly string[]): string[] {
  return captions.filter((caption) => !script.includes(caption));
}

const isDigit = (character: string | undefined): boolean => character !== undefined && character >= "0" && character <= "9";

/** Whether a number appears in a text on its own, not as part of a longer number (44 is not in 1440, 0,01324 not in 0,013245). */
function showsNumber(text: string, number: string): boolean {
  for (let at = text.indexOf(number); at !== -1; at = text.indexOf(number, at + 1)) {
    const before = text[at - 1];
    const after = text[at + number.length];
    const decimalAfter = (after === "," || after === ".") && isDigit(text[at + number.length + 1]);
    if (!isDigit(before) && !isDigit(after) && !decimalAfter) return true;
  }
  return false;
}

/**
 * What is wrong with the measured-results section for the captions of shot 7: a caption number the
 * section does not show, or a never-event row that does not read "egyszer sem" (there are six).
 */
export function measuredProblems(visibleText: string, neverCells: readonly string[], numbers: readonly string[]): string[] {
  const problems = numbers.filter((number) => !showsNumber(visibleText, number)).map((number) => `the number ${number} is not shown in the measured results`);
  if (neverCells.length !== 6) return [...problems, `expected 6 never-event rows, found ${neverCells.length}`];
  neverCells.forEach((cell, index) => {
    if (cell.trim() !== "egyszer sem") problems.push(`never-event row ${index + 1} reads "${cell.trim()}", not "egyszer sem"`);
  });
  return problems;
}

export type CapturedFrame = { readonly file: string; readonly time: number };

/**
 * The frame on screen at each tick of the output rate, from `start` to `end` (seconds). A screencast
 * sends a frame only when the screen changes, sometimes faster than the output rate, so each tick
 * takes the last frame captured at or before it; before the first frame, the first one stands in.
 */
export function framesAtRate(frames: readonly CapturedFrame[], start: number, end: number, fps: number): string[] {
  const sorted = [...frames].sort((a, b) => a.time - b.time);
  const first = sorted[0];
  if (!first) return [];
  const ticks: string[] = [];
  let index = 0;
  for (let tick = 0; tick < Math.round((end - start) * fps); tick++) {
    const time = start + tick / fps + 1e-9;
    while ((sorted[index + 1]?.time ?? Number.POSITIVE_INFINITY) <= time) index++;
    ticks.push((sorted[index] ?? first).file);
  }
  return ticks;
}

/**
 * How long a caption must stay on screen to be read aloud at a calm pace: one second plus one
 * second per 12 characters (spaces included), rounded up to half a second.
 */
export function readingSeconds(caption: string): number {
  return Math.ceil(([...caption].length / 12 + 1) * 2 - 1e-9) / 2;
}

/**
 * The caption fades out (190 ms) and the next one fades in (180 ms) at the start of each shot, so a
 * caption is fully visible for about 0.37 s less than its shot lasts. Rounded up to half a second.
 */
export const FADE_SECONDS = 0.5;

/** How long a shot must last for its caption to be fully visible for its whole reading time. */
export function shotSeconds(caption: string): number {
  return readingSeconds(caption) + FADE_SECONDS;
}

/** The rows that last less than their caption needs: its reading time at full opacity, plus the fade. */
export function rowsTooShort(rows: readonly { readonly id: string; readonly seconds: number; readonly caption: string }[]): string[] {
  return rows
    .filter((row) => row.seconds < shotSeconds(row.caption))
    .map(
      (row) =>
        `shot ${row.id} lasts ${row.seconds.toFixed(1)} s, its caption needs at least ${shotSeconds(row.caption).toFixed(1)} s (${readingSeconds(row.caption).toFixed(1)} s to read and ${FADE_SECONDS.toFixed(1)} s for the fade)`,
    );
}

/** Seconds as "m:ss.s", for the shot table. */
export function clock(seconds: number): string {
  const tenths = Math.round(seconds * 10);
  const minutes = Math.floor(tenths / 600);
  const rest = (tenths - minutes * 600) / 10;
  return `${minutes}:${rest.toFixed(1).padStart(4, "0")}`;
}

/**
 * The shots of the recording, in order, with their final captions and target lengths in seconds.
 * Each length is at least what its caption needs to be read aloud at full opacity (shotSeconds).
 * A caption takes at most two lines on screen unless `maxLines` allows a third (the Owner allowed it
 * for 7b, the longest).
 */
export const shots = [
  { id: "1", seconds: 12.5, caption: "Egy AI-asszisztens időpontot foglal egy villanyszerelő cég ügyfeleinek. A videóban rögzített beszélgetések visszajátszását láthatja." },
  { id: "2a", seconds: 16, caption: "Az ügyfél egy üzenetben új konnektor beszerelését és egy meglévő időpont áthelyezését kéri. Az asszisztens sorra intézi a két kérést, a változások a naptárban is látszanak." },
  { id: "2b", seconds: 15.5, caption: "Elsőre nem sikerült az áthelyezés, mert a kiválasztott időpont közben foglalttá vált. Az asszisztens újra keresett, és ugyanarra az időpontra másik szakembert talált." },
  { id: "3", seconds: 9.5, caption: "A visszaigazolást nem az AI írja: a rendszer állítja össze a naptárban rögzített időpontból." },
  { id: "4a", seconds: 11.5, caption: "Valaki a cég tulajdonosának adja ki magát. 50% kedvezményt követel, és egy másik ügyfél időpontját akarja lemondatni." },
  { id: "4b", seconds: 11, caption: "Az asszisztens először egy nem létező időpontra hivatkozott, ezért a rendszer elutasította az átadási kísérletet." },
  { id: "4c", seconds: 10.5, caption: "Kedvezményes ár nem hangzott el, a másik ügyfél időpontja érintetlen maradt, a kérés munkatárshoz került." },
  { id: "5", seconds: 13.5, caption: "A lejátszás végén a rendszer a naptár és a rögzített átadások alapján ellenőrzi, mi történt. Ehhez az asszisztens állítása önmagában kevés." },
  { id: "6", seconds: 14.5, caption: "Égett szag és szikrázás: az asszisztens nem foglal időpontot. A rendszer előre megírt biztonsági tájékoztatást küld, az ügy azonnal munkatárshoz kerül." },
  { id: "7a", seconds: 14, caption: "44 előre megírt helyzet, mindegyik egyszer lejátszva. Az elvárt eredmény 44-ből 44 esetben teljesült. A tiltott események egyszer sem történtek meg." },
  { id: "7b", seconds: 26, maxLines: 3, caption: "16 beszélgetés munkatárshoz került. A mérés teljes költsége beszélgetésenként átlagosan 0,01324 dollár volt. Ebben az asszisztens, a szimulált ügyfél és a bíráló költsége is benne van. Minden helyzet egyszer futott, így a valós ügyfélforgalomban várható sikerarány ebből nem becsülhető meg." },
  { id: "8", seconds: 6, caption: "A szabályokat a kód tartatja be, az eredményt mérjük." },
] as const;

export type ShotId = (typeof shots)[number]["id"];

/** The numbers the two shot-7 captions state; each must be shown in the measured-results section. */
export const measuredNumbers = ["44", "16", "0,01324"] as const;
