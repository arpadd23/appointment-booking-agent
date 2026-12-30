import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { StringsContext } from "./components/useStrings";
import { langFromUrl, themeFromUrl } from "./embed";
import { measuredResults, readReports, runNotes, titleLookup } from "./measured";
import { hasTranslation, isReviewBuild, loadRecord, loadTranslation, recordEntries, reportFiles } from "./records";
import { stringsFor } from "./strings";
import "./styles.css";

// The host site may ask for English in the address (?lang=en); otherwise the page is Hungarian.
// The build writes the Hungarian title and description into index.html (web/html-shell.ts), for a
// visitor without JavaScript; here they follow the chosen language, as does the page's lang.
const strings = stringsFor(langFromUrl(window.location.search));
document.documentElement.lang = strings.lang;
document.title = strings.page.title;
document.querySelector("meta[name='description']")?.setAttribute("content", strings.page.description);

// The host site may set the theme in the address (?theme=light or ?theme=dark); otherwise the
// page follows the system setting. See web/design/DECISIONS.md.
const theme = themeFromUrl(window.location.search);
if (theme) {
  document.documentElement.dataset["theme"] = theme;
  document.querySelector("meta[name='color-scheme']")?.setAttribute("content", theme);
}

const root = document.getElementById("root");
if (root) {
  const entries = recordEntries(strings.lang);
  createRoot(root).render(
    <StrictMode>
      <StringsContext.Provider value={strings}>
        <App
          entries={entries}
          loadRecord={loadRecord}
          hasTranslation={hasTranslation}
          loadTranslation={loadTranslation}
          results={measuredResults(readReports(reportFiles()), strings, { notes: runNotes, titleOf: titleLookup(entries) })}
          reviewBuild={isReviewBuild}
        />
      </StringsContext.Provider>
    </StrictMode>,
  );
}
