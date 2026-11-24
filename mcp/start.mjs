// Launcher of the booking MCP server: `node <path to this file> --contact <contact>`.
//
// The project has no build step, so the TypeScript entry point runs through tsx, registered here
// in this same process. It resolves from this file's folder, not the working directory, so a
// client application may start the server from anywhere. tsx writes nothing to standard output.

import { register } from "tsx/esm/api";

register();
await import("./main.ts");
