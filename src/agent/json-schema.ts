// A Tool's input shape as JSON Schema, for anything that hands the Tools to a model or a client:
// the Claude adapter in runner/ and the MCP server in mcp/ both use this one conversion.

import type { FieldShape, InputShape } from "./model";

export type JsonSchema = { readonly [key: string]: unknown };

/** The input shape as a JSON Schema object that allows no properties beyond the shape's own. */
export function inputSchema(shape: InputShape): JsonSchema {
  return {
    type: "object",
    properties: Object.fromEntries(Object.entries(shape.properties).map(([name, field]) => [name, fieldSchema(field)])),
    required: [...shape.required],
    additionalProperties: false,
  };
}

function fieldSchema(field: FieldShape): JsonSchema {
  if (field.type === "string") {
    return field.enum ? { type: "string", description: field.description, enum: [...field.enum] } : { type: "string", description: field.description };
  }
  const { type: _type, description, ...rest } = field;
  return { type: "object", description, ...inputSchema({ type: "object", ...rest }) };
}
