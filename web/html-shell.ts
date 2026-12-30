// The page's HTML shell (web/index.html) holds placeholders such as {{title}} instead of text, and
// this build hook fills them from the strings module, in the dev server and in the build. So the
// title, the description and the no-script text a visitor or a search engine sees before the
// script runs come from the same place as the rest of the page's text. They are Hungarian, the page's
// default. The preview of a shared link (the og: tags) is English for either language, like the
// portfolio site's main page: whoever makes the preview runs no script, so it cannot follow ?lang=en.

import type { Plugin } from "vite";
import { en, enShare, hu } from "./src/strings";

/** The texts of the shell, by placeholder name. */
export const shellTexts = {
  title: hu.page.title,
  description: hu.page.description,
  noScript: hu.page.noScript,
  shareTitle: en.page.title,
  shareDescription: en.page.description,
  shareImageAlt: enShare.imageAlt,
} as const;

const escapes: Readonly<Record<string, string>> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escapeHtml = (text: string): string => text.replace(/[&<>"']/g, (char) => escapes[char] ?? char);

/**
 * Writes each text, HTML-escaped, into its `{{name}}` placeholder. Throws when a placeholder is
 * missing or appears more than once, or when the shell has a placeholder no text fills.
 */
export function fillHtmlShell(template: string, texts: Readonly<Record<string, string>>): string {
  let html = template;
  for (const [name, text] of Object.entries(texts)) {
    const placeholder = `{{${name}}}`;
    const count = html.split(placeholder).length - 1;
    if (count !== 1) throw new Error(`the HTML shell holds "${placeholder}" ${count} times, not once`);
    html = html.replace(placeholder, () => escapeHtml(text));
  }
  const left = /\{\{[^}]*\}\}/.exec(html);
  if (left) throw new Error(`the HTML shell holds ${left[0]}, which no text fills`);
  return html;
}

/** The Vite plugin: fills web/index.html before Vite reads its scripts and links. */
export function htmlShell(): Plugin {
  return {
    name: "html-shell",
    transformIndexHtml: { order: "pre", handler: (html) => fillHtmlShell(html, shellTexts) },
  };
}
