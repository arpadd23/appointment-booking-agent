// What a visitor reads for the model that played the Agent: a display name, never a raw id.

import { hu } from "../strings";
import { STAND_IN_AGENT_MODEL } from "./record-labels";

const claudeId = /^claude-(opus|sonnet|haiku)-(\d+)-(\d+)$/;

/** "claude-sonnet-4-6" -> { family: "Sonnet", version: "4.6" } */
function claudeParts(model: string): { family: string; version: string } | undefined {
  const parts = claudeId.exec(model);
  if (!parts) return undefined;
  const [, family = "", major = "", minor = ""] = parts;
  return { family: family.charAt(0).toUpperCase() + family.slice(1), version: `${major}.${minor}` };
}

export function modelName(model: string): string {
  if (model === STAND_IN_AGENT_MODEL) return hu.models.standIn;
  const listed = hu.models.names[model];
  if (listed !== undefined) return listed;
  const parts = claudeParts(model);
  return parts ? hu.models.claude(parts.family, parts.version) : hu.models.unknown;
}

/** For a narrow screen: "Opus 5.5". */
export function modelShortName(model: string): string {
  if (model === STAND_IN_AGENT_MODEL) return hu.models.standInShort;
  const listed = hu.models.shortNames[model];
  if (listed !== undefined) return listed;
  const parts = claudeParts(model);
  return parts ? hu.models.claudeShort(parts.family, parts.version) : hu.models.unknown;
}
