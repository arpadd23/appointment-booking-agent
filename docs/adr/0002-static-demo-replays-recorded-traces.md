# The public demo is a static page that replays recorded Traces

The demo must be something a visitor can try with no account, embedded in the owner's portfolio site, which makes no third-party requests and sets no cookies. A live chat with a model would need a server, a proxied API key, a spending cap and abuse protection. So the demo ships as static files and replays Traces recorded from a real Run: the visitor picks a Scenario and watches the Conversation, the Agent's Steps and the calendar change side by side. The page says plainly that no model runs on it.

## Considered options

- **Live chat behind a small server.** Rejected for the first release: cost, abuse, and a server to keep alive. It can be added later behind the same Channel interface.
- **Video only.** Rejected: a visitor cannot explore it.

## Consequences

- The visitor cannot type freely in the first release.
- The Trace format is a public contract between the Agent and the demo page; changing it means re-recording.
