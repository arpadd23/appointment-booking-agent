import { describe, expect, it } from "vitest";
import { langFromUrl } from "./index";

describe("The language the host asks for in the page's address", () => {
  it("takes English from the lang query parameter", () => {
    expect(langFromUrl("?lang=en")).toBe("en");
    expect(langFromUrl("?theme=dark&lang=EN")).toBe("en");
    expect(langFromUrl("?lang= en ")).toBe("en");
  });

  it("stays Hungarian when the parameter is missing, Hungarian, or a language the page does not have", () => {
    expect(langFromUrl("")).toBe("hu");
    expect(langFromUrl("?lang=hu")).toBe("hu");
    expect(langFromUrl("?lang=")).toBe("hu");
    expect(langFromUrl("?lang=de")).toBe("hu");
    expect(langFromUrl("?lang=en-GB")).toBe("hu");
    expect(langFromUrl("?theme=en")).toBe("hu");
  });
});
