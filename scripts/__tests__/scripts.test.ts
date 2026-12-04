/**
 * Black-box tests for the gen and validate scripts. Each case builds a throwaway
 * fixture repo in a temp directory and runs the real script against it with that
 * directory as the working directory, then asserts on the files written or the
 * exit code and messages. Testing the scripts through their actual entry points
 * (rather than importing internals) keeps the tests honest about the contract
 * and lets them survive refactors of the scripts' internals.
 */

import { type SpawnSyncReturns, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const REPO_ROOT = process.cwd();
const TSX = join(REPO_ROOT, "node_modules", ".bin", "tsx");
const GEN = join(REPO_ROOT, "scripts", "gen.ts");
const VALIDATE = join(REPO_ROOT, "scripts", "validate.ts");
const NEW = join(REPO_ROOT, "scripts", "new.ts");

/** A README with all three marker pairs gen owns, used unless a test supplies one. */
const DEFAULT_README = [
  "# Fixture",
  "",
  "<!-- badges:start -->",
  "<!-- badges:end -->",
  "",
  "<!-- plugins:start -->",
  "<!-- plugins:end -->",
  "",
  "<!-- catalog:start -->",
  "<!-- catalog:end -->",
  "",
].join("\n");

/** Build a manifest string from a flat frontmatter map plus an optional body. */
function manifest(frontmatter: Record<string, string>, body = "Body."): string {
  // validate requires a summary; default a valid one unless the test sets its own.
  const withSummary =
    "summary" in frontmatter
      ? frontmatter
      : { ...frontmatter, summary: '"Does one small thing so the fixture tests have a summary."' };
  const yaml = Object.entries(withSummary)
    .map(([key, value]) => `${key}: ${value}`)
    .join("\n");
  return `---\n${yaml}\n---\n\n${body}\n`;
}

let cleanups: Array<() => void> = [];
afterEach(() => {
  for (const cleanup of cleanups) cleanup();
  cleanups = [];
});

/** Write a set of `relative path -> contents` files into a fresh temp repo. */
function makeFixture(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "dotclaude-test-"));
  cleanups.push(() => rmSync(dir, { recursive: true, force: true }));
  const all = { "README.md": DEFAULT_README, ...files };
  for (const [rel, content] of Object.entries(all)) {
    const full = join(dir, rel);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, content);
  }
  return dir;
}

interface RunResult {
  status: number;
  output: string;
}

function run(script: string, cwd: string, args: string[]): RunResult {
  const res: SpawnSyncReturns<string> = spawnSync(TSX, [script, ...args], {
    cwd,
    encoding: "utf8",
  });
  return { status: res.status ?? 1, output: `${res.stdout ?? ""}${res.stderr ?? ""}` };
}

const runGen = (cwd: string, args: string[] = []): RunResult => run(GEN, cwd, args);
const runValidate = (cwd: string, args: string[] = ["--no-shadcn"]): RunResult =>
  run(VALIDATE, cwd, args);
const runNew = (cwd: string, args: string[]): RunResult => run(NEW, cwd, args);

const read = (dir: string, rel: string): string => readFileSync(join(dir, rel), "utf8");

describe("gen", () => {
  it("derives the install target per layout", () => {
    const dir = makeFixture({
      "agents/engineering/my-agent/AGENT.md": manifest({
        name: "my-agent",
        description: "An agent.",
      }),
      "skills/util/my-skill/SKILL.md": manifest({ name: "my-skill", description: "A skill." }),
      "skills/util/my-skill/reference/extra.md": "# Extra\n",
    });

    expect(runGen(dir).status).toBe(0);

    const agentReg = read(dir, "agents/engineering/my-agent/registry.json");
    expect(agentReg).toContain('"path": "AGENT.md"');
    expect(agentReg).toContain('"target": ".claude/agents/my-agent.md"');

    const skillReg = read(dir, "skills/util/my-skill/registry.json");
    expect(skillReg).toContain('"target": ".claude/skills/my-skill/SKILL.md"');
    expect(skillReg).toContain('"target": ".claude/skills/my-skill/reference/extra.md"');
  });

  it("embeds author, docs link, and type metadata", () => {
    const dir = makeFixture({
      "agents/research/m-agent/AGENT.md": manifest({ name: "m-agent", description: "Meta agent." }),
    });

    expect(runGen(dir).status).toBe(0);

    const reg = read(dir, "agents/research/m-agent/registry.json");
    expect(reg).toContain('"author": "Khaled Saeed"');
    expect(reg).toContain(
      '"docs": "https://github.com/KhaledSaeed18/dotclaude/tree/main/agents/research/m-agent"',
    );
    expect(reg).toContain('"type": "agent"');
  });

  it("renders the catalog between the markers", () => {
    const dir = makeFixture({
      "agents/engineering/a-one/AGENT.md": manifest({ name: "a-one", description: "First agent." }),
    });

    expect(runGen(dir).status).toBe(0);

    const readme = read(dir, "README.md");
    // One row per category, each item linked to its page on the catalog site.
    expect(readme).toContain("### Agents (1)");
    expect(readme).toContain(
      "| Engineering | [a-one](https://dotclaude.khaledsaeed.tech/agent/a-one/) |",
    );
    // Descriptions and install commands stay on the site, not in the README.
    expect(readme).not.toContain("First agent.");
    expect(readme).not.toContain("npx shadcn");
  });

  it("auto-derives badge counts with correct pluralization", () => {
    const dir = makeFixture({
      "skills/util/s-one/SKILL.md": manifest({ name: "s-one", description: "Skill one." }),
      "skills/util/s-two/SKILL.md": manifest({ name: "s-two", description: "Skill two." }),
      "agents/engineering/a-one/AGENT.md": manifest({ name: "a-one", description: "Agent one." }),
    });

    expect(runGen(dir).status).toBe(0);

    const readme = read(dir, "README.md");
    expect(readme).toContain("Skills-2-2563eb");
    expect(readme).toContain('alt="2 skills"');
    expect(readme).toContain("Agents-1-7c3aed");
    expect(readme).toContain('alt="1 agent"');
    expect(readme).toContain("Commands-0-0891b2");
    expect(readme).toContain('alt="0 commands"');
  });

  it("builds marketplace plugins from category folders", () => {
    const dir = makeFixture({
      "skills/engineering/my-skill/SKILL.md": manifest({ name: "my-skill", description: "S." }),
      "skills/engineering/create-skill/SKILL.md": manifest({
        name: "create-skill",
        description: "Repo-authoring skill, excluded from plugins.",
      }),
      "agents/engineering/my-agent/AGENT.md": manifest({ name: "my-agent", description: "A." }),
      "commands/engineering/my-cmd/COMMAND.md": manifest(
        { name: "my-cmd", description: "C." },
        "Command body.",
      ),
    });

    expect(runGen(dir).status).toBe(0);

    const marketplace = JSON.parse(read(dir, ".claude-plugin/marketplace.json"));
    expect(marketplace.name).toBe("dotclaude");
    expect(marketplace.plugins).toHaveLength(1);

    const plugin = marketplace.plugins[0];
    expect(plugin.name).toBe("engineering");
    expect(plugin.source).toBe("./.claude-plugin/plugins/engineering");

    // The generated tree uses the standard plugin layout: skill folders are
    // copied whole, agents and commands become <name>.md files.
    const tree = ".claude-plugin/plugins/engineering";
    expect(read(dir, `${tree}/skills/my-skill/SKILL.md`)).toContain("name: my-skill");
    expect(existsSync(join(dir, `${tree}/skills/create-skill`))).toBe(false);
    expect(read(dir, `${tree}/agents/my-agent.md`)).toContain("name: my-agent");
    expect(read(dir, `${tree}/commands/my-cmd.md`)).toContain("Command body.");

    // The README plugins table links the plugin to its page.
    expect(read(dir, "README.md")).toContain(
      "| [engineering](https://dotclaude.khaledsaeed.tech/plugins/engineering/) |",
    );
  });

  it("wires hook plugins with hooks.json and script copies", () => {
    const dir = makeFixture({
      "hooks/automation/notify/HOOK.md": manifest({ name: "notify", description: "N." }),
      "hooks/automation/notify/notify.mjs": "// hook script\n",
    });

    expect(runGen(dir).status).toBe(0);

    // The generated hooks.json wires the event to the bundled script via
    // ${CLAUDE_PLUGIN_ROOT}, so the plugin is active immediately on install.
    const hooksJson = JSON.parse(read(dir, ".claude-plugin/plugins/notify/hooks/hooks.json"));
    const entry = hooksJson.hooks.Notification[0].hooks[0];
    expect(entry.type).toBe("command");
    // biome-ignore lint/suspicious/noTemplateCurlyInString: the literal placeholder is the contract — Claude Code substitutes it at runtime
    expect(entry.command).toBe('node "${CLAUDE_PLUGIN_ROOT}/scripts/notify.mjs"');
    expect(read(dir, ".claude-plugin/plugins/notify/scripts/notify.mjs")).toBe("// hook script\n");

    const marketplace = JSON.parse(read(dir, ".claude-plugin/marketplace.json"));
    expect(marketplace.plugins.map((p: { name: string }) => p.name)).toContain("notify");
  });

  it("errors when a hook plugin references some but not all of its scripts", () => {
    const dir = makeFixture({
      "hooks/security/smart-approve/HOOK.md": manifest({
        name: "smart-approve",
        description: "S.",
      }),
      "hooks/security/smart-approve/smart-approve.mjs": "// present\n",
      // The security-hooks plugin also selects sensitive-file-guard.mjs and
      // injection-guard.mjs, which are absent from this fixture.
    });

    const result = runGen(dir);
    expect(result.status).not.toBe(0);
    expect(result.output).toContain("references missing hook scripts");
  });

  it("removes orphaned plugin-tree files and --check flags them", () => {
    const dir = makeFixture({
      "skills/engineering/my-skill/SKILL.md": manifest({ name: "my-skill", description: "S." }),
    });

    expect(runGen(dir).status).toBe(0);
    expect(runGen(dir, ["--check"]).status).toBe(0);

    // A leftover copy of a removed item is stale even though no listed output
    // changed; --check must flag it and a plain gen must clear it.
    const orphan = join(dir, ".claude-plugin/plugins/engineering/skills/gone/SKILL.md");
    mkdirSync(dirname(orphan), { recursive: true });
    writeFileSync(orphan, "leftover");

    const checked = runGen(dir, ["--check"]);
    expect(checked.status).not.toBe(0);
    expect(checked.output).toContain("orphaned");

    expect(runGen(dir).status).toBe(0);
    expect(existsSync(orphan)).toBe(false);
  });

  describe("plugin version lock", () => {
    const SKILL = "skills/engineering/my-skill/SKILL.md";
    const LOCK = ".claude-plugin/plugin-lock.json";
    const fixture = (): string =>
      makeFixture({ [SKILL]: manifest({ name: "my-skill", description: "S." }, "Body.") });
    const edit = (dir: string): void =>
      writeFileSync(
        join(dir, SKILL),
        manifest({ name: "my-skill", description: "S." }, "Changed."),
      );

    it("writes a lock entry for each plugin", () => {
      const dir = fixture();
      expect(runGen(dir).status).toBe(0);
      const lock = JSON.parse(read(dir, LOCK));
      expect(lock.engineering.version).toMatch(/^\d+\.\d+\.\d+$/);
      expect(lock.engineering.hash).toMatch(/^[0-9a-f]{64}$/);
    });

    it("fails when content changes without a version bump", () => {
      const dir = fixture();
      expect(runGen(dir).status).toBe(0);
      edit(dir);
      const result = runGen(dir);
      expect(result.status).toBe(1);
      expect(result.output).toContain("changed but its version is still");
    });

    it("passes when the version is higher than the locked one", () => {
      const dir = fixture();
      expect(runGen(dir).status).toBe(0);
      const lock = JSON.parse(read(dir, LOCK));
      lock.engineering.version = "0.9.0";
      writeFileSync(join(dir, LOCK), JSON.stringify(lock));
      edit(dir);
      expect(runGen(dir).status).toBe(0);
      expect(runGen(dir, ["--check"]).status).toBe(0);
    });

    it("fails --check when content changed without a bump", () => {
      const dir = fixture();
      expect(runGen(dir).status).toBe(0);
      edit(dir);
      const result = runGen(dir, ["--check"]);
      expect(result.status).toBe(1);
      expect(result.output).toContain("changed but its version is still");
    });

    it("bootstraps when the lock is missing", () => {
      const dir = fixture();
      expect(runGen(dir).status).toBe(0);
      rmSync(join(dir, LOCK));
      edit(dir);
      expect(runGen(dir).status).toBe(0);
      expect(existsSync(join(dir, LOCK))).toBe(true);
    });
  });

  it("omits plugins whose selectors match nothing", () => {
    const dir = makeFixture({
      "skills/util/my-skill/SKILL.md": manifest({ name: "my-skill", description: "S." }),
    });

    expect(runGen(dir).status).toBe(0);

    // No category matches a plugin selector, and no hook scripts exist in the
    // fixture, so the marketplace publishes no plugins at all.
    const marketplace = JSON.parse(read(dir, ".claude-plugin/marketplace.json"));
    expect(marketplace.plugins).toEqual([]);
    expect(read(dir, "README.md")).toContain("_No plugins yet._");
  });

  it("writes site/data.json with items, type counts, and plugin membership", () => {
    const dir = makeFixture({
      "skills/security/s-one/SKILL.md": manifest({ name: "s-one", description: "Skill one." }),
      "skills/util/s-two/SKILL.md": manifest({ name: "s-two", description: "Skill two." }),
      "agents/security/a-one/AGENT.md": manifest({ name: "a-one", description: "Agent one." }),
      "hooks/security/smart-approve/HOOK.md": manifest({
        name: "smart-approve",
        description: "Hook.",
      }),
      "hooks/security/smart-approve/smart-approve.mjs": "process.exit(0);\n",
      "hooks/security/sensitive-file-guard/HOOK.md": manifest({
        name: "sensitive-file-guard",
        description: "Hook.",
      }),
      "hooks/security/sensitive-file-guard/sensitive-file-guard.mjs": "process.exit(0);\n",
      "hooks/security/injection-guard/HOOK.md": manifest({
        name: "injection-guard",
        description: "Hook.",
      }),
      "hooks/security/injection-guard/injection-guard.mjs": "process.exit(0);\n",
    });

    expect(runGen(dir).status).toBe(0);
    expect(runGen(dir, ["--check"]).status).toBe(0);

    const data = JSON.parse(read(dir, "site/data.json"));
    expect(data.registry.name).toBe("dotclaude");
    expect(data.types.map((t: { type: string; count: number }) => [t.type, t.count])).toEqual([
      ["skill", 2],
      ["agent", 1],
      ["command", 0],
      ["hook", 3],
    ]);
    expect(data.items).toHaveLength(6);

    // A skill in a plugin-selected category carries its plugin; one outside
    // any selected category carries none.
    const byKey = new Map(data.items.map((i: { key: string }) => [i.key, i]));
    expect(byKey.get("skill/s-one")).toMatchObject({
      name: "s-one",
      type: "skill",
      category: "security",
      path: "skills/security/s-one",
      targets: [".claude/skills/s-one/SKILL.md"],
      plugins: ["security"],
    });
    expect(byKey.get("skill/s-two")).toMatchObject({ plugins: [] });
    expect(byKey.get("agent/a-one")).toMatchObject({
      targets: [".claude/agents/a-one.md"],
      plugins: ["security"],
    });
    // Hook plugin membership is derived from the script paths.
    expect(byKey.get("hook/smart-approve")).toMatchObject({ plugins: ["security-hooks"] });

    const securityHooks = data.plugins.find((p: { name: string }) => p.name === "security-hooks");
    expect(securityHooks.items).toEqual([
      "hook/smart-approve",
      "hook/sensitive-file-guard",
      "hook/injection-guard",
    ]);
  });

  it("pre-renders site/index.html regions and writes llms.txt", () => {
    const dir = makeFixture({
      "skills/util/s-one/SKILL.md": manifest({
        name: "s-one",
        description: "Skill <one> & more.",
        summary: '"Skill <one> & more."',
      }),
      "site/index.html": [
        "<head><!-- jsonld:start --><!-- jsonld:end --></head>",
        "<ol><!-- rows:start --><!-- rows:end --></ol>",
        "",
      ].join("\n"),
    });

    expect(runGen(dir).status).toBe(0);

    const html = read(dir, "site/index.html");
    // Rows are escaped and use the same markup app.js renders.
    expect(html).toContain(
      '<a class="row-link" href="/skill/s-one/" data-key="skill/s-one" data-type="skill">',
    );
    expect(html).toContain('<span class="row-desc">Skill &lt;one&gt; &amp; more.</span>');
    // JSON-LD lists every item and never contains a raw "<".
    const jsonld = html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)?.[1] ?? "";
    expect(jsonld).not.toContain("<");
    const graph = JSON.parse(jsonld)["@graph"];
    const list = graph.find((n: { "@type": string }) => n["@type"] === "ItemList");
    expect(list.numberOfItems).toBe(1);
    expect(list.itemListElement[0].url).toBe("https://dotclaude.khaledsaeed.tech/skill/s-one/");

    const llms = read(dir, "site/llms.txt");
    expect(llms).toContain("# dotclaude");
    expect(llms).toContain("## Skills");
    expect(llms).toContain(
      "- [s-one](https://dotclaude.khaledsaeed.tech/skill/s-one/) (util): Skill <one> & more. Source: https://github.com/KhaledSaeed18/dotclaude/tree/main/skills/util/s-one",
    );

    // One crawlable page per item, its markdown twin, a sitemap and the full text.
    const page = read(dir, "site/skill/s-one/index.html");
    expect(page).toContain("<title>s-one: Skill for Claude Code | dotclaude</title>");
    expect(page).toContain(
      '<link rel="canonical" href="https://dotclaude.khaledsaeed.tech/skill/s-one/" />',
    );
    expect(page).toContain('<meta name="description" content="Skill &lt;one&gt; &amp; more." />');
    expect(page).toContain("npx shadcn@latest add KhaledSaeed18/dotclaude/s-one");
    const pageLd = page.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)?.[1] ?? "";
    expect(pageLd).not.toContain("<");
    const pageGraph = JSON.parse(pageLd)["@graph"];
    expect(pageGraph.map((n: { "@type": string }) => n["@type"])).toEqual([
      "SoftwareSourceCode",
      "BreadcrumbList",
      "WebSite",
    ]);
    expect(read(dir, "site/skill/s-one/index.md")).toContain("name: s-one");
    expect(read(dir, "site/sitemap.xml")).toMatch(
      /<url><loc>https:\/\/dotclaude\.khaledsaeed\.tech\/skill\/s-one\/<\/loc><lastmod>\d{4}-\d{2}-\d{2}<\/lastmod><\/url>/,
    );
    expect(read(dir, "site/llms-full.txt")).toContain("## s-one");

    // A fixture without a site still generates (data.json and llms.txt only).
    const bare = makeFixture({
      "skills/util/s-two/SKILL.md": manifest({ name: "s-two", description: "Two." }),
    });
    expect(runGen(bare).status).toBe(0);
    expect(existsSync(join(bare, "site/index.html"))).toBe(false);
    expect(existsSync(join(bare, "site/llms.txt"))).toBe(true);
    expect(existsSync(join(bare, "site/sitemap.xml"))).toBe(false);
  });

  it("renders the manifest body on the item page and removes stale item pages", () => {
    const dir = makeFixture({
      "skills/util/s-one/SKILL.md": manifest(
        { name: "s-one", description: "One." },
        "## Step 1\n\nRead [the notes](./reference/notes.md) and `run`.\n\n| a | b |\n| - | - |\n| 1 | 2 |",
      ),
      "skills/util/s-one/reference/notes.md": "notes",
      "site/index.html":
        "<!-- jsonld:start --><!-- jsonld:end --><!-- rows:start --><!-- rows:end -->",
      "site/skill/gone/index.html": "stale",
    });

    expect(runGen(dir).status).toBe(0);
    const page = read(dir, "site/skill/s-one/index.html");
    // Headings shift one level under the page's h1; relative links go to GitHub.
    expect(page).toContain('<h3 id="step-1">Step 1</h3>');
    expect(page).toContain(
      'href="https://github.com/KhaledSaeed18/dotclaude/blob/main/skills/util/s-one/reference/notes.md"',
    );
    expect(page).toContain("<table>");
    expect(page).toContain("reference/notes.md");
    expect(existsSync(join(dir, "site/skill/gone/index.html"))).toBe(false);

    // --check flags a page gen did not produce.
    mkdirSync(join(dir, "site/skill/gone"), { recursive: true });
    writeFileSync(join(dir, "site/skill/gone/index.html"), "stale");
    const check = runGen(dir, ["--check"]);
    expect(check.status).toBe(1);
    expect(check.output).toContain("site/skill/gone/index.html (orphaned)");
  });

  it("keeps a page's lastmod until its own content changes", () => {
    const dir = makeFixture({
      "skills/util/s-one/SKILL.md": manifest({ name: "s-one", description: "One." }),
      "skills/util/s-two/SKILL.md": manifest({ name: "s-two", description: "Two." }),
      "site/index.html":
        "<!-- jsonld:start --><!-- jsonld:end --><!-- rows:start --><!-- rows:end -->",
    });
    const lockPath = ".claude-plugin/site-lock.json";
    const one = "https://dotclaude.khaledsaeed.tech/skill/s-one/";
    const two = "https://dotclaude.khaledsaeed.tech/skill/s-two/";
    const dateOf = (url: string): string =>
      read(dir, "site/sitemap.xml").match(
        new RegExp(`<loc>${url}</loc><lastmod>([^<]+)</lastmod>`),
      )?.[1] ?? "";

    expect(runGen(dir).status).toBe(0);
    const today = dateOf(one);
    expect(today).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    // Age every recorded date, as if the pages were generated long ago.
    const lock = JSON.parse(read(dir, lockPath)) as Record<string, { modified: string }>;
    for (const entry of Object.values(lock)) entry.modified = "2001-02-03";
    writeFileSync(join(dir, lockPath), `${JSON.stringify(lock, null, 2)}\n`);

    // Unchanged content keeps its date, on the page's structured data too.
    expect(runGen(dir).status).toBe(0);
    expect(dateOf(one)).toBe("2001-02-03");
    expect(dateOf(two)).toBe("2001-02-03");
    expect(read(dir, "site/skill/s-one/index.html")).toContain('"dateModified":"2001-02-03"');
    expect(runGen(dir, ["--check"]).status).toBe(0);

    // Editing one manifest moves that page's date and leaves its sibling alone.
    writeFileSync(
      join(dir, "skills/util/s-one/SKILL.md"),
      manifest({ name: "s-one", description: "One." }, "A new body."),
    );
    expect(runGen(dir).status).toBe(0);
    expect(dateOf(one)).toBe(today);
    expect(dateOf(two)).toBe("2001-02-03");

    // A lock that is not valid JSON bootstraps instead of failing.
    writeFileSync(join(dir, lockPath), "not json");
    expect(runGen(dir).status).toBe(0);
    expect(dateOf(two)).toBe(today);
  });

  it("renders guides, links them from the items they name and rejects unknown names", () => {
    const guide = (related: string): string =>
      [
        "---",
        "title: Using s-one",
        'headline: "Using s-one: the long form"',
        "description: A guide that explains when the fixture skill is worth installing and what it does.",
        `related: [${related}]`,
        "---",
        "",
        "Start with `s-one`.",
        "",
        "## First step",
        "",
        "Text.",
        "",
      ].join("\n");
    const dir = makeFixture({
      "skills/util/s-one/SKILL.md": manifest({ name: "s-one", description: "One." }),
      "skills/util/s-two/SKILL.md": manifest({ name: "s-two", description: "Two." }),
      "guides/using-s-one.md": guide("s-one"),
      "site/index.html":
        "<!-- jsonld:start --><!-- jsonld:end --><!-- rows:start --><!-- rows:end -->",
    });

    expect(runGen(dir).status).toBe(0);
    const page = read(dir, "site/guides/using-s-one/index.html");
    expect(page).toContain("<title>Using s-one: the long form | dotclaude</title>");
    expect(page).toContain("<h1>Using s-one: the long form</h1>");
    // Guide headings are not demoted, and an item's name links to its page.
    expect(page).toContain('<h2 id="first-step">First step</h2>');
    expect(page).toContain('<a href="/skill/s-one/"><code>s-one</code></a>');
    const types = JSON.parse(
      page.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)?.[1] ?? "{}",
    )["@graph"].map((n: { "@type": string }) => n["@type"]);
    expect(types).toEqual(["TechArticle", "BreadcrumbList", "WebSite"]);

    const url = "https://dotclaude.khaledsaeed.tech/guides/using-s-one/";
    expect(read(dir, "site/guides/index.html")).toContain(`href="${url}"`);
    expect(read(dir, "site/sitemap.xml")).toContain(`<loc>${url}</loc>`);
    expect(read(dir, "site/llms.txt")).toContain(`- [Using s-one](${url})`);
    // Only the item the guide names links back; every page's footer lists guides.
    expect(read(dir, "site/skill/s-one/index.html")).toContain("Guide: Using s-one");
    expect(read(dir, "site/skill/s-two/index.html")).not.toContain("Guide: Using s-one");
    expect(read(dir, "site/skill/s-two/index.html")).toContain('<a href="/guides/">Guides</a>');
    expect(runGen(dir, ["--check"]).status).toBe(0);

    writeFileSync(join(dir, "guides/using-s-one.md"), guide("s-one, nope"));
    const unknown = runGen(dir);
    expect(unknown.status).not.toBe(0);
    expect(unknown.output).toContain('related item "nope" does not exist');

    writeFileSync(join(dir, "guides/using-s-one.md"), "---\ntitle: Short\n---\n\nBody.\n");
    const invalid = runGen(dir);
    expect(invalid.status).not.toBe(0);
    expect(invalid.output).toContain("guides/using-s-one.md: description");

    // Without guides there is no guides section and no footer link.
    rmSync(join(dir, "guides"), { recursive: true });
    expect(runGen(dir).status).toBe(0);
    expect(existsSync(join(dir, "site/guides"))).toBe(false);
    expect(read(dir, "site/skill/s-two/index.html")).not.toContain("/guides/");
  });

  it("--check fails when a generated file is stale", () => {
    const dir = makeFixture({
      "skills/util/s-one/SKILL.md": manifest({ name: "s-one", description: "Skill one." }),
    });

    expect(runGen(dir).status).toBe(0);
    expect(runGen(dir, ["--check"]).status).toBe(0);

    // Corrupt a value inside the generated region; --check must notice.
    writeFileSync(join(dir, "README.md"), read(dir, "README.md").replace("Skills-1-", "Skills-9-"));
    const checked = runGen(dir, ["--check"]);
    expect(checked.status).not.toBe(0);
    expect(checked.output).toContain("out of date");
  });
});

describe("validate", () => {
  it("passes for a well-formed registry", () => {
    const dir = makeFixture({
      "agents/engineering/my-agent/AGENT.md": manifest({
        name: "my-agent",
        description: "An agent. Use when testing.",
        color: "cyan",
        memory: "user",
        model: "opus",
      }),
      "skills/util/my-skill/SKILL.md": manifest({
        name: "my-skill",
        description: "A skill. Use when testing.",
      }),
    });

    expect(runGen(dir).status).toBe(0);
    expect(runValidate(dir).status).toBe(0);
  });

  describe("summary", () => {
    const withSummary = (summary: string): string =>
      makeFixture({
        "skills/util/my-skill/SKILL.md": manifest({
          name: "my-skill",
          description: "A skill. Use when testing.",
          summary: JSON.stringify(summary),
        }),
      });

    it("accepts a well-formed summary", () => {
      const dir = withSummary("Checks a registry entry before it is published.");
      expect(runGen(dir).status).toBe(0);
      expect(runValidate(dir).status).toBe(0);
    });

    it("rejects a manifest with no summary and names the field", () => {
      const dir = makeFixture({
        "skills/util/my-skill/SKILL.md":
          "---\nname: my-skill\ndescription: A skill. Use when testing.\n---\n\nBody.\n",
      });
      const result = runValidate(dir);
      expect(result.status).not.toBe(0);
      expect(result.output).toContain("skills/util/my-skill: invalid frontmatter: summary");
      expect(result.output).toContain("missing summary");
    });

    it.each([
      ["a summary that is too short", "Checks things.", "characters; write between 40 and 150"],
      [
        "a summary that is too long",
        `Checks a registry entry before it is published, ${"and keeps going ".repeat(10)}.`,
        "characters; write between 40 and 150",
      ],
      [
        "a summary without a full stop",
        "Checks a registry entry before it is published",
        "single sentence ending in a full stop",
      ],
      [
        "a summary with two sentences",
        "Checks a registry entry. Then it publishes the entry for you.",
        "single sentence ending in a full stop",
      ],
      [
        "a summary that starts with Use when",
        "Use when you need to check a registry entry before publishing.",
        'not start with "Use when"',
      ],
      [
        "a summary that starts with the item name",
        "my-skill checks a registry entry before it is published.",
        "must not start with the item name",
      ],
    ])("rejects %s", (_label, summary, message) => {
      const result = runValidate(withSummary(summary));
      expect(result.status).not.toBe(0);
      expect(result.output).toContain("skills/util/my-skill: summary");
      expect(result.output).toContain(message);
    });
  });

  it("reports unparseable YAML frontmatter with the file and a hint", () => {
    const dir = makeFixture({
      "skills/util/s-one/SKILL.md": manifest({
        name: "s-one",
        description: "Does this: and that. Use when needed.",
      }),
    });

    const validated = runValidate(dir);
    expect(validated.status).not.toBe(0);
    expect(validated.output).toContain("skills/util/s-one: invalid YAML frontmatter");
    expect(validated.output).toContain("double quotes");

    const generated = runGen(dir);
    expect(generated.status).not.toBe(0);
    expect(generated.output).toContain("Invalid YAML frontmatter in skills/util/s-one/SKILL.md");
    expect(generated.output).not.toContain("at generateError");
  });

  it("rejects invalid agent color, memory, and model", () => {
    const dir = makeFixture({
      "agents/engineering/bad/AGENT.md": manifest({
        name: "bad",
        description: "Bad agent.",
        color: "cyna",
        memory: "global",
        model: "gpt-4",
      }),
    });

    // gen is lenient about fields it does not consume, so it still succeeds.
    expect(runGen(dir).status).toBe(0);

    const result = runValidate(dir);
    expect(result.status).not.toBe(0);
    expect(result.output).toContain("color");
    expect(result.output).toContain("memory");
    expect(result.output).toContain("model");
  });

  it("detects duplicate names across categories", () => {
    const dir = makeFixture({
      "skills/cat-a/dup/SKILL.md": manifest({ name: "dup", description: "One." }),
      "skills/cat-b/dup/SKILL.md": manifest({ name: "dup", description: "Two." }),
    });

    expect(runGen(dir).status).toBe(0);

    const result = runValidate(dir);
    expect(result.status).not.toBe(0);
    expect(result.output).toContain("duplicate name");
  });

  it("flags a manifest placed directly in a category folder", () => {
    const dir = makeFixture({
      "skills/loose/SKILL.md": manifest({ name: "loose", description: "Misplaced." }),
    });

    const result = runValidate(dir);
    expect(result.status).not.toBe(0);
    expect(result.output).toContain("directly");
  });

  it("flags a broken relative link in a manifest", () => {
    const dir = makeFixture({
      "skills/util/linky/SKILL.md": manifest(
        { name: "linky", description: "Has links." },
        "See [missing](./reference/nope.md).",
      ),
    });

    expect(runGen(dir).status).toBe(0);

    const result = runValidate(dir);
    expect(result.status).not.toBe(0);
    expect(result.output).toContain("broken relative link");
  });

  it("accepts a manifest link to a real companion and ignores example links", () => {
    const dir = makeFixture({
      "skills/util/linky/SKILL.md": manifest(
        { name: "linky", description: "Has links. Use when testing." },
        "Real: [ref](./reference/r.md). Example in code: `[x](./reference/nope.md)`.",
      ),
      "skills/util/linky/reference/r.md": "# R\n",
    });

    expect(runGen(dir).status).toBe(0);
    expect(runValidate(dir).status).toBe(0);
  });

  it("rejects a manifest that still contains a scaffold TODO marker", () => {
    const dir = makeFixture({
      "skills/util/stub/SKILL.md": manifest(
        { name: "stub", description: "A stub. Use when testing." },
        "<TODO: fill this in>",
      ),
    });

    expect(runGen(dir).status).toBe(0);

    const result = runValidate(dir);
    expect(result.status).not.toBe(0);
    expect(result.output).toContain("scaffold marker");
  });

  it("rejects a description without a trigger clause", () => {
    const dir = makeFixture({
      "skills/util/no-trigger/SKILL.md": manifest({
        name: "no-trigger",
        description: "A skill with no trigger clause.",
      }),
      "skills/util/with-trigger/SKILL.md": manifest({
        name: "with-trigger",
        description: "Does X. Use when Y.",
      }),
    });

    expect(runGen(dir).status).toBe(0);

    const result = runValidate(dir);
    expect(result.status).not.toBe(0);
    expect(result.output).toContain("no-trigger: description has no trigger clause");
    expect(result.output).not.toContain("with-trigger: description");
  });

  it("rejects an em dash anywhere in an item's markdown", () => {
    const dir = makeFixture({
      "skills/util/s-one/SKILL.md": manifest(
        { name: "s-one", description: "Does a thing. Use when needed." },
        "Fine line.\nBad line \u2014 here.\n",
      ),
      "skills/util/s-two/SKILL.md": manifest({
        name: "s-two",
        description: "Two. Use when needed.",
      }),
      "skills/util/s-two/reference/notes.md": "Companion \u2014 also checked.\n",
    });
    runGen(dir);
    const res = runValidate(dir);
    expect(res.status).not.toBe(0);
    expect(res.output).toContain("skills/util/s-one: SKILL.md:8 contains an em dash");
    expect(res.output).toContain("skills/util/s-two: reference/notes.md:1 contains an em dash");
  });

  it("rejects a hook that offers a global install its command cannot satisfy", () => {
    const perProject = 'node \\"$CLAUDE_PROJECT_DIR/.claude/hooks/h-one/h-one.mjs\\"';
    const bad = makeFixture({
      "hooks/util/h-one/HOOK.md": manifest(
        { name: "h-one", description: "A hook. Use when needed." },
        `Add this to \`~/.claude/settings.json\` (global): ${perProject}\n`,
      ),
      "hooks/util/h-one/h-one.mjs": "process.exit(0);\n",
    });
    runGen(bad);
    const res = runValidate(bad);
    expect(res.status).not.toBe(0);
    expect(res.output).toContain(
      "hooks/util/h-one: HOOK.md offers a global (~/.claude/settings.json) install",
    );

    const good = makeFixture({
      "hooks/util/h-one/HOOK.md": manifest(
        { name: "h-one", description: "A hook. Use when needed." },
        `Add this to \`~/.claude/settings.json\` (global): node \\"$HOME/.claude/hooks/h-one/h-one.mjs\\"\n`,
      ),
      "hooks/util/h-one/h-one.mjs": "process.exit(0);\n",
    });
    runGen(good);
    const ok = runValidate(good);
    expect(ok.output).not.toContain("offers a global");
    expect(ok.status).toBe(0);
  });

  it("requires a source URL and a permissive licence in an Attribution section", () => {
    const dir = makeFixture({
      "skills/util/s-one/SKILL.md": manifest(
        { name: "s-one", description: "Adapted. Use when needed." },
        "Body.\n\n## Attribution\n\nBorrowed from somewhere.\n",
      ),
      "skills/util/s-two/SKILL.md": manifest(
        { name: "s-two", description: "Adapted. Use when needed." },
        "Body.\n\n## Attribution\n\nAdapted from [x](https://github.com/a/x) (MIT).\n",
      ),
    });
    runGen(dir);
    const res = runValidate(dir);
    expect(res.status).not.toBe(0);
    expect(res.output).toContain("skills/util/s-one: Attribution section has no source URL");
    expect(res.output).toContain(
      "skills/util/s-one: Attribution section names no permissive licence",
    );
    expect(res.output).not.toContain("skills/util/s-two");
    // NOTICE.md lists the well-formed one.
    expect(read(dir, "NOTICE.md")).toContain("### skills/util/s-two");
    expect(read(dir, "NOTICE.md")).toContain("https://github.com/a/x");
  });

  it("requires a URL in an Inspired by section and lists it separately in NOTICE.md", () => {
    const dir = makeFixture({
      "agents/review/a-one/AGENT.md": manifest(
        { name: "a-one", description: "Shaped after another. Use when needed." },
        "Body.\n\n## Inspired by\n\nFollows the shape of a tool somewhere.\n",
      ),
      "agents/review/a-two/AGENT.md": manifest(
        { name: "a-two", description: "Shaped after another. Use when needed." },
        "Body.\n\n## Inspired by\n\nFollows [that tool](https://github.com/x/y); nothing copied.\n",
      ),
    });
    runGen(dir);
    const res = runValidate(dir);
    expect(res.status).not.toBe(0);
    expect(res.output).toContain("agents/review/a-one: Inspired by section has no source URL");
    expect(res.output).not.toContain("a-two");
    const notice = read(dir, "NOTICE.md");
    expect(notice.indexOf("## Inspired by")).toBeGreaterThan(notice.indexOf("## Adapted material"));
    expect(notice).toContain("### agents/review/a-two");
  });

  it("flags a reference to an item that does not exist and accepts real ones", () => {
    const dir = makeFixture({
      "skills/util/s-one/SKILL.md": manifest(
        { name: "s-one", description: "Uses others. Use when needed." },
        "Run the `s-two` skill, then the `ghost` agent, then the `/nope` command.\n```\nthe `fenced` skill\n```\nA `command` hook is fine.\n",
      ),
      "skills/util/s-two/SKILL.md": manifest({
        name: "s-two",
        description: "Two. Use when needed.",
      }),
    });
    runGen(dir);
    const res = runValidate(dir);
    expect(res.status).not.toBe(0);
    expect(res.output).toContain("references `ghost` as an item");
    expect(res.output).toContain("references `nope` as an item");
    expect(res.output).not.toContain("`s-two`");
    expect(res.output).not.toContain("`fenced`");
    expect(res.output).not.toContain("`command`");
  });

  it("writes plugin versions into the marketplace", () => {
    const dir = makeFixture({
      "skills/security/s-one/SKILL.md": manifest({
        name: "s-one",
        description: "S. Use when needed.",
      }),
    });
    expect(runGen(dir).status).toBe(0);
    const marketplace = JSON.parse(read(dir, ".claude-plugin/marketplace.json"));
    const security = marketplace.plugins.find((p: { name: string }) => p.name === "security");
    expect(security.version).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it("flags a frontmatter name that does not match its folder", () => {
    const dir = makeFixture({
      "skills/util/my-skill/SKILL.md": manifest({
        name: "wrong-name",
        description: "Mismatched.",
      }),
    });

    expect(runGen(dir).status).toBe(0);

    const result = runValidate(dir);
    expect(result.status).not.toBe(0);
    expect(result.output).toContain("does not match folder");
  });
});

describe("new", () => {
  const baseArgs = (over: Partial<Record<string, string>> = {}): string[] => {
    const flags: Record<string, string> = {
      type: "agent",
      category: "research",
      name: "sample-agent",
      description: "Does a thing. Use when testing the scaffolder.",
      ...over,
    };
    return Object.entries(flags).flatMap(([key, value]) => [`--${key}`, value]);
  };

  it("scaffolds a manifest and regenerates the registry", () => {
    const dir = makeFixture({});

    const result = runNew(dir, baseArgs());
    expect(result.status).toBe(0);

    const agentMd = read(dir, "agents/research/sample-agent/AGENT.md");
    expect(agentMd).toContain("name: sample-agent");
    expect(agentMd).toContain("Does a thing. Use when testing the scaffolder.");
    expect(agentMd).toContain("model: inherit");

    // gen ran in-process, so the derived files exist and the catalog updated.
    const reg = read(dir, "agents/research/sample-agent/registry.json");
    expect(reg).toContain('"target": ".claude/agents/sample-agent.md"');
    expect(read(dir, "README.md")).toContain(
      "[sample-agent](https://dotclaude.khaledsaeed.tech/agent/sample-agent/)",
    );
  });

  it("scaffolds a summary placeholder that validate rejects until it is written", () => {
    const dir = makeFixture({});

    expect(runNew(dir, baseArgs()).status).toBe(0);
    expect(read(dir, "agents/research/sample-agent/AGENT.md")).toContain("summary: ");

    const validated = runValidate(dir);
    expect(validated.status).not.toBe(0);
    expect(validated.output).toContain("summary still contains a <TODO:> scaffold marker");
  });

  it("writes only the manifest with --no-gen", () => {
    const dir = makeFixture({});

    const result = runNew(dir, [...baseArgs({ type: "skill", name: "lonely-skill" }), "--no-gen"]);
    expect(result.status).toBe(0);

    expect(read(dir, "skills/research/lonely-skill/SKILL.md")).toContain("name: lonely-skill");
    expect(existsSync(join(dir, "skills/research/lonely-skill/registry.json"))).toBe(false);
  });

  it("rejects a duplicate name", () => {
    const dir = makeFixture({
      "skills/util/taken/SKILL.md": manifest({ name: "taken", description: "Existing." }),
    });

    const result = runNew(dir, baseArgs({ type: "agent", name: "taken" }));
    expect(result.status).not.toBe(0);
    expect(result.output).toContain("already exists");
  });

  it("rejects an invalid name and an unknown type", () => {
    const dir = makeFixture({});

    const badName = runNew(dir, baseArgs({ name: "Bad_Name" }));
    expect(badName.status).not.toBe(0);
    expect(badName.output).toContain("kebab-case");

    const badType = runNew(dir, baseArgs({ type: "widget" }));
    expect(badType.status).not.toBe(0);
    expect(badType.output).toContain("unknown type");
  });
});
