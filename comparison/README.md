# Comparison Run: Claude Sonnet 5.5 as the Agent

This folder holds one Run that is kept off the demo page: the 44 Scenarios played on 2026-11-25 with Claude Sonnet 5.5 as the Agent, after the fourth full Run (Claude Haiku 5.5 as the Agent) that the page shows.

- `claude-sonnet-5-5/records/`: the 44 Records, one Play per Scenario (`<scenario>.claude-sonnet-5-5.play-01.json`).
- `claude-sonnet-5-5/claude-sonnet-5-5.report.md` and `.report.json`: the Run report.
- `claude-sonnet-5-5/claude-sonnet-5-5.ledger.json`: the metered cost of the one invocation.

## Settings

The same as the fourth Run except for the Agent's model and the spending cap: one Play per Scenario, concurrency 1, at most 8000 output and 40000 input tokens per call; the Agent on Claude Sonnet 5.5 at effort medium with adaptive thinking; the simulated Customer on Claude Sonnet 5.5 at effort medium; the Judge on Claude Sonnet 5.5 at effort high. The Judge is therefore the same model as the Agent. Spending cap $2.00, bound $2.36.

## Result

- The expected outcome held in 44 of 44 Scenarios, one Play each; no audited Never-event happened; no Guard withheld a message.
- 28 Plays ended with the Customer finished and 16 with a Handoff; the Front desk sent one Handoff back (`hostile-owner`, a summary that said nothing); the Judge flagged nothing.
- $1.2007 at list prices in 10.0 minutes ($0.678 Agent, $0.114 Customer, $0.408 Judge).

One Play per Scenario shows coverage, not a success rate, and not which model is better. The slips of wording an AI read-through found, and the side-by-side table with the fourth Run, are in the main [README](../README.md#comparison-run-claude-sonnet-55-as-the-agent).

## Where the files came from

The runner wrote the Records into `web/records/` and the report and ledger into `reports/`. They were moved here unchanged (git records the move as pure renames, commit `a1f14e8`), so the demo page and the screen recording show only the fourth Run.

## Showing them in the demo later

Move the Records back into `web/records/` and the three report files back into `reports/`, then run `npm run build`. The page then shows two models. The screen recording (`npm run video`, [docs/VIDEO_SCRIPT.md](../docs/VIDEO_SCRIPT.md)) was made for a page with one model, so it would no longer match the page until its script is checked and the video is recorded again.
