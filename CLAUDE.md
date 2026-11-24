# A: Booking agent

A portfolio piece: an AI agent that books, moves and cancels home-visit appointments for a small service company, with enforced limits and measured results. Start with [docs/BRIEF.md](docs/BRIEF.md), then [GLOSSARY.md](GLOSSARY.md) and [docs/adr/](docs/adr/).

## How work is run here

The Owner set this method on 2026-11-24.

- **The main session is the brain.** It designs, writes a brief for each slice, reviews the result and talks to the Owner. It does not write production code itself.
- **Builders are Opus 5.5 subagents.** Spawn them with the Agent tool and `model: "opus"`, one slice each. A builder knows only what its brief says, so name the files to read, the slice's goal, what done looks like, and what is out of scope.
- **Test first.** Builders load `mattpocock-skills:tdd` and work red, green, refactor. A slice is done when its tests pass and the brain has run them itself and read the diff. A builder's report is a claim, not proof.
- **Grill before guessing.** If a business rule is unclear or looks wrong, ask the Owner with `mattpocock-skills:grilling` instead of picking silently. Update GLOSSARY.md the moment a term is settled.

## Boundaries

- Work only inside `C:/Mr_Rick/A`. `C:/Mr_Rick/B` belongs to another tab that is running at the same time; reading or writing there causes collisions.
- Git is local. Commit only when the Owner asks. Never push; the Owner's global rules route every push through a gate.
- No real customer data and no secrets in the repo. An API key comes from the environment and only the Owner can provide it.
- Talk to the Owner in Hungarian. Code, comments and docs are English. Interface text, Conversations and demo data are Hungarian (the Owner's decision, 2026-11-24).
- Write paths with forward slashes in scripts and docs.

## Commands

Run from `C:/Mr_Rick/A`. npm only (pnpm is not installed); Node 25.

Gotcha (measured 2026-11-24): in Git Bash, enter the folder as `cd C:/Mr_Rick/A`, not `cd /c/Mr_Rick/A`. From the `/c/...` form every Vitest suite fails with "Cannot read properties of undefined (reading 'config')" and "no tests"; the same code passes from `C:/...` and from PowerShell. Pinning `root` in `vitest.config.ts` did not help. Cause not confirmed. The lead session could not reproduce it the same day (`npm test` passed 73 of 73 from `/c/Mr_Rick/A` in the Bash tool), so it may depend on which shell started Bash; `C:/...` is the safe form.

- `npm install`: install the dev dependencies (typescript, vitest, @types/node).
- `npm test`: run every Vitest test once (`vitest run`, not watch mode).
- `npm run typecheck`: type-check everything with `tsc --noEmit` (strict, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`).
- `npx vitest run src/front-desk`: run the tests of one folder or file.
- `npx vitest`: watch mode while working.

Layout: the Front desk is in `src/front-desk/`, and its public interface is `src/front-desk/index.ts`; import only from there. The demo company setup is `src/demo-company.ts`. Tests sit next to the code as `*.test.ts`; shared test setups and helpers are in `src/front-desk/test-support.ts` (test-only). `src/core-purity.test.ts` fails if any non-test file under `src/` uses the built-in Date, Intl, `process` or a Node-only import.
