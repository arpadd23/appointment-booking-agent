# A: Booking agent

A portfolio piece: an AI agent that books, moves and cancels home-visit appointments for a small service company, with enforced limits and measured results. Start with [docs/BRIEF.md](docs/BRIEF.md), then [GLOSSARY.md](GLOSSARY.md) and [docs/adr/](docs/adr/).

## How work is run here

The Owner set this method on 2026-11-24.

- **The main session is the brain.** It designs, writes a brief for each slice, reviews the result and talks to the Owner. It does not write production code itself.
- **Builders are Opus 5.5 subagents.** Spawn them with the Agent tool and `model: "opus"`, one slice each. A builder knows only what its brief says, so name the files to read, the slice's goal, what done looks like, and what is out of scope.
- **Test first.** Builders load `mattpocock-skills:tdd` and work red, green, refactor. A slice is done when its tests pass and the brain has run them itself and read the diff. A builder's report is a claim, not proof.
- **Coding standards.** The decided rules are in [CODING_STANDARDS.md](CODING_STANDARDS.md). Name it in every builder brief; the Standards review checks against it.
- **Grill before guessing.** If a business rule is unclear or looks wrong, ask the Owner with `mattpocock-skills:grilling` instead of picking silently. Update GLOSSARY.md the moment a term is settled.
- **Lanes (the Owner's decision, 2026-11-28; the light lane without a GO since 2026-11-29).** Before each piece of work, name a lane in one sentence. In the light lane no GO is asked. In the standard and full lanes an approved ticket or spec is the GO: build without asking again, decide the implementation details yourself and list them in the final report; ask before the build only if no approved ticket or spec exists, or the decision would change what the product does or contradict the spec.
  - **Light**, when all of these hold: at most two source files; no new Owner decision, and no change to the spec, the glossary or an ADR; no shared interface, data model or recorded data touched; about an hour or less. The work is not light if you are unsure of the lane, if it touches the push gate or the checking tools, or if it deletes anything outside the repo. How it runs: name the lane in one sentence and state 1-3 "done when" lines, then build without waiting for a GO; one builder with a short brief; the brain runs the affected tests and reads the diff once; local commit; report to the Owner at the end. No grilling, no spec, no ticket, no two-axis code review.
  - **Standard and full:** the method above, unchanged. The existing tickets are standard work.
  - **Stepping up:** if a light piece needs an Owner decision, would change the spec, or its fix fails twice, stop; it becomes standard work. An unclear business rule is never light: "Grill before guessing" still applies.
  - The Boundaries section holds in every lane.
- **Measured line (the Owner's decision, 2026-11-28).** When a ticket in `.scratch/publikalas/issues/` closes, add a `**Measured:**` line under its `**Status:**` line: lane · number of sessions · time of the first and the last commit · fix commits after the review · questions put to the Owner during the build. A ticket's slice is committed once the brain has run the tests and read the diff, before the review, so the review's fixes are commits of their own. Commit times and fix commits come from git; the sessions and the questions are written by the session that closes the ticket, never estimated later. Light work needs no extra line.

## Boundaries

- Work only inside this repository. A sibling project is developed in parallel in its own folder; never read or write outside this repository, to avoid collisions.
- Commit each slice locally as soon as the brain has verified it (tests run and diff read), before the next builder starts. Never run `git push` directly: a push goes only through the Owner's push gate (`safe-push.ps1`, read-only preflight first), from a `feat/*`-style branch, and only after the Owner's separate approval for that push. The remote is `origin` (`arpadd23/appointment-booking-agent`).
- No real customer data and no secrets in the repo. The API key lives in a file outside the repository that only the Owner provides; the runner loads it with `--key-file <path>`. It is deliberately not in the environment. Never read, list or copy that file, and never put the key into the chat, the repo or the environment.
- Talk to the Owner in Hungarian. Code, comments and docs are English. Interface text, Conversations and demo data are Hungarian (the Owner's decision, 2026-11-24); the demo page also has an English version with `?lang=en` (2026-11-27). The recordings themselves are never changed; an English translation layer sits beside them in `web/translations/en/` (the Owner's decision, 2026-12-29).
- Write paths with forward slashes in scripts and docs.

## Commands

Run from the repository root. npm only (pnpm is not installed); Node 26.

Gotcha (measured 2026-11-24): in Git Bash on Windows, enter the repository with its drive-letter path (`cd C:/<path>`), not the `/c/<path>` form. From the `/c/...` form every Vitest suite fails with "Cannot read properties of undefined (reading 'config')" and "no tests"; the same code passes from `C:/...` and from PowerShell. Pinning `root` in `vitest.config.ts` did not help. Cause not confirmed. The lead session could not reproduce it the same day (`npm test` passed 73 of 73 from the `/c/...` form in the Bash tool), so it may depend on which shell started Bash; `C:/...` is the safe form.

- `npm install`: install the dependencies (`@anthropic-ai/sdk`, `@modelcontextprotocol/sdk`) and the dev dependencies (typescript, vitest, @types/node; for the demo page vite, react, react-dom, @vitejs/plugin-react, their types, tsx and playwright).
- `npm test`: run every Vitest test once (`vitest run`, not watch mode), the core's, `runner/`, `mcp/`, `scripts/` and the demo page's (`web/src/**/*.test.ts`, `web/scripts/**/*.test.ts` and `web/*.test.ts`).
- `npm run test:recorded`: run only the tests of the 44 recorded Plays (`src/scenarios/recorded-*.test.ts`), each test's title printed; it fails if no file matches.
- `npm run typecheck`: type-check everything with `tsc --noEmit` (strict, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`): first the core, `scripts/`, `runner/` and `mcp/`, then `web/` with its own `web/tsconfig.json`.
- `npm run check:readme`: run the whole suite and fail if any test count in README.md differs from the measured total (`--readme <file>` and `--results <vitest json>` for a counter-test). Run it after any change that adds or removes tests, and update the README numbers from its output.
- On GitHub, `.github/workflows/checks.yml` runs on every pull request and every push to `main`, as two jobs: `recorded-cases` (`npm run test:recorded`) and `checks` (typecheck, the whole suite once, then `check:readme` on that run's report). No model is called and no secret is used.
- `npm run check:history`: scan the whole git history (`git log --all -p`) for email addresses (except the GitHub noreply forms, the GitHub and Anthropic noreply addresses, the example domains, one named address, and the named findings in `scripts/history-exceptions.ts`), user-folder paths and key patterns; prints each finding (keys masked) and PASSED or FAILED on its own last line, exit code 1 on FAILED or when no commit was examined. `--repo <path>` checks another repository.
- `npx vitest run src/front-desk`: run the tests of one folder or file.
- `npx vitest`: watch mode while working.

The demo page (`web/`, Vite + React; replays `ScenarioRecord` JSON, ADR 0002):

- `npm run records:standin`: play every demo Scenario that has a script with the scripted stand-in and write `web/records/<id>.standin.json`. The page shows a "development data" notice for these. Real records go into `web/records/` under the runner's names (`<scenario>.<model>.play-NN.json`). At build time `web/vite-data.ts` puts only a small index of them (title and summary in Hungarian and English, tags, model, passed) into the page's script; each record becomes its own chunk, loaded when a visitor opens it. Run reports are read from `reports/*.report.json`; without one the results section is absent.
- `npm run dev`: dev server at http://localhost:5173/.
- `npm run build`: static build into `web/dist/`, relative asset paths, so it works from any subfolder.
- `npm run preview`: serve the build at http://localhost:4173/.
- `npm run screenshots`: after a build, serve `web/dist/` under a subfolder path, take the review screenshots into `web/screenshots/` (desktop 1440, phone 360 and 390, light and dark), in Hungarian and again in English (`?lang=en`, files `en-*.png`), and fail on any request to another origin, any stored cookie or storage, a console error, a document or text box wider than the screen, a first conversation line below the first screen, a mouse wheel over a pane that does not scroll the page once the pane is at its end, a missing or wrong link back to the portfolio, or a heading, measured result, its caveat (fictional company, no real customers) or link to the case study that is not on the first screen; on the Hungarian page also on an internal English term in the visible text or a translation file fetched, on the English page on a wrong `lang` or title, on Hungarian interface text, Scenario title or summary left visible, on Hungarian left in the translated recording (but for names), or on a switch to the original that loses the position or the choice.
- `npm run screenshots:review`: the same checks on a review build with ARTIFICIAL data (44 Scenarios x 3 models x 3 plays, relabelled stand-in plays, and reports made by the runner's report code with made-up dollars). The data and its build live in a temporary folder outside the repository (`DEMO_REVIEW_DATA`; `web/vite.config.ts` refuses a folder inside it), the page shows a notice that the data is artificial, screenshots go to `web/screenshots/review-*.png` and `review-en-*.png`, and the folder is deleted at the end (`-- --keep` keeps it). It never touches `web/records`, `reports/` or `web/dist`.
- `npm run share-image`: after a build, take the picture of a shared link's preview (`web/public/og-image-en.png`, 1200x630) from the English page; build again to ship it.
- A host site sets the page's theme in its address: `?theme=light` or `?theme=dark` (otherwise the system setting), and its language with `?lang=en` (otherwise Hungarian; the English texts are the `en` object in `web/src/strings.ts`, of the same type as `hu`). Nothing is stored.

The MCP server (`mcp/`, the Agent's Tools for another MCP client; read `mcp/README.md`):

- `node mcp/start.mjs --contact <contact> [--calendar <file>]`: start the stdio server for one Customer. The contact can come from `BOOKING_CUSTOMER_CONTACT` and the file from `BOOKING_CALENDAR_FILE` instead. Do not start it through `npm run`: npm writes its own lines to standard output and breaks the protocol.
- `npx vitest run mcp`: its tests. One of them starts the real process.

Demo page layout: the pure replay logic is `web/src/replay/` (public interface `web/src/replay/index.ts`, no React), the measured-results logic `web/src/measured/`, the host's address options `web/src/embed/`; every visitor-facing string is in `web/src/strings.ts`, including the model display names (`hu.models`); the featured Scenarios are listed in `web/src/replay/featured.ts` and the model order in `modelPreference` (`web/src/replay/catalogue.ts`); components are in `web/src/components/`, design notes in `web/design/`. The English page shows the recordings in translation: `web/translations/en/` holds one file per Record on the page, bound to it by name and sha256, and `web/src/translation/` puts its texts into the Record; a switch above the conversation shows the Hungarian original. Each translation is its own chunk, loaded only on the English page. `web/src/translation/translations.committed.test.ts` checks every file against its Record: a changed or new Record on the page needs its translation too.

Layout: the Front desk is in `src/front-desk/`, and its public interface is `src/front-desk/index.ts`; import only from there. The demo company setup is `src/demo-company.ts`. Tests sit next to the code as `*.test.ts`; shared test setups and helpers are in `src/front-desk/test-support.ts` (test-only). `src/core-purity.test.ts` fails if any non-test file under `src/` uses the built-in Date, Intl, `process` or a Node-only import.

## Agent skills

### Issue tracker

Local markdown under `.scratch/` (not committed). See `docs/agents/issue-tracker.md`.

### Triage labels

The five default role strings, written on a `Status:` line in each issue file. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the root. See `docs/agents/domain.md`.
