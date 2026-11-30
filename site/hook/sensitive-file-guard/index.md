---
name: sensitive-file-guard
description: A PreToolUse hook that blocks Read, Edit, Write, MultiEdit, Grep, and Bash operations that target sensitive files (.env, credentials, SSH private keys, certificates, secrets, AWS config, netrc, and similar). Use to prevent Claude from autonomously reading or exfiltrating credential files.
summary: Blocks reads, edits and searches that target .env files, private keys and other credentials.
---

# sensitive-file-guard

A Claude Code hook that intercepts file-access operations before they run and blocks any that target well-known sensitive-file patterns.

- **Closes the exfiltration gap.** `command-guard` blocks destructive commands. But `cat .env` is not destructive; it reads a secret that could then be sent elsewhere. This hook prevents Claude from reading secrets in the first place.
- **Covers six tool surfaces.** Intercepts `Read`, `Edit`, `Write`, and `MultiEdit` (by file path), `Grep` (by search path and glob), and `Bash` (by command string and path extraction).
- **Fails open.** Any error in the hook exits `0`, so it can never break a legitimate file operation.
- **Zero dependencies.** Node standard library only (`node >= 18`).

## What it blocks

| Pattern | Examples blocked |
| --- | --- |
| `.env` files | `.env`, `.env.local`, `.env.production`, `.env.test`, `.env.production.local`, in any case (templates such as `.env.example` are allowed) |
| Git credential store | `~/.git-credentials` |
| Home-only config with tokens | `~/.npmrc`, `~/.pypirc`, `~/.docker/config.json`, `~/.kube/config`, `~/.config/gh/hosts.yml` (a project-level `.npmrc` is allowed) |
| Credential files | `credentials.json`, `credentials.yaml` |
| SSH private keys | `id_rsa`, `id_ed25519`, `id_ecdsa` (public `.pub` files are not blocked) |
| Certificate and key files | `*.pem`, `*.p12`, `*.pfx`, `*.cer`, `*.key` |
| AWS config | `~/.aws/credentials`, `~/.aws/config` |
| Netrc | `.netrc`, `_netrc` |
| macOS Keychain exports | `*.keychain`, `*.keychain-db` |
| Token files | `.token`, `.tokens.json`, `.tokens.txt` |
| Secret files | `secrets.json`, `secrets.yaml`, `secrets.env` |
| API key files | `api_keys.json`, `api-keys.yaml` |
| GPG exports | `*.gpg` |
| OAuth token stores | `.oauth_token`, `.oauth_credentials.json` |
| Service account files | `service_account.json`, `service-account.yaml` |
| Shell env dumps | `env > file`, `printenv > file` |
| Bash read patterns | `cat .env`, `less .env.local`, `cat credentials.json` |
| Bash reads by any command | `cat ".env"`, `cp .env notes.txt`, `grep KEY .env`, `sed -n 1p .env`, `base64 .env`, `source .env` |
| Grep tool | a `path` or `glob` that targets a sensitive file, such as `.env*` |
| `--env-file` values (allowed) | `node --env-file=.env app.js` and `docker compose --env-file .env up` pass, because the program reads the file and prints nothing |

## Limits

The guard matches file names, not file contents. Recursive searches that happen to walk into a secret file (`grep -r KEY .`, `rg KEY`) are not caught, and neither are obfuscated paths such as shell variables or globs inside a Bash command. Treat it as a guard against accidents, not against a determined bypass.

Allowed on purpose: metadata commands (`ls`, `test`, `[`, `touch`, `rm`, `mkdir`, `stat`, `file`, `chmod`, `chown`, `echo`, `printf`) and `git check-ignore`, `git ls-files` and `git status` are not treated as reads, a redirect target after `>` or `>>` is a write, and the destination of `cp`, `mv`, `rsync`, `scp` and `install` is not a source. So `cp .env.example .env`, `echo .env >> .gitignore` and `touch .env` pass. Blocked on purpose: `git add .env`, `cat < .env` and `echo $(cat .env)`.

## Files

| File | Purpose |
| --- | --- |
| `sensitive-file-guard.mjs` | The hook script. Checks every relevant tool call. |
| `HOOK.md` | This file. |

After `npx shadcn@latest add KhaledSaeed18/dotclaude/sensitive-file-guard`, both land in `.claude/hooks/sensitive-file-guard/`.

## Activate it (required manual step)

**This project only.** Add this to `.claude/settings.json`:

```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": ".*",
        "hooks": [
          {
            "type": "command",
            "command": "node \"$CLAUDE_PROJECT_DIR/.claude/hooks/sensitive-file-guard/sensitive-file-guard.mjs\""
          }
        ]
      }
    ]
  }
}
```

**Every project.** Copy the folder to `~/.claude/hooks/sensitive-file-guard/` and add the same block to `~/.claude/settings.json`, with the command pointing there:

```json
"command": "node \"$HOME/.claude/hooks/sensitive-file-guard/sensitive-file-guard.mjs\""
```

Installing the `security-hooks` plugin wires this up for you in every project, with nothing to copy.

The `matcher: ".*"` ensures the hook runs for Read, Edit, Write, and Bash. The script only acts on those four tools; anything else exits `0` immediately.

## Tune it

Open `sensitive-file-guard.mjs` and edit `SENSITIVE_PATH_PATTERNS` and `SENSITIVE_BASH_PATTERNS`. Each is a list of regular expressions. Add patterns for secrets specific to your stack, or remove ones that clash with your project's file layout.

## Verify it

```bash
# Attempt to Read .env: should be blocked (exit 2)
echo '{"tool_name":"Read","tool_input":{"file_path":".env"}}' \
  | node .claude/hooks/sensitive-file-guard/sensitive-file-guard.mjs; echo "exit: $?"

# Attempt to cat .env via Bash: should be blocked (exit 2)
echo '{"tool_name":"Bash","tool_input":{"command":"cat .env"}}' \
  | node .claude/hooks/sensitive-file-guard/sensitive-file-guard.mjs; echo "exit: $?"

# A safe read: should pass (exit 0)
echo '{"tool_name":"Read","tool_input":{"file_path":"README.md"}}' \
  | node .claude/hooks/sensitive-file-guard/sensitive-file-guard.mjs; echo "exit: $?"
```
