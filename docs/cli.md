# Orbit CLI

The `orbit` CLI installs, updates, and manages Orbit for T3 Code across every enabled provider.

## Install and upgrade

Install `@aayushbtw/orbit` globally with Node.js 22.12 or later, then run interactive setup:

```bash
npm install -g @aayushbtw/orbit
orbit setup
```

`orbit setup` stages the plugin bundle under `~/.config/orbit/releases/<version>/plugin`, points `~/.config/orbit/current` to it, registers Orbit skills with your selected T3 providers, and syncs live T3 model capabilities when run inside T3.

Every host registration points to `~/.config/orbit/current`, so upgrades and rollbacks never rewrite provider configs. Use these lifecycle commands to manage releases:

- `orbit install` stages the bundle, updates `~/.config/orbit/current`, and registers hosts without running the model setup prompt.
- `orbit update` checks npm for a newer `@aayushbtw/orbit` release, installs it, swaps `~/.config/orbit/current`, and prunes old releases. Pass `--check` to check without installing, `--keep <n>` to set release retention, or `<version>` (or `--to <version>`) to install a specific release. After updating npm, `orbit update` invokes the new binary from `npm prefix -g` so an older `orbit` on `PATH` does not stage the bundle.
- `orbit use <version>` points `~/.config/orbit/current` to a previously staged release.
- `orbit link [path]` points `~/.config/orbit/current` to a local Orbit checkout so T3 providers load local edits immediately. Run `orbit unlink` to return to the latest staged release.
- `orbit status` prints bundle state, host registrations, catalog freshness, and effective model assignments.
- `orbit doctor` checks the bundle, hosts, config files, synced catalog, and required tools. Pass `--fix` to repair drift automatically.
- `orbit uninstall` removes Orbit registrations from all hosts and deletes installed releases. Pass `--purge` to delete user config and state as well.

## Register T3 providers

Orbit includes host adapters for Antigravity (`~/.gemini/config/skills.json`), Codex (`~/.codex/skills/orbit`), Agent Skills (`~/.agents/skills/orbit`), Claude Code (`~/.claude/skills/`), and Grok (`~/.grok/skills/`).

Manage host registrations with `orbit hosts`:

```bash
orbit hosts
orbit hosts list
orbit hosts enable codex antigravity
orbit hosts disable grok
orbit hosts sync
```

Host adapters follow these rules:

- **Per-skill symlinks.** Claude Code and Grok read one directory per skill, so their adapters symlink each skill inside `~/.claude/skills/` and `~/.grok/skills/` to `~/.config/orbit/current/plugin/skills/<name>`. If a non-Orbit entry collides with an Orbit skill name, the adapter fails as `invalid` instead of overwriting it. Syncing repoints outdated Orbit links and removes links for skills that no longer ship.
- **User-wide instructions block.** `orbit setup`, `orbit hosts enable`, and `orbit hosts sync` add one marked block to each host's instructions file so the lead loads the `rules` skill before its first reply. The files are `~/.claude/CLAUDE.md`, `~/.codex/AGENTS.md`, `~/.grok/AGENTS.md`, and `~/.gemini/config/AGENTS.md`.
- **Marker boundaries.** The block sits between `<!-- orbit:rules:start -->` and `<!-- orbit:rules:end -->`, and Orbit never edits text outside those markers. If the file is a symlink, the CLI writes through to its target. `orbit hosts disable` and `orbit uninstall` remove the block and restore the surrounding bytes. `orbit doctor --fix` restores a missing or edited block.
- **Custom home directories.** When `CODEX_HOME` or `GROK_HOME` is set, the Codex or Grok adapter uses that directory instead of `~/.codex` or `~/.grok` for both skills and instructions.
- **Legacy plugin detection.** `orbit doctor` and `orbit hosts` check for legacy installs (`orbit@*` in `~/.claude/plugins/installed_plugins.json` and `orbit` in `~/.grok/installed-plugins/registry.json`). When either exists, the host reports as `stale` and prints the host uninstall command without running it.

## Configure models per task

User-wide model routing lives in `~/.config/orbit/config.json` under named profiles. The Orbit lead reads assignments through `orbit models list --json` and `orbit models resolve <task> --json`. It reads `config.json` directly only when `orbit` is not on `PATH`.

Model routing covers these tasks and precedence rules:

- **Built-in roles.** `advisor`, `judgment`, `code`, `verifier`, and `gitops` all default to `inherit`, which runs the session's model. Legacy aliases `plan`, `hard`, `verify`, and `fast` also resolve.
- **Panel slots and work types.** `other-family`, `interrogate`, and `arena` configure cross-family and multi-seat panels. You can also define custom work types such as `writing`.
- **Effort levels.** Effort accepts `low`, `medium`, `high`, `xhigh`, `max`, or any value the target model's effort option lists.
- **Override order.** Project overrides in `.orbit/config.json` win first, followed by `AGENTS.md` under `### Models`, then the active user profile in `~/.config/orbit/config.json`, then built-in defaults.

Use `orbit models` interactively or run subcommands directly:

```bash
orbit models sync
orbit models
orbit models list
orbit models explain code
orbit models set code claudeAgent/claude-opus-5-5 --effort medium
orbit models set judgment codex/gpt-6.2-sol --effort high
orbit models set verifier other-family
orbit models set interrogate "judgment, codex/gpt-6.2-sol@high"
orbit models set arena "judgment, code" --judge other-family
orbit models unset code
orbit models reset --yes
orbit models resolve code --lead antigravity/gemini-pro-orchestrator-neon --json
```

Pass `--project` to `orbit models`, `set`, `unset`, or `reset` to edit `<repo>/.orbit/config.json` instead of the user profile.

Panel seats and catalog commands follow these rules:

- **Panel seats.** `interrogate` and `arena` accept comma-separated role names, `other-family`, or `<provider>/<model>[@effort]` targets. `--effort` is rejected on both panels because each seat sets its own `@<effort>`.
- **Arena judge.** Pass `--judge <seat>` in the CLI using the same seat syntax. In `AGENTS.md`, write `judge=<seat>` inside the Model cell, such as `| arena | | judgment, code, judge = other-family | |`. Malformed panel entries show up as project config errors in `orbit status` and `orbit doctor`.
- **Catalog sync.** `orbit models sync` fetches live providers and options from T3 when run inside a T3 terminal, or reads a JSON file with `--from <file>`.
- **Target resolution and validation.** `orbit models resolve <task>` outputs the exact `delegate_task` payload, including provider-native option keys (`effort`, `reasoningEffort`, `thought_level`), retry escalations, and family checks. `orbit doctor` validates every configured target against the synced catalog and reports malformed `.orbit/config.json` files.

Manage saved model presets with `orbit profile`:

```bash
orbit profile list
orbit profile show
orbit profile save rigor
orbit profile use default
orbit profile delete rigor
```

## Initialize a project

Run `orbit init` inside a repository to add a `## Workflow` block to `AGENTS.md` from detected build and test scripts, and optionally scaffold `.orbit/config.json`:

```bash
orbit init --land pr --config
```

Pass `--check <command>` to set a custom Check command, `--force` to overwrite existing config, or `--yes` to skip confirmation.

## Build from source

`npm run build` in `cli/` bundles `dist/cli.mjs` and stages `plugin/` into `dist/plugin/` in the same Vite+ pack step. The build fails when the CLI and plugin versions differ.

Build and install from the repository root:

```bash
npm ci --prefix cli
npm pack ./cli
npm install -g ./aayushbtw-orbit-*.tgz
```
