import { describe, expect, it } from "vitest";
import { modelName, modelShortName } from "./index";

describe("Naming a model for a visitor", () => {
  it("uses the display-name table for the models a Run uses", () => {
    expect(modelName("claude-opus-5-5")).toBe("Claude Opus 5.5");
    expect(modelName("claude-sonnet-5-5")).toBe("Claude Sonnet 5.5");
    expect(modelName("claude-haiku-5-5")).toBe("Claude Haiku 5.5");
  });

  it("names the scripted stand-in plainly as a script, not as a model", () => {
    expect(modelName("scripted stand-in")).toBe("Előre megírt forgatókönyv (nem AI-modell)");
  });

  it("has a short name for a narrow screen, falling back to the full name", () => {
    expect(modelShortName("claude-opus-5-5")).toBe("Opus 5.5");
    expect(modelShortName("claude-sonnet-4-6")).toBe("Sonnet 4.6");
    expect(modelShortName("scripted stand-in")).toBe("Forgatókönyv");
    expect(modelShortName("some-model-v2")).toBe("Egy másik AI-modell");
  });

  it("never shows a raw id: another Claude model gets a name built from its id, anything else a plain description", () => {
    expect(modelName("claude-sonnet-4-6")).toBe("Claude Sonnet 4.6");
    expect(modelName("some-model-v2")).toBe("Egy másik AI-modell");
  });
});
