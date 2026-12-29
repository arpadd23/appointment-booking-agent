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
 * The `lang` attribute of a text in `textsLang`: set only when the page is in another language, so a
 * screen reader reads Hungarian text on the English page with Hungarian pronunciation.
 */
export function recordedLang(strings: Strings, textsLang: Lang): Lang | undefined {
  return strings.lang === textsLang ? undefined : textsLang;
}

/** The language the shown record's texts are in: Hungarian as recorded, English in translation (App.tsx). */
export const RecordTextsContext = createContext<Lang>("hu");

/** The `lang` attribute for the shown record's texts: messages, quotes and raw data. */
export function useRecordTextsLang(): Lang | undefined {
  return recordedLang(useStrings(), useContext(RecordTextsContext));
}
