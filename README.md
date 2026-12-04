<div align="center">
  <img src=".github/assets/banner.png" alt="dotclaude" />
</div>

<div align="center">
  <a href="https://docs.claude.com/en/docs/claude-code"><img src="https://shieldcn.dev/badge/Claude%20Code-extensions-D97757.svg?logo=claude&variant=branded&animate=shimmer" alt="Claude Code extensions" /></a>
  <a href="https://dotclaude.khaledsaeed.tech/"><img src="https://shieldcn.dev/badge/Catalog-dotclaude.khaledsaeed.tech-2563eb.svg?logo=ri:RiGlobalFill&variant=branded&animate=shimmer" alt="Browse the catalog" /></a>
</div>

<div align="center">
  <a href="#install"><img src="https://shieldcn.dev/badge/Plugin%20Marketplace-%2Fplugin%20marketplace%20add-D97757.svg?split=true&logo=claude" alt="Install via the Claude Code plugin marketplace" /></a>
  <a href="#install"><img src="https://shieldcn.dev/badge/shadcn%20Registry-npx%20shadcn%20add-18181b.svg?split=true&logo=shadcnui" alt="Install via the shadcn CLI" /></a>
</div>

<div align="center">
<!-- badges:start -->
  <a href="#skills-86"><img src="https://shieldcn.dev/badge/Skills-86-2563eb.svg?split=true&logo=ri:RiSparkling2Fill" alt="86 skills" /></a>
  <a href="#agents-17"><img src="https://shieldcn.dev/badge/Agents-17-7c3aed.svg?split=true&logo=ri:RiRobot2Fill" alt="17 agents" /></a>
  <a href="#commands-18"><img src="https://shieldcn.dev/badge/Commands-18-0891b2.svg?split=true&logo=ri:RiTerminalBoxFill" alt="18 commands" /></a>
  <a href="#hooks-15"><img src="https://shieldcn.dev/badge/Hooks-15-db2777.svg?split=true&logo=ri:RiPlugFill" alt="15 hooks" /></a>
  <a href="#plugins"><img src="https://shieldcn.dev/badge/Plugins-17-059669.svg?split=true&logo=ri:RiPuzzle2Fill" alt="17 plugins" /></a>
<!-- badges:end -->
</div>

<div align="center">
  <a href="https://github.com/KhaledSaeed18/dotclaude/actions/workflows/validate.yml"><img src="https://shieldcn.dev/github/KhaledSaeed18/dotclaude/ci.svg?workflow=validate.yml&label=validate&split=true&logo=githubactions" alt="validate workflow status" /></a>
  <a href="https://github.com/KhaledSaeed18/dotclaude/actions/workflows/security.yml"><img src="https://shieldcn.dev/github/KhaledSaeed18/dotclaude/ci.svg?workflow=security.yml&label=security&split=true&logo=githubactions" alt="security workflow status" /></a>
  <a href="https://github.com/KhaledSaeed18/dotclaude/stargazers"><img src="https://shieldcn.dev/github/KhaledSaeed18/dotclaude/stars.svg?split=true&logo=github&color=f59e0b" alt="GitHub stars" /></a>
  <a href="LICENSE"><img src="https://shieldcn.dev/github/KhaledSaeed18/dotclaude/license.svg?split=true&logo=ri:RiScales3Fill&color=64748b" alt="MIT license" /></a>
  <a href="https://github.com/KhaledSaeed18/dotclaude"><img src="https://shieldcn.dev/views/repo/KhaledSaeed18/dotclaude.svg?split=true&logo=ri:RiEyeFill&color=0ea5e9" alt="repository views" /></a>
</div>

<br />

<div align="center">
  <strong>Browse, search, and filter the catalog at <a href="https://dotclaude.khaledsaeed.tech">dotclaude.khaledsaeed.tech</a>.</strong>
</div>

<br />

My personal collection of [Claude Code](https://docs.claude.com/en/docs/claude-code) extensions: skills, agents, commands, and hooks, installable as Claude Code plugins or one item at a time with the shadcn CLI. Most are for software work; the `thesis` plugin covers the research lifecycle for a master's thesis or paper.

Every item has its own page on the [catalog site](https://dotclaude.khaledsaeed.tech) with what it does, when it fires, and how to install it. This README is the short version.

## What is in here

| Kind | What it is | Set off by |
| --- | --- | --- |
| [Skill](https://dotclaude.khaledsaeed.tech/skills/) | A procedure Claude loads on its own when your request matches it | Claude, automatically |
| [Agent](https://dotclaude.khaledsaeed.tech/agents/) | A specialist that takes a whole side task in its own context and returns the result | Claude, by delegating |
| [Command](https://dotclaude.khaledsaeed.tech/commands/) | A shortcut you run on your own timing | You, by typing `/name` |
| [Hook](https://dotclaude.khaledsaeed.tech/hooks/) | A script that runs on a Claude Code event, every time, with no model judgment | An event, such as before a tool runs |

## Install

**As a plugin (recommended).** A plugin is a bundle of related items. Add the marketplace once, then install any plugin. Hooks in a plugin are active as soon as it installs.

```
/plugin marketplace add KhaledSaeed18/dotclaude
/plugin install engineering@dotclaude
```

A good starter set is `engineering`, `git`, and `security-hooks`.

**As a single item.** Run this from your project root and the item lands under `.claude/`:

```bash
npx shadcn@latest add KhaledSaeed18/dotclaude/<item>
```

A hook installed this way also needs the `settings.json` block from its page; the plugin route wires it for you. The [install guide](https://dotclaude.khaledsaeed.tech/install/) compares the two routes and covers global installs and updates.

<details>
<summary>Hook settings</summary>

Hooks that take settings read one optional file, `<project>/.claude/dotclaude.json`, and fall back to defaults when it is absent. Each hook reads only its own key, documented on its page:

```json
{
  "gitGuard": { "protectedBranches": ["main", "master", "develop", "release/*"], "allowNoVerify": false },
  "branchProtect": { "protectedBranches": ["main", "master", "develop"] },
  "stopGate": { "command": "pnpm test", "timeoutMs": 120000, "onlyWhenDirty": true },
  "typecheckOnEdit": { "enabled": true, "maxLines": 25 },
  "sessionContext": { "commits": 3, "handoffFile": "HANDOFF.md" },
  "subagentSummary": { "logFile": ".claude/subagents.log" },
  "citationGuard": { "bibFile": "references.bib" }
}
```

</details>

## Plugins

Each name links to the plugin's page, which lists what it bundles. Install any of them with `/plugin install <name>@dotclaude`.

<!-- plugins:start -->

| Plugin | Contains |
| --- | --- |
| [engineering](https://dotclaude.khaledsaeed.tech/plugins/engineering/) | 22 skills, 7 agents, 2 commands |
| [deploy](https://dotclaude.khaledsaeed.tech/plugins/deploy/) | 9 skills, 1 agent, 3 commands |
| [docs](https://dotclaude.khaledsaeed.tech/plugins/docs/) | 4 skills, 1 command |
| [pr-toolkit](https://dotclaude.khaledsaeed.tech/plugins/pr-toolkit/) | 5 agents, 1 command |
| [security](https://dotclaude.khaledsaeed.tech/plugins/security/) | 3 skills, 1 agent, 1 command |
| [security-hooks](https://dotclaude.khaledsaeed.tech/plugins/security-hooks/) | 3 hooks |
| [git](https://dotclaude.khaledsaeed.tech/plugins/git/) | 9 skills, 3 commands |
| [productivity](https://dotclaude.khaledsaeed.tech/plugins/productivity/) | 8 skills, 3 commands |
| [testing](https://dotclaude.khaledsaeed.tech/plugins/testing/) | 2 skills, 1 command |
| [research](https://dotclaude.khaledsaeed.tech/plugins/research/) | 2 skills, 1 agent |
| [thesis](https://dotclaude.khaledsaeed.tech/plugins/thesis/) | 21 skills, 2 agents, 3 commands, 1 hook |
| [writing](https://dotclaude.khaledsaeed.tech/plugins/writing/) | 3 skills |
| [workflow-hooks](https://dotclaude.khaledsaeed.tech/plugins/workflow-hooks/) | 6 hooks |
| [format-on-edit](https://dotclaude.khaledsaeed.tech/plugins/format-on-edit/) | 1 hook |
| [notify](https://dotclaude.khaledsaeed.tech/plugins/notify/) | 1 hook |
| [precompact-saver](https://dotclaude.khaledsaeed.tech/plugins/precompact-saver/) | 1 hook |
| [tool-call-logger](https://dotclaude.khaledsaeed.tech/plugins/tool-call-logger/) | 1 hook |

<!-- plugins:end -->

The four `create-*` authoring skills are not in any plugin; they exist to author items for this repository and install with the shadcn CLI only.

## Catalog

Every item, by kind and category. Each name links to its page.

<!-- catalog:start -->

### Skills (86)

| Category | Skills |
| --- | --- |
| Academic | [academic-writing](https://dotclaude.khaledsaeed.tech/skill/academic-writing/) · [benchmark-reporting](https://dotclaude.khaledsaeed.tech/skill/benchmark-reporting/) · [bibtex-manager](https://dotclaude.khaledsaeed.tech/skill/bibtex-manager/) · [citation-graph](https://dotclaude.khaledsaeed.tech/skill/citation-graph/) · [citation-verifier](https://dotclaude.khaledsaeed.tech/skill/citation-verifier/) · [design-science-methodology](https://dotclaude.khaledsaeed.tech/skill/design-science-methodology/) · [docx-thesis](https://dotclaude.khaledsaeed.tech/skill/docx-thesis/) · [experiment-reproducibility](https://dotclaude.khaledsaeed.tech/skill/experiment-reproducibility/) · [latex-toolkit](https://dotclaude.khaledsaeed.tech/skill/latex-toolkit/) · [lit-review-synthesis](https://dotclaude.khaledsaeed.tech/skill/lit-review-synthesis/) · [literature-search](https://dotclaude.khaledsaeed.tech/skill/literature-search/) · [paper-reader](https://dotclaude.khaledsaeed.tech/skill/paper-reader/) · [proofread-academic](https://dotclaude.khaledsaeed.tech/skill/proofread-academic/) · [research-figures](https://dotclaude.khaledsaeed.tech/skill/research-figures/) · [research-methodology](https://dotclaude.khaledsaeed.tech/skill/research-methodology/) · [research-question](https://dotclaude.khaledsaeed.tech/skill/research-question/) · [statistics-advisor](https://dotclaude.khaledsaeed.tech/skill/statistics-advisor/) · [supervisor-update](https://dotclaude.khaledsaeed.tech/skill/supervisor-update/) · [systematic-review](https://dotclaude.khaledsaeed.tech/skill/systematic-review/) · [thesis-proposal](https://dotclaude.khaledsaeed.tech/skill/thesis-proposal/) |
| Deployment | [coolify-image-app](https://dotclaude.khaledsaeed.tech/skill/coolify-image-app/) · [coolify-vps-baseline](https://dotclaude.khaledsaeed.tech/skill/coolify-vps-baseline/) · [deploy-verification](https://dotclaude.khaledsaeed.tech/skill/deploy-verification/) · [express-prisma-coolify-image](https://dotclaude.khaledsaeed.tech/skill/express-prisma-coolify-image/) · [ghcr-coolify-pipeline](https://dotclaude.khaledsaeed.tech/skill/ghcr-coolify-pipeline/) · [live-domain-cutover](https://dotclaude.khaledsaeed.tech/skill/live-domain-cutover/) · [nextjs-coolify-image](https://dotclaude.khaledsaeed.tech/skill/nextjs-coolify-image/) · [proxy-client-address](https://dotclaude.khaledsaeed.tech/skill/proxy-client-address/) · [vps-ops-toolkit](https://dotclaude.khaledsaeed.tech/skill/vps-ops-toolkit/) |
| Documentation | [adr-writing](https://dotclaude.khaledsaeed.tech/skill/adr-writing/) · [openapi-spec](https://dotclaude.khaledsaeed.tech/skill/openapi-spec/) · [readme-writing](https://dotclaude.khaledsaeed.tech/skill/readme-writing/) · [technical-writing](https://dotclaude.khaledsaeed.tech/skill/technical-writing/) |
| Engineering | [adversarial-reviewer](https://dotclaude.khaledsaeed.tech/skill/adversarial-reviewer/) · [api-design-review](https://dotclaude.khaledsaeed.tech/skill/api-design-review/) · [code-review-response](https://dotclaude.khaledsaeed.tech/skill/code-review-response/) · [create-agent](https://dotclaude.khaledsaeed.tech/skill/create-agent/) · [create-command](https://dotclaude.khaledsaeed.tech/skill/create-command/) · [create-hook](https://dotclaude.khaledsaeed.tech/skill/create-hook/) · [create-skill](https://dotclaude.khaledsaeed.tech/skill/create-skill/) · [db-migration-safety](https://dotclaude.khaledsaeed.tech/skill/db-migration-safety/) · [dependency-upgrade](https://dotclaude.khaledsaeed.tech/skill/dependency-upgrade/) · [dockerfile-best-practices](https://dotclaude.khaledsaeed.tech/skill/dockerfile-best-practices/) · [error-handling-patterns](https://dotclaude.khaledsaeed.tech/skill/error-handling-patterns/) · [executing-plans](https://dotclaude.khaledsaeed.tech/skill/executing-plans/) · [explain-codebase](https://dotclaude.khaledsaeed.tech/skill/explain-codebase/) · [fix-ci](https://dotclaude.khaledsaeed.tech/skill/fix-ci/) · [github-actions-pipeline](https://dotclaude.khaledsaeed.tech/skill/github-actions-pipeline/) · [grill-with-docs](https://dotclaude.khaledsaeed.tech/skill/grill-with-docs/) · [incident-postmortem](https://dotclaude.khaledsaeed.tech/skill/incident-postmortem/) · [logging-and-observability](https://dotclaude.khaledsaeed.tech/skill/logging-and-observability/) · [parallel-agents](https://dotclaude.khaledsaeed.tech/skill/parallel-agents/) · [performance-optimization](https://dotclaude.khaledsaeed.tech/skill/performance-optimization/) · [refactoring-recipes](https://dotclaude.khaledsaeed.tech/skill/refactoring-recipes/) · [solid-principles](https://dotclaude.khaledsaeed.tech/skill/solid-principles/) · [systematic-debugging](https://dotclaude.khaledsaeed.tech/skill/systematic-debugging/) · [test-driven-development](https://dotclaude.khaledsaeed.tech/skill/test-driven-development/) · [verify-completion](https://dotclaude.khaledsaeed.tech/skill/verify-completion/) · [writing-plans](https://dotclaude.khaledsaeed.tech/skill/writing-plans/) |
| Productivity | [brainstorming](https://dotclaude.khaledsaeed.tech/skill/brainstorming/) · [decision-log](https://dotclaude.khaledsaeed.tech/skill/decision-log/) · [grill-me](https://dotclaude.khaledsaeed.tech/skill/grill-me/) · [handoff](https://dotclaude.khaledsaeed.tech/skill/handoff/) · [issue-writer](https://dotclaude.khaledsaeed.tech/skill/issue-writer/) · [learning-plan](https://dotclaude.khaledsaeed.tech/skill/learning-plan/) · [meeting-notes](https://dotclaude.khaledsaeed.tech/skill/meeting-notes/) · [standup-summary](https://dotclaude.khaledsaeed.tech/skill/standup-summary/) |
| Research | [business-name-check](https://dotclaude.khaledsaeed.tech/skill/business-name-check/) · [project-name-check](https://dotclaude.khaledsaeed.tech/skill/project-name-check/) |
| Security | [dependency-audit](https://dotclaude.khaledsaeed.tech/skill/dependency-audit/) · [owasp-security](https://dotclaude.khaledsaeed.tech/skill/owasp-security/) · [secret-scan](https://dotclaude.khaledsaeed.tech/skill/secret-scan/) |
| Testing | [accessibility-audit](https://dotclaude.khaledsaeed.tech/skill/accessibility-audit/) · [webapp-testing](https://dotclaude.khaledsaeed.tech/skill/webapp-testing/) |
| Version Control | [changelog](https://dotclaude.khaledsaeed.tech/skill/changelog/) · [finish-branch](https://dotclaude.khaledsaeed.tech/skill/finish-branch/) · [git-commit](https://dotclaude.khaledsaeed.tech/skill/git-commit/) · [git-undo](https://dotclaude.khaledsaeed.tech/skill/git-undo/) · [git-worktrees](https://dotclaude.khaledsaeed.tech/skill/git-worktrees/) · [gitignore](https://dotclaude.khaledsaeed.tech/skill/gitignore/) · [merge-conflict](https://dotclaude.khaledsaeed.tech/skill/merge-conflict/) · [pr-description](https://dotclaude.khaledsaeed.tech/skill/pr-description/) · [release-tag](https://dotclaude.khaledsaeed.tech/skill/release-tag/) |
| Writing | [email-draft](https://dotclaude.khaledsaeed.tech/skill/email-draft/) · [humanize](https://dotclaude.khaledsaeed.tech/skill/humanize/) · [presentation-outline](https://dotclaude.khaledsaeed.tech/skill/presentation-outline/) |

### Agents (17)

| Category | Agents |
| --- | --- |
| Academic | [paper-critic](https://dotclaude.khaledsaeed.tech/agent/paper-critic/) · [thesis-reviewer](https://dotclaude.khaledsaeed.tech/agent/thesis-reviewer/) |
| Deployment | [deploy-reviewer](https://dotclaude.khaledsaeed.tech/agent/deploy-reviewer/) |
| Engineering | [architect-reviewer](https://dotclaude.khaledsaeed.tech/agent/architect-reviewer/) · [code-reviewer](https://dotclaude.khaledsaeed.tech/agent/code-reviewer/) · [debugger](https://dotclaude.khaledsaeed.tech/agent/debugger/) · [docs-writer](https://dotclaude.khaledsaeed.tech/agent/docs-writer/) · [error-detective](https://dotclaude.khaledsaeed.tech/agent/error-detective/) · [migration-planner](https://dotclaude.khaledsaeed.tech/agent/migration-planner/) · [performance-engineer](https://dotclaude.khaledsaeed.tech/agent/performance-engineer/) |
| Research | [deep-research](https://dotclaude.khaledsaeed.tech/agent/deep-research/) |
| Review | [code-explorer](https://dotclaude.khaledsaeed.tech/agent/code-explorer/) · [code-simplifier](https://dotclaude.khaledsaeed.tech/agent/code-simplifier/) · [silent-failure-hunter](https://dotclaude.khaledsaeed.tech/agent/silent-failure-hunter/) · [test-gap-analyzer](https://dotclaude.khaledsaeed.tech/agent/test-gap-analyzer/) · [type-design-reviewer](https://dotclaude.khaledsaeed.tech/agent/type-design-reviewer/) |
| Security | [security-auditor](https://dotclaude.khaledsaeed.tech/agent/security-auditor/) |

### Commands (18)

| Category | Commands |
| --- | --- |
| Academic | [research-log](https://dotclaude.khaledsaeed.tech/command/research-log/) · [thesis-chapter](https://dotclaude.khaledsaeed.tech/command/thesis-chapter/) · [thesis-progress](https://dotclaude.khaledsaeed.tech/command/thesis-progress/) |
| Deployment | [cutover](https://dotclaude.khaledsaeed.tech/command/cutover/) · [deploy-setup](https://dotclaude.khaledsaeed.tech/command/deploy-setup/) · [deploy-verify](https://dotclaude.khaledsaeed.tech/command/deploy-verify/) |
| Documentation | [adr](https://dotclaude.khaledsaeed.tech/command/adr/) |
| Engineering | [explain-code](https://dotclaude.khaledsaeed.tech/command/explain-code/) · [feature](https://dotclaude.khaledsaeed.tech/command/feature/) |
| Productivity | [prime](https://dotclaude.khaledsaeed.tech/command/prime/) · [todo-triage](https://dotclaude.khaledsaeed.tech/command/todo-triage/) · [weekly-review](https://dotclaude.khaledsaeed.tech/command/weekly-review/) |
| Review | [review-pr](https://dotclaude.khaledsaeed.tech/command/review-pr/) |
| Security | [security-audit](https://dotclaude.khaledsaeed.tech/command/security-audit/) |
| Testing | [write-tests](https://dotclaude.khaledsaeed.tech/command/write-tests/) |
| Version Control | [clean-branches](https://dotclaude.khaledsaeed.tech/command/clean-branches/) · [commit](https://dotclaude.khaledsaeed.tech/command/commit/) · [pr](https://dotclaude.khaledsaeed.tech/command/pr/) |

### Hooks (15)

| Category | Hooks |
| --- | --- |
| Academic | [citation-guard](https://dotclaude.khaledsaeed.tech/hook/citation-guard/) |
| Automation | [format-on-edit](https://dotclaude.khaledsaeed.tech/hook/format-on-edit/) · [notify](https://dotclaude.khaledsaeed.tech/hook/notify/) |
| Context | [precompact-saver](https://dotclaude.khaledsaeed.tech/hook/precompact-saver/) |
| Observability | [tool-call-logger](https://dotclaude.khaledsaeed.tech/hook/tool-call-logger/) |
| Security | [command-guard](https://dotclaude.khaledsaeed.tech/hook/command-guard/) · [injection-guard](https://dotclaude.khaledsaeed.tech/hook/injection-guard/) · [sensitive-file-guard](https://dotclaude.khaledsaeed.tech/hook/sensitive-file-guard/) · [smart-approve](https://dotclaude.khaledsaeed.tech/hook/smart-approve/) |
| Workflow | [branch-protect](https://dotclaude.khaledsaeed.tech/hook/branch-protect/) · [git-guard](https://dotclaude.khaledsaeed.tech/hook/git-guard/) · [session-context](https://dotclaude.khaledsaeed.tech/hook/session-context/) · [stop-gate](https://dotclaude.khaledsaeed.tech/hook/stop-gate/) · [subagent-summary](https://dotclaude.khaledsaeed.tech/hook/subagent-summary/) · [typecheck-on-edit](https://dotclaude.khaledsaeed.tech/hook/typecheck-on-edit/) |

<!-- catalog:end -->

## Guides

Longer reads on putting the registry to work live at [dotclaude.khaledsaeed.tech/guides](https://dotclaude.khaledsaeed.tech/guides/), starting with [Claude Code hook security](https://dotclaude.khaledsaeed.tech/guides/claude-code-hook-security/).

## Contributing

Contributions are welcome: new items, fixes to existing ones, or tooling improvements. [CONTRIBUTING.md](CONTRIBUTING.md) covers the layout, conventions, and dev workflow. Please follow the [Code of Conduct](CODE_OF_CONDUCT.md), report vulnerabilities privately as described in [SECURITY.md](SECURITY.md), and see [ACCESSIBILITY.md](ACCESSIBILITY.md) for the catalog site's accessibility commitment.

## License

[MIT](LICENSE) © Khaled Saeed

### Attributions

Some items in this project were created from scratch, while others were inspired by, adapted from, or built upon work from the open-source community. Credit and thanks to the following resources:

| Source | Link | Items inspired by |
|--------|------|-------------------|
| Matt Pocock's Skills | [mattpocock/skills](https://github.com/mattpocock/skills) | skills |
| Obra's Superpowers | [obra/superpowers](https://github.com/obra/superpowers) | skills |
| Anthropic's Skills | [anthropics/skills](https://github.com/anthropics/skills) | webapp-testing |
| Addy Osmani's Agent Skills | [addyosmani/agent-skills](https://github.com/addyosmani/agent-skills) | performance-optimization |
| Alirezarezvani's Claude Skills | [alirezarezvani/claude-skills](https://github.com/alirezarezvani/claude-skills) | adversarial-reviewer |
| Agamm's Claude Code OWASP | [agamm/claude-code-owasp](https://github.com/agamm/claude-code-owasp) | owasp-security |
| QdHenry's Claude Command Suite | [qdhenry/Claude-Command-Suite](https://github.com/qdhenry/Claude-Command-Suite) | prime, explain-code, security-audit, clean-branches |
| VoltAgent's Subagents | [VoltAgent/awesome-claude-code-subagents](https://github.com/VoltAgent/awesome-claude-code-subagents) | debugger, security-auditor, architect-reviewer, performance-engineer, error-detective |
| Wshobson's Agents | [wshobson/agents](https://github.com/wshobson/agents) | debugger, security-auditor, architect-reviewer, performance-engineer, error-detective |
| Disler's Hooks Mastery | [disler/claude-code-hooks-mastery](https://github.com/disler/claude-code-hooks-mastery) | sensitive-file-guard, injection-guard |
| Rohitg00's Toolkit (via liberzon/claude-hooks) | [rohitg00/awesome-claude-code-toolkit](https://github.com/rohitg00/awesome-claude-code-toolkit) | smart-approve |
