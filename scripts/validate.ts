/**
 * validate.ts: integrity checks for the registry.
 *
 * Source layout is `skills/<category>/<name>/SKILL.md`. The category is the
 * folder a skill lives in. This script owns the rules shadcn cannot know about
 * (manifest present, frontmatter shape, name matches folder, naming convention,
 * category folder convention, globally-unique names) and then delegates
 * structural registry validation (duplicate names, include rules, missing
 * files) to `shadcn registry validate`.
 *
 * Run `pnpm validate`, or `pnpm validate --no-shadcn` to skip the shadcn step
 * (offline).
 */

import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { isAbsolute, join, relative, sep } from "node:path";
import matter from "gray-matter";
import { z } from "zod";

const ROOT = process.cwd();
const NAME_RE = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

/**
 * Frontmatter schemas, one per content type. The base shape (name/description,
 * optional title) is required everywhere; each type then layers on the optional
 * fields Claude Code understands for that family and validates their values.
 * Every schema passes through unknown keys, so authors can add fields we do not
 * model yet without tripping validation. The point is to catch typos in the
 * constrained fields (a bad color, an invalid model alias), not to forbid
 * anything Claude Code actually accepts.
 */
const AGENT_COLORS = [
  "red",
  "blue",
  "green",
  "yellow",
  "purple",
  "orange",
  "pink",
  "cyan",
] as const;
const MEMORY_SCOPES = ["user", "project", "local"] as const;
const EFFORT_LEVELS = ["low", "medium", "high", "xhigh", "max"] as const;
const PERMISSION_MODES = [
  "default",
  "acceptEdits",
  "auto",
  "dontAsk",
  "bypassPermissions",
  "plan",
] as const;
const MODEL_ALIASES = ["sonnet", "opus", "haiku", "inherit"] as const;

/** A model alias, or a full model id such as `claude-opus-4-8`. */
const modelSchema = z.union([
  z.enum(MODEL_ALIASES),
  z.string().regex(/^claude-[a-z0-9.-]+$/, "must be a model alias or a full claude model id"),
]);

/** Tool lists may be written as a comma string or a YAML array. */
const toolListSchema = z.union([z.string(), z.array(z.string())]);

const baseFrontmatter = z.object({
  name: z.string(),
  description: z.string(),
  title: z.string().optional(),
  summary: z.string({
    error: (issue) =>
      issue.input === undefined
        ? "missing summary; add one plain sentence (see CONTRIBUTING.md)"
        : "summary must be a string",
  }),
});

const skillFrontmatter = baseFrontmatter
  .extend({
    "argument-hint": z.string().optional(),
  })
  .passthrough();

const agentFrontmatter = baseFrontmatter
  .extend({
    tools: toolListSchema.optional(),
    disallowedTools: toolListSchema.optional(),
    model: modelSchema.optional(),
    color: z.enum(AGENT_COLORS).optional(),
    memory: z.enum(MEMORY_SCOPES).optional(),
    effort: z.enum(EFFORT_LEVELS).optional(),
    permissionMode: z.enum(PERMISSION_MODES).optional(),
    isolation: z.literal("worktree").optional(),
    background: z.boolean().optional(),
    maxTurns: z.number().optional(),
  })
  .passthrough();

const commandFrontmatter = baseFrontmatter
  .extend({
    "argument-hint": z.string().optional(),
    "allowed-tools": toolListSchema.optional(),
    model: modelSchema.optional(),
  })
  .passthrough();

const hookFrontmatter = baseFrontmatter.passthrough();

interface ContentType {
  dir: string;
  manifest: string;
  frontmatter: z.ZodTypeAny;
}

const CONTENT_TYPES: readonly ContentType[] = [
  { dir: "skills", manifest: "SKILL.md", frontmatter: skillFrontmatter },
  { dir: "agents", manifest: "AGENT.md", frontmatter: agentFrontmatter },
  { dir: "commands", manifest: "COMMAND.md", frontmatter: commandFrontmatter },
  { dir: "hooks", manifest: "HOOK.md", frontmatter: hookFrontmatter },
];

/** One item, located at `<dir>/<category>/<name>/`. */
interface Item {
  category: string;
  name: string;
}

/** The base fields every manifest carries, used after a type-specific parse. */
interface ParsedFrontmatter {
  name: string;
  description: string;
  title?: string;
  summary: string;
}

const SUMMARY_MIN = 40;
const SUMMARY_MAX = 150;

/** Rules for the human-facing one-line summary; returns one message per breach. */
function summaryProblems(summary: string, name: string): string[] {
  const text = summary.trim();
  const problems: string[] = [];
  if (text.length < SUMMARY_MIN || text.length > SUMMARY_MAX) {
    problems.push(
      `summary is ${text.length} characters; write between ${SUMMARY_MIN} and ${SUMMARY_MAX}`,
    );
  }
  if (!text.endsWith(".") || /[.!?]\s+\S/.test(text)) {
    problems.push("summary must be a single sentence ending in a full stop");
  }
  if (/^use when\b/i.test(text)) {
    problems.push('summary must say what the item does, not start with "Use when"');
  }
  const first = text.match(/^[\w-]+/)?.[0]?.toLowerCase();
  if (first === name.toLowerCase()) {
    problems.push("summary must not start with the item name");
  }
  return problems;
}

const RegistryChunkSchema = z.object({
  items: z.array(
    z.object({
      name: z.string(),
      files: z.array(z.object({ path: z.string() })).optional(),
    }),
  ),
});

function subdirs(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

/**
 * Walk `<dir>/<category>/<name>/`. A category folder that holds the manifest
 * directly (an item placed without its own folder) is reported via `errors`
 * rather than silently treated as an item.
 */
function items(ct: ContentType, errors: string[]): Item[] {
  const base = join(ROOT, ct.dir);
  if (!existsSync(base)) return [];
  const out: Item[] = [];
  for (const category of subdirs(base)) {
    const categoryDir = join(base, category);
    if (existsSync(join(categoryDir, ct.manifest))) {
      errors.push(
        `${ct.dir}/${category}: contains ${ct.manifest} directly; items must live in ${ct.dir}/<category>/<name>/`,
      );
      continue;
    }
    if (!NAME_RE.test(category)) {
      errors.push(
        `${ct.dir}/${category}: category "${category}" violates convention ${NAME_RE.source}`,
      );
    }
    for (const name of subdirs(categoryDir)) {
      out.push({ category, name });
    }
  }
  return out;
}

/**
 * Drop fenced code blocks and inline code spans so example links inside them
 * (`./reference/topic.md` shown as syntax) are not mistaken for real links.
 */
function stripCode(markdown: string): string {
  return markdown.replace(/```[\s\S]*?```/g, "").replace(/`[^`\n]*`/g, "");
}

const LINK_RE = /\]\(([^)]+)\)/g;

/**
 * Check that every relative link in the manifest resolves to a real file inside
 * the item folder. The manifest is the navigational entry point: a dead link to
 * a companion would survive `gen` but break after install. Only the manifest is
 * scanned, since reference and template files carry illustrative example links
 * (`./reference/topic.md`) that are intentionally not real.
 */
function checkManifestLinks(
  folder: string,
  manifest: string,
  label: string,
  errors: string[],
): void {
  const body = stripCode(readFileSync(join(folder, manifest), "utf8"));
  for (const match of body.matchAll(LINK_RE)) {
    // Drop an optional title (`](path "title")`) and any anchor.
    const target = (match[1] ?? "").trim().split(/\s+/)[0] ?? "";
    const pathPart = target.split("#")[0] ?? "";
    if (pathPart === "") continue;
    // Skip absolute URLs (scheme:...) and protocol-relative links.
    if (/^[a-z][a-z0-9+.-]*:/i.test(pathPart) || pathPart.startsWith("//")) continue;

    const resolved = join(folder, pathPart);
    const rel = relative(folder, resolved);
    if (rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
      errors.push(`${label}: ${manifest} links outside the item folder: "${pathPart}"`);
    } else if (!existsSync(resolved)) {
      errors.push(`${label}: ${manifest} has a broken relative link: "${pathPart}"`);
    }
  }
}

/** Every .md file under an item folder, as paths relative to it. */
function listMarkdown(folder: string): string[] {
  const out: string[] = [];
  const walk = (dir: string, prefix: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(join(dir, entry.name), rel);
      else if (entry.name.endsWith(".md")) out.push(rel);
    }
  };
  walk(folder, "");
  return out.sort();
}

function checkRegistryFiles(folder: string, label: string, errors: string[]): void {
  const regPath = join(folder, "registry.json");
  if (!existsSync(regPath)) {
    errors.push(`${label}: missing registry.json (run \`pnpm gen\`)`);
    return;
  }
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(regPath, "utf8"));
  } catch (error) {
    errors.push(`${label}: registry.json is not valid JSON: ${String(error)}`);
    return;
  }
  const parsed = RegistryChunkSchema.safeParse(raw);
  if (!parsed.success) {
    errors.push(`${label}: registry.json has an unexpected shape`);
    return;
  }
  for (const item of parsed.data.items) {
    for (const file of item.files ?? []) {
      if (!existsSync(join(folder, file.path))) {
        errors.push(`${label}: registry.json references missing file "${file.path}"`);
      }
    }
  }
}

/**
 * Licences under which content may be adapted into this registry. An item whose
 * manifest carries an `## Attribution` section must name one of these and link
 * to the source, so the provenance of borrowed material is never ambiguous.
 */
const ALLOWED_LICENSES =
  /\b(MIT|Apache[- ]2\.0|CC0|CC[- ]BY(?:[- ]4\.0)?|BSD[- ]?[23]?[- ]?Clause|ISC|Unlicense)\b/i;

function checkAttribution(body: string, label: string, errors: string[]): void {
  const adapted = body.match(/^## Attribution\s*\n([\s\S]*?)(?=^## |\s*$)/m);
  if (adapted) {
    const section = adapted[1] ?? "";
    if (!/https?:\/\/\S+/.test(section)) {
      errors.push(`${label}: Attribution section has no source URL`);
    }
    if (!ALLOWED_LICENSES.test(section)) {
      errors.push(
        `${label}: Attribution section names no permissive licence (MIT, Apache-2.0, CC0, CC-BY, BSD, ISC)`,
      );
    }
  }
  // "Inspired by" credits a shape or idea from a source nothing was copied
  // from (typically one that is not open-licensed); it needs a link only.
  const inspired = body.match(/^## Inspired by\s*\n([\s\S]*?)(?=^## |\s*$)/m);
  if (inspired && !/https?:\/\/\S+/.test(inspired[1] ?? "")) {
    errors.push(`${label}: Inspired by section has no source URL`);
  }
}

/**
 * Cross-references between items: "the \`paper-reader\` skill", "\`code-explorer\`
 * agent", "the \`/review-pr\` command". A reference to an item that does not exist is a broken
 * promise to the model reading the manifest, so it fails validation.
 */
const XREF_RE =
  /`([a-z0-9-]+)`\s+(?:skill|agent|command|hook)s?\b|\b(?:skill|agent|command|hook)s?\s+`([a-z0-9-]+)`|`\/([a-z0-9-]+)`\s+command\b/g;

/** Words the pattern matches that are not item references. */
const XREF_IGNORE = new Set([
  "command", // "a `command` hook" is the hook type, not an item
  "worktree", // git-worktrees describes a hypothetical `/worktree` command
]);

function collectXrefs(body: string): string[] {
  const out = new Set<string>();
  const prose = body.replace(/```[\s\S]*?```/g, "");
  for (const m of prose.matchAll(XREF_RE)) {
    const name = m[1] ?? m[2] ?? m[3];
    if (name && !XREF_IGNORE.has(name)) out.add(name);
  }
  return [...out];
}

function main(): void {
  const errors: string[] = [];
  const seen = new Map<string, string>();
  const xrefs: Array<{ label: string; name: string }> = [];

  for (const ct of CONTENT_TYPES) {
    for (const item of items(ct, errors)) {
      const label = `${ct.dir}/${item.category}/${item.name}`;
      const folder = join(ROOT, ct.dir, item.category, item.name);
      const manifestPath = join(folder, ct.manifest);

      if (!existsSync(manifestPath)) {
        errors.push(`${label}: missing ${ct.manifest}`);
        continue;
      }

      let parsedFile: ReturnType<typeof matter>;
      try {
        parsedFile = matter(readFileSync(manifestPath, "utf8"));
      } catch (error) {
        // Unquoted descriptions break on ": "; say so instead of crashing.
        const reason = error instanceof Error ? error.message.split("\n")[0] : String(error);
        errors.push(
          `${label}: invalid YAML frontmatter (${reason}); ` +
            'wrap values containing ": " in double quotes',
        );
        continue;
      }
      const parsed = ct.frontmatter.safeParse(parsedFile.data);
      if (!parsed.success) {
        const reason = parsed.error.issues
          .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`)
          .join("; ");
        errors.push(`${label}: invalid frontmatter: ${reason}`);
        continue;
      }
      const fm = parsed.data as ParsedFrontmatter;

      if (fm.name.trim() === "") errors.push(`${label}: empty name`);
      if (fm.description.trim() === "") errors.push(`${label}: empty description`);
      for (const problem of summaryProblems(fm.summary, item.name)) {
        errors.push(`${label}: ${problem}`);
      }
      if (fm.summary.includes("<TODO:")) {
        errors.push(`${label}: summary still contains a <TODO:> scaffold marker`);
      }
      if (parsedFile.content.includes("<TODO:")) {
        errors.push(`${label}: manifest still contains a <TODO:> scaffold marker`);
      }
      // The description decides when a skill loads or an agent is delegated
      // to, so it must carry an explicit trigger clause ("Use when ...").
      if (!/\bUse\b/.test(fm.description)) {
        errors.push(
          `${label}: description has no trigger clause; end it with "Use when ..." (see CONTRIBUTING.md)`,
        );
      }
      if (fm.name !== item.name) {
        errors.push(`${label}: frontmatter name "${fm.name}" does not match folder "${item.name}"`);
      }
      if (!NAME_RE.test(fm.name)) {
        errors.push(`${label}: name "${fm.name}" violates convention ${NAME_RE.source}`);
      }
      // The registry's prose rule: no em dashes anywhere in an item, manifest
      // or companion file, so what ships reads as the writer, not a model.
      for (const rel of listMarkdown(folder)) {
        const text = readFileSync(join(folder, rel), "utf8");
        const line = text.split("\n").findIndex((l) => l.includes("\u2014"));
        if (line !== -1) {
          errors.push(
            `${label}: ${rel}:${line + 1} contains an em dash; use a comma, colon, semicolon, or full stop`,
          );
        }
      }
      // A hook command that points at $CLAUDE_PROJECT_DIR/.claude/hooks/ only
      // exists in the project the files were copied into, so offering the
      // global settings file without the $HOME variant silently disables the
      // hook everywhere else.
      if (ct.manifest === "HOOK.md") {
        const text = readFileSync(join(folder, ct.manifest), "utf8");
        if (text.includes("~/.claude/settings.json") && !text.includes("$HOME/.claude/hooks/")) {
          errors.push(
            `${label}: HOOK.md offers a global (~/.claude/settings.json) install but its command only works per project; add the $HOME/.claude/hooks/ variant`,
          );
        }
      }
      checkAttribution(parsedFile.content, label, errors);
      for (const name of collectXrefs(parsedFile.content)) xrefs.push({ label, name });

      const prior = seen.get(fm.name);
      if (prior) errors.push(`duplicate name "${fm.name}" in ${prior} and ${label}`);
      else seen.set(fm.name, label);

      checkRegistryFiles(folder, label, errors);
      checkManifestLinks(folder, ct.manifest, label, errors);
    }
  }

  for (const { label, name } of xrefs) {
    if (!seen.has(name)) {
      errors.push(`${label}: references \`${name}\` as an item, but no item by that name exists`);
    }
  }

  if (errors.length > 0) {
    console.error("Validation failed:");
    for (const error of errors) console.error(`  - ${error}`);
    process.exit(1);
  }
  console.log(`Item checks passed (${seen.size} item(s)).`);

  if (process.argv.includes("--no-shadcn")) {
    console.log("Skipping `shadcn registry validate` (--no-shadcn).");
    return;
  }

  console.log("Running `shadcn registry validate ./registry.json` …");
  try {
    // Pinned so validation never executes an unreviewed release; bump deliberately.
    execFileSync("npx", ["shadcn@4.13.0", "registry", "validate", "./registry.json"], {
      stdio: "inherit",
      cwd: ROOT,
    });
  } catch {
    process.exit(1);
  }
}

main();
