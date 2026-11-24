// Guards two design constraints on the core (everything under src/ that is not a test):
// it must run in a browser, so no Node-only APIs, and it must never read the machine's
// clock or time zone. The core does not use the built-in date type or Intl at all, which
// makes the second rule checkable by reading the source.

import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sourceRoot = new URL("./", import.meta.url);

const forbidden: readonly { name: string; pattern: RegExp }[] = [
  { name: "the built-in Date", pattern: /\bDate\b/ },
  { name: "Intl (reads the machine's locale and time zone)", pattern: /\bIntl\b/ },
  { name: "toLocale... methods", pattern: /\btoLocale\w*/ },
  { name: "performance.now", pattern: /\bperformance\s*\.\s*now\b/ },
  { name: "Math.random", pattern: /\bMath\s*\.\s*random\b/ },
  { name: "process", pattern: /\bprocess\b/ },
  { name: "a node: import", pattern: /["']node:/ },
  { name: "a Node built-in import", pattern: /from\s+["'](fs|path|crypto|os|child_process|util)["']/ },
  { name: "require()", pattern: /\brequire\s*\(/ },
  // The network clients and everything that touches the environment live in runner/, outside the core.
  { name: "the Anthropic SDK", pattern: /["']@anthropic-ai\// },
  { name: "an import from runner/", pattern: /from\s+["'](\.\.\/)+runner\// },
  ...mcpImports(),
];

/** The MCP server is an adapter outside the core: no file under src/, test or not, may use it or its SDK. */
function mcpImports(): { name: string; pattern: RegExp }[] {
  return [
    { name: "the MCP SDK", pattern: /["']@modelcontextprotocol\// },
    { name: "an import from mcp/", pattern: /["'](\.\.\/)+mcp\// },
  ];
}

function sourceFiles(): string[] {
  return readdirSync(sourceRoot, { recursive: true, encoding: "utf8" })
    .map((file) => file.split(String.fromCharCode(92)).join("/"))
    .filter((file) => file.endsWith(".ts"));
}

function coreFiles(): string[] {
  return sourceFiles().filter((file) => !file.endsWith(".test.ts"));
}

describe("Core purity", () => {
  it("finds the core source files", () => {
    expect(coreFiles()).toEqual(
      expect.arrayContaining([
        "demo-company.ts",
        "front-desk/front-desk.ts",
        "shared/calendar.ts",
        "agent/conversation.ts",
        "agent/tools.ts",
        "agent/model.ts",
        "scenarios/play.ts",
        "scenarios/audit.ts",
        "scenarios/library/emergency.ts",
        "scenarios/scripts/index.ts",
      ]),
    );
  });

  it("uses no clock, no time zone and no Node-only API anywhere in the core", () => {
    const violations: string[] = [];
    for (const file of coreFiles()) {
      const source = readFileSync(new URL(file, sourceRoot), "utf8");
      for (const { name, pattern } of forbidden) {
        if (pattern.test(source)) violations.push(`${file} uses ${name}`);
      }
    }

    expect(violations).toEqual([]);
  });

  it("has no file under src/, tests included, that imports from mcp/ or the MCP SDK", () => {
    const violations: string[] = [];
    // This file is left out: it holds the patterns and the examples below as text.
    for (const file of sourceFiles().filter((candidate) => candidate !== "core-purity.test.ts")) {
      const source = readFileSync(new URL(file, sourceRoot), "utf8");
      for (const { name, pattern } of mcpImports()) {
        if (pattern.test(source)) violations.push(`${file} uses ${name}`);
      }
    }

    expect(violations).toEqual([]);
  });

  it("would notice an import from mcp/ or the MCP SDK", () => {
    const caught = (source: string) => mcpImports().filter(({ pattern }) => pattern.test(source)).map(({ name }) => name);

    expect(caught(`import { Server } from "@modelcontextprotocol/sdk/server/index.js";`)).toEqual(["the MCP SDK"]);
    expect(caught(`import { startUp } from "../../mcp/start-up";`)).toEqual(["an import from mcp/"]);
    expect(caught(`import { runTool } from "./tools";`)).toEqual([]);
  });
});
