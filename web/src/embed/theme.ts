// The host site has its own light/dark switch, so it can tell the embedded page which theme to use
// in the page's address: `?theme=light` or `?theme=dark`. Without it the page follows the
// system setting. Nothing is stored: the address is the only memory.

export type Theme = "light" | "dark";

/** The theme the query string asks for, or undefined to follow the system setting. */
export function themeFromUrl(search: string): Theme | undefined {
  const value = new URLSearchParams(search).get("theme")?.trim().toLowerCase();
  return value === "light" || value === "dark" ? value : undefined;
}
