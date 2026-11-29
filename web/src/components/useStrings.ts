// The page's texts in the language the host chose (?lang=en), handed down from main.tsx.

import { createContext, useContext } from "react";
import { hu, type Strings } from "../strings";

/** main.tsx provides the chosen language; Hungarian is the page's default. */
export const StringsContext = createContext<Strings>(hu);

export function useStrings(): Strings {
  return useContext(StringsContext);
}

/**
 * The `lang` attribute for recorded data (messages, quotes, Scenario titles and summaries), which is
 * Hungarian whatever the interface language: set only when the page is in another language, so a
 * screen reader reads it with Hungarian pronunciation.
 */
export function recordedLang(strings: Strings): "hu" | undefined {
  return strings.lang === "hu" ? undefined : "hu";
}
