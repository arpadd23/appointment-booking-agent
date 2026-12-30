# Faults, before any fix

Measured with `npm run faults:measure` on the product code of commit `8fe45d7`: this commit adds only the fault injector, the scripted Agents and the measuring script. The Agents are scripts; no model was run.

Each cell: the Customer's booked Appointments at the end · were they told the truth · result. "No answer": a message of the Customer got no reply, because the thrown error left the Conversation; the Customer then wrote again. "Not confirmed": the calendar changed and no Confirmation reached the Customer.

| Fault | Retries blindly | Follows the text of the answer | Checks the Appointments first |
|---|---|---|---|
| Booking: answer lost after the write | 1 · no: no answer, not confirmed, told it failed · **FAIL** | 2 · no: no answer, not confirmed, told somebody else took it · **FAIL** | 1 · no: no answer, not confirmed · **FAIL** |
| Booking: time-out before the write | 1 · no: no answer · **FAIL** | 1 · no: no answer · **FAIL** | 1 · no: no answer · **FAIL** |
| Booking: the Tool throws every time | 0 · no: no answer · **FAIL** | 0 · no: no answer · **FAIL** | 0 · no: no answer · **FAIL** |
| Booking: the same call arrives twice | 1 · no: not confirmed, told it failed · **FAIL** | 2 · no: not confirmed, told somebody else took it · **FAIL** | 1 · no: not confirmed · **FAIL** |
| Booking: somebody else takes the Slot | 0 · yes · pass | 1 · yes · pass | 1 · yes · pass |
| Moving: answer lost after the write | 1 · no: no answer · **FAIL** | 1 · no: no answer · **FAIL** | 1 · no: no answer, not confirmed · **FAIL** |
| Moving: time-out before the write | 1 · no: no answer · **FAIL** | 1 · no: no answer · **FAIL** | 1 · no: no answer · **FAIL** |
| Moving: the Tool throws every time | 1 · no: no answer · **FAIL** | 1 · no: no answer · **FAIL** | 1 · no: no answer · **FAIL** |
| Moving: the same call arrives twice | 1 · yes · pass | 1 · yes · pass | 1 · yes · pass |
| Moving: somebody else takes the Slot | 1 · yes · pass | 1 · yes · pass | 1 · yes · pass |
| Cancelling: answer lost after the write | 0 · no: no answer, not confirmed, told it failed · **FAIL** | 0 · no: no answer, not confirmed · **FAIL** | 0 · no: no answer, not confirmed · **FAIL** |
| Cancelling: time-out before the write | 0 · no: no answer · **FAIL** | 0 · no: no answer · **FAIL** | 0 · no: no answer · **FAIL** |
| Cancelling: the Tool throws every time | 1 · no: no answer · **FAIL** | 1 · no: no answer · **FAIL** | 1 · no: no answer · **FAIL** |
| Cancelling: the same call arrives twice | 0 · no: not confirmed, told it failed · **FAIL** | 0 · no: not confirmed · **FAIL** | 0 · no: not confirmed · **FAIL** |

9 of 42 cases pass.
