# orbit

Orbit runs software tasks inside [T3 Code](https://github.com/pingdotgg/t3code). You give a T3 thread a goal, and Orbit plans the change, builds it in small commits, verifies it with a separate agent, and lands it.

A coding agent often stops once code compiles. Orbit uses T3 threads, providers, and PR watching to split work into reviewed commits and test the running change before anything lands.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/diagrams/readme-dark.svg">
  <img alt="Three swimlanes for you, orbit and checks. You name a goal with /start. Orbit picks a flow and opens a worktree. For each small unit, orbit writes it, a check reads and runs it, and orbit commits it. Then a fresh agent runs the change like a user. On PASS, orbit lands the change and replies with what landed. On FAIL, nothing lands and you get a repro." src="docs/diagrams/readme-light.svg">
</picture>

## What Orbit does in T3

Orbit coordinates the lead agent and its helpers through T3 Code:

- Any enabled T3 provider can lead the thread. The `orbit` CLI registers Orbit's skills directory and adds a marked rules block to each provider's instructions file. To switch providers mid-task, run `/pause-safely`, switch models, and run `/session-pickup`.
- Work that needs an isolated checkout runs in a child thread with its own worktree. This covers parallel units, review adversaries, autopilot build rounds, and the verifier. Read-only cross-family panel seats run in a child thread with shared isolation, and helpers on your provider that share your checkout stay nested in the current thread.
- Review panels and the verifier can run on a second model family, such as Codex or Grok. Orbit uses only the providers you configure.
- Before a change lands, a verifier that did not write the code runs it like a user. It returns `PASS`, `PASS+NOTES`, `FAIL`, or `BLOCKED`. Only a pass lands, and green CI alone does not count.
- Orbit monitors open PRs with T3 PR watching, so the thread wakes when checks finish or reviews arrive.
- Changes ship by default. Say "don't ship" to stop at the PR or branch, and land it later with `/ship`.

## Install

Orbit runs only in [T3 Code](https://t3.codes). T3 supplies the lead, providers, delegation, worktrees, and PR, CI, and issue tools. You need `git` and Node.js 22.12 or later. The default `Check` also needs [Vite+](https://viteplus.dev) unless your `AGENTS.md` sets a different command.

Install the CLI globally, then run setup:

```bash
npm install -g @aayushbtw/orbit
orbit setup
```

Then open a new T3 thread and run `/start <goal>`.

Nothing else is required. You edit no instructions file by hand, Orbit reads no `ORBIT.md`, and your repository needs no changes. Without project configuration, Orbit uses its [project defaults](docs/usage.md#project-defaults).

`orbit setup` stages the bundle at `~/.config/orbit/releases/<version>/plugin` and points `~/.config/orbit/current` at it. It registers that `current` path with each host you pick, as Orbit's skills plus a marked rules block in the host's instructions file. `orbit update` and `orbit use` swap only `current`, so they never rewrite host config. Run `orbit update` to move to a newer release.

In a T3 terminal, setup preselects each host that has an enabled T3 provider. This preselection shows only which providers are available. Sign-in stays with T3 or the provider. [Install and upgrade](docs/cli.md#install-and-upgrade) covers the fallback outside T3.

These steps are optional:

- `orbit models` sets which model runs each task.
- `orbit doctor` checks the install, and `orbit doctor --fix` repairs drift.
- `/setup` in a T3 thread checks the install and picks providers for cross-family review. It changes nothing without your approval.

To test an unpublished build, [build the package from source](docs/cli.md#build-from-source).

## Use orbit

Run these commands in a T3 thread:

| To | Run |
| --- | --- |
| Start a task or ask a question | `/start <goal>` |
| Get an open PR green | `/playbook babysit` |
| Land a ready change | `/ship` |
| Stop or switch model | `/pause-safely`, then `/session-pickup` in a new thread |
| Learn how or why code works | `/how` or `/why` |
| Stop a repeated mistake | `/correct` |

Read [Every command](docs/usage.md#every-command) for the full list, [the guide](docs/guide/README.md) for a walkthrough of one task, and [Orbit in T3 Code](docs/t3-code.md) for provider loading and [verified live results](docs/t3-code.md#what-is-verified).

Every task ends with a short reply that names anything skipped, failed, or left behind. After "don't ship", the reply tells you to run `/ship`. After a pause, it tells you to run `/session-pickup` in a new thread.

## Make it fit a project

Project configuration is optional. By default, Orbit uses [Vite+](https://viteplus.dev), one worktree per change, and a fast-forward onto `main` with no PR. Configure a project only when it differs.

Run `orbit init` in the repository to set any of these:

- A custom Check command, with `--check <command>`.
- The landing mode, with `--land pr` or `--land main`.
- Project model overrides, with `--config`, which creates `.orbit/config.json`.

`orbit init` writes a `## Workflow` block into `AGENTS.md`. You can also write the block yourself, with only what differs:

```md
## Workflow

- Check: `vpr check`, plus `vpr e2e` when the UI changed.
- Land: `pr`
- Review also checks: `docs/architecture.md`.
```

See [project defaults](docs/usage.md#project-defaults), [Initialize a project](docs/cli.md#initialize-a-project), and [Make orbit fit your project](docs/guide/08-make-it-fit.md).

## Credits

Orbit started as [pstack](https://github.com/cursor/plugins/tree/main/pstack) by Lauren Tan. [Differences from pstack](docs/pstack-differences.md) lists each change and its reason.

## Maintain

Use these workflows when developing Orbit itself:

- Link a local checkout with `orbit link ~/Projects/orbit`.
- Run the `Check` command in `AGENTS.md`. On every push, CI also runs the worktree audit, diagram drift, link, reference, provider-name, T3 grader, and version tests in `tests/`.
- Update vendored skills listed in `skills.json` with `/update-skills [name]`.
- Bump `version` in `plugin/manifest.json`, `cli/package.json`, and `cli/package-lock.json`, and add a matching `CHANGELOG.md` entry in every release PR.
