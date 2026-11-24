import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The demo page. `base: "./"` makes every asset path relative, so the built files work from any
// subfolder of a website and from a local static server.
export default defineConfig({
  root: import.meta.dirname,
  base: "./",
  plugins: [react()],
  build: {
    outDir: "dist",
    emptyOutDir: true,
    // Fonts stay separate files; nothing is inlined as a data: URL that a strict CSP might refuse.
    assetsInlineLimit: 0,
  },
  server: { port: 5173, strictPort: false },
  preview: { port: 4173 },
});
