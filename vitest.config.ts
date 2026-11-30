import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts", "web/src/**/*.test.ts", "web/*.test.ts", "runner/**/*.test.ts", "mcp/**/*.test.ts", "web/scripts/**/*.test.ts", "scripts/**/*.test.ts"],
  },
});
