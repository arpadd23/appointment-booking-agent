// The per-model rules for thinking, effort and fallbacks, in one place. Every request this
// runner sends takes its settings from here. Sources are sections of the claude-api skill
// (shared/model-migration.md unless another file is named), read 2026-11-24.

import type {
  BetaFallbacksParam,
  BetaThinkingConfigParam,
} from "@anthropic-ai/sdk/resources/beta/messages/messages";
import type { AnthropicBeta } from "@anthropic-ai/sdk/resources/beta/beta";
import type { Role } from "./meter";

export const supportedModels = ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"] as const;
export type SupportedModel = (typeof supportedModels)[number];

/**
 * The max_tokens of every request when the command names none: room for thinking as well as the
 * reply. The most a non-streaming request may ask for is MAX_NON_STREAMING_TOKENS: above it the
 * SDK refuses to send without streaming (its 10-minute rule: 60 minutes x max_tokens / 128 000).
 */
export const DEFAULT_MAX_TOKENS = 16_000;
export const MAX_NON_STREAMING_TOKENS = 21_333;

export const efforts = ["low", "medium", "high", "xhigh", "max"] as const;
export type Effort = (typeof efforts)[number];

export function isSupportedModel(model: string): model is SupportedModel {
  return (supportedModels as readonly string[]).includes(model);
}

export function isEffort(value: string): value is Effort {
  return (efforts as readonly string[]).includes(value);
}

type ModelRule = {
  /** The explicit effort sent when the caller names none, per role. Never left to the API's default. */
  readonly defaultEffort: Readonly<Record<Role, Effort>>;
  /** Whether the model has a server-side refusal fallback, and the form to send. */
  readonly serverSideFallback: BetaFallbacksParam | null;
  /**
   * Every model the server-side fallback may run a declined request on. Each is one more billed
   * attempt in the worst case, so the spending bound (spending-cap.ts) counts them all.
   */
  readonly fallbackTargets: readonly string[];
};

const rules: Readonly<Record<SupportedModel, ModelRule>> = {
  // "Migrating to Claude Opus 5.5": thinking cannot be disabled (adaptive only; "disabled" and
  // budget_tokens are 400s); the API's effort default is medium, set it explicitly ("Start at
  // medium and test the neighboring levels"). SKILL.md "Refusal Fallbacks": opt in to the
  // server-side `fallbacks` parameter by default; `"default"` is the simplest form.
  "claude-opus-5-5": {
    defaultEffort: { agent: "medium", customer: "medium", judge: "high" },
    serverSideFallback: "default",
    // "the permitted targets are claude-opus-4-8 and claude-opus-5" (refusal section; Opus 5.5: "expect Claude Opus 5 / claude-opus-4-8").
    fallbackTargets: ["claude-opus-5", "claude-opus-4-8"],
  },
  // "Migrating to Claude Sonnet 5.5": "disabled" is a 400 (between_tools is the off switch; we
  // keep adaptive thinking, the default, because block_binding works only with adaptive);
  // effort default stays high but levels are recalibrated: "medium for agentic coding and
  // multistep tool use". "Safeguards and fallback": prefer `fallbacks: "default"`.
  "claude-sonnet-5-5": {
    defaultEffort: { agent: "medium", customer: "medium", judge: "high" },
    serverSideFallback: "default",
    // "Safeguards and fallback": the default retries on Claude Sonnet 5; "the array form may name only claude-sonnet-5".
    fallbackTargets: ["claude-sonnet-5"],
  },
  // "Migrating to Claude Haiku 5.5": adaptive thinking only, on by default; effort default
  // medium ("Start here for most work"), "high" for strict instruction following.
  // "Safeguards": there is no server-side fallback - never send `fallbacks` (a list is a 400).
  "claude-haiku-5-5": {
    defaultEffort: { agent: "medium", customer: "medium", judge: "high" },
    serverSideFallback: null,
    fallbackTargets: [],
  },
};

/** The models a request may be billed on: the model asked for, then every fallback target when a fallback is sent. */
export function billableModels(model: SupportedModel, fallbackAsked: boolean): readonly string[] {
  const rule = rules[model];
  return fallbackAsked && rule.serverSideFallback !== null ? [model, ...rule.fallbackTargets] : [model];
}

const THINKING_BINDING_BETA: AnthropicBeta = "thinking-binding-controls-2026-08-01";
const SERVER_SIDE_FALLBACK_BETA: AnthropicBeta = "server-side-fallback-2026-07-01";

export type SettingsRequest = {
  readonly model: SupportedModel;
  readonly role: Role;
  /** Overrides the model's default effort for this role. */
  readonly effort?: Effort;
  /** Ask for the server-side refusal fallback where the model has one. */
  readonly fallback?: boolean;
  /**
   * The request replays earlier assistant turns with their thinking blocks (the Agent's
   * Conversation). Then the history-editing check is set explicitly to "error": this history is
   * append-only, so a mismatch can only be a bug and must fail loudly.
   */
  readonly replaysThinking: boolean;
};

export type RequestSettings = {
  readonly thinking: BetaThinkingConfigParam;
  readonly effort: Effort;
  readonly fallbacks: BetaFallbacksParam | null;
  readonly betas: readonly AnthropicBeta[];
};

export function requestSettings(request: SettingsRequest): RequestSettings {
  const rule = rules[request.model];
  const fallbacks = request.fallback ? rule.serverSideFallback : null;
  const betas: AnthropicBeta[] = [];
  if (request.replaysThinking) betas.push(THINKING_BINDING_BETA);
  if (fallbacks !== null) betas.push(SERVER_SIDE_FALLBACK_BETA);
  return {
    // "Fix: ... set it explicitly rather than relying on the default" (the three-step check, step 3).
    thinking: request.replaysThinking
      ? { type: "adaptive", block_binding: { prefix_mismatch_behavior: "error" } }
      : { type: "adaptive" },
    effort: request.effort ?? rule.defaultEffort[request.role],
    fallbacks,
    betas,
  };
}

