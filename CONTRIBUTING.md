# Contributing

Thanks for your interest in adding to this registry. It distributes four kinds of Claude Code extension: **skills**, **agents**, **commands**, and **hooks**. This guide covers how the repo is structured, how to add an item, and the conventions every item follows.

By taking part in this project you agree to follow its [Code of Conduct](CODE_OF_CONDUCT.md).

## Ways to contribute

You do not need to write code to help. Each of these has its own form under [new issue](https://github.com/KhaledSaeed18/dotclaude/issues/new/choose):

- **Report a bug** in an item, a plugin install, the catalog site, or the tooling.
- **Propose a new item** (skill, agent, command, or hook). Opening a proposal before a large pull request saves you work if the idea does not fit.
- **Suggest an improvement** to something that already exists.
- **Ask a question** about how an item works or how to install it.

Security problems are the exception: report them privately as described in [SECURITY.md](SECURITY.md), never in a public issue. If the catalog site or the docs are hard to use with your browser or assistive technology, see [ACCESSIBILITY.md](ACCESSIBILITY.md).

## Prerequisites

- Node.js `>= 20`
- [pnpm](https://pnpm.io) (the repo pins a version via `packageManager`)

```bash
pnpm install
```

## The one rule: source vs generated

Every item lives at `<type>/<category>/<name>/<MANIFEST>`. From that location plus the manifest's frontmatter, `pnpm gen` derives **everything else**:

- each item's `registry.json`
- the root `registry.json`
- the README catalog, the count badges, and the plugins table
- `site/data.json`, the single file the catalog site at [dotclaude.khaledsaeed.tech](https://dotclaude.khaledsaeed.tech) renders, plus the pre-rendered `meta`, `rows` and `jsonld` regions in `site/index.html` and `site/llms.txt` for crawlers
- one static page per item (`site/<type>/<name>/index.html` with an `index.md` twin) and per plugin (`site/plugins/<name>/`), the plugins index and install guide (`site/plugins/`, `site/install/`), `site/sitemap.xml` and `site/llms-full.txt`, so every item is indexable and citable on its own URL. The sitemap's `<lastmod>` dates come from `.claude-plugin/site-lock.json`, which records a content hash per page so a date only moves when that page's own content does
- `.claude-plugin/marketplace.json` (the Claude Code plugin marketplace) and one plugin tree per bundle under `.claude-plugin/plugins/<plugin>/` (item copies in the standard plugin layout)

**Never hand-edit a `registry.json`, the marketplace file, anything under `.claude-plugin/`, `site/data.json`, the README catalog, or the badge numbers.** They are generated. Edit the source manifest and run `pnpm gen`; `pnpm gen:check` fails CI if anything is stale.

**Adapting from other projects.** Only MIT, Apache-2.0, CC0, CC-BY, BSD, or ISC sources. The manifest ends with an `## Attribution` section naming the source (as a link) and its licence; `pnpm gen` collects these into `NOTICE.md` and `pnpm validate` rejects a section without both. Rewrite in this repository's voice; attribution covers borrowed structure and substance, not pasted text. When an item only follows the *shape* of something you may not copy (a role, a scope, a pipeline order; typically from a source that is not open-licensed), end it with `## Inspired by` naming the source as a link and stating that nothing was copied; validate requires the link, and `NOTICE.md` lists these separately.

**Plugin membership is category-driven.** The `PLUGINS` list in `scripts/gen.ts` maps category folders to marketplace plugins (for example, everything under `skills/version-control/` ships in the `git` plugin). Add an item to a selected category and it joins that plugin on the next `pnpm gen`; only a genuinely new bundle needs a `PLUGINS` edit. Hook plugins wire their scripts inline via `${CLAUDE_PLUGIN_ROOT}`, so they activate on install with no manual `settings.json` step. A plugin can also list `extraSkills` (repo paths) to include a skill from another category, and carries a semver `version` to bump when its contents change. `pnpm gen` refuses to run when a plugin's content changed and its `version` did not; bump the patch for changed items and the minor for added ones.

## Guides

A guide is a hand-written article for the catalog site, not a registry item. Add `guides/<slug>.md` with this frontmatter and run `pnpm gen`:

```yaml
---
title: Claude Code hook security        # short: page title, breadcrumb, lists
headline: "A longer h1 for the page"    # optional; defaults to the title
description: One or two sentences, 40-200 characters, used as the lede and meta description.
related: [smart-approve, git-guard]     # optional: items the guide is about
plugins: [security-hooks]               # optional: plugins whose pages link to it
---
```

It renders at `/guides/<slug>/`, joins the sitemap and `llms.txt`, and is linked from the pages of every item and plugin it names. Inline code that is exactly an item's name becomes a link to that item. Write `##` headings (they become the page's table of contents), check every claim against the item it describes, and follow the same voice rules as items.

## Add an item in one command

The scaffolder creates the folder, writes a convention-matching stub, and regenerates the derived files:

```bash
pnpm new --type agent --category research --name my-agent \
         --description "What it does. Use when ..."
```

Run `pnpm new` with no flags for a fully interactive prompt, or pass only some flags and it asks for the rest. Then edit the stub manifest and run `pnpm validate`.

If you'd rather have Claude Code drive it, this repo ships authoring skills that walk the whole process per type:

| Type    | Authoring skill  |
| ------- | ---------------- |
| Skill   | `create-skill`   |
| Agent   | `create-agent`   |
| Command | `create-command` |
| Hook    | `create-hook`    |

## The four item types

| Type    | Source folder              | Manifest      | Layout | Installs to                      | Triggered by                                   |
| ------- | -------------------------- | ------------- | ------ | -------------------------------- | ---------------------------------------------- |
| Skill   | `skills/<category>/<name>/`   | `SKILL.md`    | folder | `.claude/skills/<name>/`         | Claude, automatically, when the description matches |
| Agent   | `agents/<category>/<name>/`   | `AGENT.md`    | file   | `.claude/agents/<name>.md`       | Claude delegating to the subagent              |
| Command | `commands/<category>/<name>/` | `COMMAND.md`  | file   | `.claude/commands/<name>.md`     | You, by typing `/<name>`                        |
| Hook    | `hooks/<category>/<name>/`     | `HOOK.md`     | folder | `.claude/hooks/<name>/`          | A `settings.json` event you wire up            |

- **Folder layout** (skills, hooks): the whole folder is bundled, so companion files (reference docs, templates, scripts) ride along. Reference them with relative links.
- **File layout** (agents, commands): the folder must contain **only** the manifest, because the item installs as a single file. `pnpm gen` rejects extras.

## Conventions

**Naming.** Item `name` and `category` are kebab-case (`merge-conflict`, `version-control`). The `name` must equal the folder name and be **globally unique across all four types**, since skills, agents, and commands install to flat directories where a collision would clobber.

**Categories.** Reuse an existing category folder unless a genuinely new family is justified. The category is just the folder an item lives in (there is no `category` field), so the current set is whatever `ls skills agents commands hooks` shows, at the time of writing: `academic`, `automation`, `context`, `deployment`, `documentation`, `engineering`, `observability`, `productivity`, `research`, `review`, `security`, `testing`, `version-control`, `workflow`, and `writing`, in varying combinations per type. Recategorizing later is just a `git mv` plus `pnpm gen`.

**Frontmatter.** `name`, `description` and `summary` are always required. The `description` is load-bearing: it decides when a skill loads or an agent is delegated to. Write it third person, lead with the action, and end with an explicit **"Use when ..."** clause. Avoid a `: ` inside the value (it is YAML). The `summary` is one plain sentence saying what the item does, for people (not for Claude's router), written in the third person and present tense, 40-150 characters, ending in a full stop, not starting with "Use when" or the item's name, for example `summary: Blocks catastrophic shell commands before they run.`. The site uses it for the item's meta description, lede and hub-page rows; `pnpm validate` fails an item that has none or breaks these rules, and `pnpm new` scaffolds a `<TODO:` placeholder for it. Optional fields by type:

- **Skills**: `title`, `argument-hint`.
- **Agents**: `tools`, `model`, `color`, `memory`, `effort`, and more. `pnpm validate` checks the *values* (a bad color, memory scope, or model alias fails). See the `create-agent` skill's frontmatter reference.
- **Commands**: `argument-hint`, `allowed-tools`, `disable-model-invocation`, `model`.
- **Hooks**: documented in `HOOK.md`; a hook is configuration, so `HOOK.md` must spell out the `settings.json` block to activate it.

**Voice.** Match the existing items: address the agent in the second person, imperative; lead with the principle, then the mechanics; be concrete; no filler. Do not mention Claude, AI, or co-authorship anywhere in an item or its output.

## Dev workflow

| Command           | What it does                                                            |
| ----------------- | ----------------------------------------------------------------------- |
| `pnpm new`        | Scaffold a new item and regenerate.                                     |
| `pnpm gen`        | Write all derived files (registry + README catalog + badges + site data). |
| `pnpm gen:check`  | Fail if any generated file is stale. Runs in CI.                        |
| `pnpm validate`   | Check frontmatter values and layout, then `shadcn registry validate`.   |
| `pnpm test`       | Run the Vitest suite for the generator and validator.                   |
| `pnpm typecheck`  | `tsc --noEmit`.                                                         |
| `pnpm lint`       | `biome check .`.                                                        |
| `pnpm format`     | `biome format --write .`.                                               |

## Before you open a pull request

Run the same checks CI runs:

```bash
pnpm typecheck && pnpm lint && pnpm test && pnpm gen:check && pnpm validate
```

If you touched a hook script, or the plugin logic in `scripts/gen.ts`, also run
the end-to-end check:

```bash
pnpm smoke
```

It installs every generated plugin into a throwaway config directory with the
real Claude Code CLI, diffs each installed tree against the generated one, and
runs the bundled hook scripts from their installed paths, including that the
deny rules still block what they claim to. It needs no auth and leaves nothing
behind.

If you changed anything under `site/` or `scripts/site-pages.ts`, also run `pnpm test:e2e` and check the change with the keyboard alone ([ACCESSIBILITY.md](ACCESSIBILITY.md) lists what the site commits to).

Then confirm:

- The item earns its place (a reusable, multi-step procedure with judgment, not a one-liner).
- The `description` would trigger on the intended phrasings without over-triggering.
- File-layout items contain only their manifest; folder-layout companions are linked.
- The README catalog shows your item under the right category and the badge count is correct (both regenerated, not hand-edited).
- No em dashes and no AI/co-author mentions.

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org) (`feat:`, `fix:`, `chore:`, `ci:`), matching the existing history. Leave the actual commit to your own workflow.

## Continuous integration

Three workflows cover every change:

- **pages** ([.github/workflows/pages.yml](.github/workflows/pages.yml)): deploys `site/` to GitHub Pages at [dotclaude.khaledsaeed.tech](https://dotclaude.khaledsaeed.tech) after `validate` succeeds on a push to `main` (it waits for both the unit gate and the e2e job, and redeploys on every green push). The site is static with no build step; it renders the generated `site/data.json`, so an item change reaches the site on the next merge with no site edits. Preview locally with `python3 -m http.server 4173 --directory site`.
- **validate** ([.github/workflows/validate.yml](.github/workflows/validate.yml)): typecheck, lint, test, `pnpm coverage` (90% floor), `gen:check`, registry validation, plugin-manifest validation, and the `pnpm smoke` install test.
- **validate / site** (same workflow): the catalog site end to end with Playwright (`pnpm test:e2e`, specs in `e2e/`), on a desktop and a phone profile. Run it locally after any change under `site/` or to `scripts/site-pages.ts`; the first run needs `pnpm exec playwright install chromium`.
- **security** ([.github/workflows/security.yml](.github/workflows/security.yml)): secret scanning and a dependency audit, plus a weekly scheduled run.

## Trying an item locally

Install any item into a test project with the shadcn CLI and exercise it before proposing it:

```bash
npx shadcn@latest add KhaledSaeed18/dotclaude/<name>
```

See the [README](README.md) for how each type installs and, for hooks, the extra `settings.json` step.
