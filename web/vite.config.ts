import react from "@vitejs/plugin-react";
import { isAbsolute, join, relative, resolve } from "node:path";
import { defineConfig } from "vite";
import { htmlShell } from "./html-shell.ts";
import { demoData } from "./vite-data.ts";

// The demo page. `base: "./"` makes every asset path relative, so the built files work from any
// subfolder of a website and from a local static server.
//
// Data: the records in web/records and the Run reports in reports/ (the runner writes both), and the
// English translations of the records in web/translations/en (a review build has none).
// A review build reads artificial data instead, from the folder in DEMO_REVIEW_DATA (its
// `records` and `reports` subfolders), and writes into that folder's `dist`, never into web/dist.
// That folder must lie outside the repository, so artificial data cannot be committed by accident.
// The page then shows a notice that its data is artificial. See web/scripts/review.ts.
//
// Text: web/index.html's title, description and no-script text are written in from the strings
// module by web/html-shell.ts.

const web = import.meta.dirname;
const repository = resolve(web, "..");
const reviewData = process.env["DEMO_REVIEW_DATA"];

function outsideRepository(folder: string): boolean {
  const path = relative(repository, resolve(folder));
  return path.startsWith("..") || isAbsolute(path);
}

if (reviewData !== undefined && (!isAbsolute(reviewData) || !outsideRepository(reviewData))) {
  throw new Error(`DEMO_REVIEW_DATA must be an absolute folder outside ${repository}, not "${reviewData}".`);
}

const translationsDir = join(web, "translations", "en");
const folders =
  reviewData === undefined
    ? { recordsDir: join(web, "records"), reportsDir: join(repository, "reports"), translationsDir, reviewBuild: false }
    : { recordsDir: join(reviewData, "records"), reportsDir: join(reviewData, "reports"), reviewBuild: true };

export default defineConfig({
  root: web,
  base: "./",
  plugins: [react(), demoData(folders), htmlShell()],
  build: {
    outDir: reviewData === undefined ? "dist" : join(reviewData, "dist"),
    emptyOutDir: true,
    // Fonts stay separate files; nothing is inlined as a data: URL that a strict CSP might refuse.
    assetsInlineLimit: 0,
    rollupOptions: {
      output: {
        // A record and its translation share a file name; the prefix tells their built files apart.
        chunkFileNames: (chunk) => `assets/${chunk.facadeModuleId?.includes("/translations/en/") ? "translation-en-" : ""}[name]-[hash].js`,
      },
    },
  },
  server: { port: 5173, strictPort: false, fs: { allow: reviewData === undefined ? [repository] : [repository, reviewData] } },
  preview: { port: 4173 },
});
