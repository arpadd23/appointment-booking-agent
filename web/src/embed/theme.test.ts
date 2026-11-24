import { describe, expect, it } from "vitest";
import { themeFromUrl } from "./index";

describe("The theme the host asks for in the page's address", () => {
  it("takes light or dark from the theme query parameter", () => {
    expect(themeFromUrl("?theme=dark")).toBe("dark");
    expect(themeFromUrl("?theme=light")).toBe("light");
    expect(themeFromUrl("?lang=hu&theme=DARK")).toBe("dark");
  });

  it("follows the system setting when the parameter is missing or not light or dark", () => {
    expect(themeFromUrl("")).toBeUndefined();
    expect(themeFromUrl("?theme=")).toBeUndefined();
    expect(themeFromUrl("?theme=auto")).toBeUndefined();
    expect(themeFromUrl("?theme=sepia")).toBeUndefined();
  });
});
