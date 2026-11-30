import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fillHtmlShell, shellTexts } from "./html-shell";
import { hu } from "./src/strings";

describe("Filling the page's HTML shell", () => {
  it("writes each text into its placeholder, HTML-escaped", () => {
    const template = '<title>{{title}}</title><meta name="description" content="{{description}}" /><noscript>{{noScript}}</noscript>';

    expect(fillHtmlShell(template, { title: "A <b> & c", description: 'Egy "idézet" és \'más\'', noScript: "Ő – ű" })).toBe(
      '<title>A &lt;b&gt; &amp; c</title><meta name="description" content="Egy &quot;idézet&quot; és &#39;más&#39;" /><noscript>Ő – ű</noscript>',
    );
  });

  it("refuses a shell that lacks a placeholder, has one twice, or has one no text fills", () => {
    expect(() => fillHtmlShell("<title></title>", { title: "x" })).toThrow('"{{title}}" 0 times');
    expect(() => fillHtmlShell("{{title}}{{title}}", { title: "x" })).toThrow('"{{title}}" 2 times');
    expect(() => fillHtmlShell("{{title}}{{lead}}", { title: "x" })).toThrow("{{lead}}");
  });

  it("gives web/index.html the page's title, description and no-script text from the strings module", () => {
    const html = fillHtmlShell(readFileSync(new URL("./index.html", import.meta.url), "utf8"), shellTexts);

    expect(html).toContain(`<title>${hu.page.title}</title>`);
    expect(html).toContain(`content="${hu.page.description}"`);
    expect(html).toContain(`<noscript>${hu.page.noScript}</noscript>`);
  });
});
