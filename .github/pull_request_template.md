# Summary

<!-- What does this change and why? Link any related issue: Closes #123 -->

## Type of change

<!-- Mark all that apply with an x -->

- [ ] New item (skill / agent / command / hook)
- [ ] Change to an existing item
- [ ] Catalog site (`site/`, `scripts/site-pages.ts`)
- [ ] Tooling, scripts, or CI
- [ ] Docs only

## Checklist

<!-- Tick what applies; strike through or leave a note on anything that does not. -->

**Always**

- [ ] `pnpm typecheck && pnpm lint && pnpm test && pnpm gen:check && pnpm validate` all pass locally.
- [ ] Commits follow [Conventional Commits](https://www.conventionalcommits.org) (`feat:`, `fix:`, `docs:`, `chore:`, `ci:`).

**If an item was added or changed**

- [ ] I edited the source manifest, not any generated file (`registry.json`, `.claude-plugin/`, `site/data.json`, `NOTICE.md`, or the README catalog and badges).
- [ ] I ran `pnpm gen` and committed the regenerated output.
- [ ] The `description` ends with a "Use when ..." clause and triggers on the intended phrasings without over-triggering; the `summary` is one plain sentence of 40-150 characters.
- [ ] File-layout items (agents, commands) contain only their manifest; folder-layout companions are linked from the manifest.
- [ ] The affected plugin's `version` in `scripts/gen.ts` is bumped (minor for an added item, patch for a changed one).
- [ ] Anything adapted from elsewhere has an `## Attribution` section naming the source and its permissive licence (or `## Inspired by` when nothing was copied).
- [ ] No em dashes, and no Claude / AI / co-author mentions in any item or its output.

**If a hook script or the plugin logic in `scripts/gen.ts` changed**

- [ ] `pnpm smoke` passes.
- [ ] Deny rules shared by `command-guard` and `smart-approve` were changed in both files and in the parity table in `scripts/__tests__/hooks.test.ts`.

**If the catalog site changed**

- [ ] `pnpm test:e2e` passes on the desktop and phone profiles.
- [ ] The shared header and footer were changed in both `site/index.html` and `scripts/site-pages.ts`.
- [ ] The change is usable with the keyboard alone and keeps a visible focus state (see [ACCESSIBILITY.md](https://github.com/KhaledSaeed18/dotclaude/blob/main/ACCESSIBILITY.md)).

## Notes for the reviewer

<!-- Anything worth calling out: trade-offs, follow-ups, things you were unsure about. -->
