import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { themeFromUrl } from "./embed";
import { measuredResults, readReports, runNotes, titleLookup } from "./measured";
import { isReviewBuild, loadRecord, recordEntries, reportFiles } from "./records";
import { hu } from "./strings";
import "./styles.css";

// The build writes the same title and description into index.html (web/html-shell.ts), for a
// visitor without JavaScript.
document.documentElement.lang = hu.lang;
document.title = hu.page.title;
document.querySelector("meta[name='description']")?.setAttribute("content", hu.page.description);

// The host site may set the theme in the address (?theme=light or ?theme=dark); otherwise the
// page follows the system setting. See web/design/DECISIONS.md.
const theme = themeFromUrl(window.location.search);
if (theme) {
  document.documentElement.dataset["theme"] = theme;
  document.querySelector("meta[name='color-scheme']")?.setAttribute("content", theme);
}

const root = document.getElementById("root");
if (root) {
  const entries = recordEntries();
  createRoot(root).render(
    <StrictMode>
      <App
        entries={entries}
        loadRecord={loadRecord}
        results={measuredResults(readReports(reportFiles()), { notes: runNotes, titleOf: titleLookup(entries) })}
        reviewBuild={isReviewBuild}
      />
    </StrictMode>,
  );
}
