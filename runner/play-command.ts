// Entry point of `npm run scenarios:play`. The SDK's default client resolves credentials from
// the environment (ANTHROPIC_API_KEY, or a profile); it is created only when something will be
// played, never for --dry-run.

import Anthropic from "@anthropic-ai/sdk";
import { messagesApiOf } from "./claude-api";
import { main } from "./cli";

process.exitCode = await main(process.argv.slice(2), {
  createApi: () => messagesApiOf(new Anthropic()),
  out: (line) => console.log(line),
  err: (line) => console.error(line),
});
