// The API key read from a file outside the repository (--key-file), so the key never has to be
// put in the environment, where every program the shell starts would receive it. The key is
// returned to the caller only; it is never put into process.env, and no message here contains
// any part of it.

import { existsSync, readFileSync, realpathSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

/** The setting the file must hold. */
export const KEY_SETTING = "ANTHROPIC_API_KEY";

/** Why a key file was refused. The message names the file and the setting, never the value. */
export class KeyFileError extends Error {}

/** The UTF-8 byte order mark, as the one character it decodes to. */
const BYTE_ORDER_MARK = 0xfeff;

/** The value without one pair of matching single or double quotes around it. */
function unquoted(value: string): string {
  const first = value[0];
  if (value.length >= 2 && (first === '"' || first === "'") && value.endsWith(first)) return value.slice(1, -1);
  return value;
}

/**
 * The value of ANTHROPIC_API_KEY in the text of a key file: one NAME=value setting per line;
 * blank lines and lines starting with # are ignored, spaces around the name and the value are
 * trimmed, one pair of matching quotes around the value is removed, a byte order mark at the
 * start is tolerated, and other settings are ignored. Undefined when there is no such line.
 */
function keyIn(text: string): string | undefined {
  const body = text.charCodeAt(0) === BYTE_ORDER_MARK ? text.slice(1) : text;
  for (const line of body.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed === "" || trimmed.startsWith("#")) continue;
    const equals = trimmed.indexOf("=");
    if (equals < 0) continue;
    if (trimmed.slice(0, equals).trim() === KEY_SETTING) return unquoted(trimmed.slice(equals + 1).trim());
  }
  return undefined;
}

/** The text of the file, or a KeyFileError that says why it cannot be had. Only the error code is used, never the error's own text. */
function fileText(path: string): string {
  try {
    return readFileSync(path, "utf8");
  } catch (error) {
    const code = error instanceof Error && "code" in error && typeof error.code === "string" ? error.code : undefined;
    if (code === "ENOENT") throw new KeyFileError(`--key-file ${path}: the file does not exist.`);
    throw new KeyFileError(`--key-file ${path}: the file cannot be read${code === undefined ? "" : ` (${code})`}.`);
  }
}

/** What stands in for the key wherever a text would have contained it. */
export const REDACTED = "[redacted]";

/** A function that replaces every occurrence of the key in a text. */
export function redactorOf(key: string): (text: string) => string {
  return (text) => text.split(key).join(REDACTED);
}

/** This project's repository: the folder that holds its package.json, one above runner/. */
export const repositoryRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));

/**
 * The path made absolute (against the working folder), with . and .. resolved, and with links and
 * the true letter case of its longest existing part, so two spellings of one place compare equal.
 */
function canonical(path: string): string {
  const absolute = resolve(path);
  const rest: string[] = [];
  let existing = absolute;
  while (!existsSync(existing)) {
    const parent = dirname(existing);
    if (parent === existing) return absolute;
    rest.unshift(basename(existing));
    existing = parent;
  }
  return join(realpathSync.native(existing), ...rest);
}

/** True when path is folder or lies anywhere below it. Letter case is ignored on Windows, whose file names ignore it. */
export function isWithin(path: string, folder: string): boolean {
  const fold = (value: string) => (process.platform === "win32" ? value.toLowerCase() : value);
  const between = relative(fold(canonical(folder)), fold(canonical(path)));
  return between === "" || (between !== ".." && !between.startsWith(`..${sep}`) && !isAbsolute(between));
}

/** The value of ANTHROPIC_API_KEY in the file at path; a KeyFileError when there is none to use. */
export function readKeyFile(path: string): string {
  // Checked before the file is opened: a key file in the repository could be committed by accident.
  if (isWithin(path, repositoryRoot)) {
    throw new KeyFileError(
      `--key-file ${path}: the file lies inside this project's repository (${repositoryRoot}); keep the key file outside it, so it can never be committed.`,
    );
  }
  const key = keyIn(fileText(path));
  if (key === undefined) throw new KeyFileError(`--key-file ${path}: the file has no ${KEY_SETTING} line.`);
  if (key === "") throw new KeyFileError(`--key-file ${path}: ${KEY_SETTING} is empty.`);
  return key;
}
