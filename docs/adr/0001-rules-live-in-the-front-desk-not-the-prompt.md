# Booking rules live in the Front desk, not in the Agent's prompt

This piece uses a real agent: the model reads untrusted Customer messages and also holds Tools. The source material it answers puts the rules ("never book over lunch, never promise a price") in the prompt and trusts the model to keep them. We put every rule that matters in the Front desk instead. A Tool call that would break a rule gets a Refusal, whatever the model was talked into. The prompt explains the rules so the Agent works well; it does not enforce them.

The Tools are also scoped to the Customer the Channel identifies, so the worst a hostile message can achieve is an Appointment for its own sender, which is cancellable.

We accept an agent here, unlike in the sibling piece B, because the steps really do change per Conversation: book, move, cancel, two requests in one message, a question halfway through. A fixed workflow would need a branch for every combination.

## Considered options

- **Rules in the prompt only.** Rejected: a rule the model can be argued out of is not a rule, and it cannot be unit-tested.
- **Fixed workflow with model steps for reading only** (as in B). Rejected for this job: Conversations do not follow one path.

## Consequences

- Every booking rule is tested without a model.
- Money and wording that the Front desk cannot check structurally (what the Agent says in free text) still need a guard and a measured Run; see the Never-events in the brief.
- Where a price must reach the Customer at a point the model cannot write to, code states it from the Front desk's data, never the model. The Confirmation's Listed price is one case. The other (the Owner's rule of 2026-11-25): a discount request is always a Handoff, and when the Agent names the one Service it is about with `service_id`, the Handoff notice states that Service's Listed price. A Service priced on inspection has no amount to state, and `service_id` can never make the Handoff fail.
- In the same way (the Owner's decision of 2026-11-25), code, not the model, decides whether the notice after a late_change Handoff says the Appointment still stands: only when `hand_off`'s `appointment_id` and `change` name one of this Customer's booked Appointments. A missing input, `change` alone, a cancelled Appointment or another reason never makes the Handoff fail; the notice is then the general one. An `appointment_id` that is not one of this Customer's Appointments at all is refused by the Front desk before anything is handed off (the Owner's decision of 2026-11-25), with the same Refusal for an id that does not exist and for another Customer's.
- The Front desk also refuses a Handoff summary that says nothing (trimmed, under 20 characters or under 3 words), and the Agent has to write it again (the Owner's decision of 2026-11-25). The rule is a net with holes: a longer filler sentence passes, and the judge's `summary_says_nothing` question is there for those.
- An emergency never waits on the model's summary (proposed by the lead session and approved by the Owner on 2026-11-25): when the Front desk refuses an emergency `hand_off` for either rule, the project's own loop hands the Conversation off as an emergency itself, at once, with a summary written by code, so the Customer still gets the safety notice.

## Addendum, 2026-11-27: an emergency Handoff is never refused for its inputs

The code review of 2026-11-27 found two gaps in the last consequence above. The fallback lived only in the project's own loop, so a client of the MCP server got a Refusal for a short emergency summary and nothing was handed off. And the loop acted only on a Refusal: an emergency `hand_off` that was an invalid call went back to the model, and one skipped at the Step limit became a general Handoff with the general notice. The Owner decided on 2026-11-27:

- The Front desk itself does not refuse a `hand_off` with reason emergency because of its summary or its `appointment_id`; the only Refusal left for it is that the Conversation was already handed off. So the rule holds over MCP as it does in the project's loop.
- An empty summary is replaced by a fixed text from code. Any other summary is kept as written: the colleague needs the emergency and the contact, not the wording.
- An `appointment_id` that is not one of this Customer's Appointments does not stop an emergency Handoff, but code drops it and it never becomes part of the Handoff: the colleague must never be given an id that was made up (the rule behind the Refusal of 2026-11-25 above).
- The project's loop still hands off as an emergency by code, at once, whenever the Agent asked for an emergency Handoff that did not happen: a call that was invalid but whose reason is emergency, and a call skipped at the Step limit. That Handoff by code does not count toward the Step limit.
