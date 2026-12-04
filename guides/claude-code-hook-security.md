---
title: Claude Code hook security
headline: "Claude Code hook security: guardrails that run before the tool does"
description: How to use Claude Code hooks as security guardrails. Block destructive shell commands, credential reads and prompt injection, and know what hooks cannot stop.
related:
  - smart-approve
  - command-guard
  - sensitive-file-guard
  - injection-guard
  - git-guard
  - tool-call-logger
plugins:
  - security-hooks
---

A hook is a script Claude Code runs on an event, every time, with no model judgment involved. That makes hooks the right place for the rules you never want negotiated: the model can be persuaded, distracted or simply wrong, and a script that exits with a block code cannot.

This guide covers what hooks can enforce, the four security hooks in this registry and what each one blocks, how to install and test them, and where hooks stop being enough.

## What a security hook can and cannot do

A blocking hook sits between a decision and its effect. Two events matter for security:

| Event | Fires | A hook here can |
| --- | --- | --- |
| `PreToolUse` | After Claude chooses a tool call, before it runs | Inspect the tool name and input, then allow it or block it with a reason |
| `UserPromptSubmit` | After you press Enter, before the model sees the prompt | Inspect the prompt text and stop it from reaching the model |

Claude Code pipes the event to the script as JSON on stdin. The script answers with its exit code: `0` means no objection, so the normal permission flow continues, and `2` means block, with whatever the script wrote to stderr handed back to Claude as the reason. Because the reason is returned, a blocked command is not a dead end. Claude reads why it was refused and can take a safer route.

What a hook cannot do is contain a process. It reads a command as text and decides before execution; it does not watch what the command does once it runs. Every hook here is a deterministic safety net and none of them is a sandbox. The limits are listed [further down](#limits-you-should-know), and they matter as much as the features.

## Three risks worth a hook

Most of what goes wrong in an agent session with shell access falls into three groups.

1. **Destructive commands.** A recursive delete of the home directory, a force-push to `main`, a `curl | sh` of a script nobody read. These are rare, but one is enough. `smart-approve` and `command-guard` cover them.
2. **Credential exposure.** `cat .env` destroys nothing, which is why a destructive-command filter lets it through. Once a secret is in the conversation it can end up in a commit, a log or a request. `sensitive-file-guard` stops the read.
3. **Prompt injection.** Text pasted into a prompt (an issue body, a log excerpt, an error message) can carry instructions aimed at the model. `injection-guard` screens what you submit.

## The fastest setup: the security-hooks plugin

The [security-hooks plugin](/plugins/security-hooks/) bundles the three hooks that cover those risks and wires them on install. There is no `settings.json` to edit.

```text
/plugin marketplace add KhaledSaeed18/dotclaude
/plugin install security-hooks@dotclaude
```

After that, every project gets:

| Hook | Event | Runs on | Blocks |
| --- | --- | --- | --- |
| `smart-approve` | `PreToolUse` | Bash calls | Catastrophic commands, including ones hidden in `$(...)`, backticks or a subshell |
| `sensitive-file-guard` | `PreToolUse` | Read, Edit, Write, MultiEdit, Grep and Bash | Access to `.env` files, private keys and credential stores |
| `injection-guard` | `UserPromptSubmit` | Every submitted prompt | Instruction overrides, system-prompt extraction and known jailbreak phrasing |

If you would rather install one hook and wire it yourself, each has its own page with the exact `settings.json` block, and installs with the shadcn CLI:

```bash
npx shadcn@latest add KhaledSaeed18/dotclaude/sensitive-file-guard
```

## Blocking destructive shell commands

`smart-approve` checks every Bash command against nine deny rules:

- recursive force delete of the root or home directory (`rm -rf /`, `rm -rf ~`)
- a shell fork bomb
- writing to or formatting a raw disk device (`dd of=/dev/sda`, `mkfs.ext4 /dev/sdb`)
- recursive `chmod 777` on the root
- force-push to a shared branch (`git push --force origin main`)
- piping `curl` or `wget` output into a shell, or running a downloaded script through one

It checks the command twice: once as the full string, and once split into its parts on `&&`, `||`, `;`, `|` and subshell parentheses, with `$(...)` and backtick expressions lifted out and checked on their own. The second pass is the point. A rule that matches `rm -rf /` as a whole command can miss `echo $(rm -rf /)`, because the closing parenthesis hides the token boundary the rule looks for. Splitting the command hands each rule a clean piece to match.

Deleting a specific path such as `rm -rf ./build` is not blocked. The rules target the commands with no way back.

### command-guard or smart-approve

`command-guard` runs the same nine rules over the full command string only. It still catches ordinary chains such as `git status && rm -rf ~`, and it misses commands wrapped in substitution or a subshell. It exists for people who want the smallest script to read and audit: one pass over one list, about a hundred lines. Install one of the two, not both. Unless auditability of the script itself is your main concern, `smart-approve` is the one to use, and it is the one in the plugin.

## Keeping credentials out of the conversation

`sensitive-file-guard` blocks file access by name across six tools. A few of the patterns it refuses:

| Kind | Examples |
| --- | --- |
| Environment files | `.env`, `.env.local`, `.env.production` (templates such as `.env.example` are allowed) |
| Keys and certificates | `id_rsa`, `id_ed25519`, `*.pem`, `*.key`, `*.p12` |
| Cloud and tool credentials | `~/.aws/credentials`, `~/.npmrc`, `~/.docker/config.json`, `~/.kube/config`, `~/.git-credentials` |
| Secret stores | `credentials.json`, `secrets.yaml`, `service_account.json`, `.netrc` |
| Shell reads | `cat .env`, `grep KEY .env`, `base64 .env`, `source .env`, `env > file` |

It is deliberately not a blanket ban on the file name. Commands that only touch metadata or write the file pass: `touch .env`, `cp .env.example .env` and `echo .env >> .gitignore` all work, and so does `node --env-file=.env app.js`, where the program reads the file and prints nothing. The guard is against the contents entering the session, not against the file existing.

## Screening prompts for injection

`injection-guard` runs on `UserPromptSubmit`, the one event that fires before the model processes anything. It matches explicit adversarial phrasing: "ignore previous instructions", "reveal your system prompt", "you are now an unrestricted AI", role tags such as `[system]:` inside pasted data.

Its scope is narrow on purpose, and worth being exact about. It screens the text you submit, typed or pasted, and only that. Content Claude pulls in afterwards (a file it reads, a page it fetches, a tool result) never passes through this event, so injected text arriving that way is not screened. Treat it as one channel covered, not the class of attack solved.

## Two more hooks worth adding

Neither is in the security-hooks plugin, and both close gaps it leaves.

- `git-guard` blocks git operations that destroy work or bypass review: force-pushes and deletions of protected branches, `commit --no-verify`, `git clean -f`, and hard resets that would discard uncommitted changes. The protected branch list is configurable.
- `tool-call-logger` appends every tool call to a local JSONL log, with secrets redacted and large payloads truncated. It blocks nothing. It gives you the record you will want after something surprising happens.

## Verify that a hook is working

Do not assume a hook is active because it installed. Each script can be tested directly by piping it a fake event and reading the exit code:

```bash
echo '{"tool_name":"Bash","tool_input":{"command":"echo $(rm -rf /)"}}' \
  | node .claude/hooks/smart-approve/smart-approve.mjs; echo "exit: $?"
```

A blocked event exits `2` and prints the reason to stderr. A safe one exits `0` with no output. Run both a command you expect to be blocked and one you expect to pass; a hook that blocks everything is as broken as one that blocks nothing.

## Limits you should know

- **Not a sandbox.** The command hooks match text. A quoted payload such as `bash -c "rm -rf /"` is not decomposed and passes, and so does anything sufficiently obfuscated. If you need containment, run the session in a container or a VM and treat hooks as the layer inside it.
- **Names, not contents.** `sensitive-file-guard` matches file names. A recursive search that happens to walk into a secret file (`grep -r KEY .`) is not caught, and neither is a path built from a shell variable.
- **One injection channel.** Only submitted prompts are screened, as described above.
- **They fail open.** Every hook here swallows its own errors and exits `0`, so a bug in a hook can never block legitimate work. The cost is that a broken hook is silent, which is one more reason to run the verification step.
- **A hook is code you are trusting.** Hooks run with your permissions on every matching event. Read a hook before you install it, from this registry or anywhere else. These are single files with no dependencies beyond the Node standard library, written to be read in one sitting.

Hooks work best as one layer among several: Claude Code's own permission prompts, a restricted allowlist for tools, least-privilege credentials in the environment, and review of what gets committed.

## Tuning the rules

Every rule lives in a plain array at the top of its script (`RULES`, `SENSITIVE_PATH_PATTERNS`, `INJECTION_RULES`). Add patterns for commands or files that are dangerous in your environment, and remove any that block legitimate work. Keep the list conservative. A false block interrupts you every time it fires, and a guard that gets in the way is a guard that gets uninstalled.

If you want a rule none of these hooks has, the `create-hook` skill walks through writing a new one with the same fail-open contract.
