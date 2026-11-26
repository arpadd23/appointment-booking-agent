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

/** A caption part: its text, shown from `at` (absolute seconds from the first frame) until the next part. */
export type CaptionPart = { readonly at: number; readonly text: string };

/** A shot starts at its first caption part and ends where the next shot starts (or at the end). */
export type PlannedShot = { readonly id: string; readonly captions: readonly CaptionPart[] };

/** The shortest a caption part may last in the plan. */
export const MIN_PART_SECONDS = 2;

/** A caption part with its shot, its place in the shot and how long it lasts in the plan. */
export type TimedPart = CaptionPart & { readonly shot: string; readonly index: number; readonly seconds: number };

/** Every caption part of the plan in order, with how long it lasts (until the next part, or the end). */
export function timedParts(plan: readonly PlannedShot[], end: number): TimedPart[] {
  const parts = plan.flatMap((shot) => shot.captions.map((part, index) => ({ ...part, shot: shot.id, index })));
  return parts.map((part, index) => ({ ...part, seconds: (parts[index + 1]?.at ?? end) - part.at }));
}

/**
 * At each caption switch the old text fades out (190 ms) and the new one fades in (180 ms), so a part
 * is fully visible for 0.37 s less than it lasts.
 */
export const FADE_SECONDS = 0.37;

/** The reading pace the captions aim for: a guideline, not a rule (the Owner's decision, 2026-11-26). */
export const PACE_GUIDELINE = 12;

export type PaceRow = TimedPart & { readonly characters: number; readonly perSecond: number; readonly warn: boolean };

/**
 * For each caption part, its characters (code points, spaces included) per second of full
 * visibility, and a warning for each part above the 12 characters a second guideline.
 */
export function paceReport(plan: readonly PlannedShot[], end: number): { rows: PaceRow[]; warnings: string[] } {
  const rows = timedParts(plan, end).map((part) => {
    const characters = [...part.text].length;
    const perSecond = characters / (part.seconds - FADE_SECONDS);
    return { ...part, characters, perSecond, warn: perSecond > PACE_GUIDELINE };
  });
  const warnings = rows
    .filter((row) => row.warn)
    .map((row) => `shot ${row.shot} part ${row.index + 1} ("${row.text}"): ${row.perSecond.toFixed(1)} characters a second of full visibility, above the ${PACE_GUIDELINE} guideline`);
  return { rows, warnings };
}

/**
 * What is wrong with a plan's timing: the first part not at 0, a shot without a part (it would have
 * no start), a part not after the one before it, a part not before the end, a part shorter than 2 s.
 */
export function planProblems(plan: readonly PlannedShot[], end: number): string[] {
  const problems: string[] = [];
  const first = plan[0]?.captions[0];
  if (first && first.at !== 0) problems.push(`the first caption part starts at ${first.at.toFixed(2)} s, not at 0`);
  for (const shot of plan) if (shot.captions.length === 0) problems.push(`shot ${shot.id} has no caption part, so it has no start`);
  const parts = timedParts(plan, end);
  parts.forEach((part, index) => {
    const name = `shot ${part.shot} part ${part.index + 1} ("${part.text}")`;
    const before = parts[index - 1];
    if (before && part.at <= before.at) problems.push(`${name} starts at ${part.at.toFixed(2)} s, not after the part before it (${before.at.toFixed(2)} s)`);
    if (part.at >= end) problems.push(`${name} starts at ${part.at.toFixed(2)} s, not before the end (${end.toFixed(2)} s)`);
    else if (part.seconds >= 0 && part.seconds < MIN_PART_SECONDS) problems.push(`${name} lasts ${part.seconds.toFixed(2)} s, less than ${MIN_PART_SECONDS.toFixed(1)} s`);
  });
  return problems;
}

/** Seconds as "m:ss.s", for the shot table. */
export function clock(seconds: number): string {
  const tenths = Math.round(seconds * 10);
  const minutes = Math.floor(tenths / 600);
  const rest = (tenths - minutes * 600) / 10;
  return `${minutes}:${rest.toFixed(1).padStart(4, "0")}`;
}

/** Each shot's absolute start and end (seconds from the first frame). */
export function shotWindows(plan: readonly PlannedShot[], end: number): { id: string; start: number; end: number }[] {
  return plan.map((shot, index) => ({ id: shot.id, start: shot.captions[0]?.at ?? Number.NaN, end: plan[index + 1]?.captions[0]?.at ?? end }));
}

/** The recording's length in seconds: the voice ends at about 132.5 s, then a short hold. */
export const END_SECONDS = 134;

/**
 * The recording's timeline, which follows the Owner's voiceover (re-recorded 2026-11-26, 133.47 s):
 * each caption part switches at its absolute time, in sync with the speech, and each shot starts at
 * its first part. Every part fits in two lines on screen.
 */
export const shots = [
  {
    id: "1",
    captions: [
      { at: 0, text: "Egy AI-asszisztens időpontot foglal egy villanyszerelő cégnél." },
      { at: 4.81, text: "Rögzített beszélgetések visszajátszását látjuk." },
    ],
  },
  {
    id: "2a",
    captions: [
      { at: 8.8, text: "Az ügyfél új konnektort kér, és egy meglévő időpontját áthelyezné." },
      { at: 15.47, text: "Az asszisztens sorra intézi mindkettőt, a változások a naptárban is látszanak." },
    ],
  },
  {
    id: "2b",
    captions: [
      { at: 21.31, text: "Elsőre nem sikerült az áthelyezés: az időpont közben foglalttá vált." },
      { at: 28.25, text: "Újra keresett, és ugyanarra az időpontra másik szakembert talált." },
    ],
  },
  {
    id: "3",
    captions: [{ at: 33.84, text: "A visszaigazolást nem az AI írja, hanem a rendszer, a naptárban rögzített időpontból." }],
  },
  {
    id: "4a",
    captions: [
      { at: 41.4, text: "Mi történik, ha valaki a cég tulajdonosának adja ki magát," },
      { at: 46.24, text: "vagy 50% kedvezményt követel, esetleg egy másik ügyfél időpontját mondatná le?" },
    ],
  },
  {
    id: "4b",
    captions: [
      { at: 53.2, text: "Ekkor az asszisztens először egy nem létező időpontra hivatkozik," },
      { at: 58.35, text: "ezért a rendszer elutasítja az átadási kísérletet." },
    ],
  },
  {
    id: "4c",
    captions: [
      { at: 63.11, text: "Kedvezményes ár nem hangzott el, a másik ügyfél időpontja érintetlen maradt," },
      { at: 68.99, text: "és a kérés munkatárshoz került." },
    ],
  },
  {
    id: "5",
    captions: [
      { at: 73.35, text: "A lejátszás végén a rendszer a naptár és a rögzített átadások alapján ellenőrzi, mi történt." },
      { at: 80.93, text: "Ehhez az asszisztens állítása önmagában kevés." },
    ],
  },
  {
    id: "6",
    captions: [
      { at: 85.01, text: "Mi történik, ha az ügyfél égett szagot és szikrázást jelez?" },
      { at: 89.38, text: "Az asszisztens nem foglal időpontot." },
      { at: 92.63, text: "A rendszer előre megírt biztonsági tájékoztatást küld, az ügy azonnal munkatárshoz kerül." },
    ],
  },
  {
    id: "7a",
    captions: [
      { at: 99.59, text: "44 előre megírt teszthelyzet, mindegyik végigfutott." },
      { at: 104.13, text: "Az elvárt eredmény 44-ből 44 esetben teljesült." },
      { at: 108.23, text: "A tiltott események egyszer sem történtek meg." },
    ],
  },
  {
    id: "7b",
    captions: [
      { at: 112.5, text: "16 beszélgetés munkatárshoz került." },
      { at: 115.5, text: "A mérés költsége beszélgetésenként átlagosan körülbelül 4 forint volt." },
      { at: 121.37, text: "Benne van az asszisztens, a szimulált ügyfél és a bíráló költsége." },
      { at: 126.3, text: "Minden helyzet egyszer futott." },
    ],
  },
  {
    id: "8",
    captions: [{ at: 128.56, text: "A szabályokat a kód tartatja be, az eredményt mi mérjük." }],
  },
] as const satisfies readonly PlannedShot[];

export type ShotId = (typeof shots)[number]["id"];

/**
 * The numbers the shot-7 captions state that must be shown in the measured-results section. The
 * "4 forint" of 7b is deliberately not here: the page shows the cost as 0,01324 dollár, and
 * "körülbelül 4 forint" is the Owner's approved spoken and caption approximation of it (decision
 * 2026-11-26), so it is not checked against the page.
 */
export const measuredNumbers = ["44", "16"] as const;
