import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fillHtmlShell, shellTexts } from "./html-shell";
import { en, enShare, hu } from "./src/strings";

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

  it("gives a shared link an English preview with a full image address, and ships that image", () => {
    const html = fillHtmlShell(readFileSync(new URL("./index.html", import.meta.url), "utf8"), shellTexts);
    const meta = new Map(
      [...html.matchAll(/<meta\s+(?:property|name)="((?:og|twitter):[^"]+)"\s+content="([^"]*)"/g)].map((match) => [match[1], match[2]?.replaceAll("&#39;", "'")]),
    );
    const folder = "https://arpaddemeter.com/demo/booking-agent/";

    expect(Object.fromEntries(meta)).toEqual({
      "og:type": "website",
      "og:locale": "en_GB",
      "og:locale:alternate": "hu_HU",
      "og:title": en.page.title,
      "og:description": en.page.description,
      "og:url": `${folder}?lang=en`,
      "og:image": `${folder}og-image-en.png`,
      "og:image:type": "image/png",
      "og:image:width": "1200",
      "og:image:height": "630",
      "og:image:alt": enShare.imageAlt,
      "twitter:card": "summary_large_image",
    });
    // A PNG holds its width and height in bytes 16 to 23.
    const image = readFileSync(new URL("./public/og-image-en.png", import.meta.url));
    expect([image.readUInt32BE(16), image.readUInt32BE(20)]).toEqual([1200, 630]);
  });
});
