# Coding standards

Rules already decided for this repository, for builders and reviewers. Each rule names its source; the source wins if the two ever disagree. Tags: **[enforced]** a test or tool fails on a breach; **[to automate]** mechanical, not enforced yet.

1. **The core has no hidden inputs.** Non-test files under `src/` do not use the built-in Date, Intl, `process` or a Node-only import; the clock and the time zone are passed in from outside.
   Why: Plays, tests and the demo must be reproducible. Source: `docs/BRIEF.md` (Shape). **[enforced]** by `src/core-purity.test.ts`.

2. **Rules live in the Front desk, not in the prompt.** A Tool call that would break a rule gets a Refusal value with a reason the Agent can read; the Front desk does not throw for rule violations.
   Why: the model reads untrusted Customer messages, so a rule it is asked to keep is not a rule. Source: `docs/adr/0001-rules-live-in-the-front-desk-not-the-prompt.md`, `docs/BRIEF.md` (Shape).

3. **Import the Front desk only through `src/front-desk/index.ts`.** The one exception is `src/front-desk/test-support.ts`, which is test-only.
   Why: the Front desk is a deep module; its internals must stay free to change. Source: `CLAUDE.md` (Layout). **[enforced]** by `src/front-desk-imports.test.ts`.

4. **Every visitor-facing string is in `web/src/strings.ts`,** including the model display names; message templates for Customers stay in one module.
   Exception: a Scenario's `title` and `summary` are demo data, like its Persona, and stay in the Scenario file. They are translated with the English version (the Owner's decision, 2026-11-27).
   Why: the English version is added later by translating one place. Source: `CLAUDE.md` (demo page layout), `docs/BRIEF.md` (The demo).

5. **Recorded data is never edited by hand.** `web/records/`, `reports/` and `comparison/` are written only by the runner and the recorder. The English translations in `web/translations/en/` sit beside the Records and never replace them; each is bound to its Record by sha256, and a test fails when the two part.
   Why: a Record is measured data; an edited Record is a claim. Source: the Owner's decision, 2026-11-24.

6. **Every published number comes from a run report.** The README, the page and the video state counts ("44/44"), never a success rate for real customer traffic or a confidence interval; the one approved approximation is the video's "körülbelül 4 forint".
   Why: the Scenarios were chosen in advance, so results show coverage, not a rate. Source: `web/design/DECISIONS.md` (Measured results), `docs/VIDEO_SCRIPT.md` (captions), `README.md` (Limits). **[to automate]** for the README's test count.

7. **Languages are fixed.** Code, comments and docs are English; interface text, Conversations and demo data are Hungarian. The demo page has an English interface when its address says `?lang=en` (every visitor text in both the `hu` and the `en` object of `web/src/strings.ts`). The recordings are never changed; an English translation layer sits beside them in `web/translations/en/` (the Owner's decision, 2026-12-29).
   Why: the Owner's decisions of 2026-11-24 and 2026-11-27 (the English version). Source: `CLAUDE.md` (Boundaries), `docs/BRIEF.md` (The demo), `web/design/DECISIONS.md` (Language from the host).

8. **Paths in scripts and docs use forward slashes,** and tests sit next to the code as `*.test.ts`.
   Why: backslashes break in shell-written strings on this setup; co-located tests keep a slice in one folder. Source: `CLAUDE.md` (Boundaries, Layout).

9. **A test states what our own code does, once; nothing is written that nobody reads.** A test asserts observable behaviour of this repo's code, not that a mock was called. Shared, generic code is tested once, not again for each entity that uses it. No file or section is written unless the next session or the reviewer will read it.
   Why: tests of mocks and repeated tests cost review time and prove nothing. Source: the Owner's decision, 2026-11-28.
