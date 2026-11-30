#!/usr/bin/env node
/**
 * command-guard: a PreToolUse hook that blocks a short list of catastrophic,
 * irreversible Bash commands before they run.
 *
 * Claude Code pipes the tool event to this script on stdin. If the command
 * matches a dangerous pattern, the script writes a reason to stderr and exits 2,
 * which tells Claude Code to block the tool call. Otherwise it exits 0 and the
 * normal permission flow continues.
 *
 * This is a deterministic safety net, not airtight security: it catches the
 * textbook foot-guns, and an obfuscated command can still slip past. Tune the
 * RULES list below for your own environment. The script swallows its own errors
 * and exits 0 so it can never break a legitimate command.
 *
 * Zero dependencies (Node standard library, node >= 18).
 */

import { stdin } from "node:process";

/** Each rule tests the normalized command string and explains the block. */
const RULES = [
  {
    // Case-insensitive: macOS file systems ignore case (`RM`) and `-R` is
    // the same flag as `-r`. Quotes around a whole target token (`"/"`) are
    // stripped before matching, see the normalization in main.
    test: /\brm\b(?=[^|;&]*\s-\S*r)(?=[^|;&]*\s-\S*f)[^|;&]*\s(\/|~|\$HOME|\/\*)(\s|$|\/)/i,
    reason: "recursive force delete targeting the filesystem root or home directory",
  },
  {
    test: /:\(\)\s*\{\s*:\s*\|\s*:&\s*\}\s*;\s*:/,
    reason: "shell fork bomb",
  },
  {
    test: /\bdd\b[^|;&]*\bof=\/dev\/(sd|nvme|disk|hd)/,
    reason: "dd writing directly to a raw disk device",
  },
  {
    test: /\bmkfs(\.\w+)?\b[^|;&]*\/dev\//,
    reason: "formatting a raw disk device with mkfs",
  },
  {
    test: />\s*\/dev\/(sd|nvme|disk|hd)\w*/,
    reason: "redirecting output onto a raw disk device",
  },
  {
    test: /\bchmod\s+-R\s+0?777\s+\/(\s|$)/,
    reason: "recursive chmod 777 on the filesystem root",
  },
  // The interpreter may be any common shell, optionally behind sudo.
  {
    test: /\bcurl\b.*\|\s*(?:sudo\s+(?:-\S+\s+)*)?(?:ba|z|k|da|fi)?sh\b/,
    reason: "piping curl output directly to a shell interpreter (remote code execution risk)",
  },
  {
    test: /\bwget\b.*\|\s*(?:sudo\s+(?:-\S+\s+)*)?(?:ba|z|k|da|fi)?sh\b/,
    reason: "piping wget output directly to a shell interpreter (remote code execution risk)",
  },
  // Substitution forms: `bash -c "$(curl ...)"` and `sh <(curl ...)`.
  {
    test: /\b(?:ba|z|k|da)?sh\b[^|;&]*(?:-c\s*["']?\$\(|<\()\s*(?:curl|wget)\b/,
    reason: "executing a downloaded script through a shell",
  },
];

/**
 * Force-pushing to a shared branch is a three-part check (a push, a force
 * flag or `+` refspec, a protected name) that must all hold inside ONE
 * command segment, so `git push origin main && rm -f x` is not a false hit.
 */
function isForcePushToProtected(command) {
  return command.split(/&&|\|\||[;|\n]/).some((segment) => {
    const seg = segment.replace(/\s+/g, " ");
    if (!/\bgit\s+push\b/.test(seg)) return false;
    // main/master must stand alone (whitespace, refspec colon, `+` force
    // prefix, or string edges) so branch names like fix-main-menu are not
    // caught.
    const protectedName = /(?:^|[\s:+])(main|master)(?=$|[\s'";&|])/.test(seg);
    // A leading `+` on the refspec forces the push without any flag.
    const forced =
      /(-f\b|--force\b|--force-with-lease\b)/.test(seg) ||
      /(?:^|[\s:])\+(main|master)(?=$|[\s'";&|])/.test(seg);
    return forced && protectedName;
  });
}

async function readStdin() {
  let raw = "";
  for await (const chunk of stdin) raw += chunk;
  return raw;
}

function block(reason, command) {
  process.stderr.write(`Blocked by command-guard: ${reason}.\nCommand: ${command}\n`);
  process.exit(2);
}

async function main() {
  const raw = await readStdin();
  let event;
  try {
    event = JSON.parse(raw);
  } catch {
    process.exit(0);
  }

  // Only inspect Bash commands; anything else is none of this hook's business.
  if (event?.tool_name !== "Bash") process.exit(0);
  const command =
    event.tool_input && typeof event.tool_input.command === "string"
      ? event.tool_input.command
      : "";
  if (!command) process.exit(0);

  // Strip quotes that wrap a whole token (`rm -rf "/"` -> `rm -rf /`). Only a
  // token that is entirely quoted loses them, so quoted prose such as
  // `echo "rm -rf /"` stays quoted and is not mistaken for a command.
  const normalized = command
    .replace(/\s+/g, " ")
    .trim()
    .replace(/(^|\s)(["'])([^"'\s]*)\2(?=\s|$)/g, "$1$3");

  for (const rule of RULES) {
    if (rule.test.test(normalized)) block(rule.reason, command);
  }
  if (isForcePushToProtected(command)) {
    block("force-pushing to main or master can overwrite shared history", command);
  }

  process.exit(0);
}

main().catch(() => process.exit(0));
