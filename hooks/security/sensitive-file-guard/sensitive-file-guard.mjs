#!/usr/bin/env node
/**
 * sensitive-file-guard: a PreToolUse hook that blocks Read, Edit, Write,
 * MultiEdit, Grep, and Bash tool operations that target sensitive files (.env, credentials, SSH keys,
 * certificates, secret files, AWS config, netrc, and similar).
 *
 * Motivation: command-guard blocks destructive shell commands, but a `cat .env`
 * or a `Read` tool call targeting `.env.production` is not destructive — it is
 * exfiltration. This hook closes that gap.
 *
 * Fails open: any error in the hook itself exits 0 so it can never break a
 * legitimate file operation. Zero dependencies (Node standard library, node >= 18).
 */

import { homedir } from "node:os";
import { stdin } from "node:process";

/**
 * Patterns matched against file paths (for Read/Edit/Write) and against command
 * strings (for Bash). Tested against the basename and the full normalized path.
 *
 * Intentionally conservative: only files that are almost always secrets and
 * almost never needed by an agentic task. A CI pipeline reading its own .env
 * is not a case Claude Code needs to handle autonomously.
 */
const SENSITIVE_PATH_PATTERNS = [
  // .env files (any case, any number of suffix segments) are matched in
  // isSensitivePath, which also applies the template exemption.
  // Git's plaintext credential store
  /(?:^|\/)\.git-credentials$/i,
  // Generic credential files
  /(?:^|\/)credentials?(?:\.(json|ya?ml|toml|ini|txt))?$/i,
  // SSH private keys (not .pub — public keys are fine)
  /(?:^|\/)id_(rsa|dsa|ecdsa|ed25519)$/,
  // Certificate and key containers
  /\.(pem|p12|pfx|cer|crt|der)$/i,
  // Raw private key files
  /(?:^|\/).*\.(key)$/i,
  // AWS credentials
  /(?:^|\/)\.aws\/(credentials|config)$/,
  // Netrc (stores login credentials for CLI tools)
  /(?:^|\/)\.netrc$/,
  /(?:^|\/)_netrc$/,
  // macOS Keychain exports
  /\.keychain(-db)?$/i,
  // Token files: hidden dotfiles (.token, .tokens.json) and explicitly
  // credential-flavored names (auth_token.json, api-tokens.txt). A bare
  // tokens.json is the standard design-tokens file, not a secret.
  /(?:^|\/)\.tokens?(?:\.(json|txt|env))?$/i,
  /(?:^|\/)(auth|access|api|refresh|bearer)[-_]tokens?(?:\.(json|txt|env))?$/i,
  // Secret/secrets files
  /(?:^|\/)secrets?(?:\.(json|ya?ml|toml|env|txt))?$/i,
  // API key files
  /(?:^|\/)api[_-]?keys?(?:\.(json|ya?ml|toml|txt))?$/i,
  // GPG private key exports
  /(?:^|\/).*\.gpg$/i,
  // OAuth token stores. `cred(ential)?s?` matters: the documented example is
  // `.oauth_credentials.json`, which `cred|creds` alone does not match.
  /(?:^|\/)\.?oauth[_-]?(token|cred(ential)?)s?(?:\.(json|txt))?$/i,
  // Service account / auth files common to GCP/Firebase
  /(?:^|\/)service[_-]?account(?:s)?(?:\.(json|ya?ml))?$/i,
];

/**
 * Additionally scan Bash command strings for shell operations that read
 * sensitive files. Matches patterns like: cat .env, less .env.local, etc.
 */
const SENSITIVE_BASH_PATTERNS = [
  // Shell commands that read file contents targeting sensitive names
  /\b(cat|less|more|head|tail|bat|view|open|nano|vim?|emacs|code)\b[^|;&]*(?:\/|^)?\.env(\.(?!(example|sample|template|dist)\b)[a-zA-Z0-9]+)?(\s|$|>|;)/,
  /\b(cat|less|more|head|tail|bat)\b[^|;&]*\bcredentials?\b/i,
  /\b(cat|less|more|head|tail|bat)\b[^|;&]*\bid_(rsa|dsa|ecdsa|ed25519)\b/,
  /\b(cat|less|more|head|tail|bat)\b[^|;&]*\.aws\/credentials/,
  /\b(cat|less|more|head|tail|bat)\b[^|;&]*\.netrc\b/,
  /\b(cat|less|more|head|tail|bat)\b[^|;&]*secrets?\.(?:json|ya?ml|toml|env|txt)/i,
  /\b(cat|less|more|head|tail|bat)\b[^|;&]*api[_-]?keys?\.(?:json|ya?ml|txt)/i,
  /\b(cat|less|more|head|tail|bat)\b[^|;&]*service[_-]?account\.json/i,
];

/**
 * Environment variable dumps, with env/printenv in command position so that a
 * flag such as `--env=ci` does not count. Matched against the whole command,
 * because the redirect is the point.
 */
const ENV_DUMP_PATTERN = /(?:^|[\n;&|(]\s*)(?:sudo\s+)?(?:env|printenv)\b[^|;&\n]*>\s*\S/;

/** Commands that only inspect or change metadata, so their arguments are not read. */
const NO_READ_COMMANDS = new Set([
  "echo",
  "printf",
  "ls",
  "test",
  "[",
  "[[",
  "touch",
  "rm",
  "mkdir",
  "stat",
  "file",
  "chmod",
  "chown",
]);

/** Commands whose last positional argument is a destination, not a source. */
const COPY_COMMANDS = new Set(["cp", "mv", "rsync", "scp", "install"]);

/** git subcommands that list or check names without printing file contents. */
const GIT_NAME_ONLY_SUBCOMMANDS = new Set(["check-ignore", "ls-files", "status"]);

/** Wrappers that run the next word as the real command. */
const COMMAND_WRAPPERS = new Set(["sudo", "env", "command", "exec", "nohup", "time"]);

/** Placeholder suffixes that mark a .env file as a template, not a secret. */
const ENV_TEMPLATE_SEGMENTS = new Set(["example", "sample", "template", "dist"]);

/** Files that are secrets only when they sit directly in the home directory. */
const HOME_ONLY_FILES = [
  ".npmrc",
  ".pypirc",
  ".docker/config.json",
  ".kube/config",
  ".config/gh/hosts.yml",
];

/** Tools that carry a file path in their input. Grep is handled separately. */
const FILE_TOOLS = new Set(["Read", "Edit", "Write", "MultiEdit"]);

/** True for .env, .env.local, .ENV, .env.production.local, but not .env.example or .env.local.example. */
function isEnvFile(normalized) {
  const base = normalized.slice(normalized.lastIndexOf("/") + 1).toLowerCase();
  if (!/^\.env(\.[a-z0-9_-]+)*$/.test(base)) return false;
  return !base
    .split(".")
    .slice(2)
    .some((segment) => ENV_TEMPLATE_SEGMENTS.has(segment));
}

function homeDir() {
  return homedir().replace(/\\/g, "/").replace(/\/+$/, "");
}

function isSensitivePath(filePath) {
  if (!filePath || typeof filePath !== "string") return false;
  const home = homeDir();
  const normalized = filePath.replace(/\\/g, "/").replace(/^(?:~|\$HOME|\$\{HOME\})(?=\/)/, home);
  if (isEnvFile(normalized)) return true;
  if (home && HOME_ONLY_FILES.some((rel) => normalized === `${home}/${rel}`)) return true;
  return SENSITIVE_PATH_PATTERNS.some((pattern) => pattern.test(normalized));
}

/**
 * Drop unquoted comments (` # …` to end of line) so prose in a comment cannot
 * trigger a block. Works line by line, so a comment never hides the commands on
 * the lines after it. Minimal state machine: a # outside quotes, preceded by
 * whitespace or at the start of the line, starts a comment.
 */
function stripLineComment(line) {
  let quote = null;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quote) {
      if (ch === quote) quote = null;
    } else if (ch === "'" || ch === '"') {
      quote = ch;
    } else if (ch === "#" && (i === 0 || /\s/.test(line[i - 1]))) {
      return line.slice(0, i);
    }
  }
  return line;
}

function stripComment(command) {
  return command.split("\n").map(stripLineComment).join("\n");
}

/**
 * Split a command into simple-command segments, each a list of words. Segments
 * break on unquoted && || ; | & newlines, parentheses and backticks, so the
 * inside of `$(...)` becomes its own segment. Quotes are removed from words.
 * A word right after > or >> is marked as a write target, and one right after
 * < as a read redirect.
 */
function shellSegments(command) {
  const segments = [];
  let words = [];
  let current = "";
  let quote = null;
  let pending = null;
  const flush = () => {
    if (current) {
      words.push({ text: current, redirect: pending });
      pending = null;
    }
    current = "";
  };
  const endSegment = () => {
    flush();
    if (words.length) segments.push(words);
    words = [];
    pending = null;
  };
  for (const ch of command) {
    if (quote) {
      if (ch === quote) quote = null;
      else current += ch;
    } else if (ch === "'" || ch === '"') {
      quote = ch;
    } else if (ch === ">" || ch === "<") {
      flush();
      pending = ch === ">" ? "write" : "read";
    } else if (/\s/.test(ch) && ch !== "\n") {
      flush();
    } else if (";|&()`\n".includes(ch)) {
      endSegment();
    } else {
      current += ch;
    }
  }
  endSegment();
  return segments;
}

/** The words of a segment that a program may read, as opposed to write or merely stat. */
function readCandidates(words) {
  const candidates = words.filter((w) => w.redirect === "read").map((w) => w.text);
  const plain = words.filter((w) => w.redirect === null).map((w) => w.text);

  let idx = 0;
  while (idx < plain.length) {
    const word = plain[idx];
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(word)) {
      idx++;
    } else if (COMMAND_WRAPPERS.has(word)) {
      idx++;
      while (idx < plain.length && plain[idx].startsWith("-")) idx++;
    } else {
      break;
    }
  }
  if (idx >= plain.length) return candidates;

  const command = plain[idx].slice(plain[idx].lastIndexOf("/") + 1);
  const args = plain.slice(idx + 1);
  if (NO_READ_COMMANDS.has(command)) return candidates;
  if (COPY_COMMANDS.has(command)) {
    const positional = args.filter((a) => !a.startsWith("-"));
    return [...candidates, ...positional.slice(0, -1), ...args.filter((a) => a.startsWith("-"))];
  }
  if (command === "git") {
    const sub = args.find((a) => !a.startsWith("-"));
    if (sub && GIT_NAME_ONLY_SUBCOMMANDS.has(sub)) return candidates;
  }
  return [...candidates, ...plain.slice(idx)];
}

/** The first word that names a sensitive file, ignoring values handed to --env-file. */
function findSensitiveToken(segments) {
  for (const words of segments) {
    const tokens = readCandidates(words);
    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i];
      if (token === "--env-file") {
        i++;
        continue;
      }
      if (token.startsWith("--env-file=")) continue;
      if (isSensitivePath(token)) return token;
    }
  }
  return null;
}

/**
 * Run the read-command patterns against each segment with write-redirect
 * targets removed, so `cat .env.example > .env` is not a read of `.env`.
 */
function isSensitiveBashCommand(segments, effective) {
  if (ENV_DUMP_PATTERN.test(effective)) return true;
  return segments.some((words) => {
    const text = words
      .filter((w) => w.redirect !== "write")
      .map((w) => w.text)
      .join(" ");
    return SENSITIVE_BASH_PATTERNS.some((pattern) => pattern.test(text));
  });
}

async function readStdin() {
  let raw = "";
  for await (const chunk of stdin) raw += chunk;
  return raw;
}

function block(reason, target) {
  process.stderr.write(
    `Blocked by sensitive-file-guard: ${reason}.\nTarget: ${target}\n\nIf you need to read this file, do it yourself — do not ask Claude to read it.\n`,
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

  const tool = event?.tool_name;
  const input = event?.tool_input;

  if (tool === "Grep") {
    const searchPath = input?.path ?? "";
    const glob = typeof input?.glob === "string" ? input.glob : "";
    const globTargetsSecret =
      glob !== "" &&
      (isSensitivePath(glob.replace(/^\*\*\//, "")) ||
        glob.toLowerCase().startsWith(".env") ||
        glob.toLowerCase().includes("/.env"));
    if (isSensitivePath(searchPath) || globTargetsSecret) {
      const target = globTargetsSecret ? glob : searchPath;
      block(`the Grep search targets "${target}" which matches a sensitive-file pattern`, target);
    }
  }

  if (FILE_TOOLS.has(tool)) {
    const filePath = input?.file_path ?? input?.path ?? "";
    if (isSensitivePath(filePath)) {
      block(
        `the file "${filePath}" matches a sensitive-file pattern (credentials, keys, secrets, or .env)`,
        filePath,
      );
    }
  }

  if (tool === "Bash") {
    const command = typeof input?.command === "string" ? input.command : "";
    // Match against the command with trailing comments removed, so prose in a
    // comment cannot trigger a block; report the original command when blocking.
    const effective = stripComment(command);

    // Check whether any word of the command names a sensitive path, however it
    // is quoted and whichever program reads it.
    const segments = shellSegments(effective);
    const sensitiveToken = findSensitiveToken(segments);
    if (sensitiveToken) {
      block(
        `the Bash command targets "${sensitiveToken}" which matches a sensitive-file pattern`,
        command,
      );
    }

    // Check Bash-specific shell-read patterns
    if (isSensitiveBashCommand(segments, effective)) {
      block("the Bash command reads or dumps a sensitive file or environment variables", command);
    }
  }

  process.exit(0);
}

main().catch(() => process.exit(0));
