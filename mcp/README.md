# The Front desk's Tools as an MCP server

This folder exposes the Agent's seven Tools (`src/agent/tools.ts`) as an MCP server over stdio, so another AI client, and later a voice platform, can use the same Tools against the same rules. It is Node-side code like `runner/`; nothing under `src/` imports from it (`src/core-purity.test.ts` checks this).

The Tools keep their names, descriptions and input shapes, and they are carried out by the same `runTool` the Agent loop uses. Every rule is still enforced by the Front desk (ADR 0001). Whatever the client's model is talked into, a call that would double-book, book outside the Service area or working hours, book a time that was never offered as a Slot, or reach another Customer's Appointment gets a Refusal.

## One process is one Conversation with one Customer

The process is started for one Customer. Their contact is given at start-up, never in a Tool call. Every Customer-specific Tool goes through the one Customer desk opened for that contact. No Tool input, argument or resource can name or change the Customer: the server lists only the seven Tools (no resources, no prompts), and an input field a Tool does not define, such as `contact`, is rejected as a malformed call. Starting without a contact is an error.

## Starting it

Run `npm install` in the repository first. The server runs through `tsx`, a dev dependency, because the project has no build step.

```
node <repo>/mcp/start.mjs --contact anna@example.com --calendar <repo>/mcp-calendar.json
```

Here and below, `<repo>` stands for the absolute path of your copy of the repository.

| Argument | Environment variable instead | |
|---|---|---|
| `--contact <contact>` (or `--contact=<contact>`) | `BOOKING_CUSTOMER_CONTACT` | Required. The Customer's contact, as the Channel would report it. The argument wins over the variable. |
| `--calendar <file>` | `BOOKING_CALENDAR_FILE` | Optional. A JSON list of starting Appointments. Without it the calendar starts empty and lives only in memory. |

Any other argument is refused, so a typo does not start a server with the wrong setup. Give the calendar file as an absolute path: a relative one is read from the working directory, which the client application chooses.

Do not start it with `npm run`. npm prints its own lines to standard output, and those lines break the protocol. `mcp/start.mjs` registers tsx in the same process. It finds tsx from its own folder, so the working directory does not matter.

Standard output carries the protocol and nothing else. Diagnostics, including a start-up error, go to standard error. A start-up error ends the process with exit code 1.

## Adding it to an MCP client

This is the usual stdio configuration shape (an `mcpServers` entry with `command`, `args` and optionally `env`). Adjust the paths. `node` must be on the client's `PATH`; if it is not, give the full path to `node.exe`.

```json
{
  "mcpServers": {
    "booking-front-desk": {
      "command": "node",
      "args": [
        "<repo>/mcp/start.mjs",
        "--contact", "anna@example.com",
        "--calendar", "<repo>/mcp-calendar.json"
      ]
    }
  }
}
```

The contact can also come from the environment:

```json
{
  "mcpServers": {
    "booking-front-desk": {
      "command": "node",
      "args": ["<repo>/mcp/start.mjs"],
      "env": { "BOOKING_CUSTOMER_CONTACT": "anna@example.com" }
    }
  }
}
```

The tests start the server the way the first snippet does: `node` with the absolute path of `mcp/start.mjs`, from a working directory outside the repository. Then they run the initialize handshake, a tool listing, and a booking over its pipes. The server has not been tried in a real MCP client application.

## What a Tool call returns

Every result carries its output twice: as JSON text in `content`, and as `structuredContent`.

- **Success:** the same output the Agent's model gets, for example `{ "services": [...] }` or `{ "slots": [...], "more_matching": 0 }`.
- **A booking, move or cancellation:** `{ "appointment": {...}, "confirmation": "...", "note": "..." }`. `confirmation` is the Hungarian Confirmation, rendered by code from the Appointment exactly as the Agent loop renders it. The client should give it to the Customer as it is. In the project's own loop, code sends the Confirmation to the Customer and tells the model so. This server cannot reach the Customer, so it hands the text to the client instead.
- **A cancellation sent again** for an Appointment that is already cancelled: a success with `{ "appointment": {...}, "already_cancelled": true, "note": "..." }`. Nothing was changed or saved, and there is no `confirmation` to pass on.
- **A Refusal from the Front desk:** an error result (`isError: true`) with `{ "refusal": { "reason": "...", "message": "..." } }`.
- **A `hand_off` sent back:** a Refusal with reason `summary_says_nothing` when the summary, trimmed, has fewer than 20 characters or fewer than 3 words, and with reason `appointment_not_found` when an `appointment_id` is given that is not one of this Customer's Appointments, alike for one that does not exist and for another Customer's. Nothing is handed off and the Conversation stays open: the client's model should correct the call and make it again. Reason `emergency` is the exception, and the rule lives in the Front desk, not in the project's loop, so it holds over this server too: an emergency `hand_off` is refused only when the Conversation was already handed off (reason `handed_off`). A short summary is kept as written, an empty one is replaced by a fixed text, and an `appointment_id` that is not one of this Customer's Appointments is dropped and never reaches the colleague.
- **A malformed call** (unknown Tool, missing or extra field, wrong type): an error result with `{ "invalid_tool_call": "..." }`. Nothing was done.
- **A successful `hand_off`:** `{ "handed_off": true, "notice": "...", "note": "..." }`. `notice` is the fixed Hungarian notice for the Customer: the emergency one for reason `emergency`; for reason `discount_request` with an optional `service_id` that names a Service with a Listed price, one that states that Listed price and says the discount request was passed on; for reason `late_change` with the optional `appointment_id` and `change` (`cancel` or `move`) that name one of this Customer's booked Appointments, one that says the cancellation or move request was passed on and the Appointment still stands; the general one otherwise. An unknown `service_id`, a Service priced on inspection, or `service_id` with another reason never stops the Handoff: the general notice is used. The same holds for `appointment_id` and `change`: a missing one, an Appointment of this Customer's that is not booked, or another reason gives the general notice. After that, the Customer desk refuses `book_appointment`, `move_appointment`, `cancel_appointment` and `hand_off` with reason `handed_off`. `list_services`, `find_slots` and `my_appointments` still answer, as the Customer desk does in the project's own loop. With a calendar file, the Handoff is written to the Handoff file before this result is returned (see below).
- **A change that could not be saved:** if writing the calendar file or the Handoff line fails, the result is an error with `{ "not_saved": "..." }`. It tells the client to treat the change as not made and to send the Customer to the company directly. A line goes to standard error. From then on the server answers every call with an error `{ "server_stopped": "..." }` until it is restarted.

## The calendar file

The file holds a JSON list of starting Appointments, as the Front desk takes them:

```json
[
  {
    "customer": { "name": "Kiss Anna", "contact": "anna@example.com" },
    "serviceId": "extra-socket",
    "technicianId": "gabor",
    "start": "2026-11-26T09:00",
    "address": { "postcode": "1114", "city": "Budapest", "street": "Bartók Béla út 12." }
  }
]
```

For an empty calendar, create the file with `[]`. Start-up stops with a clear message if the file is missing, unreadable, not JSON, not a list of that shape, or holds an Appointment that breaks a calendar rule. The server never falls back to an empty calendar on its own.

After every booking, move or cancellation, the server writes every booked Appointment back to the file. It writes a temporary file next to the calendar file and then renames it over the old one. A server started later, for another Customer or for the same one, starts from what was written. Cancelled Appointments and offered Slots are not written. Appointment ids are numbered afresh at every start.

### One server per calendar file at a time, enforced

The calendar file is read only at start-up, so two servers on one file at the same time would not see each other's bookings and could double-book. The server therefore locks the file. At start-up it creates `<calendar file>.lock` in a way that fails if the file already exists, and writes its process id and start time into it.

- A second server started on the same calendar file while the first runs refuses to start. It exits with code 1 and says on standard error that another server is using this calendar, naming the lock file.
- The lock is removed when the server ends normally (the client closes standard input), on `process.exit`, on SIGINT, SIGTERM, SIGHUP and SIGBREAK, and after an uncaught error. The tests cover the normal end only; the signal and error paths are in `mcp/main.ts` but are not exercised by a test.
- A forced kill runs no code and leaves the lock behind. That is SIGKILL, or on Windows a `kill` from Node, which according to Node's documentation ends the process at once. The next server finds that the lock's process no longer exists and takes the lock over, with a line on standard error saying so.
- A lock file that cannot be read counts as held. Delete it by hand once you are sure no server is running.
- A lock whose process id has since been reused by an unrelated process also counts as held.

Without a calendar file there is nothing to lock: each server has its own calendar in memory.

Serving several Customers at the same time on one calendar needs one long-lived Front desk behind a transport that carries many Conversations. This slice does not build that.

### The Handoff file

With a calendar file, every Handoff is appended as one JSON line to `<calendar file>.handoffs.jsonl` before the `hand_off` result is returned. A person at the company picks Handoffs up from that file. Each line holds `id`, `contact`, `reason`, `summary` and `raisedAt` (company local time). A later server only appends; earlier lines are never rewritten. Handoff ids are numbered afresh in each server (`handoff-1`, ...), so they repeat across servers. Tell lines apart by contact and `raisedAt`.

**Without a calendar file, Handoffs exist only for the life of the process.** Nobody at the company sees them, so "a colleague will take over" is then not true. Run without a calendar file only for trying the server out.

### When saving fails

If writing the calendar file or the Handoff line fails, the change exists only in this server's memory. The server then fails closed. The tool result is the `not_saved` error described above, a line goes to standard error, and every later call is refused until the server is restarted. A restarted server reads the calendar file as it was before the failed change.

## The clock

The Front desk takes a clock that returns company local time. Here the machine's time is read and converted to Budapest local time (`mcp/clock.ts`, with daylight saving time). The earliest bookable day is the day after that local date.

## What does not carry over from the project's own Agent loop

An MCP client brings its own model and its own loop. These belong to the project's loop and do not apply over MCP:

- **The Guards on the Agent's free text.** Nothing checks what the client's model tells the Customer. That covers a price that is not a Listed price, a claim that something was booked, moved or cancelled when the Front desk does not agree, and a delivery channel (such as e-mail) named for something sent. The Front desk still enforces every booking rule.
- **The Step limit.** The server does not count Tool calls or model turns.
- **The Trace.** The server records no Trace of the Conversation.
- **"A failing model becomes a Handoff".** The server never sees the client's model, so it cannot hand off for it.
- **Sending the Confirmation and the Handoff notice.** Over MCP the client receives these texts and has to pass them on (see above).
