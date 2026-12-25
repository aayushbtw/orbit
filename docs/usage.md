# Using orbit

This reference lists Orbit's commands, background roles, principles, and project defaults. For a walkthrough of how a task runs, read [the guide](guide/README.md).

## Every command

### Do a task

| Situation | Run |
| --- | --- |
| Any new task (bug, feature, refactor, slow path) or read-only question | `/start <goal>` |
| A named flow or its step list | `/playbook <investigate\|bug\|feature\|refactor\|prototype\|perf\|hillclimb\|autopilot-full\|autopilot-stack\|multi-phase-plan\|babysit\|review>` |
| Improve one metric over repeated rounds toward a target | `/playbook hillclimb`, or `/start` with a metric goal |
| Run a queue of independent changes to merged, one owner each | `/start autopilot this queue: <items>` |
| Build and verify a queue of PRs that you land yourself | `/start build the stack, I'll land it: <items>` |
| Plan work across phases or several PRs before execution | `/start multi-PR plan: <goal>` |
| Large or cross-cutting work, or work you review later | `/figure-it-out <goal>` (`/start` routes here too) |
| Drive an open PR to green, wait on CI, answer reviews, or check status | `/playbook babysit` (`/start` routes "babysit this" here) |
| Find out whether an existing PR, such as a teammate's, is safe to merge | `/start review PR <number>`. Add "and merge" to land it on a pass. |
| Build a change and land it yourself | `/start <goal>, don't ship` (or "I'll land it") |
| Verify and land a ready change | `/ship`. A fresh verifier runs the change first. |
| Stop mid-task, switch model, or step away | `/pause-safely`, then `/session-pickup` in a new thread. See [Stop cleanly, pick up later](guide/06-hands-off.md#stop-cleanly-pick-up-later). |
| Keep a decision trail for a long or unattended run | `/show-me-your-work` |
| Catch up on changes since your last message | `/ketchup` |
| Prune merged or abandoned worktrees and stale simulators | `/worktree-cleanup` |
| Inspect local tools, install health, and provider setup | `/setup`. Reads `orbit doctor --json`, offers `orbit setup` or `orbit hosts sync` on drift, and changes nothing without approval. |
| Choose which T3 providers fill cross-family panel seats and the verifier | `/setup`. Also asks whether Orbit may fall back to a native verifier when every listed provider fails. |

Mid-task, "continue" or "do it" resumes the current task list. "new task" starts a fresh one.

### Understand code

| Situation | Run |
| --- | --- |
| Learn how a subsystem works and where new code belongs | `/how <subsystem>` |
| Learn why code exists (rationale, regressions, history) | `/why <code or decision>` |
| Sketch the shape before writing code | `/architect <what>` |
| Run parallel attempts at one artifact and graft the best parts | `/arena <task>` |
| Run adversarial review on a change | `/interrogate` |
| Fan out parallel workers for coverage, races, or exploration | `/swarm <job>` |
| Recall recent work across sessions | `/recall [topic]` |

### Improve Orbit

Read [Make orbit fit your project](guide/08-make-it-fit.md#fix-a-repeated-mistake-with-correct) to see how `/correct` and `/reflect` differ.

| Situation | Run |
| --- | --- |
| Orbit repeated a mistake | `/correct <mistake>` |
| Capture lessons from a session's corrections | `/reflect` |
| Turn your working style into a `-mode` skill | `/automate-me` |

### Prove it works

Read [Give the verifier a way to drive your app](guide/05-prove-and-ship.md#give-the-verifier-a-way-to-drive-your-app) to see what these commands create.

| Situation | Run |
| --- | --- |
| Set up verification for a runnable or installable project | `/create-verification-skill` |
| Update a verification skill after the app changes | `/maintain-verification-skill` |

## What runs in the background

The lead spawns these roles automatically during a flow. You can also ask for the advisor directly.

Orbit registers no native agents. Each role name refers to `plugin/agents/<name>.md`, and the lead enforces tool limits and effort in the child brief.

All five roles (`advisor`, `judgment`, `code`, `verifier`, and `gitops`) default to `inherit`, which runs on the session's model. `judgment` also accepts a comma-separated list of models, where read-only steps run every listed entry in parallel and writing steps use the first. Configure overrides in `.orbit/config.json`, `AGENTS.md` under `### Models`, or `~/.config/orbit/config.json`. The `other-family`, `interrogate`, and `arena` entries configure cross-family and multi-seat panels. `comment-sicko` takes no row and always runs on `inherit`. See [Route work by work type](guide/08-make-it-fit.md#route-work-by-work-type).

| Role | Model and effort | Job |
| --- | --- | --- |
| `poteto-agent` | Uses the matching work-type row. With no match, uses `judgment` (the first entry if `judgment` is a list) for prose and the hardest changes, else `code`. Both default to `inherit`. Default effort is `medium`, with `high` for hard or judgment units and `low` for non-logic edits. | Writes code for each unit so no agent reviews its own code. |
| `gitops` | Defaults to `inherit` at `low` effort, or uses the `gitops` row. | Runs commits, pushes, PR operations, and merges. |
| `comment-sicko` | Always runs on `inherit` at `medium` effort. | Removes comments outside its keep list and flags workaround code before review. |
| `verifier` | Defaults to `inherit` at `high` effort, or uses the `verifier` row. Runs in its own worktree with no Edit tool and Write only for scratch scripts. When set to `other-family` or `other-family, inherit`, runs on a listed cross-family provider. | Runs the change like a user before landing and returns `PASS`, `PASS+NOTES`, `FAIL`, or `BLOCKED`. Never the agent that wrote the code. |
| `advisor` | Defaults to `inherit` at `high` effort, or uses the `advisor` row. Read-only. | Picks an approach before the lead asks you, and reviews each PR diff on the `judgment` model (running every listed model in parallel when `judgment` is a list) before the verifier runs. |

The lead triggers each role and skill under these conditions:

- `poteto-agent` and `comment-sicko` run only inside a flow you start. The verifier runs only inside Shipping (at task end or `/ship`), `autopilot-full`, and `autopilot-stack`.
- The advisor runs before an open fork reaches you, at Shipping's diff review, and whenever you ask for it.
- `/setup`, `/correct`, `/session-pickup`, `/reflect`, `/recall`, `/automate-me`, `/create-verification-skill`, and `/maintain-verification-skill` run only when you invoke them.
- `/how` and `/why` run when you invoke them or when the lead matches a question to them. `/why` also runs inside `investigate`, `bug`, and `no-comments`.
- `/arena` runs when you invoke it, inside `/architect` for a large or contested design, and in `feature` when several valid shapes exist.
- `show-me-your-work` runs when you invoke it or when the lead detects long or unattended work.
- `/worktree-cleanup` runs when you invoke it or when you ask to clean up worktrees or free disk space.

## Principles

The playbook includes all 24 principles from pstack in five groups. Read [Steer with principles](guide/07-steer-with-principles.md) for how to reference them by name.

| Group | Principles |
| --- | --- |
| Core | laziness protocol, foundational thinking, redesign from first principles, attack the premise, subtract before you add, minimize reader load, outcome-oriented execution, experience first, exhaust the design space, build the lever |
| Architecture | model the domain, boundary discipline, type-system discipline, make operations idempotent, migrate callers then delete legacy APIs, separate before serializing shared state |
| Verification | prove it works, fix root causes, sequence verifiable units, test behavior not implementation, explain the number |
| Delegation | guard the context window, never block on the human |
| Meta | encode lessons in structure |

## Project defaults

Orbit applies these defaults unless your project overrides them:

| Setting | Default |
| --- | --- |
| `Check` | `vpr check`, then `vpr build` and `vpr test` if those scripts exist. |
| `Land` | `main`. Each change builds in its own T3 worktree, and Shipping fast-forwards `<trunk>` to it. Set `pr` (plus a merge method if not squash) to land through pull requests. |
| `Trunk` | Resolved from `origin/HEAD`, then `git ls-remote --symref origin HEAD`, then `main`. |
| `Verification skill` | Resolved in order from `.agents/skills/verify-*/`, `.claude/skills/verify-*/`, then root-level `.*/skills/verify-*/` and `skills/verify-*/`. Falls back to `control-ui` or `control-cli`. |
| `Before code` | None. Lists `<path>: <source>` entries that code delegates and `/interrogate` must read before editing matching paths. |
| `Review also checks` | None. Lists extra docs read before planning and at review. |
| `Review` | Runs `/interrogate` before shipping when the design is contested. |
| `### Models` | All five roles default to `inherit`. Resolution order is `.orbit/config.json`, then `AGENTS.md` `### Models`, then the active profile in `~/.config/orbit/config.json`, then built-in defaults. |

To override any setting, add a `## Workflow` block to your project's `AGENTS.md` with only the lines that differ. Run [`orbit init`](cli.md#initialize-a-project) to write one, start from [`plugin/skills/setup/workflow-block.md`](../plugin/skills/setup/workflow-block.md), or run `/setup` to generate one. See [Make orbit fit your project](guide/08-make-it-fit.md) for folder rules and [Build a change](guide/04-build-a-change.md#follow-the-stack-rules-for-typescript) for TypeScript stack rules.

## Update

Orbit stays on the version you installed. Run `orbit update` to install the latest release, or `orbit update <version>` for a specific one. The command updates `~/.config/orbit/current` and syncs every registered T3 provider. Run `orbit update --check` to check for a newer release without installing. New T3 threads pick up the update.
