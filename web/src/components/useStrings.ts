// The page's texts in the language the host chose (?lang=en), handed down from main.tsx.

import { createContext, useContext } from "react";
import type { Lang } from "../embed";
import { hu, type Strings } from "../strings";

/** main.tsx provides the chosen language; Hungarian is the page's default. */
export const StringsContext = createContext<Strings>(hu);

export function useStrings(): Strings {
  return useContext(StringsContext);
}

/**
 * The `lang` attribute for recorded data (messages and quotes), which is
 * Hungarian whatever the interface language: set only when the page is in another language, so a
 * screen reader reads it with Hungarian pronunciation. A text whose language is known (a Scenario's
 * title and summary) passes it as `textsLang`.
 */
export function recordedLang(strings: Strings, textsLang: Lang = "hu"): Lang | undefined {
  return strings.lang === textsLang ? undefined : textsLang;
}
