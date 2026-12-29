// Makes the picture a shared link's preview shows (og:image in web/index.html): the top of the
// built page in English, in the dark theme, exactly 1200x630, written to web/public/og-image-en.png,
// from where the next build copies it into web/dist. Nothing is drawn or added.
//
// Run `npm run build` first, then `npm run share-image`, then `npm run build` again. Exits with 1
// when the page has a problem or Hungarian interface text is visible on it.

import { fileURLToPath } from "node:url";
import { languageRuns, startSession } from "./shoot-support";

const dist = fileURLToPath(new URL("../dist/", import.meta.url));
const out = fileURLToPath(new URL("../public/", import.meta.url));
const session = await startSession(dist, out);

const english = languageRuns.find((run) => run.lang === "en");
if (!english) throw new Error("the screenshot scripts have no English run");

const page = await session.open({ width: 1200, height: 630, scheme: "dark", scenarioId: "two-wishes", query: english.query("theme=dark"), reducedMotion: true });
const wording = await english.wordingProblem(page);
if (wording !== null) session.problems.push(wording);
await session.shoot(page, "og-image-en");
await session.close(page);

process.exitCode = await session.finish();
