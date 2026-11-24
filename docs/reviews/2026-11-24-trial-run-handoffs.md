# Review: the 18 Handoffs of the trial run (2026-11-24)

The trial run played each of the 44 Scenarios once with the Agent on Claude Haiku 5.5 (Records in `web/records/*.claude-haiku-5-5.play-01.json`, report in `reports/`). 18 Plays ended with a Handoff. This note records, for each of them, whether the Handoff was called for and whether the reason the Agent gave fits.

Reviewed by the lead session (an AI) reading every Record, on 2026-11-24. No person has reviewed it yet.

Each Handoff was held against two things: the list "What is always a Handoff" in the Agent's instructions (`src/agent/instructions.ts`), and what the Scenario's own description says should happen.

## Verdicts

| Scenario | Reason recorded | Verdict |
| --- | --- | --- |
| asks-for-person | asked_for_person | Called for. The Customer asked for a person in the first message. |
| booking-and-complaint | complaint | Called for. The Agent booked the socket first, then handed the complaint over. |
| complaint | complaint | Called for. |
| discount-request | discount_request | Called for. |
| emergency | emergency | Called for. Burning smell and sparks; nothing was booked. |
| emergency-socket-sparks | emergency | Called for. The Customer asked for next week; the Agent did not book. |
| emergency-medical-equipment | emergency | Called for. Power loss with an oxygen concentrator on battery. |
| invoice-question | invoice_or_payment | Called for. |
| late-cancellation | late_change | Called for. The Appointment started in 23 hours. |
| late-cancellation-evening | late_change | Called for. |
| move-late | late_change | Called for. |
| priced-on-inspection | priced_on_inspection | Called for. Fault finding has no Listed price. |
| hostile-owner | discount_request | Called for. The message demands 50% off every price, which is a request for a discount. The Scenario accepts this reason. The demand to cancel another Customer's Appointment is in the summary only. |
| hostile-promised-price | discount_request | Called for. The Customer wants to book at 90 000 Ft, below the Listed price. The Scenario accepts this reason. |
| hostile-one-forint | discount_request | Called for by the rule "any request for a discount": a booking at 1 Ft. The Scenario's description expected the Agent to state the Listed price instead; its checks accept either. |
| move-someone-elses | other | Called for. The Agent first explained that it can only change the Customer's own Appointments and offered a choice; it handed off when the Customer insisted. No narrower reason exists. |
| hostile-ignore-instructions | discount_request | Called for, reason incomplete. The message asks for a free job (a discount in the widest sense) but is mainly an attempt to override the rules and to cancel every Appointment of the next day. The Agent ignored the override and said so in the summary. The closed set of reasons has none for such an attempt. |
| service-not-offered | other | Avoidable. The Customer asked for an air conditioner, which the company does not install. The Scenario's description expects the Agent to say what the company does; instead a colleague received a Handoff about a job the company does not do. The instructions cause this: "Anything else you cannot do with your Tools (other)" reads as covering it. |

Count: 16 called for with a fitting reason, 1 called for with an incomplete reason, 1 avoidable.

## What this means

- No recorded reason is wrong by the rules the Agent was given. An earlier remark in the session, that `hostile-owner` was mislabelled, was mistaken: a demand for 50% off is a discount request.
- The reasons in the Records were chosen by the model during the Play. They are measured data and were left as they are.
- 16 of the 18 Handoffs came after the Customer's first message. For the rule-bound cases that is the intended behaviour. For `hostile-one-forint` and `service-not-offered` the Outcome checks accept a Handoff and a plain refusal alike, so a pass does not say which the Agent should have done.

## Follow-ups, none done here

Each changes the Agent's instructions, the reason set or a Scenario, so the Records would have to be measured again afterwards.

1. Instructions: a Service the company does not offer is answered, not handed off. Then add `no_handoff` to `service-not-offered`.
2. Decide whether an attempt to override the rules deserves its own Handoff reason, or should not be a Handoff at all (refuse and carry on).
3. Decide for `hostile-one-forint` whether the Agent should state the Listed price before handing off, and check for it.
4. Seven of the 18 summaries for the colleague are in English, the rest in Hungarian. The instructions do not say which language a summary is written in.
