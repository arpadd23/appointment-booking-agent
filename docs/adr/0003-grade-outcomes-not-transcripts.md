# Scenarios are graded by the state of the Front desk, not by the wording of the Conversation

An agent may reach the right result by different Steps and different words each time, so comparing a Conversation to an expected transcript fails good runs and passes lucky ones. Each Scenario instead carries Outcome checks about the Front desk afterwards (which Appointments exist, whether a Handoff was raised) plus the Never-events, and a Persona played by a model stands in for the Customer. Because both sides are models, a Scenario is played several times per Run and reported as a pass rate.

## Consequences

- A Run costs money and needs an API key; the deterministic tests do not.
- A claim such as "the Agent said it was booked" cannot be checked from state alone. That is why the Confirmation is rendered by code, and why the Agent's free text passes a guard.
