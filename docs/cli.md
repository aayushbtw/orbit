# Orbit CLI

The `orbit` CLI installs, updates, and manages Orbit for T3 Code across every enabled provider.

## Install and upgrade

Install `@aayushbtw/orbit` globally with Node.js 22.12 or later, then run interactive setup:

```bash
npm install -g @aayushbtw/orbit
orbit setup
```

`orbit setup` stages the plugin bundle under `~/.config/orbit/releases/<version>/plugin` and points `~/.config/orbit/current` to it. It then registers Orbit with each host you pick, as [Register T3 providers](#register-t3-providers) describes. After setup, open a new T3 thread and run `/start <goal>`.

A normal install needs no other step. You edit no instructions file by hand, Orbit reads no `ORBIT.md`, and your repository needs no changes. Orbit runs with its [project defaults](usage.md#project-defaults) until you [initialize a project](#initialize-a-project).

When `orbit setup` or `orbit install` runs in a T3 terminal, it calls T3's `orchestrator_capabilities` once through T3's ACP bridge (`T3_ACP_MCP_NODE`) before the host picker opens. The picker preselects your saved hosts plus each host with an enabled T3 provider instance, matched by driver kind. A host T3 does not report, such as `agents`, falls back to disk detection:

| T3 driver kind | Host |
| --- | --- |
| `antigravity` | `antigravity` |
| `codex` | `codex` |
| `claudeAgent` | `claude` |
| `grok` | `grok` |

T3 retired the `grok` driver on 2026-11-30 and reports that provider as disabled, so the picker preselects the `grok` host only when you saved it earlier. The `grok` host now serves only the Grok CLI outside T3. T3's replacement, Grok Build, has driver kind `cursor`, which maps to no host. It reads Orbit's skills through the `agents` or `claude` host, so pick one of those for it.

The `agents` host has no T3 driver, so setup detects it on disk only. The picker hints list each provider instance id as enabled or disabled. The call checks availability only and never authenticates you. Sign-in stays with T3 or the provider. The same response fills the model capability cache that `orbit models sync` writes.

Outside T3, or when the bridge call fails, setup preselects your saved host choices and the hosts it detects on disk. `--host <id>`, `--all`, and `--yes` work the same in both cases.

Every host registration points to `~/.config/orbit/current`, so upgrades and rollbacks never rewrite provider configs. Use these lifecycle commands to manage releases:

- `orbit install` stages the bundle, updates `~/.config/orbit/current`, and registers hosts without running the model setup prompt.
- `orbit update` checks npm for a newer `@aayushbtw/orbit` release, installs it, swaps `~/.config/orbit/current`, and prunes old releases. Pass `--check` to check without installing, `--keep <n>` to set release retention, or `<version>` (or `--to <version>`) to install a specific release. After updating npm, `orbit update` invokes the new binary from `npm prefix -g` so an older `orbit` on `PATH` does not stage the bundle.
- `orbit use <version>` points `~/.config/orbit/current` to a previously staged release.
- `orbit link [path]` points `~/.config/orbit/current` to a local Orbit checkout so T3 providers load local edits immediately. Run `orbit unlink` to return to the latest staged release.
- `orbit status` prints bundle state, host registrations, catalog freshness, and effective model assignments.
- `orbit doctor` checks the bundle, hosts, config files, synced catalog, and required tools. Pass `--fix` to repair drift automatically.
- `orbit uninstall` removes Orbit registrations from all hosts and deletes installed releases. Pass `--purge` to delete user config and state as well.

## Register T3 providers

Orbit includes host adapters for Antigravity (`~/.gemini/config/skills.json`), Codex (`~/.codex/skills/orbit`), Agent Skills (`~/.agents/skills/orbit`), Claude Code (`~/.claude/skills/`), and the Grok CLI (`~/.grok/skills/`).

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

- **Built-in roles.** `advisor`, `judgment`, `code`, `verifier`, and `gitops` all default to `inherit`, which runs the session's model. Legacy aliases `plan`, `hard`, `verify`, and `fast` also resolve. `judgment` (and `hard`) also accepts a comma-separated list of models with no duplicate targets, fallbacks, or `after <n> failed tries` escalations. Read-only steps run every listed model in parallel, and writing steps use the first.
- **Panel slots and work types.** `other-family`, `interrogate`, and `arena` configure cross-family and multi-seat panels. You can also define custom work types such as `writing`.
- **Effort levels.** Effort accepts `low`, `medium`, `high`, `xhigh`, `max`, or any value the target model's effort option lists. On `judgment`, a `<providerInstanceId>/<model>` entry may append `@<effort>`, and entries without it use the row's effort. On every other role, `@` stays part of the model id.
- **Override order.** Project overrides in `.orbit/config.json` win first, followed by `AGENTS.md` under `### Models`, then the active user profile in `~/.config/orbit/config.json`, then built-in defaults.

Use `orbit models` interactively or run subcommands directly:

```bash
orbit models sync
orbit models
orbit models list
orbit models explain code
orbit models set code claudeAgent/claude-opus-5-6 --effort medium
orbit models set judgment codex/gpt-6.2-sol --effort high
orbit models set judgment "claudeAgent/claude-opus-5-6@high, claudeAgent/claude-fable-5-2@medium"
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
- **Target resolution and validation.** `orbit models resolve <task>` outputs the exact `delegate_task` payload, including provider-native option keys (`effort`, `reasoningEffort`, `thought_level`), retry escalations, and family checks. Its `target.options` is an object that maps each option id to its value. When `judgment` lists two or more entries, `orbit models resolve judgment --json` keeps the first entry's top-level fields and adds `seats`. Each `seats` item holds one resolved target in list order (`judgment-1`, `judgment-2`, and so on) with its own `mode`, `target`, and `unavailable` reason. `orbit doctor` validates every configured target against the synced catalog and reports malformed `.orbit/config.json` files.

Manage saved model presets with `orbit profile`:

```bash
orbit profile list
orbit profile show
orbit profile save rigor
orbit profile use default
orbit profile delete rigor
```

## Initialize a project

This step is optional. Run `orbit init` inside a repository only when the project needs one of these:

- A custom Check command, with `--check <command>`.
- The landing mode, with `--land pr` or `--land main`.
- Project model overrides, with `--config`, which scaffolds `.orbit/config.json`.

`orbit init` writes a `## Workflow` block to `AGENTS.md` from detected build and test scripts:

```bash
orbit init --land pr --config
```

Pass `--force` to overwrite existing config, or `--yes` to skip confirmation. `/setup` in a T3 thread can also generate the block.

## Troubleshoot

- **Orbit skills are missing in a new thread.** Run `orbit doctor`. If it reports drift, run `orbit doctor --fix` or `orbit hosts sync`, then start a new thread.
- **A host is not preselected.** Its T3 provider instance is disabled, or (outside T3) it is not saved or installed on disk. Pass `--host <id>` to register it.
- **A provider reports a sign-in error.** Sign in through T3 or the provider.
- **A host reports as `stale`.** Run `orbit doctor --fix`. If the detail names a legacy plugin, run the uninstall command it prints.

## Build from source

`npm run build` in `cli/` bundles `dist/cli.mjs` and stages `plugin/` into `dist/plugin/` in the same Vite+ pack step. The build fails when the CLI and plugin versions differ.

Build and install from the repository root:

```bash
npm ci --prefix cli
npm pack ./cli
npm install -g ./aayushbtw-orbit-*.tgz
```
