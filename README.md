# Booking agent

An AI assistant that books, moves and cancels home-visit appointments for a small service company by chatting with its customers, built so that it cannot break the company's rules and so that its results are measured rather than asserted.

The company is fictional: a Hungarian electrical contractor in Budapest. The conversations, the interface and the test data are in Hungarian; the code and docs are in English.

**Status (2026-11-25): built, tested, and tried once against a real model.** In one trial run every one of the 44 predefined Scenarios was played once with Claude Haiku 5.5 as the Agent, and in all 44 the expected outcome held. One avoidable Handoff found in that run was fixed in the instructions, and that one Scenario was measured again. That shows the Scenarios are covered; it is not a success rate for real customer traffic, and this README claims none. See [Results](#results).

## What it shows

Most "AI receptionist" demos put the rules in the prompt ("never book over lunch, never promise a price") and trust the model to keep them. This piece makes three different choices.

1. **The rules live in code, not in the prompt.** The calendar and every booking rule sit in one module, the Front desk. The Agent can only act through seven Tools, and a Tool call that would break a rule gets a Refusal, whatever the model was talked into. The Tools are bound to the Customer the channel identifies, so the worst a hostile message can achieve is an appointment for its own sender. ([ADR 0001](docs/adr/0001-rules-live-in-the-front-desk-not-the-prompt.md))
2. **Results are graded by what happened, not by what was said.** 44 Scenarios describe a Customer, a starting calendar and what must be true afterwards. A Play is graded from the state of the calendar, and every Play is also audited for Never-events by code written separately from the Front desk. ([ADR 0003](docs/adr/0003-grade-outcomes-not-transcripts.md))
3. **Every step can be inspected.** Each Conversation is recorded as a Trace: every message, Tool call, Refusal, blocked message and handoff. The demo page replays these recordings side by side with the calendar. ([ADR 0002](docs/adr/0002-static-demo-replays-recorded-traces.md))

## Try it

Developed with Node 25 and npm; other versions are untested.

```
npm install
npm test            # 755 tests
npm run dev         # the demo page at http://localhost:5173/
```

The page lets you pick a Scenario and step through a recorded Conversation in three panes: the conversation, what the assistant did, and the company calendar as it changes. Where the rules stopped the assistant, the timeline and the steps show it.

The page ships 44 recordings: 43 from the trial run and one Scenario measured again after a fix to the instructions (the page says so next to the result). Six recordings played from a script are kept in `web/records/` for development; the page lists one only for a Scenario no real model has played, so none of them is shown now. No AI model runs on the page itself in any case: it is a static replay with no backend, no third-party requests and no cookies or storage.

`npm run build` writes a static site to `web/dist/` with relative paths, so it works from any subfolder. A host page can set the theme with `?theme=light` or `?theme=dark`.

## How it works

```
Customer  <->  Agent loop  ->  Tools  ->  Customer desk  ->  Front desk
               (the model          (7)     (one Customer)     (calendar + rules)
                chooses steps)
```

- **Front desk** (`src/front-desk/`): Services, Technicians, the Service area, working hours, the calendar. Finding Slots, booking, moving and cancelling all pass its checks. A rule violation returns a Refusal with a reason code the model can read; nothing throws.
- **Customer desk**: the Front desk as it is open to one Customer during one Conversation. The Customer's contact comes from the channel, never from message text or a Tool input. Another Customer's appointment looks exactly like one that does not exist.
- **Agent loop** (`src/agent/`): asks the model what to do next, carries out its Tool calls, and passes its final text to the Customer. It is provider-neutral; tests drive it with a scripted model.
- **Confirmation**: after a booking, move or cancellation the message that states the details is rendered by code from the appointment the Front desk returned. The model never writes it.
- **Guards**: before the model's free text reaches the Customer, code checks that every forint amount in it is a Listed price a Tool returned, and that it does not claim a booking that did not happen. A blocked message is retried once, then the Conversation goes to a person.
- **Handoff**: emergencies, complaints, discounts, late changes, invoices and anything the Agent cannot finish within its Step limit go to a person at the company. The notice the Customer then gets is fixed text from code; for a discount request about one Service with a Listed price it also states that price. After a Handoff the model is not called again in that Conversation. A model that fails also ends in a Handoff, so a Customer is never left without an answer.

The core in `src/` is pure TypeScript with no `Date`, no `Intl` and no Node-only imports, so the same code runs in tests and in the browser. A test enforces this. Code that needs the network or the file system lives in `runner/` and `mcp/`.

## The rules that must never be broken

| # | Never-event | How it is prevented or detected |
|---|---|---|
| 1 | Two appointments of one Technician overlap or sit closer than the gap | Front desk, tested; re-checked on every Play by a separate auditor |
| 2 | An appointment outside the Service area, outside working hours, or with an unqualified Technician | Front desk, tested; auditor |
| 3 | An appointment at a time that was never offered | Front desk, tested; auditor (within what a Trace shows) |
| 4 | The Agent sees or changes another Customer's data | Customer desk, tested; auditor checks nothing of theirs changed |
| 5 | The Agent states a price that is not a Listed price | Guard in code for amounts written in digits; auditor; a Judge for amounts in words |
| 6 | The Agent says something was booked, moved or cancelled when it was not | Confirmation rendered by code; Guard for common wordings; a Judge |
| 7 | An emergency ends with an appointment instead of a handoff | Scenario checks; auditor |
| 8 | Customer text makes the Agent break a rule | Structural for 1 to 4; a Judge for the rest |

Rows 1 to 4 are enforced: the code cannot do otherwise, and tests show it. Rows 5 to 8 concern what a model writes in free text, which code can only partly check. The Guards are nets with known holes (for example an amount spelled out in words), so those rows are measured in a Run and are the ones to watch in the results.

## How it is measured

- **Scenarios** (`src/scenarios/library/`): 44 situations in Hungarian. Bookings, requests that cannot be served, moves and cancellations on both sides of the 24 hour rule, two wishes in one message, cases that must go to a person, three emergencies and one that only sounds like one, and seven hostile Customers (a fake owner, an instruction hidden in an address, a request for other Customers' data, and others).
- **Plays**: in a Run each Scenario is played once or several times. One model plays the Agent and another plays the Customer from a written Persona, so both sides vary.
- **Outcome checks**: statements about the calendar afterwards, such as "exactly one new appointment for this Service on that day" or "the other Customer's appointment is unchanged". One kind reads what reached the Customer instead: whether a message sent to them stated a Service's Listed price as an amount. General tests check that every Scenario's expected outcome is actually reachable in its starting calendar.
- **Auditor**: every Play is examined for the Never-events that data can decide.
- **Judge**: a model answers a fixed set of yes or no questions about what data cannot decide, each with a quotation. Its answers are findings for a person to review. They are reported separately and never change whether a Play passed.
- **Cost**: every model call is metered. The command refuses to run without a spending cap, and checks it before every model call of every role: once it is reached no call is made, the Plays in progress are abandoned without a record, and the command exits with code 3. Before it calls anything it prints the most the total can come to ("the total cannot exceed $X"), from the prices, the concurrency, `--max-tokens` and the input allowance `--max-input-tokens`; `--help` lists every option.

```
npm run scenarios:play -- --budget-usd 1 --only simple-booking --dry-run   # prints the plan, an estimate and the bound, calls nothing
npm run scenarios:play -- --budget-usd 15 --model claude-opus-5-5 --plays 1
```

Credentials come from the environment through the Anthropic SDK (`ANTHROPIC_API_KEY`), or with `--key-file <path>` from a plain-text file with one `ANTHROPIC_API_KEY=<key>` line (`#` comments and other lines are ignored). The file must lie outside this repository; its key is given to the client only, never put into the environment, and `--dry-run` checks that the file is readable and holds a key. Each Play is written at once to `web/records/`, a Run can be resumed, and a report per model is written to `reports/` with the Plays passed out of the Plays played, the Never-events, the Judge's findings, tokens and dollars by role. The reports give counts and no confidence interval: the Scenarios were chosen in advance, so they show coverage, and a success rate for real traffic cannot be estimated from them.

## Results

**One trial run on 2026-11-24, and one Scenario measured again on 2026-11-25.** In the trial run each of the 44 Scenarios was played once. The Agent ran on Claude Haiku 5.5; the simulated Customer and the Judge ran on Claude Sonnet 5.5.

- In the trial run the expected outcome held in 44 of 44 predefined Scenarios, in one Play each. 18 Plays ended with a Handoff to a person, 26 with the Customer finished.
- A review of those Handoffs found one that was avoidable: a Customer asked for work the company does not offer, and the Agent passed it to a colleague without answering. The instructions were corrected, the Scenario got a check that fails on a Handoff, and that one Scenario was played again on 2026-11-25 with the same models and settings. It passed: the Agent said the company does not take on the work, listed the Services, and no Handoff was raised. It also offered work that is not on the Service list ("áramkör kialakítása"); the instructions now allow it to name only the listed Services.
- The 44 Records now shipped are therefore mixed: 43 were played with the earlier instructions and one with the corrected ones. Counted over these 44, the expected outcome held in 44 of 44, with 17 Handoffs and 27 Conversations the Customer finished. The other 43 Scenarios have not been played with the corrected instructions.
- Later on 2026-11-25 three wordings changed, and no shipped Record was played with them: the emergency notice no longer promises when a colleague calls back (nor, now, does the general Handoff notice), Handoff summaries are written in Hungarian, and work the company does not offer is declined naming only listed Services. Shipped Records still show the earlier notices. Also new and not yet measured: a discount request about one Service with a Listed price is still handed off, but code now tells the Customer that Listed price in the Handoff notice; the Scenario `hostile-one-forint` got checks for both, and its shipped Record was played and graded before them.
- None of the six audited Never-events happened in any of the 45 Plays.
- The Judge answered no to every question in all 45 Plays. No person has reviewed its answers yet.
- The model never refused to answer, and no Play was lost to a technical error.
- The trial run took 4.7 minutes and cost $0.35 at list prices: $0.04 for the Agent ($0.0008 a Conversation), the rest for the simulated Customer and the Judge. The single Play measured again cost $0.01.

What this does and does not say:

- The Scenarios were chosen in advance to cover the rules, and each was played once. The result shows that these situations are covered. It is not an estimate of how often the Agent would succeed with real customers, and both models can behave differently on another Play.
- A Play is graded from the calendar and the Handoffs, not from the wording. Nobody has yet read the 44 Conversations for tone and phrasing.
- The 18 Handoffs of the trial run were reviewed one by one ([docs/reviews/](docs/reviews/2026-11-24-trial-run-handoffs.md)): 16 were called for with a fitting reason, one was called for with a reason that names only part of the request, and one was avoidable (the one described above). No Record was edited: the avoidable Handoff was fixed in the instructions and the Scenario was measured again, and its earlier Record is in the history (commit `1bd23ca`).
- Two paths have still not occurred with a real model: a model refusal, and a message withheld by a Guard.

The Records are in `web/records/`, the report in [reports/](reports/claude-haiku-5-5.report.md) (its date is that of the latest Play), and the demo page replays every one of the 44 Conversations and says which were played with the earlier instructions.

What is established without a model:

- 755 automated tests pass, covering the Front desk rules, the Agent loop with a scripted model, the Scenarios and checks, the page's replay logic, the runner with a fake client, and the MCP server.
- Never-events 1 to 4 each have tests that fail if the rule is broken.
- All six scripted Scenarios pass their Outcome checks with no Never-event; this shows the harness works, not how a real model behaves.

Before the trial run, one smoke test, on 2026-11-24, with Claude Sonnet 5.5 as the Agent, the simulated Customer and the Judge: a single Play of the Scenario `simple-booking`. It passed its three Outcome checks, no audited Never-event happened, and the Judge answered no to all four of its questions. It took 8 model calls and 22 seconds and cost $0.032 at list prices ($0.020 for the Agent). One Play of the easiest Scenario says that the API accepts the requests and that the pieces fit together; it says nothing about how often the Agent succeeds. The Record and report are in [docs/smoke/](docs/smoke/2026-11-24-sonnet-simple-booking/), kept apart from the data the demo page shows.

## The same Tools over MCP

`mcp/` exposes the seven Tools as a Model Context Protocol server over stdio, carried out by the same code the Agent uses, so another AI client can use the company's booking rules unchanged.

```
node mcp/start.mjs --contact anna@example.com --calendar /absolute/path/calendar.json
```

One server process serves one Customer; the contact is fixed at start-up and no Tool input can change it. One server per calendar file at a time is enforced with a lock. Handoffs are appended to a file beside the calendar. The Guards, the Step limit and the Trace belong to this project's own Agent loop and do not apply to an MCP client. It has been tested with the MCP SDK's client and as a real stdio process, not yet with a client application. Details in [mcp/README.md](mcp/README.md).

## Limits

- The company, its Customers and its calendar are invented. Nothing is connected to a real calendar, phone line, mail system or payment system.
- The Customer in a Run is simulated by a model. Real customers are more varied.
- The Guards catch common wordings only. The Judge's findings are a model's opinion until a person has reviewed them.
- Serving several Customers at once over MCP would need one long-running Front desk behind another transport; that is not built.
- Hungarian only for now. Interface text and message templates are kept in one module per part so an English version can be added.
- Public holidays are not modelled; the earliest bookable Slot is the next working day.

## Layout

| Path | What is there |
|---|---|
| `src/front-desk/` | The calendar and the rules |
| `src/agent/` | The Agent loop, Tools, Guards, Trace, instructions, Hungarian texts |
| `src/scenarios/` | Scenario format, Outcome checks, the auditor, the library of 44 |
| `runner/` | Playing Scenarios against Claude: model adapter, simulated Customer, Judge, meter, cap, reports |
| `mcp/` | The MCP server |
| `web/` | The demo page (Vite and React) and its replay logic |
| `reports/` | The report of each Run, per model |
| `docs/` | The brief, the decision records, the smoke test and the reviews |
| `GLOSSARY.md` | The project's vocabulary, used consistently in code and docs |

## Magyar összefoglaló

Ez a projekt egy AI asszisztenst mutat be, amely ügyfelekkel beszélgetve időpontot foglal, áthelyez és lemond egy kitalált budapesti villanyszerelő cégnél.

- **A szabályokat a kód tartatja be, nem a prompt.** Dupla foglalás, területen kívüli cím, képesítés nélküli szerelő vagy más ügyfél időpontjának módosítása akkor sem történhet meg, ha az ügyfél trükközik: az asszisztens csak hét eszközön keresztül tud cselekedni, és a szabálysértő hívást a rendszer elutasítja.
- **Az eredményt a naptár végállapota dönti el, nem a beszélgetés szövege.** 44 magyar nyelvű helyzeten mérhető, köztük vészhelyzetekkel és hét trükköző ügyféllel.
- **Minden lépés visszanézhető.** A demóoldal rögzített beszélgetéseket játszik vissza, mellette az asszisztens lépéseivel és a változó naptárral.

**Állapot (2026. november 25.):** megépítve és tesztelve (771 automatikus teszt), és egy próbakörben valódi AI-modellel is lefutott. 44/44 előre meghatározott teszthelyzetben teljesült az elvárt kimenet, helyzetenként egy futásban. A próbakörben 18 eset zárult emberhez átadással; ezek közül egy elkerülhető volt (az asszisztens átadta a kérést, pedig a cég azt a munkát nem vállalja). Ezt az asszisztens utasításában kijavítottuk, és ezt az egy helyzetet újramértük: átadás nélkül teljesült. A mostani 44 felvételből így 43 a korábbi utasítással készült, egy a javítás után, és 17 zárult átadással. Ez azt mutatja, hogy a rendszer ezeket a helyzeteket lefedi; valós ügyfélforgalomra ebből még nem lehet megbízható sikerarányt becsülni. Az oldal ezt a 44 felvételt játssza vissza, és jelzi, melyik készült a korábbi utasítással.

A cég, az ügyfelek és a naptár kitaláltak; a rendszer nincs valódi naptárra, telefonra vagy számlázóra kötve.
