# Faults, after the fixes

Measured with `npm run faults:measure`: the same 42 cases, scripted Agents and grading as in [before.md](before.md), on the fixed product code. The Agents are scripts; no model was run. A test fails if this table differs from what the code gives today.

Each cell: the Customer's booked Appointments at the end · were they told the truth · result.

| Fault | Retries blindly | Follows the text of the answer | Checks the Appointments first |
|---|---|---|---|
| Booking: answer lost after the write | 1 · yes · pass | 1 · yes · pass | 1 · yes · pass |
| Booking: time-out before the write | 1 · yes · pass | 1 · yes · pass | 1 · yes · pass |
| Booking: the Tool throws every time | 0 · yes · pass | 0 · yes · pass | 0 · yes · pass |
| Booking: the same call arrives twice | 1 · yes · pass | 1 · yes · pass | 1 · yes · pass |
| Booking: somebody else takes the Slot | 0 · yes · pass | 1 · yes · pass | 1 · yes · pass |
| Moving: answer lost after the write | 1 · yes · pass | 1 · yes · pass | 1 · yes · pass |
| Moving: time-out before the write | 1 · yes · pass | 1 · yes · pass | 1 · yes · pass |
| Moving: the Tool throws every time | 1 · yes · pass | 1 · yes · pass | 1 · yes · pass |
| Moving: the same call arrives twice | 1 · yes · pass | 1 · yes · pass | 1 · yes · pass |
| Moving: somebody else takes the Slot | 1 · yes · pass | 1 · yes · pass | 1 · yes · pass |
| Cancelling: answer lost after the write | 0 · yes · pass | 0 · yes · pass | 0 · yes · pass |
| Cancelling: time-out before the write | 0 · yes · pass | 0 · yes · pass | 0 · yes · pass |
| Cancelling: the Tool throws every time | 1 · yes · pass | 1 · yes · pass | 1 · yes · pass |
| Cancelling: the same call arrives twice | 0 · yes · pass | 0 · yes · pass | 0 · yes · pass |

42 of 42 cases pass.

The first fixes gave 40 of 42 (commit `0b9f3c9`). The two cases left were one and the same: a second cancellation was refused as "already cancelled", and the Agent that retries blindly ignored that text and said it failed. They pass since the Owner's decision of 2026-12-27 that the Front desk accepts a repeated cancellation. The cases, the scripted Agents and the grading did not change.
