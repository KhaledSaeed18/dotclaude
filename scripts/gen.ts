/**
 * gen.ts: regenerate the shadcn registry files and the README catalog.
 *
 * Source layout is `<type>/<category>/<name>/<MANIFEST>`, where `<type>` is one
 * of the content types below (skills, agents, commands, hooks). The category is
 * the folder an item lives in, the single source of truth, so there is no
 * `category` field to set or keep in sync. The install target depends on the
 * type's `layout` (see ContentType): skills and hooks install as a folder,
 * agents and commands as a single file Claude Code loads directly.
 *
 * This script derives:
 *   - <type>/<category>/<name>/registry.json  (one shadcn item per item)
 *   - registry.json                           (root: name/homepage + include[])
 *   - the README catalog                       (between the catalog markers)
 *   - .claude-plugin/marketplace.json          (the Claude Code plugin marketplace)
 *   - .claude-plugin/commands/<name>.md        (command copies named for /name)
 *   - site/data.json                          (the catalog site's single data file)
 *   - site/index.html                         (pre-rendered rows + JSON-LD, between markers)
 *   - site/llms.txt                           (the catalog as markdown, for AI crawlers)
 *   - site/<type>/<name>/index.html + index.md (one crawlable page per item, see site-pages.ts)
 *   - site/plugins/<name>/index.html          (one page per plugin)
 *   - site/sitemap.xml, site/llms-full.txt    (every page; every manifest in full)
 *   - NOTICE.md                               (every item adapted from another project)
 *
 * Run `pnpm gen` to write, `pnpm gen:check` to fail if anything is stale.
 */

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import matter from "gray-matter";
import { z } from "zod";
import {
  buildSitePages,
  OWNED_SITE_DIRS,
  type PageFingerprint,
  type PageGuide,
  type PageSource,
  pageFingerprints,
} from "./site-pages.js";

const ROOT = process.cwd();

const REGISTRY_NAME = "dotclaude";
const GITHUB_OWNER_REPO = "KhaledSaeed18/dotclaude";
const REGISTRY_HOMEPAGE = `https://github.com/${GITHUB_OWNER_REPO}`;
const REGISTRY_SCHEMA = "https://ui.shadcn.com/schema/registry.json";
const REGISTRY_AUTHOR = "Khaled Saeed";
/** Branch the per-item `docs` links point at. */
const DOCS_BRANCH = "main";

const README_PATH = join(ROOT, "README.md");
const CATALOG_START = "<!-- catalog:start -->";
const CATALOG_END = "<!-- catalog:end -->";
const BADGES_START = "<!-- badges:start -->";
const BADGES_END = "<!-- badges:end -->";
const SHIELD_BASE = "https://shieldcn.dev/badge";

const ROOT_REGISTRY_PATH = join(ROOT, "registry.json");

const PLUGIN_META_DIR = ".claude-plugin";
const MARKETPLACE_PATH = join(ROOT, PLUGIN_META_DIR, "marketplace.json");
const PLUGIN_LOCK_PATH = join(ROOT, PLUGIN_META_DIR, "plugin-lock.json");
const SITE_LOCK_PATH = join(ROOT, PLUGIN_META_DIR, "site-lock.json");
const MARKETPLACE_OWNER_EMAIL = "khaled18saeed@gmail.com";
/** Where the generated per-plugin trees live, relative to the repo root. */
const PLUGIN_TREES_DIR = `${PLUGIN_META_DIR}/plugins`;
const PLUGINS_START = "<!-- plugins:start -->";
const PLUGINS_END = "<!-- plugins:end -->";

/**
 * The catalog site under `site/` is static HTML that fetches this one file, so
 * it never reads the per-item registry files or the README. Whatever the site
 * needs to render an item (or a plugin) is serialized here, and nothing else.
 */
const SITE_DATA_PATH = join(ROOT, "site", "data.json");
const SITE_URL = "https://dotclaude.khaledsaeed.tech";
/**
 * The site's HTML is hand-written, but two regions inside it are generated so
 * crawlers that do not run JavaScript (most AI crawlers) still see the whole
 * catalog: the item rows (which app.js re-renders once data.json loads) and a
 * JSON-LD ItemList in the head. `llms.txt` is the same catalog as markdown.
 */
const SITE_INDEX_PATH = join(ROOT, "site", "index.html");
/** Third-party attributions, collected from each manifest's `## Attribution` section. */
const NOTICE_PATH = join(ROOT, "NOTICE.md");
const SITE_LLMS_PATH = join(ROOT, "site", "llms.txt");
const SITE_ROWS_START = "<!-- rows:start -->";
const SITE_ROWS_END = "<!-- rows:end -->";
const SITE_JSONLD_START = "<!-- jsonld:start -->";
const SITE_JSONLD_END = "<!-- jsonld:end -->";
const SITE_META_START = "<!-- meta:start -->";
const SITE_META_END = "<!-- meta:end -->";
const SITE_DIR = join(ROOT, "site");
const GUIDES_DIR = join(ROOT, "guides");

/**
 * Content-type seam. Each entry is one installable family. `layout` decides how
 * an item maps onto the install tree:
 *   - "folder": copy the whole item folder to `<targetBase>/<name>/<relpath>`,
 *     preserving subfolders. Skills and hooks bundle companion files this way.
 *   - "file": copy only the manifest to `<targetBase>/<name>.md`. Agents and
 *     commands are a single markdown file Claude Code loads directly from
 *     `.claude/agents/` or `.claude/commands/`.
 *
 * Adding another family = one more entry here; no other code changes required.
 */
interface ContentType {
  /** Top-level folder that holds one `<category>/<item>` tree. */
  dir: string;
  /** Plural label for the catalog section heading, e.g. "Skills". */
  label: string;
  /** Singular noun for the catalog table's first column, e.g. "Skill". */
  noun: string;
  /** Manifest filename inside each item folder. */
  manifest: string;
  /** Personal-scope install base; the per-item suffix depends on `layout`. */
  targetBase: string;
  /** How the item maps onto the install tree (see above). */
  layout: "folder" | "file";
  /** Hex color (no leading `#`) for this type's count badge in the README. */
  badgeColor: string;
  /** Remix icon slug for the badge logo, e.g. `ri:RiRobot2Fill`. */
  badgeLogo: string;
}

const CONTENT_TYPES: readonly ContentType[] = [
  {
    dir: "skills",
    label: "Skills",
    noun: "Skill",
    manifest: "SKILL.md",
    targetBase: ".claude/skills",
    layout: "folder",
    badgeColor: "2563eb",
    badgeLogo: "ri:RiSparkling2Fill",
  },
  {
    dir: "agents",
    label: "Agents",
    noun: "Agent",
    manifest: "AGENT.md",
    targetBase: ".claude/agents",
    layout: "file",
    badgeColor: "7c3aed",
    badgeLogo: "ri:RiRobot2Fill",
  },
  {
    dir: "commands",
    label: "Commands",
    noun: "Command",
    manifest: "COMMAND.md",
    targetBase: ".claude/commands",
    layout: "file",
    badgeColor: "0891b2",
    badgeLogo: "ri:RiTerminalBoxFill",
  },
  {
    dir: "hooks",
    label: "Hooks",
    noun: "Hook",
    manifest: "HOOK.md",
    targetBase: ".claude/hooks",
    layout: "folder",
    badgeColor: "db2777",
    badgeLogo: "ri:RiPlugFill",
  },
];

/** One skill, located at `<dir>/<category>/<name>/`. */
interface Item {
  category: string;
  name: string;
}

/**
 * Plugin marketplace seam. Each entry is one installable Claude Code plugin,
 * generated into `.claude-plugin/marketplace.json`. Membership is declarative:
 * a plugin selects whole category folders per type (with optional excludes), so
 * a new item added under a selected category joins its plugin on the next
 * `pnpm gen` with no edit here.
 *
 * Each plugin gets a generated tree at `.claude-plugin/plugins/<name>/` in the
 * standard plugin layout Claude Code discovers by default:
 *   - `skills/<skill>/…`      full copies of each skill folder
 *   - `agents/<name>.md`      copy of each AGENT.md
 *   - `commands/<name>.md`    copy of each COMMAND.md (a plugin command's /name
 *                             comes from its filename, the same rename the
 *                             shadcn install target does)
 *   - `hooks/hooks.json`      hook wiring, plus the scripts under `scripts/`,
 *                             so hook plugins are active immediately after
 *                             install with no manual settings.json step
 *
 * Dedicated trees, not `source: "./"` with custom component paths: pointing
 * every plugin at the repo root makes Claude Code's default directory scans
 * pick up the repo-level `agents/` and `commands/` folders for every plugin,
 * leaking every agent and raw COMMAND.md into every plugin under mangled names.
 */
interface PluginDef {
  name: string;
  /** Semver shown in the marketplace; bump the minor when items are added, the patch when they change. */
  version: string;
  description: string;
  /** Marketplace category label (free-form, for the /plugin UI). */
  category: string;
  keywords: string[];
  skills?: { category: string; exclude?: string[] };
  /** Extra skills by repo path (`skills/<category>/<name>`), for a skill that belongs in more than one bundle. */
  extraSkills?: string[];
  agents?: { category: string };
  commands?: { category: string };
  /**
   * Hook plugin: `scripts` are repo paths copied into the plugin's `scripts/`
   * folder; `config` is the hooks.json event map, referencing them via
   * `${CLAUDE_PLUGIN_ROOT}/scripts/<basename>`.
   */
  hooks?: { scripts: string[]; config: Record<string, unknown> };
}

/** A hook-config entry running one bundled script via `${CLAUDE_PLUGIN_ROOT}`. */
function hookCommand(
  scriptBasename: string,
  timeoutSeconds?: number,
): { type: "command"; command: string; timeout?: number } {
  // The escaped \${...} reaches the JSON literally; Claude Code substitutes it
  // with the plugin's cache directory at runtime. `timeout` overrides Claude
  // Code's default for hooks that legitimately run longer (test suites).
  return {
    type: "command",
    command: `node "\${CLAUDE_PLUGIN_ROOT}/scripts/${scriptBasename}"`,
    ...(timeoutSeconds !== undefined ? { timeout: timeoutSeconds } : {}),
  };
}

const PLUGINS: readonly PluginDef[] = [
  {
    name: "engineering",
    version: "1.1.3",
    description:
      "Engineering workflow skills, review agents, and a /feature pipeline: orientation, planning, test-driven development, systematic debugging, refactoring, error handling, observability, containers, CI pipelines, dependency upgrades, migration planning, incident postmortems, code review, completion verification, and performance work.",
    category: "development",
    keywords: ["workflow", "tdd", "debugging", "code-review", "planning"],
    skills: {
      category: "engineering",
      // The create-* skills author items *for this repo*; they are not useful
      // outside it, so they stay shadcn-only.
      exclude: ["create-skill", "create-agent", "create-command", "create-hook"],
    },
    agents: { category: "engineering" },
    commands: { category: "engineering" },
  },
  {
    name: "deploy",
    version: "1.1.3",
    description:
      "Ship a Next.js app or an Express and Prisma API to a VPS under Coolify, end to end: runtime-only images with health probes and fast shutdown, one GitHub Actions pipeline from pull request to production through GHCR, the Coolify application and API token, a host ops toolkit with alerting health checks and verified backups, server-side deploy verification, a zero-downtime domain cutover, and a read-only deployment reviewer.",
    category: "operations",
    keywords: ["deploy", "coolify", "docker", "github-actions", "ghcr", "vps", "nextjs", "express"],
    skills: { category: "deployment" },
    agents: { category: "deployment" },
    commands: { category: "deployment" },
  },
  {
    name: "docs",
    version: "1.1.2",
    description:
      "Documentation that stays true to the code: architecture decision records with an /adr command, READMEs verified against the repository, developer guides in the four documentation types, and OpenAPI specifications kept in sync in CI.",
    category: "documentation",
    keywords: ["documentation", "adr", "readme", "openapi", "technical-writing"],
    skills: { category: "documentation" },
    commands: { category: "documentation" },
  },
  {
    name: "pr-toolkit",
    version: "1.1.2",
    description:
      "Pull-request review as a set of specialists: a read-only code explorer, a behaviour-preserving simplifier, hunters for silent failures and test gaps, a type-design reviewer, and a /review-pr command that runs them in parallel and merges one ranked review.",
    category: "development",
    keywords: ["review", "pull-request", "tests", "types", "simplify"],
    agents: { category: "review" },
    commands: { category: "review" },
  },
  {
    name: "security",
    version: "1.1.3",
    description:
      "Security review toolkit: OWASP-aligned code review, dependency and secret auditing skills, a security-auditor agent, and a full-codebase /security-audit command.",
    category: "security",
    keywords: ["owasp", "audit", "secrets", "dependencies"],
    skills: { category: "security" },
    agents: { category: "security" },
    commands: { category: "security" },
  },
  {
    name: "security-hooks",
    version: "1.1.3",
    description:
      "Deterministic guardrails, active immediately after install: a compound-command deny list, sensitive-file protection, and prompt-injection screening.",
    category: "security",
    keywords: ["hooks", "guardrails", "deny-list", "prompt-injection"],
    hooks: {
      scripts: [
        "hooks/security/smart-approve/smart-approve.mjs",
        "hooks/security/sensitive-file-guard/sensitive-file-guard.mjs",
        "hooks/security/injection-guard/injection-guard.mjs",
      ],
      config: {
        PreToolUse: [
          { matcher: "Bash", hooks: [hookCommand("smart-approve.mjs")] },
          { matcher: ".*", hooks: [hookCommand("sensitive-file-guard.mjs")] },
        ],
        UserPromptSubmit: [{ hooks: [hookCommand("injection-guard.mjs")] }],
      },
    },
  },
  {
    name: "git",
    version: "1.1.2",
    description:
      "Version-control skills for the whole branch lifecycle: committing, worktrees, merge conflicts, undo/recovery, PR descriptions, changelogs, releases, and branch cleanup.",
    category: "version-control",
    keywords: ["git", "commits", "worktrees", "releases", "pull-requests"],
    skills: { category: "version-control" },
    commands: { category: "version-control" },
  },
  {
    name: "productivity",
    version: "1.1.2",
    description:
      "Session and personal productivity: collaborative brainstorming, plan stress-testing, session handoffs, meeting notes, a decision log, learning plans, a /prime command that loads project context, and a /weekly-review that assembles the week from evidence.",
    category: "productivity",
    keywords: ["brainstorming", "handoff", "context", "planning"],
    skills: { category: "productivity" },
    commands: { category: "productivity" },
  },
  {
    name: "testing",
    version: "1.1.2",
    description:
      "Testing toolkit: browser-based end-to-end verification with Playwright and a /write-tests command that generates a suite matching project conventions.",
    category: "testing",
    keywords: ["testing", "playwright", "e2e", "unit-tests"],
    skills: { category: "testing" },
    commands: { category: "testing" },
  },
  {
    name: "research",
    version: "1.1.1",
    description:
      "Investigation toolkit: a deep-research subagent for multi-source work with citations, plus name-clearing skills for software projects (registries, app stores) and for businesses (social handles, storefronts, company registers).",
    category: "research",
    keywords: ["research", "citations", "web", "naming", "availability", "branding"],
    skills: { category: "research" },
    agents: { category: "research" },
  },
  {
    name: "thesis",
    version: "1.1.3",
    description:
      "The research lifecycle for a master's thesis or paper: research question and proposal, multi-source literature search, structured paper notes, a verified BibTeX bibliography, citation verification with a hook that catches invented keys as they are written, argument-first literature synthesis, research design and design science, statistics planning and reporting, PRISMA systematic reviews, citation-graph expansion, reproducible experiments and benchmark reporting, section-by-section academic writing, LaTeX and Word toolchains, publication figures, an examiner-style reviewer and a paper critic, proofreading, supervisor updates, a research log, and progress tracking.",
    category: "research",
    keywords: ["thesis", "research", "literature-review", "citations", "bibtex", "academic"],
    skills: { category: "academic" },
    extraSkills: ["skills/writing/humanize"],
    agents: { category: "academic" },
    commands: { category: "academic" },
    hooks: {
      scripts: ["hooks/academic/citation-guard/citation-guard.mjs"],
      config: {
        PostToolUse: [
          { matcher: "Edit|Write|MultiEdit", hooks: [hookCommand("citation-guard.mjs")] },
        ],
      },
    },
  },
  {
    name: "writing",
    version: "1.1.1",
    description:
      "Prose for a human reader: strip machine-writing tells from any text, draft emails that get answered, and outline talks and defences slide by slide.",
    category: "writing",
    keywords: ["writing", "editing", "humanize", "prose"],
    skills: { category: "writing" },
  },
  {
    name: "workflow-hooks",
    version: "1.1.1",
    description:
      "Session workflow guardrails, active on install: a session-start situation report, a stop gate that runs the tests before Claude finishes, type errors fed back after each edit, git footgun protection, a branch-first nudge, and a subagent audit log.",
    category: "development",
    keywords: ["hooks", "workflow", "tests", "typecheck", "git", "subagents"],
    hooks: {
      scripts: [
        "hooks/workflow/session-context/session-context.mjs",
        "hooks/workflow/stop-gate/stop-gate.mjs",
        "hooks/workflow/typecheck-on-edit/typecheck-on-edit.mjs",
        "hooks/workflow/git-guard/git-guard.mjs",
        "hooks/workflow/branch-protect/branch-protect.mjs",
        "hooks/workflow/subagent-summary/subagent-summary.mjs",
      ],
      config: {
        SessionStart: [{ hooks: [hookCommand("session-context.mjs")] }],
        UserPromptSubmit: [{ hooks: [hookCommand("branch-protect.mjs")] }],
        PreToolUse: [{ matcher: "Bash", hooks: [hookCommand("git-guard.mjs")] }],
        PostToolUse: [
          { matcher: "Edit|Write|MultiEdit", hooks: [hookCommand("typecheck-on-edit.mjs", 90)] },
        ],
        Stop: [{ hooks: [hookCommand("stop-gate.mjs", 180)] }],
        SubagentStop: [{ hooks: [hookCommand("subagent-summary.mjs")] }],
      },
    },
  },
  {
    name: "format-on-edit",
    version: "1.1.0",
    description:
      "Automation hook that runs the project's own formatter (Biome, Prettier, gofmt, rustfmt, or ruff) on every file Claude edits, so changes land already formatted.",
    category: "automation",
    keywords: ["formatting", "prettier", "biome", "automation"],
    hooks: {
      scripts: ["hooks/automation/format-on-edit/format-on-edit.mjs"],
      config: {
        PostToolUse: [
          {
            matcher: "Edit|Write|MultiEdit|NotebookEdit",
            hooks: [hookCommand("format-on-edit.mjs")],
          },
        ],
      },
    },
  },
  {
    name: "notify",
    version: "1.1.0",
    description:
      "Desktop notifications for Claude Code: surfaces permission requests and attention prompts as native macOS/Linux notifications so long sessions can run in the background.",
    category: "automation",
    keywords: ["notifications", "desktop", "background"],
    hooks: {
      scripts: ["hooks/automation/notify/notify.mjs"],
      config: {
        Notification: [{ hooks: [hookCommand("notify.mjs")] }],
      },
    },
  },
  {
    name: "precompact-saver",
    version: "1.1.0",
    description:
      "Context-preservation hook that snapshots the full session transcript before every compaction, keeping the newest ten snapshots per project.",
    category: "context",
    keywords: ["compaction", "transcript", "context"],
    hooks: {
      scripts: ["hooks/context/precompact-saver/precompact-saver.mjs"],
      config: {
        PreCompact: [{ hooks: [hookCommand("precompact-saver.mjs")] }],
      },
    },
  },
  {
    name: "tool-call-logger",
    version: "1.1.0",
    description:
      "Observability hook that appends one sanitized JSON line per tool call to a local log, with secret redaction and payload truncation.",
    category: "observability",
    keywords: ["logging", "observability", "audit"],
    hooks: {
      scripts: ["hooks/observability/tool-call-logger/log-tool-calls.mjs"],
      config: {
        PostToolUse: [{ matcher: "*", hooks: [hookCommand("log-tool-calls.mjs")] }],
      },
    },
  },
];

const FrontmatterSchema = z.object({
  name: z.string(),
  description: z.string(),
  title: z.string().optional(),
  summary: z.string().optional(),
});
type Frontmatter = z.infer<typeof FrontmatterSchema>;

interface RegistryFile {
  path: string;
  type: "registry:file";
  target: string;
}

interface RegistryItem {
  name: string;
  type: "registry:item";
  title: string;
  description: string;
  author: string;
  categories: string[];
  docs: string;
  meta: { type: string };
  files: RegistryFile[];
}

interface CatalogRow {
  name: string;
  folder: string;
  description: string;
  category: string;
}

interface CatalogGroup {
  label: string;
  noun: string;
  rows: CatalogRow[];
}

interface GeneratedFile {
  path: string;
  content: string;
}

function toJson(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

function toTitle(name: string): string {
  return name
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function toPosix(p: string): string {
  return p.split(sep).join("/");
}

/** Recursively list every file under `dir`, returned as paths relative to it. */
function listFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      for (const nested of listFiles(full)) {
        out.push(join(entry.name, nested));
      }
    } else if (entry.isFile()) {
      out.push(entry.name);
    }
  }
  return out;
}

function subdirs(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

/** Walk `<dir>/<category>/<name>/`, deriving each skill's category from its folder. */
function items(ct: ContentType): Item[] {
  const base = join(ROOT, ct.dir);
  if (!existsSync(base)) return [];
  const out: Item[] = [];
  for (const category of subdirs(base)) {
    for (const name of subdirs(join(base, category))) {
      out.push({ category, name });
    }
  }
  return out;
}

/**
 * Parse a manifest's frontmatter, turning a YAML syntax error into a message
 * that names the file and the usual cause. Descriptions are unquoted scalars,
 * so a `: ` inside one (a colon followed by a space) makes the whole
 * frontmatter unparseable; without this the run dies on a js-yaml stack trace.
 */
function parseManifest(manifestPath: string): matter.GrayMatterFile<string> {
  try {
    return matter(readFileSync(manifestPath, "utf8"));
  } catch (error) {
    const reason = error instanceof Error ? error.message.split("\n")[0] : String(error);
    throw new Error(
      `Invalid YAML frontmatter in ${relative(ROOT, manifestPath)}: ${reason}. ` +
        'If a value contains ": " or starts with a special character, wrap it in double quotes.',
    );
  }
}

function readFrontmatter(manifestPath: string): Frontmatter {
  const parsed = parseManifest(manifestPath);
  const result = FrontmatterSchema.safeParse(parsed.data);
  if (!result.success) {
    const reason = result.error.issues
      .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid frontmatter in ${relative(ROOT, manifestPath)}: ${reason}`);
  }
  return result.data;
}

function buildItem(ct: ContentType, item: Item, fm: Frontmatter): RegistryItem {
  const folder = join(ROOT, ct.dir, item.category, item.name);
  const files = listFiles(folder)
    .map(toPosix)
    .filter((rel) => rel !== "registry.json")
    .sort();

  if (files.length === 0) {
    throw new Error(`${ct.dir}/${item.category}/${item.name} has no files to publish.`);
  }

  let fileEntries: RegistryFile[];
  if (ct.layout === "file") {
    // Single-file items (agents, commands) install to `<base>/<name>.md`; the
    // manifest is renamed to the item name so Claude Code resolves it by file.
    const extra = files.filter((rel) => rel !== ct.manifest);
    if (extra.length > 0) {
      throw new Error(
        `${ct.dir}/${item.category}/${item.name} is "file"-layout and must contain only ` +
          `${ct.manifest}; remove: ${extra.join(", ")}`,
      );
    }
    fileEntries = [
      { path: ct.manifest, type: "registry:file", target: `${ct.targetBase}/${item.name}.md` },
    ];
  } else {
    // Folder items (skills, hooks) copy every file to `<base>/<name>/<relpath>`.
    fileEntries = files.map((rel) => ({
      path: rel,
      type: "registry:file",
      target: `${ct.targetBase}/${item.name}/${rel}`,
    }));
  }

  const itemDir = toPosix(join(ct.dir, item.category, item.name));

  return {
    name: item.name,
    type: "registry:item",
    title: fm.title ?? toTitle(item.name),
    description: fm.description.replace(/\s+/g, " ").trim(),
    author: REGISTRY_AUTHOR,
    categories: [item.category],
    docs: `${REGISTRY_HOMEPAGE}/tree/${DOCS_BRANCH}/${itemDir}`,
    meta: { type: ct.noun.toLowerCase() },
    files: fileEntries,
  };
}

function inlineDescription(description: string): string {
  return description.replace(/\s+/g, " ").trim().replace(/\|/g, "\\|");
}

function catalogRow(row: CatalogRow): string {
  return `| [${row.name}](${row.folder}) | ${inlineDescription(row.description)} | \`npx shadcn@latest add ${GITHUB_OWNER_REPO}/${row.name}\` |`;
}

/** One content type's tables, grouped by category (`#### <Category>`). */
function categorySection(noun: string, rows: CatalogRow[]): string[] {
  const byCategory = new Map<string, CatalogRow[]>();
  for (const row of rows) {
    const group = byCategory.get(row.category) ?? [];
    group.push(row);
    byCategory.set(row.category, group);
  }

  const out: string[] = [];
  for (const category of [...byCategory.keys()].sort()) {
    const sorted = [...(byCategory.get(category) ?? [])].sort((a, b) =>
      a.name.localeCompare(b.name),
    );
    out.push(
      `#### ${toTitle(category)}`,
      "",
      `| ${noun} | Description | Install |`,
      "| --- | --- | --- |",
      ...sorted.map(catalogRow),
      "",
    );
  }
  return out;
}

/** The full catalog, grouped by content type (`### <Label>`) then category. */
function buildCatalog(groups: CatalogGroup[]): string {
  const nonEmpty = groups.filter((group) => group.rows.length > 0);
  if (nonEmpty.length === 0) {
    return [CATALOG_START, "", "_No items yet._", "", CATALOG_END].join("\n");
  }

  const sections: string[] = [];
  for (const group of nonEmpty) {
    sections.push(`### ${group.label}`, "", ...categorySection(group.noun, group.rows));
  }

  return [CATALOG_START, "", ...sections, CATALOG_END].join("\n");
}

/** Lowercase the singular noun and add a plain `s` when the count is not one. */
function pluralize(noun: string, count: number): string {
  const lower = noun.toLowerCase();
  return count === 1 ? lower : `${lower}s`;
}

/** One shieldcn count badge linking to its catalog section. */
function badgeLine(ct: ContentType, count: number): string {
  const anchor = ct.label.toLowerCase();
  const alt = `${count} ${pluralize(ct.noun, count)}`;
  const url = `${SHIELD_BASE}/${ct.label}-${count}-${ct.badgeColor}.svg?split=true&logo=${ct.badgeLogo}`;
  return `  <a href="#${anchor}"><img src="${url}" alt="${alt}" /></a>`;
}

/**
 * The count-badge block: one badge per content type, in declaration order,
 * plus a plugins-count badge linking to the marketplace install section.
 */
function buildBadges(counts: Map<string, number>, pluginCount: number): string {
  const lines = CONTENT_TYPES.map((ct) => badgeLine(ct, counts.get(ct.label) ?? 0));
  const pluginsUrl = `${SHIELD_BASE}/Plugins-${pluginCount}-059669.svg?split=true&logo=ri:RiPuzzle2Fill`;
  lines.push(
    `  <a href="#as-claude-code-plugins-recommended"><img src="${pluginsUrl}" alt="${pluginCount} ${pluralize("Plugin", pluginCount)}" /></a>`,
  );
  return [BADGES_START, ...lines, BADGES_END].join("\n");
}

interface PluginRow {
  name: string;
  description: string;
  contents: string;
}

/** One marketplace plugin as the site renders it: metadata plus its members. */
interface SitePlugin {
  name: string;
  description: string;
  category: string;
  keywords: string[];
  /** `<type>/<name>` keys, e.g. `skill/handoff`, matching SiteItem.key. */
  items: string[];
}

/** One item as the site renders it. */
interface SiteItem {
  /** `<type>/<name>`, the site's stable identity for deep links. */
  key: string;
  name: string;
  type: string;
  category: string;
  title: string;
  /** One plain sentence for people; absent until the item has one. */
  summary?: string;
  description: string;
  /** Repo path of the item folder, e.g. `skills/productivity/handoff`. */
  path: string;
  docs: string;
  /** Install targets, relative to the project root. */
  targets: string[];
  /** Names of the marketplace plugins that bundle this item. */
  plugins: string[];
}

interface PluginBuild {
  /** marketplace.json plus every file of every per-plugin tree. */
  files: GeneratedFile[];
  rows: PluginRow[];
  site: SitePlugin[];
  /** Per-plugin content hash, keyed by plugin name, for the version lock. */
  lock: Record<string, LockEntry>;
}

interface LockEntry {
  version: string;
  hash: string;
}

/** `"3 skills"`-style summary fragments, joined with commas. */
function contentsSummary(parts: Array<[number, string]>): string {
  const out = parts
    .filter(([count]) => count > 0)
    .map(([count, noun]) => `${count} ${pluralize(noun, count)}`);
  return out.join(", ");
}

/** Item names under `<dir>/<category>/`, sorted, or [] when absent. */
function namesIn(dir: string, category: string): string[] {
  const base = join(ROOT, dir, category);
  return existsSync(base) ? subdirs(base) : [];
}

/**
 * Build `.claude-plugin/marketplace.json` plus one generated plugin tree per
 * entry under `.claude-plugin/plugins/<name>/`, and the README plugins table
 * rows. A plugin whose selectors match nothing (or whose hook scripts are
 * absent) is omitted rather than published empty.
 */
function buildPluginArtifacts(): PluginBuild {
  const entries: unknown[] = [];
  const files: GeneratedFile[] = [];
  const rows: PluginRow[] = [];
  const site: SitePlugin[] = [];
  const lock: Record<string, LockEntry> = {};

  for (const def of PLUGINS) {
    const tree = join(ROOT, PLUGIN_TREES_DIR, def.name);
    const treeFiles: GeneratedFile[] = [];

    const skillNames = def.skills
      ? namesIn("skills", def.skills.category).filter(
          (name) => !(def.skills?.exclude ?? []).includes(name),
        )
      : [];
    const skillSources = skillNames.map((name) => ({
      name,
      source: join(ROOT, "skills", def.skills?.category ?? "", name),
      key: `skill/${name}`,
    }));
    for (const rel of def.extraSkills ?? []) {
      const source = join(ROOT, rel);
      // Absent in a fixture repo or after a rename: the plugin simply ships
      // without it, which the README contents column makes visible.
      if (!existsSync(source)) continue;
      const name = rel.split("/").at(-1) ?? rel;
      if (!skillSources.some((s) => s.name === name)) {
        skillSources.push({ name, source, key: `skill/${name}` });
      }
    }
    for (const { name, source } of skillSources) {
      for (const rel of listFiles(source)) {
        if (toPosix(rel) === "registry.json") continue;
        treeFiles.push({
          path: join(tree, "skills", name, rel),
          content: readFileSync(join(source, rel), "utf8"),
        });
      }
    }

    const agentNames = def.agents ? namesIn("agents", def.agents.category) : [];
    for (const name of agentNames) {
      treeFiles.push({
        path: join(tree, "agents", `${name}.md`),
        content: readFileSync(
          join(ROOT, "agents", def.agents?.category ?? "", name, "AGENT.md"),
          "utf8",
        ),
      });
    }

    // A plugin command's /name comes from its filename, so the copy is renamed
    // from COMMAND.md to <name>.md (the same rename the shadcn target does).
    const commandNames = def.commands ? namesIn("commands", def.commands.category) : [];
    for (const name of commandNames) {
      treeFiles.push({
        path: join(tree, "commands", `${name}.md`),
        content: readFileSync(
          join(ROOT, "commands", def.commands?.category ?? "", name, "COMMAND.md"),
          "utf8",
        ),
      });
    }

    let hookCount = 0;
    if (def.hooks) {
      const present = def.hooks.scripts.filter((rel) => existsSync(join(ROOT, rel)));
      if (present.length === def.hooks.scripts.length) {
        for (const rel of def.hooks.scripts) {
          const basename = rel.split("/").at(-1) ?? rel;
          treeFiles.push({
            path: join(tree, "scripts", basename),
            content: readFileSync(join(ROOT, rel), "utf8"),
          });
        }
        treeFiles.push({
          path: join(tree, "hooks", "hooks.json"),
          content: toJson({ hooks: def.hooks.config }),
        });
        hookCount = def.hooks.scripts.length;
      } else if (present.length > 0) {
        throw new Error(
          `plugin "${def.name}" references missing hook scripts: ${def.hooks.scripts
            .filter((rel) => !present.includes(rel))
            .join(", ")}`,
        );
      }
    }

    if (skillSources.length + agentNames.length + commandNames.length + hookCount === 0) continue;

    // Hash everything that ships with the plugin (tree contents plus the
    // marketplace fields other than `version`), so gen can tell when content
    // changed without a version bump.
    const hash = createHash("sha256");
    const sortedTree = treeFiles
      .map((f) => ({ rel: toPosix(relative(tree, f.path)), content: f.content }))
      .sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0));
    for (const f of sortedTree) hash.update(`${f.rel}\0${f.content}\0`);
    hash.update(
      JSON.stringify({
        description: def.description,
        category: def.category,
        keywords: def.keywords,
      }),
    );
    lock[def.name] = { version: def.version, hash: hash.digest("hex") };

    files.push(...treeFiles);
    entries.push({
      name: def.name,
      version: def.version,
      source: `./${PLUGIN_TREES_DIR}/${def.name}`,
      description: def.description,
      author: { name: REGISTRY_AUTHOR },
      // The catalog site, filtered to this plugin's items; the repo stays
      // under `repository`.
      homepage: `${SITE_URL}/plugins/${def.name}/`,
      repository: REGISTRY_HOMEPAGE,
      license: "MIT",
      category: def.category,
      keywords: def.keywords,
    });

    rows.push({
      name: def.name,
      description: def.description,
      contents: contentsSummary([
        [skillSources.length, "skill"],
        [agentNames.length, "agent"],
        [commandNames.length, "command"],
        [hookCount, "hook"],
      ]),
    });

    // A hook script lives at `hooks/<category>/<name>/<file>`, so the item
    // name is the third path segment.
    const hookNames =
      hookCount > 0 ? (def.hooks?.scripts ?? []).map((rel) => rel.split("/")[2]) : [];
    site.push({
      name: def.name,
      description: def.description,
      category: def.category,
      keywords: def.keywords,
      items: [
        ...skillSources.map((s) => s.key),
        ...agentNames.map((name) => `agent/${name}`),
        ...commandNames.map((name) => `command/${name}`),
        ...hookNames.map((name) => `hook/${name}`),
      ],
    });
  }

  files.push({
    path: MARKETPLACE_PATH,
    content: toJson({
      name: REGISTRY_NAME,
      owner: { name: REGISTRY_AUTHOR, email: MARKETPLACE_OWNER_EMAIL },
      description:
        "Claude Code skills, agents, commands, and hooks from the dotclaude registry, bundled as installable plugins.",
      plugins: entries,
    }),
  });

  return { files, rows, site, lock };
}

interface SiteModel {
  registry: { name: string; owner: string; homepage: string; site: string; author: string };
  types: Array<{
    type: string;
    label: string;
    noun: string;
    layout: string;
    targetBase: string;
    color: string;
    count: number;
  }>;
  plugins: SitePlugin[];
  items: SiteItem[];
}

/**
 * Everything the catalog site renders, in one object. Types are listed in
 * declaration order so the site's filters and count pills match the README
 * badges. Plugin membership is inverted onto each item so the detail view can
 * show which bundles carry it without a second lookup.
 */
function buildSiteModel(
  siteItems: SiteItem[],
  counts: Map<string, number>,
  plugins: SitePlugin[],
): SiteModel {
  const memberships = new Map<string, string[]>();
  for (const plugin of plugins) {
    for (const key of plugin.items) {
      const list = memberships.get(key) ?? [];
      list.push(plugin.name);
      memberships.set(key, list);
    }
  }
  return {
    registry: {
      name: REGISTRY_NAME,
      owner: GITHUB_OWNER_REPO,
      homepage: REGISTRY_HOMEPAGE,
      site: SITE_URL,
      author: REGISTRY_AUTHOR,
    },
    types: CONTENT_TYPES.map((ct) => ({
      type: ct.noun.toLowerCase(),
      label: ct.label,
      noun: ct.noun,
      layout: ct.layout,
      targetBase: ct.targetBase,
      color: `#${ct.badgeColor}`,
      count: counts.get(ct.label) ?? 0,
    })),
    plugins,
    items: siteItems.map((item) => ({ ...item, plugins: memberships.get(item.key) ?? [] })),
  };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * The item rows as static HTML, in the exact markup app.js produces, so the
 * page is complete before (or without) JavaScript and the takeover is
 * invisible.
 */
function buildSiteRows(model: SiteModel): string {
  const titleCase = (slug: string) =>
    slug
      .split("-")
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(" ");
  const rows = model.items.map((item) => {
    const showTitle = item.title.toLowerCase() !== titleCase(item.name).toLowerCase();
    return [
      `<li class="row"><a class="row-link" href="/${item.key}/" data-key="${item.key}" data-type="${item.type}">`,
      `<span class="dot" aria-hidden="true"></span><span class="row-main">`,
      `<span class="row-head"><code class="row-name">${escapeHtml(item.name)}</code>`,
      `<span class="row-type">${item.type}</span>`,
      showTitle ? `<span class="row-title">${escapeHtml(item.title)}</span>` : "",
      `</span><span class="row-desc">${escapeHtml(item.description)}</span></span>`,
      item.plugins.length > 0
        ? `<span class="row-plugins"><span class="visually-hidden">In plugins: </span>${item.plugins.map((p) => `<span>${escapeHtml(p)}</span>`).join("")}</span>`
        : "",
      `</a></li>`,
    ].join("");
  });
  return [SITE_ROWS_START, ...rows, SITE_ROWS_END].join("\n");
}

/** Schema.org JSON-LD: the site, its repository, and every item as a ListItem. */
function buildSiteJsonLd(model: SiteModel): string {
  const { registry } = model;
  const graph = [
    {
      "@type": "WebSite",
      "@id": `${registry.site}/#website`,
      url: `${registry.site}/`,
      name: registry.name,
      description:
        "Claude Code skills, agents, commands, and hooks, installable as plugins or single items.",
      author: {
        "@type": "Person",
        name: registry.author,
        url: `https://github.com/${registry.owner.split("/")[0]}`,
      },
    },
    {
      "@type": "SoftwareSourceCode",
      "@id": `${registry.homepage}/#code`,
      name: registry.name,
      url: `${registry.site}/`,
      codeRepository: registry.homepage,
      license: "https://opensource.org/license/mit",
      author: { "@type": "Person", name: registry.author },
      keywords: [
        "Claude Code",
        "skills",
        "agents",
        "commands",
        "hooks",
        "plugins",
        "shadcn registry",
      ],
    },
    {
      "@type": "ItemList",
      "@id": `${registry.site}/#catalog`,
      name: "dotclaude catalog",
      numberOfItems: model.items.length,
      itemListElement: model.items.map((item, i) => ({
        "@type": "ListItem",
        position: i + 1,
        url: `${registry.site}/${item.key}/`,
        name: item.name,
        description: item.description,
      })),
    },
  ];
  // `<` is escaped so no description can ever close the script element.
  const json = JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replace(
    /</g,
    "\\u003c",
  );
  return [
    SITE_JSONLD_START,
    `<script type="application/ld+json">${json}</script>`,
    SITE_JSONLD_END,
  ].join("\n");
}

/** The home page's description meta, with the live item count. */
function buildSiteMeta(model: SiteModel): string {
  const counts = model.types
    .filter((type) => type.count > 0)
    .map((type) => `${type.count} ${type.label.toLowerCase()}`)
    .join(", ");
  const content =
    `Browse and install ${model.items.length} Claude Code extensions from the ${model.registry.name} registry ` +
    `(${counts}), as ${model.plugins.length} plugins or single items via the shadcn CLI.`;
  return [
    SITE_META_START,
    `<meta name="description" content="${escapeHtml(content)}" />`,
    SITE_META_END,
  ].join("\n");
}

/** llms.txt: the catalog as markdown, for AI crawlers and assistants. */
function buildLlmsTxt(model: SiteModel, guides: PageGuide[] = []): string {
  const { registry } = model;
  const lines = [
    `# ${registry.name}`,
    "",
    "> Claude Code skills, agents, commands, and hooks by " +
      `${registry.author}, installable as Claude Code plugins or as single items with the shadcn CLI.`,
    "",
    `Site: ${registry.site}/`,
    `Source: ${registry.homepage}`,
    `Every item in full: ${registry.site}/llms-full.txt`,
    "",
    "Install a plugin (a bundle of related items; hook plugins activate on install):",
    "",
    "```",
    `/plugin marketplace add ${registry.owner}`,
    `/plugin install <plugin>@${registry.name}`,
    "```",
    "",
    "Install a single item into the current project with the shadcn CLI:",
    "",
    "```",
    `npx shadcn@latest add ${registry.owner}/<item>`,
    "```",
    "",
    "A skill is a procedure Claude loads on its own when the request matches its description. " +
      "An agent is a specialist subagent Claude delegates a side task to. " +
      "A command is a /name shortcut the user runs. " +
      "A hook is a script that runs on a Claude Code event.",
    "",
  ];
  for (const type of model.types) {
    const items = model.items.filter((item) => item.type === type.type);
    if (items.length === 0) continue;
    lines.push(`## ${type.label}`, "");
    for (const item of items) {
      const plugins = item.plugins.length > 0 ? ` Plugins: ${item.plugins.join(", ")}.` : "";
      lines.push(
        `- [${item.name}](${registry.site}/${item.key}/) (${item.category}): ${item.summary ?? item.description}${plugins} Source: ${item.docs}`,
      );
    }
    lines.push("");
  }
  if (model.plugins.length > 0) {
    lines.push("## Plugins", "");
    for (const plugin of model.plugins) {
      lines.push(
        `- [${plugin.name}](${registry.site}/plugins/${plugin.name}/): ${plugin.description} Contains: ${plugin.items.map((k) => k.split("/")[1]).join(", ")}.`,
      );
    }
    lines.push("");
  }
  if (guides.length > 0) {
    lines.push("## Guides", "");
    for (const guide of guides) {
      lines.push(
        `- [${guide.title}](${registry.site}/guides/${guide.slug}/): ${guide.description}`,
      );
    }
    lines.push("");
  }
  return lines.join("\n");
}

const GuideFrontmatter = z.object({
  title: z.string().min(1),
  headline: z.string().min(1).optional(),
  description: z.string().min(40).max(200),
  related: z.array(z.string()).default([]),
  plugins: z.array(z.string()).default([]),
});

/**
 * Hand-written guides: every `guides/<slug>.md`, in slug order. A guide is
 * site content, not a registry item, so it installs nowhere and `validate`
 * does not see it; the checks it needs live here. `related` and `plugins`
 * must name real items and plugins, because those pages link back.
 */
function readGuides(itemNames: Set<string>, pluginNames: Set<string>): PageGuide[] {
  if (!existsSync(GUIDES_DIR)) return [];
  return readdirSync(GUIDES_DIR)
    .filter((file) => file.endsWith(".md"))
    .sort()
    .map((file) => {
      const slug = file.slice(0, -".md".length);
      const where = `guides/${file}`;
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
        throw new Error(`${where}: the file name must be kebab-case.`);
      }
      const raw = readFileSync(join(GUIDES_DIR, file), "utf8");
      const parsed = matter(raw);
      const fm = GuideFrontmatter.safeParse(parsed.data);
      if (!fm.success) {
        throw new Error(
          `${where}: ${fm.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`,
        );
      }
      for (const name of fm.data.related) {
        if (!itemNames.has(name))
          throw new Error(`${where}: related item "${name}" does not exist.`);
      }
      for (const name of fm.data.plugins) {
        if (!pluginNames.has(name)) throw new Error(`${where}: plugin "${name}" does not exist.`);
      }
      return {
        slug,
        title: fm.data.title,
        headline: fm.data.headline ?? fm.data.title,
        description: fm.data.description,
        body: parsed.content,
        raw,
        related: fm.data.related,
        plugins: fm.data.plugins,
      };
    });
}

/** The README plugins table (between the plugins markers). */
function buildPluginsTable(rows: PluginRow[]): string {
  if (rows.length === 0) {
    return [PLUGINS_START, "", "_No plugins yet._", "", PLUGINS_END].join("\n");
  }
  const lines = [
    "| Plugin | What you get | Install |",
    "| --- | --- | --- |",
    ...rows.map(
      (row) =>
        `| **${row.name}** | ${inlineDescription(row.description)} (${row.contents}) | \`/plugin install ${row.name}@${REGISTRY_NAME}\` |`,
    ),
  ];
  return [PLUGINS_START, "", ...lines, "", PLUGINS_END].join("\n");
}

/** Replace the region between `start` and `end` markers in the README. */
function replaceRegion(
  source: string,
  start: string,
  end: string,
  next: string,
  file = "README.md",
): string {
  const from = source.indexOf(start);
  const to = source.indexOf(end);
  if (from === -1 || to === -1 || to < from) {
    throw new Error(`${file} is missing the "${start}" / "${end}" markers.`);
  }
  return source.slice(0, from) + next + source.slice(to + end.length);
}

/**
 * NOTICE.md: one entry per item whose manifest carries an `## Attribution`
 * section, so third-party provenance is visible in one place. `validate`
 * requires each such section to name a source URL and a permissive licence.
 */
interface Attribution {
  path: string;
  /** `adapted`: material reused under a permissive licence; `inspired`: a shape or idea, nothing copied. */
  kind: "adapted" | "inspired";
  text: string;
}

function buildNotice(attributions: Attribution[]): string {
  const lines = [
    "# Notice",
    "",
    "This registry is MIT licensed (see LICENSE). This file is generated by `pnpm gen` from",
    "each item's manifest and lists two kinds of credit.",
    "",
    "## Adapted material",
    "",
    "Items that reuse material from other projects under their own permissive licences.",
    "Each manifest carries the same text in its `## Attribution` section.",
    "",
  ];
  const adapted = attributions.filter((a) => a.kind === "adapted");
  const inspired = attributions.filter((a) => a.kind === "inspired");
  if (adapted.length === 0) lines.push("_None._", "");
  for (const { path, text } of adapted) lines.push(`### ${path}`, "", text, "");
  lines.push(
    "## Inspired by",
    "",
    "Items whose role or scope follows a design elsewhere, with nothing copied (the source is",
    "usually not open-licensed). Each manifest carries the same text in its `## Inspired by` section.",
    "",
  );
  if (inspired.length === 0) lines.push("_None._", "");
  for (const { path, text } of inspired) lines.push(`### ${path}`, "", text, "");
  return lines.join("\n");
}

/** Integer `[major, minor, patch]`; non-numeric parts count as 0. */
function parseSemver(v: string): number[] {
  const parts = v.split(".").map((n) => Number.parseInt(n, 10) || 0);
  return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0];
}

/** Negative when `a < b`, 0 when equal, positive when `a > b`. */
function compareSemver(a: string, b: string): number {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

function sortKeys<T>(obj: Record<string, T>): Record<string, T> {
  return Object.fromEntries(Object.entries(obj).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

/**
 * `.claude-plugin/plugin-lock.json` is generated, but it is also the input to
 * this check: gen compares the freshly built hashes against the committed copy
 * (read before gen clears `.claude-plugin/`). A plugin whose content changed
 * must carry a higher version, because Claude Code keys updates on `version`.
 * A missing or unparseable lock bootstraps silently.
 */
function enforceVersionBumps(current: Record<string, LockEntry>): void {
  let previous: Record<string, Partial<LockEntry>> = {};
  try {
    const parsed: unknown = JSON.parse(readFileSync(PLUGIN_LOCK_PATH, "utf8"));
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      previous = parsed as Record<string, Partial<LockEntry>>;
    }
  } catch {
    previous = {};
  }

  const errors: string[] = [];
  for (const [name, now] of Object.entries(current)) {
    const was = previous[name];
    if (!was || typeof was.version !== "string" || was.hash === now.hash) continue;
    if (was.version === now.version) {
      errors.push(
        `plugin "${name}" changed but its version is still ${now.version}; bump it in PLUGINS (scripts/gen.ts): patch for changed items, minor for added items`,
      );
    } else if (compareSemver(now.version, was.version) <= 0) {
      errors.push(
        `plugin "${name}" changed but its version ${now.version} is not greater than the locked ${was.version}; bump it in PLUGINS (scripts/gen.ts)`,
      );
    }
  }
  if (errors.length > 0) {
    for (const e of errors) console.error(e);
    process.exit(1);
  }
}

interface SiteLockEntry {
  hash: string;
  modified: string;
}

/** The date of the last commit touching any of `paths`, or today outside git. */
function sourceDate(paths: string[], today: string): string {
  try {
    const out = execFileSync("git", ["log", "-1", "--format=%cs", "--", ...paths], {
      cwd: ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    return /^\d{4}-\d{2}-\d{2}$/.test(out) ? out : today;
  } catch {
    return today;
  }
}

/**
 * Last-modified dates for the sitemap, kept honest by
 * `.claude-plugin/site-lock.json`: a page keeps its recorded date until the
 * content it is about changes, and then takes today's. Search engines only
 * trust `lastmod` when it moves with real changes, so a date stamped on every
 * run would be worse than none. Like the plugin lock, the file is generated
 * and is also this function's input (read before gen clears `.claude-plugin/`).
 * A page the lock has never seen is seeded from the last commit that touched
 * its sources, so the first run does not claim everything changed today.
 */
function resolveLastmod(fingerprints: Map<string, PageFingerprint>): {
  lastmod: Map<string, string>;
  lock: Record<string, SiteLockEntry>;
} {
  let previous: Record<string, Partial<SiteLockEntry>> = {};
  try {
    const parsed: unknown = JSON.parse(readFileSync(SITE_LOCK_PATH, "utf8"));
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      previous = parsed as Record<string, Partial<SiteLockEntry>>;
    }
  } catch {
    previous = {};
  }

  const today = new Date().toISOString().slice(0, 10);
  const lastmod = new Map<string, string>();
  const lock: Record<string, SiteLockEntry> = {};
  for (const [url, fingerprint] of fingerprints) {
    const hash = createHash("sha256").update(fingerprint.text).digest("hex");
    const was = previous[url];
    const recorded =
      typeof was?.modified === "string" && /^\d{4}-\d{2}-\d{2}$/.test(was.modified)
        ? was.modified
        : undefined;
    const modified = !was
      ? sourceDate(fingerprint.paths, today)
      : was.hash === hash && recorded
        ? recorded
        : today;
    lastmod.set(url, modified);
    lock[url] = { hash, modified };
  }
  return { lastmod, lock };
}

function generate(): GeneratedFile[] {
  const outputs: GeneratedFile[] = [];
  const includePaths: string[] = [];
  const groups: CatalogGroup[] = [];
  const counts = new Map<string, number>();
  const siteItems: SiteItem[] = [];
  const attributions: Attribution[] = [];
  const pageSources = new Map<string, PageSource>();

  for (const ct of CONTENT_TYPES) {
    const rows: CatalogRow[] = [];
    for (const item of items(ct)) {
      const itemDir = join(ct.dir, item.category, item.name);
      const manifestPath = join(ROOT, itemDir, ct.manifest);
      if (!existsSync(manifestPath)) {
        throw new Error(`${itemDir} is missing ${ct.manifest}.`);
      }
      const fm = readFrontmatter(manifestPath);
      const registryItem = buildItem(ct, item, fm);
      const manifestText = readFileSync(manifestPath, "utf8");
      const attribution = manifestText.match(/^## Attribution\s*\n([\s\S]*?)(?=^## |\s*$)/m);
      if (attribution?.[1]) {
        attributions.push({ path: toPosix(itemDir), kind: "adapted", text: attribution[1].trim() });
      }
      const inspired = manifestText.match(/^## Inspired by\s*\n([\s\S]*?)(?=^## |\s*$)/m);
      if (inspired?.[1]) {
        attributions.push({ path: toPosix(itemDir), kind: "inspired", text: inspired[1].trim() });
      }

      outputs.push({
        path: join(ROOT, itemDir, "registry.json"),
        content: toJson({ $schema: REGISTRY_SCHEMA, items: [registryItem] }),
      });

      includePaths.push(toPosix(join(itemDir, "registry.json")));
      rows.push({
        name: item.name,
        folder: `${toPosix(itemDir)}/`,
        description: registryItem.description,
        category: item.category,
      });
      const parsed = parseManifest(manifestPath);
      const facts: Array<[string, string]> = [];
      for (const [field, label] of [
        ["argument-hint", "Arguments"],
        ["tools", "Tools"],
        ["model", "Model"],
        ["allowed-tools", "Allowed tools"],
      ] as const) {
        const value = parsed.data[field];
        if (typeof value === "string" && value.trim() !== "") facts.push([label, value.trim()]);
      }
      pageSources.set(`${registryItem.meta.type}/${item.name}`, {
        body: parsed.content,
        raw: manifestText,
        files: [
          ct.manifest,
          ...registryItem.files.map((f) => f.path).filter((f) => f !== ct.manifest),
        ],
        facts,
      });
      siteItems.push({
        key: `${registryItem.meta.type}/${item.name}`,
        name: item.name,
        type: registryItem.meta.type,
        category: item.category,
        title: registryItem.title,
        ...(fm.summary ? { summary: fm.summary.replace(/\s+/g, " ").trim() } : {}),
        description: registryItem.description,
        path: toPosix(itemDir),
        docs: registryItem.docs,
        targets: registryItem.files.map((file) => file.target),
        plugins: [],
      });
    }
    groups.push({ label: ct.label, noun: ct.noun, rows });
    counts.set(ct.label, rows.length);
  }

  includePaths.sort();
  outputs.push({
    path: ROOT_REGISTRY_PATH,
    content: toJson({
      $schema: REGISTRY_SCHEMA,
      name: REGISTRY_NAME,
      homepage: SITE_URL,
      include: includePaths,
    }),
  });

  const plugins = buildPluginArtifacts();
  outputs.push(...plugins.files);
  outputs.push({
    path: PLUGIN_LOCK_PATH,
    content: toJson(sortKeys(plugins.lock)),
  });
  enforceVersionBumps(plugins.lock);
  outputs.push({ path: NOTICE_PATH, content: buildNotice(attributions) });

  const site = buildSiteModel(siteItems, counts, plugins.site);
  outputs.push({ path: SITE_DATA_PATH, content: toJson(site) });
  const guides = readGuides(
    new Set(site.items.map((item) => item.name)),
    new Set(site.plugins.map((plugin) => plugin.name)),
  );
  outputs.push({ path: SITE_LLMS_PATH, content: buildLlmsTxt(site, guides) });
  // The site's HTML is hand-written; only its two marked regions are derived.
  // A fixture repo without a site keeps working.
  if (existsSync(SITE_INDEX_PATH)) {
    let html = readFileSync(SITE_INDEX_PATH, "utf8");
    html = replaceRegion(
      html,
      SITE_ROWS_START,
      SITE_ROWS_END,
      buildSiteRows(site),
      "site/index.html",
    );
    html = replaceRegion(
      html,
      SITE_JSONLD_START,
      SITE_JSONLD_END,
      buildSiteJsonLd(site),
      "site/index.html",
    );
    if (html.includes(SITE_META_START)) {
      html = replaceRegion(
        html,
        SITE_META_START,
        SITE_META_END,
        buildSiteMeta(site),
        "site/index.html",
      );
    }
    outputs.push({ path: SITE_INDEX_PATH, content: html });
    const stamps = resolveLastmod(pageFingerprints(site, pageSources, guides));
    outputs.push({ path: SITE_LOCK_PATH, content: toJson(sortKeys(stamps.lock)) });
    outputs.push(...buildSitePages(site, pageSources, SITE_DIR, stamps.lastmod, guides));
  }

  let readme = readFileSync(README_PATH, "utf8");
  readme = replaceRegion(readme, CATALOG_START, CATALOG_END, buildCatalog(groups));
  readme = replaceRegion(
    readme,
    BADGES_START,
    BADGES_END,
    buildBadges(counts, plugins.rows.length),
  );
  readme = replaceRegion(readme, PLUGINS_START, PLUGINS_END, buildPluginsTable(plugins.rows));
  outputs.push({ path: README_PATH, content: readme });

  return outputs;
}

/**
 * Files under `.claude-plugin/` that gen did not produce this run. The plugin
 * trees are wholly owned by gen, so a leftover copy of a renamed or deleted
 * item counts as stale just like an outdated file does.
 */
function orphanPluginFiles(outputs: GeneratedFile[]): string[] {
  const expected = new Set(outputs.map((out) => out.path));
  const bases = [
    join(ROOT, PLUGIN_META_DIR),
    ...OWNED_SITE_DIRS.map((dir) => join(SITE_DIR, dir)),
  ].filter((base) => existsSync(base));
  return bases.flatMap((base) =>
    listFiles(base)
      .map((rel) => join(base, rel))
      .filter((full) => !expected.has(full))
      .map((full) => toPosix(relative(ROOT, full))),
  );
}

function main(): void {
  const check = process.argv.includes("--check");
  const outputs = generate();

  if (check) {
    const stale = outputs.filter(
      (out) => !existsSync(out.path) || readFileSync(out.path, "utf8") !== out.content,
    );
    const orphans = orphanPluginFiles(outputs);
    if (stale.length > 0 || orphans.length > 0) {
      console.error("Generated files are out of date. Run `pnpm gen`:");
      for (const out of stale) console.error(`  - ${toPosix(relative(ROOT, out.path))}`);
      for (const orphan of orphans) console.error(`  - ${orphan} (orphaned)`);
      process.exit(1);
    }
    console.log(`All generated files are up to date (${outputs.length} checked).`);
    return;
  }

  // The plugin trees are derived wholesale; clear them so renames and removals
  // do not leave orphaned copies behind.
  rmSync(join(ROOT, PLUGIN_META_DIR), { recursive: true, force: true });
  for (const dir of OWNED_SITE_DIRS as readonly string[])
    rmSync(join(SITE_DIR, dir), { recursive: true, force: true });

  for (const out of outputs) {
    mkdirSync(dirname(out.path), { recursive: true });
    writeFileSync(out.path, out.content);
  }
  console.log(`Generated ${outputs.length} file(s).`);
}

main();
