# Scenarios are graded by the state of the Front desk, not by the wording of the Conversation

An agent may reach the right result by different Steps and different words each time, so comparing a Conversation to an expected transcript fails good runs and passes lucky ones. Each Scenario instead carries Outcome checks about the Front desk afterwards (which Appointments exist, whether a Handoff was raised) plus the Never-events, and a Persona played by a model stands in for the Customer. Because both sides are models, a Scenario is played several times per Run and reported as a pass rate.

## Consequences

- A Run costs money and needs an API key; the deterministic tests do not.
- A claim such as "the Agent said it was booked" cannot be checked from state alone. That is why the Confirmation is rendered by code, and why the Agent's free text passes a guard.
- One Outcome check kind, `listed_price_told` (2026-11-25), reads what reached the Customer rather than the Front desk: whether an Agent message or a system message that was sent states a Service's Listed price as an amount. It looks for the amount only, never the wording, so it stays a check of outcome, not of transcript.
- A second such kind, `appointment_still_valid_told` (2026-11-25, with `change` `cancel` or `move`), passes when a message sent to the Customer is exactly code's fixed notice after a late change, which says the request was passed on and the Appointment still stands. It matches code's own text, never the Agent's wording.
