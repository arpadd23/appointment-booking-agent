# Booking agent (A)

An AI agent that books, moves and cancels home-visit appointments for a small service company by talking with customers. The demo company is fictional and Hungarian: an electrical contractor in Budapest.

## Language

### The company

**Service**:
A kind of work the company offers, with a duration and either a Listed price or the note that it is priced on inspection.
_Avoid_: Job, product, task

**Listed price**:
A price that appears on the company's price list for a Service.
_Avoid_: Quote, rate, cost, estimate

**Technician**:
A person who carries out Appointments. Has working hours and qualifications.
_Avoid_: Engineer, worker, staff, resource

**Service area**:
The set of postcodes the company travels to.
_Avoid_: Coverage, region, zone

**Customer**:
The person a Conversation is with, identified by the contact detail the Channel reports, never by what a message claims.
_Avoid_: Client, user, caller, lead

### Booking

**Front desk**:
The company's calendar and booking rules as one body. It is the only place an Appointment can be created or changed.
_Avoid_: Backend, scheduler, calendar service, booking system

**Slot**:
A specific start time with a specific Technician for a specific Service, offered by the Front desk. Nobody else can make one up.
_Avoid_: Time, opening, availability

**Appointment**:
A Slot taken by a Customer for a visit at an address.
_Avoid_: Booking, reservation, visit, job

**Refusal**:
The Front desk's answer when it will not do what was asked, with the reason.
_Avoid_: Error, failure, rejection

**Confirmation**:
The message that states an Appointment's details to the Customer. Code renders it from the Appointment; the Agent does not write it.
_Avoid_: Summary, receipt

**Handoff**:
Passing a Conversation to a person at the company, with a reason and a summary. After a Handoff the Agent takes no further Steps in that Conversation.
_Avoid_: Escalation, transfer, ticket

### The agent

**Agent**:
The model-driven part that pursues what the Customer wants by choosing Tools, inside the limits the Front desk enforces.
_Shown to visitors as_: AI assistant (English), AI-asszisztens or asszisztens (Hungarian): on the demo page, in the video, in the README's opening line and in the Hungarian summary.
_Avoid_ (everywhere else): Bot, assistant, AI employee, receptionist

**Tool**:
One thing the Agent may ask the Front desk to do.
_Avoid_: Function, action, capability, skill

**Channel**:
The medium a Conversation runs over. Chat first; phone later.
_Avoid_: Interface, frontend, medium

**Conversation**:
One exchange with one Customer over one Channel.
_Avoid_: Session, chat, thread, call

**Step**:
One Tool call or one message by the Agent.
_Avoid_: Action, turn, move

**Trace**:
The complete ordered record of a Conversation: every message, every Step and every Tool result.
_Avoid_: Log, transcript, history

**Customer desk**:
The Front desk as it is open to one Customer during one Conversation. It can reach only that Customer's Appointments.
_Avoid_: Session, scoped client, customer context

**Step limit**:
The most Steps the Agent may take for one Customer message before code hands the Conversation off.
_Avoid_: Budget, max iterations, turn limit

**Guard**:
A check in code on text the Agent wrote, applied before the text reaches the Customer.
_Avoid_: Filter, validator, guardrail

**System note**:
A message from code to the Agent inside a Conversation. The Customer never sees it.
_Avoid_: System prompt, hint, feedback

### Proof

**Scenario**:
A situation the Agent is tested on: a Persona, a starting state of the Front desk, and Outcome checks.
_Avoid_: Test case, example, eval

**Persona**:
The simulated Customer in a Scenario: who they are, what they want and what they know.
_Avoid_: User simulator, script

**Outcome check**:
A statement about the Front desk after a Conversation that must be true, such as "exactly one Appointment exists for this Customer on Tuesday". One kind instead reads what reached the Customer: "a message sent to the Customer stated this Service's Listed price".
_Avoid_: Assertion, expected output, grader

**Never-event**:
An outcome that must not happen in any Conversation, whatever the Customer writes.
_Avoid_: Critical failure, safety violation

**Play**:
One Scenario carried out once from the Customer's opening message to its ending.
_Shown to visitors as_: run (English page), lejátszás (Hungarian page): the Owner's choice of 2026-11-30 for the English interface; in code and docs it stays a Play.
_Avoid_: Episode, trial, attempt, test run

**Record**:
The self-contained result of one Play: the Scenario, the Trace, the state of the Front desk before and after, and how each check came out.
_Avoid_: Result, log, transcript, output

**Run**:
Every Scenario played a fixed number of times against a real model, producing a pass rate per Scenario and a count of Never-events.
_Shown to visitors as_: round (English page), kör (Hungarian page), since "run" there means one Play; the code's `round…` names (`wholeRoundOf`, `roundCostOf`) follow the page.
_Avoid_: Eval, benchmark, test run

**Judge**:
A model that answers a fixed set of yes or no questions about a finished Conversation, for the things the Front desk's state cannot decide. It reads what the Customer saw, the Agent's Tool calls with their results (which the Customer did not see; a Handoff summary is the `summary` input of `hand_off`) and facts from the Record.
_Avoid_: Grader, evaluator, critic

**Judgement**:
One answer of the Judge with the quotation it rests on. A finding for a person to review, never a verdict; it does not change whether a Play passed.
_Avoid_: Score, verdict, grade

**Meter**:
The running count of tokens used and what they cost, by model and by who used them (the Agent, the simulated Customer, the Judge).
_Avoid_: Tracker, counter, billing

**Invocation**:
One start of the runner with its settings, against one model. It plays the Scenarios it is given and has its own Spending cap. A Run can take several Invocations, for example when an interrupted one is resumed.
_Avoid_: Session, job, batch, attempt

**Spending cap**:
The dollar amount at which an Invocation makes no more model calls. It is asked before every call; a Play in progress when it is reached is abandoned and leaves no Record. Each Invocation starts from zero: the cap does not add up across the Invocations of a Run.
_Avoid_: Budget, limit, quota
