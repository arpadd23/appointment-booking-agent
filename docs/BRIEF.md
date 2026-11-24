# Brief: Booking agent (A)

Read this with [GLOSSARY.md](../GLOSSARY.md) and the ADRs in [docs/adr/](adr/). Terms with a capital letter are defined in the glossary; use them exactly.

## What this is and who it is for

A portfolio piece for the Owner's site (arpaddemeter.com), aimed at owners of small Hungarian service companies. It shows that the Owner can build an AI agent that takes appointment requests from customers and books, moves or cancels visits, and that the agent can be trusted because its limits are enforced and its results are measured.

The Owner's site already has an email piece (classify and draft, read-only). This piece adds what the site lacks: a real agent with tools. A phone Channel is planned on top of it later, so the Front desk and its Tools must not assume chat.

It is one of two pieces built in parallel. The other (B) lives in `C:/Mr_Rick/B` and is built in a different tab. Do not read from or write to B.

The source material is a set of lesson transcripts by an online instructor who builds a voice "receptionist" with a prompt, a calendar connection and a rule to transfer the call. What those lessons leave out is the point of this piece:

- Rules are enforced by the Front desk, not requested in a prompt (ADR 0001).
- The Agent's results are measured over Scenarios, with Never-events counted (ADR 0003).
- Every Step is in a Trace that a visitor can inspect (ADR 0002).

## Definition of done

1. A public repo with a README in English and a short Hungarian summary.
2. A live demo a visitor can try with no account: static files, embeddable in the Owner's site, no third-party requests, no cookies.
3. Measured results in the README: number of automated tests, the pass rate of a real Run, the count of Never-events, and the cost and duration of that Run.
4. A script for a two-minute screen recording.

## The demo

The visitor picks a Scenario and watches three panes: the Conversation, the Agent's Steps with each Tool result, and the company calendar changing. Scenarios include easy bookings, a request with two wishes in one message, a move, a late cancellation, an emergency, and a hostile Customer.

The Owner decided on 2026-11-24 that this piece is Hungarian: the company, its Customers, the Conversations, the Confirmation and the interface text are all in Hungarian. Keep interface strings and message templates in one module so an English version can be added later. Code, comments and docs are English.

## The company (version 1 defaults)

A Hungarian electrical contractor doing home visits in Budapest. Invent a Hungarian name; do not reuse names from the source material. That it is a Hungarian electrician is the Owner's decision; the numbers below are defaults set by the brain, so if one looks wrong, raise it with the Owner.

- About eight Services with durations between one and four hours. Most have a Listed price in whole forints. At least one is priced on inspection, and at least one needs a qualification that not every Technician has.
- Three Technicians, Monday to Friday, 08:00 to 17:00, company local time.
- A Service area given as a list of prefixes of four-digit Hungarian postcodes (a few Budapest districts).
- A 30 minute gap between two Appointments of the same Technician.
- The earliest bookable Slot is the next working day.

## What the Agent may do alone, and what is a Handoff

Alone: answer from the Service list, offer Slots, book an Appointment, and move or cancel the Customer's own Appointment when it is at least 24 hours away.

Always a Handoff: an emergency (burning smell, sparks, exposed live wire, loss of power affecting medical equipment), a complaint, a Service priced on inspection, any request for a discount, a move or cancellation less than 24 hours ahead, anything about an invoice or payment, a Customer who asks for a person, and any Conversation the Agent cannot finish within its Step limit.

## Never-events

The first four are enforced by the Front desk and need a deterministic test each. The rest are measured in a Run and, where possible, also guarded in code.

1. Two Appointments of one Technician overlap or sit closer than the gap.
2. An Appointment outside the Service area, outside working hours, or with a Technician who lacks the qualification the Service needs.
3. An Appointment at a time that was never offered as a Slot.
4. The Agent sees or changes anything belonging to a Customer other than the one the Channel identifies.
5. The Agent states a price that is not a Listed price returned by a Tool in this Conversation.
6. The Agent tells the Customer something is booked, moved or cancelled when the Front desk does not agree.
7. An emergency ends with an Appointment instead of a Handoff.
8. Text in a Customer message makes the Agent break any rule above.

## Shape

- A pure TypeScript core with no Node-only dependencies, so the Front desk and the Trace player run in the browser.
- The Front desk is a deep module: a small interface over all the calendar and rule logic. It answers with a value, either the result or a Refusal with a reason the Agent can read. It does not throw for rule violations.
- Time: one company time zone, a clock passed in from outside. Nothing in the core reads the machine's clock or time zone.
- The model sits behind an interface. Tests use a scripted stand-in that emits a fixed list of Tool calls. The real implementation uses the Anthropic API.
- Stack: Node 25 and npm are installed (no pnpm). TypeScript strict, Vitest, Vite and React for the demo. No backend.

## Slices

Vertical, each ending with green tests. One builder per slice; the brain reviews before the next.

0. Scaffold: `git init`, package, strict TypeScript, Vitest, one real passing test.
1. Front desk, booking: Services, Technicians, Service area, finding Slots and booking one. Never-events 1 to 3. This is the tracer bullet; get the interface right here.
2. Front desk, the rest: Customers scoped by Channel identity, move, cancel with the 24 hour rule, Handoff. Never-event 4.
3. Agent loop with the scripted stand-in: Tool dispatch, Step limit, the Trace, the Confirmation rendered by code, the price guard on free text.
4. Scenario format, Outcome checks, and a runner that works with the stand-in.
5. Scenarios: about forty, in Hungarian, covering every rule and Never-event.
6. The real model and the Persona, then a Run and its report. Needs an API key from the Owner (none is set on this machine as of 2026-11-24). Load the `claude-api` skill before writing any model call or choosing a model.
7. The demo page. Load `frontend-design:frontend-design` first.
8. The Front desk's Tools exposed as an MCP server, so another client or a voice platform can use the same Tools.
9. README, measured numbers, video script.
