// The narrow part of the Anthropic SDK this runner uses, so tests can pass a fake client.
// Everything that touches the network goes through MessagesApi.create.

import type Anthropic from "@anthropic-ai/sdk";
import type { BetaMessage, MessageCreateParamsNonStreaming } from "@anthropic-ai/sdk/resources/beta/messages/messages";

/** One non-streaming Messages request on the beta endpoint, as the SDK types it. */
export interface MessagesApi {
  create(params: MessageCreateParamsNonStreaming): Promise<BetaMessage>;
}

/** The real thing: the SDK client's beta Messages endpoint, with the client's credentials (from the environment, or given to it). */
export function messagesApiOf(client: Anthropic): MessagesApi {
  return { create: (params) => client.beta.messages.create(params) };
}

/**
 * The same client, but an error it throws has redact applied to its message and stack before
 * anyone else sees it. The error object stays the same, so its class still tells what went wrong.
 * Applied before the error is classified and shortened, so not even a cut-off part survives.
 */
export function redactingApi(api: MessagesApi, redact: (text: string) => string): MessagesApi {
  return {
    async create(params) {
      try {
        return await api.create(params);
      } catch (error) {
        if (error instanceof Error) {
          error.message = redact(error.message);
          if (error.stack !== undefined) error.stack = redact(error.stack);
          throw error;
        }
        throw redact(String(error));
      }
    },
  };
}
