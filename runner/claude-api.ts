// The narrow part of the Anthropic SDK this runner uses, so tests can pass a fake client.
// Everything that touches the network goes through MessagesApi.create.

import type Anthropic from "@anthropic-ai/sdk";
import type { BetaMessage, MessageCreateParamsNonStreaming } from "@anthropic-ai/sdk/resources/beta/messages/messages";

/** One non-streaming Messages request on the beta endpoint, as the SDK types it. */
export interface MessagesApi {
  create(params: MessageCreateParamsNonStreaming): Promise<BetaMessage>;
}

/** The real thing: the SDK client's beta Messages endpoint. The client resolves credentials from the environment. */
export function messagesApiOf(client: Anthropic): MessagesApi {
  return { create: (params) => client.beta.messages.create(params) };
}
