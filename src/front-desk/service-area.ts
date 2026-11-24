// Service area matching for four-digit Hungarian postcodes. Internal: not exported from the package.

const POSTCODE = /^\d{4}$/;

/** Returns the postcode in its canonical form ("1114"), or undefined if it is not a Hungarian postcode. */
export function normalisePostcode(postcode: string): string | undefined {
  const trimmed = postcode.trim();
  return POSTCODE.test(trimmed) ? trimmed : undefined;
}

export function isInServiceArea(postcode: string, serviceArea: readonly string[]): boolean {
  return serviceArea.some((prefix) => postcode.startsWith(prefix));
}
