// The host site can show the embedded page in English by saying so in the page's address:
// `?lang=en`. Without it, or with any other value, the page is Hungarian. Nothing is stored: the
// address is the only memory, as for the theme.

export type Lang = "hu" | "en";

/** The language the query string asks for; Hungarian unless it asks for English. */
export function langFromUrl(search: string): Lang {
  return new URLSearchParams(search).get("lang")?.trim().toLowerCase() === "en" ? "en" : "hu";
}
