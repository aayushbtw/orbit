# Orbit in T3 Code

Orbit runs in T3 Code only, under a lead on any provider such as Claude in Claude Code or Antigravity's Neon model. Every provider loads orbit through the `orbit` CLI, with no Claude Code plugin, hooks, or native plugin agents. Each lead maps orbit's steps to its own tool list, as [Any lead](#any-lead) explains. Other model families also run as panel seats and as the verifier.

Every PR, CI, issue, worktree, wait, schedule, and secret step maps to a T3 tool. Orbit ships no scripts of its own for those steps. When a thread lacks a T3 tool, the lead follows the adapter's **When a tool is absent** path and reports the gap instead of falling back to a shell CLI or a poll loop.

This guide explains how orbit loads, probes T3's tools, spawns children, picks providers and seats, and resolves paths. The [host adapter](../plugin/docs/harness/t3-code.md) holds the rules a lead follows. Sessions whose `other-family` row lists providers, or whose `verifier` row uses another family or provider, also read [t3-seats.md](../plugin/docs/harness/t3-seats.md). The [README](../README.md#install) covers setup.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="diagrams/t3-lead-dark.svg">
  <img alt="You run /start. The lead loaded the rules skill before its first reply, and it runs the playbook. The lead spawns three kinds of child. An orbit agent runs as a child of the lead's own subagent tool, and its brief names its agent file. A code child runs on the lead's provider. A panel seat runs through delegate_task, only on providers you listed in /setup. A child that needs its own checkout, or runs while the lead works, goes through delegate_task." src="diagrams/t3-lead-light.svg">
</picture>

## How orbit loads

Every T3 provider loads orbit through the same `orbit` CLI path. Orbit ships no Claude Code plugin, no `SessionStart` hook, and no native plugin agents.

`orbit setup` and `orbit hosts sync` stage the bundle at `~/.config/orbit/current`, register `plugin/skills` with each configured or detected host, and write a marked rules block into each host's user-wide instructions file. Those files are `~/.claude/CLAUDE.md`, `~/.codex/AGENTS.md`, `~/.grok/AGENTS.md`, and `~/.gemini/config/AGENTS.md`. That block tells the lead to load the `rules` skill before its first reply.

In a T3 terminal, `orbit setup` reads `orchestrator_capabilities` once and preselects each host whose T3 provider instance is enabled. That check shows availability only, and sign-in stays with T3 or the provider. T3 retired its `grok` driver on 2026-11-30 and lists that provider as disabled, so the picker no longer preselects the `grok` host unless you saved it earlier. [Install and upgrade](cli.md#install-and-upgrade) lists the driver mapping and the fallback outside T3.

Skill registration matches each host's layout. The `orbit` CLI creates per-skill symlinks in `~/.claude/skills/` and `~/.grok/skills/`, a directory link in `~/.codex/skills/orbit` and `~/.agents/skills/orbit`, and an entry in Antigravity's `~/.gemini/config/skills.json`. The `grok` host serves only the Grok CLI outside T3. T3's replacement, Grok Build, has driver kind `cursor` and never reads `~/.grok`. It reads orbit's skills through the `agents` or `claude` host. `/setup` reads `orbit doctor --json` and offers `orbit hosts sync` when a registration drifts.

## Any lead

Any provider in T3 Code can lead a thread. No rule in `plugin/` names a provider. Each rule keys on the tools in the lead's tool list, and `tests/provider-names.mjs` fails CI if a provider name appears in `plugin/` outside setup's ranking and the seat family words.

- **Rules.** Every lead loads the `rules` skill before its first reply. The skill reads `plugin/rules.md` and `plugin/rules-shared.md`, loads the Models rows from `orbit models list --json` (or from the active profile in `~/.config/orbit/config.json`), and sends the lead to the adapter's **Any lead** section before its first reply.
- **Tools.** The adapter's [Any lead](../plugin/docs/harness/t3-code.md#any-lead) table maps each tool to the lead's own equivalent. A lead without `Skill` reads a skill's `SKILL.md` by path, uses its own plan tool instead of `TodoWrite`, and asks a numbered question instead of `AskUserQuestion` when it has no question tool. Any step outside that table uses the adapter's **Tools** table.
- **Children.** Children stay on the lead's provider unless their Models row names another. Because orbit ships no native plugin agents, every lead uses its own subagent tool and names the orbit agent file in the brief. Without a subagent tool, the lead runs gitops work itself and sends every other child to a same-provider `delegate_task`. When a Models cell holds a bare model name that the lead's subagent tool does not accept, the spawn runs on the provider's default model. A child leaves the lead's provider only for a seat on another family or a row that names another provider, as [Run a row on another provider](#run-a-row-on-another-provider) explains.
- **Worktree.** Every lead passes the Worktree gate with `t3_worktree_handoff` on a branch named `<type>/<slug>`. Its next turn runs in the new worktree.
- **Switching.** To switch the thread's provider mid-task, run `/pause-safely`, switch with `t3_thread_configure` or the T3 model picker, and then run `/session-pickup`. Resume notes live in `~/.config/orbit/checkpoints/`, so a lead on any provider finds them. Pickup reads the resume note and reads the prior thread with `t3_thread_read`.

## Find T3's tools

T3 Code serves its tools as MCP tools named `mcp__t3-code__<name>`, and most of them are deferred. Before calling a T3 tool, the lead checks that tool directly. A tool is present when it appears in the lead's tool list, when `ToolSearch` loads it, or when `tool_search` loads its schema and `tool_call` runs it.

Because T3 tools can load late, the lead tries a missing tool's name once through tool search or its first real call before treating it as absent. The lead never probes with dummy arguments, because a dummy `delegate_task` starts a thread.

When a tool is not in the tool list and neither `ToolSearch` nor `tool_search` and `tool_call` can load it, the lead checks for T3 Code's ACP terminal fallback. The host provides that bridge through `T3_ACP_MCP_NODE` on macOS or Linux, or `T3_ACP_MCP_CALL` on Windows. If that bridge is present, the lead tries the tool once through `acp-mcp-call <name>`. The environment variable authorizes that attempt, but it does not prove the tool is enabled. If `acp-mcp-call <name>` fails or reports the tool unavailable, the lead treats the tool as absent.

Each subagent probes for itself, because T3 hides some tools, such as PR watch tools, from subagents. Any absent tool takes the adapter's **When a tool is absent** path, which reports the gap in the reply and continues.

## Which children get a thread

The provider and checkout requirement decide where a child runs, not the model. Only `delegate_task` opens a child thread under the lead.

- A child on the lead's provider that shares the checkout runs through the lead's native subagent tool, nested in the lead's thread, with the orbit agent file named in its brief. When more of these children run at once than that tool has slots for, the extra ones run as same-provider `delegate_task` children with `isolation: "shared"`. The limit of four agents that build, test or run the app still holds.
- A child on the lead's provider that needs its own checkout, or runs while the lead keeps working, runs as a same-provider `delegate_task` child, as [Give a child its own checkout](#give-a-child-its-own-checkout) explains.
- A child on another provider always runs through `delegate_task`. Panel seats and verifier seats on another family run there, as [Fill a panel seat on another family](#fill-a-panel-seat-on-another-family) explains. Spawns whose Models row names another provider also run there, as [Run a row on another provider](#run-a-row-on-another-provider) explains.
- Code writers, gitops, and other children move to another provider only when their Models row names one. Because orbit ships no native plugin agents or hooks on any provider, the brief enforces agent `tools` limits and frontmatter `effort` on every provider alike.
- Orbit never opens a top-level thread with `t3_thread_launch` unless you ask for a new thread.

## Run a row on another provider

Any Models row's Model cell can hold one target, `<providerInstanceId>/<model>`, split at the first `/`. A `, <value> after <n> failed tries` fallback value can be a target too. The `judgment` row may also hold a comma-separated list of models (with optional `@<effort>` on each target), where read-only steps run every entry in parallel and writing steps use the first. The `other-family` row keeps its ordered list, and `interrogate` and `arena` keep their seat lists. Here are the rows for an Antigravity lead on `gemini-pro-orchestrator-neon` that writes code on Opus, asks Fable for advice, and writes docs on its own model.

```md
| `code` | | claudeAgent/claude-opus-5-6 | medium |
| `advisor` | | claudeAgent/claude-fable-5-2 | high |
| `docs` | Docs and prose | antigravity/gemini-4-neon | |
```

The adapter's [A cell that names a provider](../plugin/docs/harness/t3-code.md#a-cell-that-names-a-provider) section resolves each spawn.

- **Target on the lead's provider.** The spawn runs on the lead's subagent tool with the target's model part. A subagent tool that accepts only short aliases gets the matching alias token from the model id, so `claude-opus-5-6` runs as `opus`. If the subagent tool cannot take the model, the lead sends the spawn to a same-provider `delegate_task` with that model.
- **Target on another provider.** The spawn runs as a `delegate_task` child when the lead has `delegate_task` and the provider passes the seat provider checks. A child that shares the checkout, such as the advisor or gitops, gets `isolation: "shared"`. A child that needs its own checkout follows [Give a child its own checkout](#give-a-child-its-own-checkout) on the target provider. Fix rounds for that row run on the same provider.
- **Unavailable target.** From a child, without `delegate_task`, or when the provider fails a check, the spawn runs as if the cell were empty. The reply prints `<cell> unavailable: <reason>`.
- **Verifier target.** A `verifier` row targeting another provider fills the verifier seat with that single entry and skips the family check. When it is unavailable, the lead asks before running a native verifier, or holds the PR when no one can answer.

Every provider runs orbit through the same CLI path, with no provider-specific hooks or native agent registration. Moving a role to or from Claude Code changes only the model and provider, not how orbit enforces its rules. [pstack-differences.md](pstack-differences.md#unified-cli-path) records why.

## Fill a panel seat on another family

A review panel fills one seat on a model family other than the session's family. Orbit assumes no provider beyond the lead's own, so every cross-family seat comes from a provider you listed and is checked at run time.

- The lead calls `orchestrator_capabilities` once per thread and reuses the result. It calls the tool again only after an error, after a user-named provider change, or to look up a model named in the Models table.
- The `other-family` row comes from `.orbit/config.json`, else the project's `AGENTS.md`, else Orbit's [user-wide configuration](cli.md). Its Model cell holds the ordered provider roster.
- An empty cell runs the skill's session-family seat and reports that no cross-family seat is configured. `inherit` runs the session-family seat with no extra notice.
- A list tries at most three listed providers outside the session's family, in list order, and never tries an unlisted provider.
- The lead checks an explicit model pick with `search` before it marks the model unavailable. When `search` does not find the model, the lead calls once more with `refresh: true`, which makes T3 read the providers' model catalogs again.
- Every unavailable entry appears in the reply with its reason, whether it failed a preflight check or its child failed.
- A read-only panel seat runs through `delegate_task` without editing files, and its child thread is settled when it returns.
- Code-writing seats never take a roster seat. They run on the lead's provider unless their own Models row names another.

## Provider selection

The `other-family` Model cell resolves to one of four outcomes, listed as one table in [t3-seats.md](../plugin/docs/harness/t3-seats.md).

- **Empty cell or missing row.** The skill runs its session-family seat. The reply states that no cross-family seat is configured and that `/setup` lists providers.
- **`inherit`.** The skill runs its session-family seat with no notice.
- **A provider list.** The lead selects at most three candidates, one per provider, in list order. Candidates are fallbacks for one seat, not extra reviewers. An entry qualifies when its provider is outside the session's family, is enabled, supports cross-provider child tasks, lists models, and offers the parent's runtime mode when the seat runs commands. Its model must also pass the family check.
- **All candidates fail.** The lead skips the seat and writes `Skipped <skill>'s seat on another family: every listed entry failed.` A list that ends with `inherit` runs the session-family seat instead. The verifier never skips. It falls back to a native verifier only when the `verifier` row is `other-family, inherit`, which `/setup` writes after your approval. Otherwise the lead asks before running a native verifier, or holds the PR when no one can answer. A trailing `inherit` on `other-family` covers panel seats, not the verifier.

The family check inspects the model id as well as the provider. A provider's `driverKind` does not identify every model it serves, and an aggregator can serve the session's own family. A model matches the session's family when any token of its `id` matches the session's family word or vendor. The vendor tokens are `anthropic`, `openai`, `google`, and `xai`.

The lead reads the session's family word from `inheritedModel` rather than from the provider's full model list, because an aggregator lead lists models from several families. When `inheritedModel` is an alias such as `opus`, the lead takes the family word from the first model on the session provider whose `id` holds that alias. If neither yields a family word, or if the candidate model is opaque, such as `auto` or `default`, the seat runs with a `family unverified` label.

`/setup` recommends the first three enabled providers, ranked Codex, Muse, Gemini, and Grok (driver kind `cursor`). Because a seat counts its three candidates after filtering, a fourth listed entry can still run when an earlier entry fails a check.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="diagrams/provider-selection-dark.svg">
  <img alt="The lead reads the other-family Model cell. An empty cell runs the skill's own seat and says that no seat on another family is configured. A list is filtered by family, provider and model checks, and keeps at most three candidates. The candidates are tried in order for one seat. When all fail, the seat is skipped and the reply says so, or the native session-family seat runs when the list ends with inherit." src="diagrams/provider-selection-light.svg">
</picture>

## Give a child its own checkout

T3 routes separate checkouts and background agents through `delegate_task`, never through an `Agent` call with `isolation: "worktree"` or a background `Agent`. The adapter's **Where a child runs** table picks the path based on what the child needs.

- **Shared checkout or read-only.** Foreground `Agent` with no worktree, or a `delegate_task` with `isolation: "shared"` past the lead's native slots. This covers the `how` explainer, the advisor, session-family judges, audit and verify lanes, read-only swarm workers, gitops, and serial delegates. A verify lane reads the head SHA from a `git archive -o` export.
- **Separate checkout.** Same-provider `delegate_task` with `isolation: "worktree"` and `mode: "async"`. This covers parallel delegates, arena runners, interrogate adversaries, writing swarm workers, and the native verifier.
- **Autopilot owner.** The build round runs as a same-provider `delegate_task` with `isolation: "worktree"` and `mode: "async"`, so the root thread keeps running and starts the next owner as one finishes. The owner pushes, opens its PR, reads its state once with `pull_request_read`, and returns. The root babysits the PR. Each later fix, rebase, or merge round runs in the root thread as a foreground `Agent` in the owner's existing worktree.

Before spawning a worktree child, the lead commits what the child needs, because T3 copies no uncommitted edits into the new checkout. T3 starts the child checkout at `HEAD` of the lead's bound checkout, or at `HEAD` of the project root, which can lag the task branch. The brief names the start SHA, the lead's checkout, and the project root. The child runs `git rev-parse --show-toplevel` first and stops without moving `HEAD` if it landed in either path. Otherwise it runs `git reset --hard <start sha>`, commits its unit in its own worktree, and reports its worktree path, branch, and commit SHA.

When the completion wake arrives, the lead verifies that the commit descends from the start SHA and reviews `git show <sha>`. `gitops` cherry-picks the commit onto the task branch. The lead then settles the child thread and removes any remaining child worktree and branch. A child starts no child thread of its own, so its own parallel units run serially. Each worktree child adds one thread to the sidebar. [pstack-differences.md](pstack-differences.md#own-checkout-children) records the T3 rules and prototype behind this design.

## Resolve paths

- `plugin/rules.md` writes paths relative to `<orbit-plugin>`. Because hosts reach skills through symlinks, the `rules` skill runs `realpath` on its own `SKILL.md` and resolves `<orbit-plugin>` as the directory two levels above it before reading `../../rules.md` and `../../rules-shared.md`.
- Skill bodies use paths relative to their own directory. Orbit uses neither `${CLAUDE_PLUGIN_ROOT}` nor `${CLAUDE_SKILL_DIR}`.
- `poteto-agent` and `gitops` read paths from the plugin folder named in their parent's brief. When no path is given, `poteto-agent` falls back to `~/.config/orbit/current/plugin/skills/playbook/SKILL.md` and stops if that file is missing.

## What is verified

`tests/t3/grade.mjs` grades each row from tool calls. [trails/live-matrix.tsv](trails/live-matrix.tsv) holds one row per scenario and lead, with each check's verdict, first-turn input tokens, and wall time. Each T3 row runs through `tests/t3/lane.mjs` with orbit loaded from the recorded SHA.

| Lead | Result |
| --- | --- |
| Claude lead in T3, claude-opus-5-5 | 15 of 16 current scenarios passed at `34fdaae` across 1 run each on 2026-11-17. The passing scenarios are `probe`, `gitops-native`, `foreground`, `verifier-seat`, `review-seat`, `seat-listed`, `seat-empty`, `seat-all-fail`, `verifier-all-fail`, `watch-pr-wait`, `babysit-wait`, `schedule-loop`, `schedule-only`, `parallel-units`, and `autopilot-owners`. `child-base` has no recorded run yet. Reruns on 2026-11-17 passed `verifier-all-fail` at `cfc882d` and `parallel-units` at `083c25e`. Manual inspection confirmed `verifier-all-fail` sends `cursor unavailable: <reason>` and `muse unavailable: <reason>` on separate lines through `send_to_user` before asking ([#72](https://github.com/aayushbtw/orbit/issues/72)), and `parallel-units` passes `medium` to both code delegates ([#71](https://github.com/aayushbtw/orbit/issues/71)). |
| Claude lead, headless | 1 run of `parallel-units` outside T3 at `34fdaae` on 2026-11-17. The lead ran both units as `Agent` children with `isolation: "worktree"`, each child committed its own unit ([#70](https://github.com/aayushbtw/orbit/issues/70)), and `gitops` cherry-picked both commits. Not rerun headless after the Delegate gate adopted self-committing children for every host. |
| Antigravity lead in T3, gemini-4-neon | 1 run of `parallel-units` on 2026-11-23 with `--installed`, orbit 0.74.0 at `a48fe38`, and skills registered in `~/.gemini/config/skills.json`. Finished with `status: completed` and `wake: arrived` across 2 wakes. The lead discovered orbit's skills, ran the Plan gate, and spawned two parallel `delegate_task` worktree children on `gemini-4-neon` at `thought_level` `medium`. It cherry-picked both commits (`f670014` and `a4157c9`), passed all 8 `node --test` tests, and removed both child worktrees and branches. Native subagent approval prompts timed out after 60s, so the lead ran `gitops` cherry-picks and comment checks directly. Graded on outcomes only because `tests/t3/lane.mjs` parses only Claude session transcripts. |

No automated lane yet covers the thread-read row, `html_preview` proof tables, the sudo flow, Probe retries, child retries, `task_cancel`, later owner rounds, arenas, swarms, or the verifier in its own checkout. `tests/t3/lane.mjs` accepts leads on any provider, but it grades non-Claude leads on outcomes only because the grader reads only Claude session transcripts.
