// The 95% Wilson score interval for a pass rate: with this many plays, where the true rate
// most likely lies. Unlike the plain "rate plus or minus" interval it stays inside 0 to 1 and
// is sensible for few plays and for rates near 0% or 100%.

const Z_95 = 1.959964;

export type Interval = { readonly low: number; readonly high: number };

/** null when nothing was played. */
export function wilsonInterval(passed: number, played: number, z = Z_95): Interval | null {
  if (!Number.isInteger(passed) || !Number.isInteger(played) || passed < 0 || played < 0 || passed > played) {
    throw new Error(`A pass rate needs 0 <= passed <= played, got ${passed} of ${played}.`);
  }
  if (played === 0) return null;
  const rate = passed / played;
  const zz = z * z;
  const denominator = 1 + zz / played;
  const centre = (rate + zz / (2 * played)) / denominator;
  const half = (z * Math.sqrt((rate * (1 - rate)) / played + zz / (4 * played * played))) / denominator;
  return { low: Math.max(0, centre - half), high: Math.min(1, centre + half) };
}
