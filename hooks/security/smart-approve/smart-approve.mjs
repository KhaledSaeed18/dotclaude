#!/usr/bin/env node
/**
 * smart-approve: a PreToolUse hook that decomposes compound Bash commands
 * (&&, ||, ;, |, $(...), backticks, subshell parens) into their component
 * sub-commands and checks each one independently against a deny list.
 *
 * What decomposition actually buys, stated precisely: the deny rules are
 * unanchored, so plain chaining (`safe-command && rm -rf /`) is already caught
 * by matching the full string. The gap is wrapping syntax that breaks a rule's
 * end-of-token terminator — `echo $(rm -rf /)`, `` `chmod -R 777 /` ``,
 * `(rm -rf /)`, `if true; then rm -rf /; fi`. Splitting hands each rule an
 * isolated sub-command with a clean boundary, so those match too.
 *
 * The rules here are identical to command-guard's; the added protection comes
 * from where they are applied, not from extra rules.
 *
 * Fails open: any error in the hook itself exits 0 so it can never break a
 * legitimate command. Zero dependencies (Node standard library, node >= 18).
 */

import { stdin } from "node:process";

/**
 * Deny rules, each tested against every decomposed sub-command in turn.
 * The test regex is matched against the whitespace-normalized sub-command.
 */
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

/**
 * Decompose a compound shell command into its constituent sub-commands so each
 * can be checked independently. Splits on &&, ||, ;, and | (single pipe). Also
 * extracts $(...) and backtick sub-expressions recursively (one level deep).
 */
function decompose(command) {
  const pieces = [];

  // Split on &&, ||, ;, single-pipe, and subshell parens. The parens matter:
  // `(rm -rf /)` evades the deny rules on the full string because the closing
  // `)` defeats the rule's end-of-token terminator. Splitting there hands the
  // rule a clean `rm -rf /` to match.
  const parts = command.split(/&&|\|\|?|;|\(|\)/);

  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed) pieces.push(trimmed);

    // Backticks still need lifting out: unlike parens they are not split on,
    // so `echo \`rm -rf ~\`` would otherwise only ever be seen whole.
    // ($(...) needs no equivalent — splitting on parens already isolates it.)
    for (const bm of part.matchAll(/`([^`]+)`/g)) {
      if (bm[1]) pieces.push(bm[1].trim());
    }
  }

  return pieces.filter(Boolean);
}

async function readStdin() {
  let raw = "";
  for await (const chunk of stdin) raw += chunk;
  return raw;
}

function block(reason, sub, original) {
  process.stderr.write(
    `Blocked by smart-approve: ${reason}.\nSub-command: ${sub}\nFull command: ${original}\n`,
  );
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

  if (event?.tool_name !== "Bash") process.exit(0);
  const command =
    event.tool_input && typeof event.tool_input.command === "string"
      ? event.tool_input.command
      : "";
  if (!command) process.exit(0);

  // Check the full command first, then each decomposed piece. The full-command
  // pass is what catches patterns that span an operator the decomposer splits
  // on: `curl … | sh`, `wget … | sh`, and the fork bomb all contain a `|` or
  // `;`, so they can never survive inside a single sub-command.
  const candidates = [command, ...decompose(command)];

  for (const [index, sub] of candidates.entries()) {
    // Strip quotes that wrap a whole token (`rm -rf "/"` -> `rm -rf /`). Only
    // a token that is entirely quoted loses them, so quoted prose such as
    // `echo "rm -rf /"` stays quoted and is not mistaken for a command.
    const normalized = sub
      .replace(/\s+/g, " ")
      .trim()
      .replace(/(^|\s)(["'])([^"'\s]*)\2(?=\s|$)/g, "$1$3");
    for (const rule of RULES) {
      if (rule.test.test(normalized)) block(rule.reason, sub, command);
    }
    // Decomposed pieces only (index 0 is the full command).
    if (index > 0 && isForcePushToProtected(sub)) {
      block("force-pushing to main or master can overwrite shared history", sub, command);
    }
  }

  process.exit(0);
}

main().catch(() => process.exit(0));
