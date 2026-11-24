// Entry point of `npm run scenarios:play`. The client is created only when something will be
// played, never for --dry-run. With --key-file the key from the file is passed to the client
// explicitly, and the SDK then uses it as its only credential (it does not read the environment
// for another); the key is never put into process.env. Without --key-file the SDK's default
// client resolves credentials from the environment (ANTHROPIC_API_KEY, or a profile).

import Anthropic from "@anthropic-ai/sdk";
import { messagesApiOf } from "./claude-api";
import { main } from "./cli";

process.exitCode = await main(process.argv.slice(2), {
  createApi: (credentials) => messagesApiOf(credentials === undefined ? new Anthropic() : new Anthropic({ apiKey: credentials.apiKey })),
  out: (line) => console.log(line),
  err: (line) => console.error(line),
});
