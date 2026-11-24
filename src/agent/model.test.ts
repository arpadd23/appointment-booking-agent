import { describe, expect, it } from "vitest";
import { ScriptRanOut, scriptedModel, toolDescriptions } from "./index";

describe("Tool descriptions", () => {
  it("describe the seven Tools, each with a description and an input shape whose required fields it defines", () => {
    expect(toolDescriptions.map((tool) => tool.name)).toEqual([
      "list_services",
      "find_slots",
      "book_appointment",
      "my_appointments",
      "move_appointment",
      "cancel_appointment",
      "hand_off",
    ]);
    for (const tool of toolDescriptions) {
      expect(tool.description.length).toBeGreaterThan(20);
      expect(tool.inputShape.type).toBe("object");
      for (const required of tool.inputShape.required) expect(Object.keys(tool.inputShape.properties)).toContain(required);
    }
  });

  it("never take the Customer's contact as an input", () => {
    const fieldNames = (properties: object): string[] =>
      Object.entries(properties).flatMap(([name, field]) => [
        name,
        ...("properties" in field ? fieldNames(field.properties as object) : []),
      ]);

    for (const tool of toolDescriptions) {
      expect(fieldNames(tool.inputShape.properties).filter((name) => /contact|phone|email/i.test(name))).toEqual([]);
    }
  });
});

const input = { instructions: "Be kind.", tools: [], history: [{ kind: "customer_message", text: "Szia" }] } as const;

describe("Scripted model", () => {
  it("returns the script's replies in order, builds a reply from the input when the step is a function, and records every input", async () => {
    const model = scriptedModel([{ text: "first" }, (seen) => ({ text: `saw ${seen.history.length} entry` })]);

    expect(await model.next(input)).toEqual({ text: "first" });
    expect(await model.next(input)).toEqual({ text: "saw 1 entry" });
    expect(model.inputs).toEqual([input, input]);
  });

  it("fails with a clear message when it is called after the script has run out", async () => {
    const model = scriptedModel([{ text: "only one" }]);
    await model.next(input);

    await expect(model.next(input)).rejects.toThrow(
      "The scripted model ran out of script: it was called for reply 2, but the script has only 1.",
    );
    await expect(model.next(input)).rejects.toBeInstanceOf(ScriptRanOut);
  });
});
