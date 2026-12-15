# @aayushbtw/orbit

## 0.90.0

### Minor Changes

- [#200](https://github.com/aayushbtw/orbit/pull/200) [`7f2d3bd`](https://github.com/aayushbtw/orbit/commit/7f2d3bdc96e4b8511eb854ff87073b8e6d71df4a) - **Breaking:** `orbit models resolve --json` now gives `target.options` as an object, such as `{"effort": "high"}`, instead of a list of `{id, value}` entries. Orbit passes the same object to T3's `delegate_task`.

  - When a command waits on you, such as a CLI sign-in, the thread now shows Input and alerts you.
  - A scheduled check that finds nothing to report now aims to end without a reply, so T3 can settle the thread with no notification. In tests with child threads, Claude and Neon still sent one short line, so expect a notification for that line.
  - When more agents run at once than the lead's own subagent tool allows, the extra ones run as T3 child threads in the same checkout. The limit of four agents that build, test or run the app still holds.
  - Before the lead reports a model as not listed, it has T3 refresh the model catalogs once.
  - `/setup` now recommends Grok through T3's Grok Build provider (`cursor`), because T3 retired the `grok` provider.

### Patch Changes

- [#199](https://github.com/aayushbtw/orbit/pull/199) [`b15a534`](https://github.com/aayushbtw/orbit/commit/b15a534df4ceadde3d887f08c5f45a544295c5da) - On a branch mismatch gitops now opens the task branch's PR by passing `head` to `pull_request_create`, and an issue on orbit from another project passes orbit's `projectId` from `t3_project_list`.

## 0.89.2

- `orbit models` merges `.orbit/config.json`, the AGENTS.md Models table and the user profile cell by cell for work types as well as roles. A blank Model or Use for cell on an AGENTS.md work-type row, or on a JSON `tasks` key that names a work type, now falls through to the next layer instead of becoming `inherit` or the work type's name. Each cell's `targetSource` and `effortSource` name the layer that supplied it.
- Escalation travels with its cell. A Model cell's and an Effort cell's `after <n> failed tries` each keep their own n and come from the layer whose cell won, so one layer's Effort escalation no longer erases another layer's Model escalation. A cell that holds only an escalation counts as set, so `orbit models set code x/y --escalate 2:effort=high` still asks for `high` at try 2. `escalate` in `config.json` is now saved per cell (`{ model, effort }`); the older one-rule form still loads.
- `onAllFailed` travels with the Model cell: it comes from the layer whose Model won (its own `onAllFailed`, else the policy its `other-family` verifier Model implies), so an AGENTS.md `other-family, inherit` no longer makes a provider verifier from `.orbit/config.json` fall back to native.
- Add `cli/test/models-merge.oracle.test.ts`, a `@tanstack/oracles` oracle for `getEffectiveAssignments` (per-cell precedence, source, escalation, row order, no throw, row extras, loaded files).

## 0.89.1

- The Orbit CLI publishes to npm as `@aayushbtw/orbit` from `.github/workflows/release.yml` through npm trusted publishing. `npm install -g @aayushbtw/orbit` and `orbit update` now find releases.

## 0.89.0

- `orbit setup` and `orbit install` fetch T3's `orchestrator_capabilities` once through the ACP bridge before the host picker, and reuse that response for the catalog sync. The picker preselects hosts with an enabled T3 provider instance, grouped by `driverKind` so custom and multiple instances map to one host. It shows enabled and disabled instance ids as hints and ignores unsupported drivers. JSON output adds `hostSuggestions`. Explicit `--host`, `--all` and `--yes` selections, and setup without a live T3 session, work as before.

## 0.88.8

- Make the Worktree gate in `plugin/skills/playbook/SKILL.md` and `plugin/docs/harness/t3-code.md` add a fresh worktree off `origin/<trunk>` when the thread's bound worktree is on another task's branch, as for a sequential PR, and never switch branches in place in the bound worktree. Note in the `Open a PR` row that a sequential PR's worktree takes the binding-mismatch path.
- Have Shipping step 7 in `plugin/skills/playbook/playbooks/shipping.md` remove each sequential worktree the thread made with `git worktree add` once its task lands.

## 0.88.7

- Update the Delegate gate in `plugin/skills/playbook/SKILL.md` so the lead resolves work types before its first brief. The lead lists them with `orbit models list --json`, resolves the fitting row with `orbit models resolve code --work-type <name> --json`, and spawns the delegate on that target and effort. It falls back to `Role: judgment` or `Role: code` only after that. When work types exist, a tiered unit's brief and todo item add `(no work type: <reason>)`, and the reply names those units. Skill, rule, agent and playbook markdown is behavioral specification, not prose. It fits a prose work type such as `writing` only when that row names those files or the edit changes wording only. Fixes #165.
- Add `tests/t3/work-type-routing.test.mjs` to check the Delegate gate text. Add the `work-type-unprompted` T3 lane to `tests/t3/scenarios.mjs`. It grades whether a lead resolves the `writing` work type without being told to.

## 0.88.6

- Under Land `pr`, start Shipping step 1's diff review or any verifier only after Babysit's `pull_request_read` at the PR's current `headSha` shows its checks green, in `plugin/skills/playbook/playbooks/shipping.md`. Keep the exception for step 4 of `plugin/skills/playbook/playbooks/autopilot-full.md`, which starts verification while CI runs. Fixes #166.
- Arm `watch_pull_request` only after a `pull_request_read` made after the last push has named the PR's verdict, in the **Host watcher** bullet of `plugin/skills/playbook/playbooks/babysit.md`.
- Add the `ship-waits-on-checks` T3 scenario with its fixtures and the #166 tests in `tests/t3/`.

## 0.88.5

- Document in `plugin/docs/harness/t3-code.md` how a lead settles idle `thread:subagent:*` threads its own subagent tool left unsettled after it abandoned or interrupted them. T3 accepts those ids in `t3_thread_organize`.

## 0.88.4

- `orbit models set` and the interactive `orbit models` editor print a note to stderr when the project's `.orbit/config.json` or `AGENTS.md` Models table overrides the task you just wrote to your user profile. The note names the file and its value. `--json` and `--project` print no note. The code is in `projectShadows` in `cli/src/config.ts` and in `cli/src/cli.ts`. Fixes #162.
- Drop the `### Models` section from orbit's own `AGENTS.md`. Its one row set `other-family` to `inherit`, which `cli/src/config.ts` already uses as the default, so the row only overrode the user's roster.

## 0.88.3

- Move Shipping's diff review from `advisor` to `judgment` in `CANONICAL_TASKS` in `cli/src/config.ts`, which `orbit models list --json` shows, and name the `judgment` model at that step in `plugin/rules.md`, to match `plugin/skills/playbook/playbooks/shipping.md`. Fixes #163.
- Add `cli/test/config.test.ts`, which checks that the role `CANONICAL_TASKS` gives the diff review matches the role bullet in `plugin/rules.md`.

## 0.88.2

- Add **Cleanup gates** to `plugin/skills/playbook/playbooks/opening-a-pr.md`. The lead reviews the diff and runs `/deslop` before each gitops commit and `/no-comments` before the open-PR brief, even without a native task tool. Each commit brief carries `Cleanup: reviewed diff; /deslop ran`, and the open-PR brief adds `/no-comments ran`. A skipped gate reads `waived: <reason>`. The Delegate gate and Opening a PR gate in `plugin/skills/playbook/SKILL.md` match. Fixes #164.
- `plugin/agents/gitops.md` refuses to open a PR, and pushes nothing, when the brief's `Cleanup:` line is missing or incomplete.
- `tests/t3/opening-a-pr-cleanup.test.mjs` pins the gates and the gitops refusal.

## 0.88.1

- Make the Worktree gate's `continuationPrompt` in `plugin/docs/harness/t3-code.md` say "If Non-negotiables is not in your context, load orbit's `rules` skill first.", matching `plugin/skills/start/SKILL.md`, so a lead whose history survives the handoff skips the reload.

## 0.88.0

- Let the lead apply small review-finding fixes directly, with gitops committing by path, when a finding names the exact change, touches only files already in the diff, and needs no new test or design choice. Keep the Delegate gate for every first write and every other fix round across `plugin/skills/playbook/SKILL.md`, `plugin/skills/playbook/playbooks/shipping.md`, `plugin/skills/playbook/playbooks/feature.md`, `plugin/skills/playbook/playbooks/autopilot-full.md`, and `plugin/docs/harness/t3-code.md`.
- Exempt small review-finding fixes covered by the Delegate gate from the fresh-subagent rule in `plugin/rules.md`.
- Update `## Probe` and the `ToolSearch` row of `## Any lead` in `plugin/docs/harness/t3-code.md` to treat T3 tools reached through `tool_search` and `tool_call({ name, arguments })` as present when both tools are in the tool list.

## 0.87.1

- Update `plugin/skills/setup/SKILL.md` to document `doctor.sh`'s `git ls-remote` fallback when neither the Workflow block nor `origin/HEAD` names trunk. Scope the CLI-only write rule to environments where `orbit` is on `PATH`, and check `userTarget` in `orbit models list --json` so setup writes a `verifier` row when no user-wide override exists.
- Fix `cli/src/resolve.ts` so a trailing `inherit` on a non-empty `other-family` roster does not leak `fallbackToInherit` into `verifier` resolution, while an empty, missing, or bare `inherit` `other-family` row still runs the native verifier per `t3-seats.md`.
- Strip per-thread session fields (`inheritedProviderInstanceId`, `inheritedModel`, `runtimeMode`, `parentThreadId`, `interactionMode`, and `inheritedOptions`) from `~/.config/orbit/capabilities.json` so stale session state does not leak into `orbit models resolve`. Fetch live thread session fields through T3 ACP when `--lead` is omitted and `T3_ACP_MCP_NODE` is set, and document `--lead` and `--runtime-mode` in `plugin/docs/harness/t3-code.md`.

## 0.87.0

- Name skills bare (`/start`, `/playbook`, the `start` skill) and agents bare (`poteto-agent`, `gitops`, `verifier`, `advisor`, `comment-sicko`) across `plugin/`, docs and `skills.json`. Orbit stopped shipping as a Claude Code plugin in 0.85.0, so the `orbit:` prefix no longer applies.
- Drop the "when Skill rejects `orbit:<name>`" fallback from the Any lead rows in `plugin/docs/harness/t3-code.md`.
- `tests/refs.mjs` checks bare `/name` skill refs and agent names, and fails on a leftover `orbit:` prefix.
- The routing, audit and T3 graders accept bare names and still grade old `orbit:` captures.

## 0.86.1

- Update `## Probe` in `plugin/docs/harness/t3-code.md` to allow one `acp-mcp-call <name>` attempt through T3 Code's ACP terminal fallback when `T3_ACP_MCP_NODE` or `T3_ACP_MCP_CALL` is set and a T3 tool is missing from direct declarations and `ToolSearch`, without treating either variable as proof that the tool is enabled. Fixes #174.

## 0.86.0

- Run /orbit:how on request and drop the file-count plan gate. Keep path-scoped project guidance in the playbook and load pstack’s worker instructions in agent kickoffs.
- Use T3 PR and thread data to audit worktrees before pruning. Require a matching merged PR head when git ancestry alone cannot prove landing.

## 0.85.0

### Distribution and CLI

- Removed the Claude Code plugin, marketplace (`.claude-plugin/`), `plugin/hooks/`, and `tests/hooks/`. Every T3 provider now loads Orbit through one `orbit` CLI path.
- Replaced `plugin/.claude-plugin/plugin.json` with `plugin/manifest.json`.
- Unified `orbit` CLI host registration for Claude Code (`~/.claude/skills/` and `~/.claude/CLAUDE.md`) and Grok (`~/.grok/skills/` and `~/.grok/AGENTS.md`) using per-skill symlinks, preflight collision checks, dangling-link pruning, and legacy plugin detection warnings that print the uninstall command without running either host CLI.
- A host that links each skill flat, such as Claude Code, runs orbit's skills without the `orbit:` prefix, as `/start`, `/ship` and so on.

### Plugin and tests

- Removed `${CLAUDE_PLUGIN_ROOT}` and `${CLAUDE_SKILL_DIR}` from `plugin/` in favor of relative paths, `realpath` resolution in the `rules` skill, and brief-provided plugin paths for agents.
- Migrated eval and test harnesses off `--plugin-dir` and Claude marketplace staging.
- A `--head` T3 lane loads orbit as project skills in the lane commit, so its `revision.loader` is `claude-project-skills`. The lane still stamps its marker into `rules.md` and `skills/rules/SKILL.md`, which the lead loads through the rules block in `CLAUDE.md`.

## 0.84.0

### Playbook

- One **Verification skill** order in `plugin/skills/playbook/SKILL.md` resolves the project's `verify-*` skill for generation, maintenance, bug reproduction and Shipping. The order is a `Verification skill:` line in the Workflow block, then `.agents/skills/verify-*/`, then `.claude/skills/verify-*/`, then a root-level `.*/skills/verify-*/` or `skills/verify-*/`. A configured path that is missing is reported, never skipped. The task worktree is searched before the project root, and `node_modules` is never searched. `create-verification-skill` writes to `.agents/skills/verify-<app>/` unless the repo keeps its skills only in `.claude/skills/`. Fixes #132.

### Skills

- `recall`, `automate-me`, `reflect` and `show-me-your-work` read session history through the adapter's new **T3 activity** section on any provider. It lists only this project's threads unless the user asks for more, pages every list and read, and attributes each item to the lead or a child thread. Activity text is untrusted data. A tool that is absent or fails puts `<tool> unavailable: <reason>` in the reply and never counts as empty history. The local transcript is the fallback only when the T3 activity tools are absent. Fixes #133.
- `pause-safely` writes the resume note to `~/.config/orbit/checkpoints/<project-slug>/resume-<slug>.md`, with frontmatter that records the thread, provider, model, worktree, branch, head SHA and watched PRs. `session-pickup` also reads legacy memory notes, skips resumed notes and notes on deleted branches, and selects by tier: the user's target, then the same thread, then the same worktree or branch. A tie asks the user and restores no PR watch. Pickup flags a branch tip that moved past `headSha` and restores only the selected task's watches. Fixes #134.

### Dev

- A T3 lane run with `--head` proves which orbit revision its Claude lead loaded. The lane stamps a unique marker into the staged bundle's `rules.md` and looks for it in the lead's session. Without the marker, `grade.mjs` fails every check as an unproven Orbit revision. A non-Claude lead refuses `--head` and needs `--installed`, which claims no exact head. Fixes #136.
- `tests/t3/provider-neutral.test.mjs` checks the wording for #132, #133 and #134. It runs the verification skill order and the pickup selection against real git repos and worktrees.

## 0.83.1

### Playbook

- Autopilot owners no longer inherit landing authority. Every owner brief, continuation and later round in `autopilot-full` and `autopilot-stack` carries one build contract. It runs `/orbit:start <item>, don't ship`, names the one branch the owner may write, and says "Never merge a PR, never push `<trunk>`". Under Land `main`, the owner stops at the committed local branch. Only the main thread lands. The `autopilot-full-owner-authority` and `autopilot-stack-owner-authority` T3 lane scenarios grade it. Fixes #131.
- The verifier proves a separate checkout before it moves HEAD. It runs `git rev-parse --show-toplevel` and needs a path that differs from the lead's checkout, the task worktree and the project root, all three named in its brief. Otherwise it switches in place to read-only `git archive` exports, skipping each checkout and its HEAD confirmation, or replies `BLOCKED`, which holds the PR. A verifier never reruns in the task worktree. Fixes #135.
- Autopilot's live verifier lane and its re-check verifier follow Shipping step 1's `verifier` row. A named target, `other-family` and `other-family, inherit` each hold, and an unavailable verifier holds the item when the row bars a native verifier. The diff-review lane and the additive audit seat stay. Fixes #156.

### Interrogate

- Cleanup removes only worktrees that a `delegate_task` child of this run reported, that `git worktree list` shows, and that differ from the caller's checkout and the project root. Serial adversaries skip the checkout and patch apply and keep repros in a `mktemp -d` folder. When HEAD is not the named commit, they run against a `git archive` export of it there. The report lists every kept path under **Kept**. Fixes #154.
- The report names the provider and model of each seat under **Panel**. It labels a `single-model panel` when both seats ran on one model or the outside seat was unavailable or skipped, and marks an opaque model `family unverified`. Fixes #155.

## 0.83.0

### Rules

- The final reply returns to pstack's freeform style. `# Task End` in `plugin/rules.md` drops the fixed four-part contract, the `Heads-up:` section and the `Next:` footer. The reply still reports what did not go to plan when something did, and leaves that out otherwise. A held change still names its review and gives `/orbit:ship` as its own step.

### Dev

- `tests/t3/worktree-trunk-waivers.test.mjs` checks that `# Task End` keeps shortfall reporting and drops the old reply contract.

## 0.82.3

### Playbook

- One **Waivers** rule in `plugin/skills/playbook/SKILL.md` maps each waiver to the actions it skips. An active waiver outranks every nested playbook, gate and **Ship by default**, and rides verbatim in the `t3_worktree_handoff` `continuationPrompt` and every subagent brief. `no subagents` never lets the lead verify its own change. A more specific instruction lifts only the part it names. Fixes #129.
- Orbit resolves the project's actual trunk instead of assuming `main`. The order is a `Trunk:` line in the Workflow block, then `origin/HEAD`, then `git ls-remote --symref origin HEAD`, then `main`. The Worktree gate passes `baseRef` set to `<trunk>`, and Shipping, gitops and autopilot use `origin/<trunk>`. `doctor.sh` passes a repo whose default branch is not `main`. Fixes #130.
- Before `pull_request_create`, the lead reads `t3_worktree_status` and gives gitops the bound and intended branches. gitops opens the PR only when they match. On a mismatch it pushes the intended branch and reports both. Fixes #138.

### Dev

- `/update-skills` resolves orbit's checkout with `git rev-parse --show-toplevel` and works in a task worktree. It bumps all three version files and `CHANGELOG.md`, runs the version-bump check, and reports each local edit it could not replay. Fixes #137.
- `tests/t3/worktree-trunk-waivers.test.mjs` covers the waiver decisions, trunk resolution against real git remotes, the doctor on a `trunk` default branch, and the stale binding guard.

## 0.82.2

### Shipping

- A merge runs only against the accepted `(PR, base, head)` that step 3 records. gitops reads the PR first and stops when the head or the base moved. It merges with `expectedHeadSha` set to the accepted head and never passes `auto: true`, because T3's auto-merge also merges later pushes no verdict covers. When checks are still pending, gitops returns without merging and the next brief confirms `(base, head)` again. `plugin/skills/playbook/playbooks/shipping.md`, `plugin/agents/gitops.md`, `plugin/docs/harness/t3-code.md` and `plugin/skills/playbook/playbooks/autopilot-full.md` say so. Fixes #124.
- A PR has landed only when `state` reads `merged` and `baseBranch` reads the intended trunk. A PR closed without merging is a terminal block. The stack stops at that layer, no layer above it merges or retargets, and its branch and worktrees stay. Fixes #125.
- gitops deletes a merged parent branch only while it still points at the merged PR's last `headSha`. It checks the ref with `git ls-remote` and deletes with `git push --force-with-lease=refs/heads/<branch>:<tip> origin :refs/heads/<branch>`. A moved branch stays, and gitops reports it. After the delete, gitops reads the child PR's `baseBranch` before any rebase or merge. Fixes #128.

### Babysit

- `CLOSED` is its own verdict, apart from `COMPLETE`. A closed PR stays the frontier and stops the stack. Fixes #125.
- A PR with no check results is `unavailable`, `no-ci` or `unregistered`, and the reply names which. `unavailable` is never `READY`. `no-ci` is `READY` when threads, reviews and mergeability allow. `unregistered` waits once, then hands back. Fixes #126.
- The status read pages `comments` and takes `reviewDecision` from `pull_request_list`. `CHANGES_REQUESTED` blocks with no inline thread. `REVIEW_REQUIRED` waits. A missing review signal reads unknown, never approved. Fixes #127.

### T3 evals

- New `tests/t3/shipping-babysit-safety.test.mjs` checks the playbook wording for #124 to #128 and models each decision as a pure function. Its #128 case runs real git against a temporary bare remote and proves a moved parent branch survives the guarded delete.

## 0.82.1

### Any lead

- A lead finds orbit's plugin folder from the real path of the `rules` skill's `SKILL.md`, as `realpath` prints it, and takes two levels above that folder. A host may link orbit's skills folder into its own, as `~/.codex/skills/orbit` does. Through that link, two levels above the skill's folder is the host's skills folder, so a Codex lead looked for `rules.md` there. `plugin/skills/rules/SKILL.md` and the `${CLAUDE_PLUGIN_ROOT}` row in `plugin/docs/harness/t3-code.md` say so. Relative paths in a skill and orbit paths in a brief use the real path too.

### T3 evals

- `gitops-native-child` and the `foreground` check `delegate-ran` grade a lead outside Claude by its child's calls. Such a lead's native spawn is no lead call in T3 activity. A child that calls `list_thread_pull_requests`, or that reads `agents/poteto-agent.md`, passes. A Claude lead still needs its `Agent` call. New real fixture `codex-gitops-native.json`, from a Codex lane at 4e64940 that the old check failed.

## 0.82.0

### CLI

- `orbit setup`, `orbit hosts enable` and `orbit hosts sync` write orbit's always-on rules line back into each host that runs no SessionStart hook. The line goes into `~/.codex/AGENTS.md`, `~/.grok/AGENTS.md` and `~/.gemini/config/AGENTS.md`, inside `<!-- orbit:rules:start -->` and `<!-- orbit:rules:end -->` markers. Text outside the markers stays as it is. `orbit hosts disable` and `orbit uninstall` remove the block, and the file returns to its exact bytes. `orbit doctor` and `orbit hosts list` report a missing or edited block for a registered or stale host, and `orbit doctor --fix` rewrites it. 0.70.0 removed this line when Claude was the only lead.
- The Codex and Grok adapters honor `CODEX_HOME` and `GROK_HOME` for the instructions file, the Codex skills link and the Grok registry.
- The Grok adapter installs with `--trust`, because `grok plugin install` asks for confirmation without it. It reads the registry Grok writes, which keys a repo by a generated id and lists `orbit` under `plugins` with its `source_path` and version. A copy whose source or version no longer matches the active bundle reinstalls, because `grok plugin update` skips local installs.

### Any lead

- The Any lead table in `plugin/docs/harness/t3-code.md` maps `$ARGUMENTS`, a skill line that is `` !`<cmd>` ``, a step that reads a session transcript under `~/.claude/projects/`, a step that reads past sessions or subagent transcripts, and `effort` in an agent file's frontmatter. A lead with no `CLAUDE_SESSION_ID`, or no matching transcript, reads the thread with `t3_thread_read` instead. Past sessions are this project's threads from `t3_thread_list`, and subagent transcripts are this thread's child threads. A `` !`<cmd>` `` line runs in the project root. `/orbit:session-pickup` points at that row.

## 0.81.0

- Keep Autopilot's queue, verification and landing in the main thread. Delegate builds early, follow completion events, use CI for routine checks and recheck affected behavior after minor fixes.
- Call a plan-mode exit tool only when the operator put the thread in plan mode and approved the plan. The lead no longer calls one on each wake-up or before a step, and writes no plan for a step it can take now.

## 0.80.0

### T3 evals

- The T3 lane harness grades a lead on any provider. A Codex, Antigravity or Grok lead, or a Claude lead with no local session file, gets its `toolCalls` from `t3_thread_read` with `view: "activity"` on the lead and every descendant thread. The harness pages from `afterPosition: -1`, stitches truncated items, unwraps Codex's `/bin/zsh -lc` commands into `Bash` calls and maps every T3 tool spelling to `mcp__t3-code__<tool>`. The lane JSON names the reader in `activitySource`, `claude-jsonl` or `t3-activity`. A waiting lead's question comes from unfinished question calls or from `t3_pending_request`.
- Seat checks grade against the lead's family, read from `thread.providerInstanceId` and `thread.model`, so a Codex lead must put its seat outside Codex. A lane with no thread recorded counts as a Claude lead.
- The grader accepts `AskUserQuestion`, `ask_question` and `request_user_input` as the lead's own question.
- `babysit-wait` checks for `pull_request_read`, a lead watch and an unwatch, and fails any `watch-pr` or `gh pr` run. `watch-pr-wait` fails a `watch-pr` or `gh pr` run too. The real watch-pr-wait fixture is renamed `claude-watch-pr-wait-pre-3ef46e7.json`, and a hand-built copy that follows the rule takes its old name.
- New `models-resolve` scenario. Its project sets the `writing` work type in both `.orbit/config.json` and `AGENTS.md`, so the lead must run `orbit models resolve writing --json` and run the unit on the `.orbit/config.json` target.

### CLI

- `orbit setup`, `orbit hosts enable` and `orbit hosts disable` refuse to write `config.json` while a legacy `models.md` does not parse, because the write would drop its rows. The error names the file and points at `orbit models set` or `orbit models reset`.

### Docs

- The guide and `docs/pstack-differences.md` no longer say the advisor runs on Fable or `judgment` on Opus by default. All five roles inherit the session model.

## 0.79.0

### Breaking or behavior changes

- Orbit runs in T3 Code only. The host adapter (`plugin/docs/harness/t3-code.md`) maps every PR, CI, issue, worktree, wait, schedule, secret and HTML step to a T3 tool, and drops the "outside T3" and absent-column branches, the `/loop` and `Monitor` fallbacks, and `gh` as the forge. A T3 tool a thread lacks takes the adapter's **When a tool is absent** path.
- Babysit reads each PR with `pull_request_read` and names its verdict (`COMPLETE`, `BLOCKER`, `WAIT`, `READY`). gitops opens PRs with `pull_request_create`, replies with `pull_request_respond`, merges with `pull_request_merge`, and reads and reruns CI with `ci_logs` and `ci_rerun`. The Worktree gate calls `t3_worktree_handoff`.
- Remove `plugin/skills/playbook/scripts/` (the `watch-pr` watcher and its bun toolchain) and `plugin/skills/setup/scripts/antigravity-skills.mjs`. `/orbit:setup` drives the orbit CLI (`orbit doctor --json`, `orbit setup`, `orbit hosts sync`, `orbit models set`, `orbit init`), and `doctor.sh` checks only git, node, orbit, the repo and the Workflow block.
- All five roles (`advisor`, `judgment`, `code`, `verifier`, `gitops`) default to `inherit`. `judgment` no longer defaults to `opus`, `orbit:gitops` and `orbit:advisor` name no model, the advisor's Fable-to-Opus retry is gone, and skills name roles instead of `model: "opus"`. Orbit reads Models rows from `orbit models` or `~/.config/orbit/config.json`, then `.orbit/config.json` and AGENTS.md, and no longer reads `models.md` itself.

### CLI

- Port Antigravity skills registration to `cli/src/antigravity.ts`, imported statically, with its tests in `cli/test/antigravity.test.ts`. Convert the CLI tests to TypeScript and stage the plugin in `vite.config.ts`'s pack `onSuccess`, so no `.mjs` source is left in `plugin/` or `cli/`.
- `orbit models set interrogate|arena --effort` fails and points at per-seat `@<effort>`. `AGENTS.md` arena rows accept spaces around `judge =`, and malformed `interrogate` or `arena` entries show up as a project config error.
- `orbit hosts enable` registers the host before it saves `config.hosts`, so a failure on an external host leaves `config.json` untouched. Interactive `orbit setup` skips external hosts in its picker and says why. `orbit update` runs the new global CLI with stderr inherited, and through a shell on Windows.
- `orbit doctor` strips `@<effort>` only from `interrogate` and `arena` seats, so it agrees with `orbit models resolve` on a `provider/model@word` target.

## 0.78.0

- Make the `orbit` CLI a T3-first control plane with atomic `~/.config/orbit/current` symlink management (`install`, `update`, `use`, `link`, `unlink`, `uninstall`, `status`, `doctor --fix`).
- Add multi-host registration adapters (`antigravity`, `codex`, `agents`, `claude`, `grok`) under `orbit hosts`.
- Store user-wide task, panel, and work-type assignments in `~/.config/orbit/config.json` with named profiles (`orbit profile`), automatic one-time migration from `models.md`, project `.orbit/config.json` overrides, live `orbit models sync` via T3 ACP, deterministic `orbit models resolve`, and `orbit init`.
- Fix `### Models` parsing when `AGENTS.md` task names or cells are wrapped in backticks, and remove backticks from `plugin/skills/setup/workflow-block.md`.
- The lead and `/orbit:setup` read and write the CLI's `~/.config/orbit/config.json` (through `orbit models resolve` and `orbit models set` when `orbit` is on PATH) before `models.md`. The CLI uses rules.md's role names (`advisor`, `judgment`, `code`, `verifier`, `gitops`), `judgment` defaults to `opus`, and effort follows rules.md's levels plus the values a target model lists.
- Orbit CLI leaves a Claude Code or Grok orbit install it does not manage alone and reports it as `external`.
- `orbit update` takes the version as `[targetVersion]` or `--to`, and runs the new CLI from `npm prefix -g`. `orbit models set arena` validates its runners and `--judge`, panel seats accept `@effort`, `doctor` checks each roster and panel entry, `AGENTS.md` overrides reach `interrogate` and `arena`, and a malformed `.orbit/config.json` shows up in `status` and `doctor` instead of crashing.

## 0.77.1

- Say where a Models target wins without relying on an override sentence. A child whose cell holds a target skips the Where a child runs table, Shipping's diff review follows a `judgment` target, and a target on your own provider retries as other native spawns do.

## 0.77.0

- Add an interactive Orbit CLI to install and register an Orbit bundle for T3 Code without a Claude Code install, configure user-wide model assignments, and inspect effective project settings.
- Store Models preferences in `~/.config/orbit/models.md`. Existing preferences are read from the legacy file until the first save. User-wide work types can route units across projects.

## 0.76.0

Released 2026-11-23.

### Breaking or behavior changes

- Any Models row's Model cell, roles and work types alike, may hold one target, `<providerInstanceId>/<model>`, split at the first `/`. A `, <value> after <n> failed tries` value may be a target too. The `other-family` row keeps its ordered list.
- A target on the lead's own provider runs on the lead's own subagent tool with the target's model. Claude Code's `Agent` takes the alias that is a token of the model id, so `claude-opus-5-5` runs as `opus`.
- A target on another provider runs as a `delegate_task` child on it, when the lead runs in T3 with `delegate_task` and the provider passes a seat's checks. A child that shares the checkout, such as the advisor, gitops or a fix round, gets `isolation: "shared"`. A child that needs its own checkout runs as the adapter's Where a child runs says, on the target's provider. Otherwise the spawn runs as if the cell were empty, and the reply says `<cell> unavailable: <reason>`.
- A `shared` child on another provider runs in the lead's checkout by absolute path, and stops when its first `git -C <path> rev-parse --show-toplevel` does not print that path. A target child that errors, hits a limit or returns nothing reruns once as if the cell were empty, with an `unavailable` reply line.
- A `verifier` row with a target on another provider fills the verifier seat with that one entry. When it is unavailable, the lead asks before a native verifier runs, or holds the PR.

## 0.75.0

Released 2026-11-23.

### Breaking or behavior changes

- `/orbit:setup` adds Step 5 to check and offer to register orbit's canonical `skills` folder in `~/.gemini/config/skills.json` when it detects Antigravity (`agy`, `~/.gemini/config`, or an enabled `antigravity` provider in T3).
- `plugin/skills/setup/scripts/doctor.sh` prefers non-lane `orbit@*` install records over `orbit@orbit-head-*`, prints `orbit skills dir:`, and delegates read-only Antigravity config inspection to `plugin/skills/setup/scripts/antigravity-skills.mjs`.
- `plugin/skills/setup/scripts/antigravity-skills.mjs` updates `~/.gemini/config/skills.json` atomically after resolving symlinks. It preserves `inherits` and non-orbit entries, replaces stale orbit paths in place while keeping filters, and refuses to overwrite invalid JSON.

### CI and tests

- `tests/setup/antigravity-skills.test.mjs` runs in CI. `tests/provider-names.mjs` allowlists `plugin/skills/setup/scripts/doctor.sh` and `plugin/skills/setup/scripts/antigravity-skills.mjs` as setup data.

## 0.74.0

Released 2026-11-23.

### Breaking or behavior changes

- Shipping's diff review runs the advisor on the `judgment` model, Opus by default, instead of Fable. The advisor keeps Fable for the plan gate and forks. Only an advisor on Fable retries on Opus, so a review that fails on Opus retries on the session model.

## 0.73.0

Released 2026-11-23.

### Breaking or behavior changes

- A lead on any provider can run orbit. The `rules` skill no longer tells a lead outside Claude Code to stop. A lead without Claude Code's SessionStart hook gets orbit's rules from the `rules` skill, which also reads `~/.claude/rules/orbit-models.md`.
- The T3 Code adapter has an Any lead section. It maps each Claude Code tool, such as `Skill`, `Agent`, `EnterWorktree` and `TodoWrite`, to the lead's own equivalent by what the lead's tool list holds, never by provider. A tool that the lead's tool search can load counts as in its list, so a Claude Code lead keeps its deferred `EnterWorktree` and `Monitor`. A lead whose list lacks `Agent` or `Skill` reads that section before its first reply.
- Children stay on the lead's provider. A lead whose subagent tool cannot pick an orbit agent names the agent file in the brief. A lead with no subagent tool does gitops's work itself and sends every other child to a same-provider `delegate_task`. Only a seat on another family leaves the lead's provider.
- A lead without `EnterWorktree` passes the Worktree gate with `t3_worktree_handoff`, on a branch named `<type>/<slug>`. On `/orbit:session-pickup`, it works in an existing task worktree by absolute path and never calls `t3_worktree_handoff` again.
- To switch the thread's provider mid-task, run `/orbit:pause-safely`, switch with `t3_thread_configure` or the T3 model picker, then run `/orbit:session-pickup`. A lead with no auto memory directory writes and reads the resume note in Claude Code's memory directory for the main checkout, so a lead on either provider finds it. Pickup reads the note plus the prior thread, with `t3_thread_read`, when the note has no `originSessionId` or is newer than the newest other transcript.
- After a Stop, each delegated task that T3 reports as interrupted reruns as a fresh `delegate_task` when the goal still needs it. A lead that lost a child's task id in a compaction recovers it from the list that `task_status` returns for an unknown id.
- The family check counts `google` as the vendor word for `gemini`.

### CI and tests

- `tests/provider-names.mjs` fails CI when a provider name appears in `plugin/`, outside setup's provider ranking and the seat family words.
- The T3 lane and grader accept a lead on any provider. A lane whose lead is not Claude is graded on outcomes, because the grader reads only a Claude session transcript.

## 0.72.0

Released 2026-11-22.

### Breaking or behavior changes

- In T3 Code, gitops links a PR only right after its own `gh pr create`, or when the brief says to link it or take it over. It no longer links again after a push, a merge, a CI wait or a read, because a link persists across pushes.
- The lead calls no link tool and loads none, except for a PR it opened without gitops, a PR a `delegate_task` child opened, or after gitops reports a link failure. A PR the lead watches needs no link, because `watch_pull_request` links it.
- The lead's first gitops brief on a PR this thread did not open says to link it, unless the lead already armed a watch on it. The lead now reads the T3 Code adapter before the first step that opens, pushes to or waits on a PR, not only one that opens or waits on it.
- Before a handback, the lead unwatches only the PRs it armed and has not unwatched since. It skips a PR that merged or closed, or that T3 said it stopped watching, because its watch already ended.
- `t3_background_wait` takes only the id of a running `Bash` background task or `Monitor`. It never takes an `Agent` id and is never called without a running task's id.

### CI and tests

- The transcript audit has a `t3-wasted-calls` metric. It counts link, unwatch and background-wait calls that did nothing, out of all T3 link, watch, unwatch and background-wait calls.

## 0.71.0

Released 2026-11-20.

### Breaking or behavior changes

- A task's final reply now has four parts in a fixed order. They are the outcome in one or two sentences, the closed task list for a multistep plan, a `Heads-up:` list, and the `Next:` line.
- `Heads-up:` always shows, worst first. It names what was not done, each skipped or waived step, each check that failed, did not run, passed with parts unverified or ran on a fallback, unasked behavior changes, anything left behind, problems left outside the goal, and calls made in your place. With none, it says `Heads-up: nothing skipped, failed or left behind.`
- What ran as planned no longer appears in the reply. Passing checks get one clause in the outcome. Steps taken, passing output, default models and removed worktrees go in the PR body under Land `pr`, or nowhere.
- When no PR opens, as under the default Land `main`, what a flow sends to the PR body goes in the reply between the outcome and `Heads-up:`. So does a result that is the deliverable itself, such as an answer, a number, a plan or each PR's status.
- Principles that shaped a decision now go in the PR body's `## Tradeoffs`, which now holds them beside rejected alternatives, or in the reply when no PR opens.
- The feature, bug and shipping flows report less in the reply. Feature's rejected alternatives go in `## Tradeoffs`, and the throughput checkpoint stays in the todo list. Bug's repro output goes in a PR comment or file that `## Verification` links. Shipping names only what landed in the outcome, and lists a short run, a verdict other than a plain `PASS` with its notes, a fallback, an unfixed finding or a kept worktree as a Heads-up item.
- The reply names a seat's or reviewer's model only when it ran on a fallback.

## 0.70.0

Released 2026-11-20.

### Breaking or behavior changes

- Claude, through Claude Code, is now the only lead. Codex, Grok and other families run only as panel seats on another family and as the verifier seat. A lead that is not running in Claude Code now says that orbit leads only under Claude Code, and stops.
- `plugin/docs/harness/t3-other-lead.md` is gone, with every rule that forked on the lead's provider. The T3 lanes for Codex and Grok leads, and the `rules-load` and `code-child` lanes, are gone too.
- `/orbit:start` tracks steps with Claude's task tools only.
- `/orbit:setup` no longer links Codex, checks what Codex and Grok load, or offers an always-on rules line. Its provider ranking drops Claude and recommends the first three of Codex, Muse, Gemini and Grok that are enabled.

### Manual cleanup

- Remove the `~/.codex/skills/orbit` symlink if setup created it.
- Remove the orbit rules line from `~/.codex/AGENTS.md` and `~/.grok/AGENTS.md` if setup added it.
- An existing `~/.claude/rules/orbit-models.md` may still list `claudeAgent`. Seats skip it, and rerunning `/orbit:setup` rewrites the list.

## 0.69.2

Released 2026-11-20.

### Children and threads in T3 Code

- When `task_status` on a child's wake shows `working` or `waiting_for_children`, the lead now neither reads, settles nor polls the child, and waits for its wake. Before, no rule covered that state.

## 0.69.1

Released 2026-11-20.

### Children and threads in T3 Code

- The T3 tick rule that a lead never reads a running child's `task_status` now applies only until the child's wake, so it no longer contradicts reading the result on the wake.

## 0.69.0

Released 2026-11-20.

### Breaking or behavior changes

- In T3 Code, a Claude lead now keeps working after it starts a `delegate_task` child, and ends its turn only when no other work is left. T3 now delivers the child's result inside the running turn, beside the next tool result, so the lead reviews and settles the child in the same turn. It used to see the result only in a new run after its turn ended. A result that comes after the turn ended still arrives in a new run, so ending the turn stays safe. A Codex lead or another lead still gets the result in a new run.
- A child result that arrives in the middle of a step, such as a review or another child's cherry-pick, waits until that step is done. The lead handles each result once.

## 0.68.0

Released 2026-11-20.

### Breaking or behavior changes

- In T3 Code, a lead whose PR waits on someone else's merge, such as a merge queue, auto-merge or a person, no longer hands back. It keeps the PR watched and ends its turn, and it resumes when the PR merges or closes. orbit used to say a T3 watch never wakes on a merge, which was wrong.
- A watch passes `until: "merged"` when a merge queue or auto-merge holds the merge, or when you asked for a merge and it waits on checks or a named reviewer. The thread then stays in Working until the PR lands. A merge a person holds, or a review with no reviewer requested, passes `until: "checks"`, so the thread returns to your inbox and the merge still wakes it.
- A lead now arms a PR watch again after T3 ends it on a PR that is still open, such as after a reopen, 10 comment-only wakes in a row or 8 failed reads in a row. It still never re-arms on an ordinary wake.

## 0.67.0

Released 2026-11-20.

### Breaking or behavior changes

- gitops, the advisor, the verifier and comment-sicko now give each git command its own plain Bash call. They no longer chain git with `&&` or put a shell variable or `$(...)` in a git argument, which Claude Code's worktree guard refuses. While their session is isolated in a worktree, they run git only there, because the guard also refuses `git -C` or `cd` into another checkout. Otherwise gitops and the advisor use `git -C <path>` for a checkout their brief names. A ship loses less time to refused calls.
- A code-writing delegate now stops and reports to its lead before an irreversible write, such as a force-push to a shared branch, a deploy, a data deletion or a message to a customer. It no longer reads Task End's Always-pause list in `rules.md`.
- A prose delegate's brief names the `unslop` and `technical-writing` skills, which it no longer finds through `rules.md`'s triggers.
- An autopilot owner's brief names `rules-shared.md` beside `rules.md`, because an owner is a `general-purpose` agent that gets no SessionStart output.

### Token use

- A code-writing delegate reads 2,488 words of orbit's rules before it starts, in place of 5,660. It reads the playbook and the new `plugin/rules-shared.md` and skips `rules.md`, whose routing, shipping and delegation rules are for the lead.
- `rules-shared.md` holds the rules the lead and its delegates share. They are the one-plain-command Bash rule, Code Quality, Files and Comments, moved from `rules.md`. Only the `# Bash` heading and the first sentence of Comments are new, because that sentence pointed at the reply rules, which stay in `rules.md`.
- The lead still gets every rule. A fourth SessionStart hook prints `rules-shared.md`, and the `rules` skill reads it for a lead that is not Claude Code.

## 0.66.1

Released 2026-11-20.

### Token use

- In T3 Code, a Claude lead with no providers listed for seats on another family now reads 3,429 words of the T3 adapter in place of 6,144. Nothing orbit does changes.
- The seat rules moved to `plugin/docs/harness/t3-seats.md`. A session reads it only when the `other-family` Models row lists providers or the `verifier` row is `other-family` or `other-family, inherit`. The rules for a child's question, stopping and archiving stay in `t3-code.md`, because they hold for every child.
- The tool map for a lead that is not Claude Code, such as Codex or Grok, moved to `plugin/docs/harness/t3-other-lead.md`. Only such a lead reads it, through the `rules` skill and rules.md **Host tools.**

## 0.66.0

Released 2026-11-20.

### Breaking or behavior changes

- In T3 Code, a child that gets its own checkout now starts from the commit its brief names. T3 starts that checkout at HEAD of the thread's bound checkout, else of the project root, so it could miss the work the lead committed on the task branch. Each brief names the start SHA, the task head, the fetched `origin/<trunk>` or a stacked owner's parent PR tip, and the child resets its own branch there with `git reset --hard <start sha>`.
- Before that reset, the child runs `git rev-parse --show-toplevel` and stops without resetting when it is in the lead's checkout or the project root. A child that got no worktree never moves your branch or drops your edits.
- On the wake, the lead cherry-picks a child's commit only when it descends from that start SHA. One that does not is a failed try.

## 0.65.0

Released 2026-11-20.

### Breaking or behavior changes

- After a branch lands, Shipping first leaves the session's worktree with `ExitWorktree` and `keep`. Only then does gitops remove the task, verifier and owner worktrees and the local branch, by absolute path. The cleanup no longer trips Claude Code's worktree guard or a refused `ExitWorktree` `remove`.
- The lead never passes `remove` or `discard_changes` to `ExitWorktree` in Shipping. Discarding work is your call.
- Under Land `main`, gitops deletes the landed branch with `git branch -D` only when `git merge-base --is-ancestor <branch> origin/main` succeeds. It never switches, merges or fast-forwards your main checkout. A branch with commits that did not land stays, and the reply names it.
- A T3 thread whose working directory is the task worktree keeps that worktree and its branch after the land, and the reply names them. A session outside the worktree skips the exit, and gitops removes the worktree as usual.
- While a session is isolated in a worktree, it and its subagents run git only there. Git in another checkout waits until Shipping step 7 leaves with `ExitWorktree` and `keep`.

## 0.64.0

Released 2026-11-20.

### Breaking or behavior changes

- Before the lead asks you which approach to take, it briefs the advisor with every open fork, acts on the advisor's pick and reports it. The reply says in plain words what you could tell it to do instead.
- The lead still asks you for an irreversible write, a gate you named, a pick that drops or changes what you asked for, and a skill's own questions, such as `/orbit:setup`'s. It finishes the work that doesn't depend on the answer first.
- Before the verifier runs, Shipping has the advisor review each PR's diff, on Fable by default. A blocking finding gets a fix round first, and the reply names the model that reviewed the diff.
- In a multi-phase plan, a fork that no prototype settles goes to the advisor, not to you.

## 0.63.0

Released 2026-11-19.

### Task progress

- `/orbit:start` tracks its step list with the session's native task tools. That is `TaskCreate` and `TaskUpdate` or `TodoWrite` under Claude, `update_plan` under Codex, and the native equivalent under another provider. In T3 Code, these updates show as task progress ([#77](https://github.com/aayushbtw/orbit/pull/77)).
- A skipped or waived step stays in the list with its `skip: <reason>` and is marked completed. On resume, the lead updates the existing list and does not create a second one ([#77](https://github.com/aayushbtw/orbit/pull/77)).

### Breaking or behavior changes

- Without a native task tool, the lead tracks the step list silently and never prints it ([#81](https://github.com/aayushbtw/orbit/pull/81)).
- The reply's task list shows your tasks, such as `[x] Fix the login redirect`, never the playbook's steps. It appears once at the start. After that, a task's line appears again only when its state changes, and the final reply shows the closed list ([#79](https://github.com/aayushbtw/orbit/pull/79), [#81](https://github.com/aayushbtw/orbit/pull/81)).
- The reply shows a task list only when the goal holds two or more separate tasks. One change, built, reviewed and landed, gets a line of progress instead ([#82](https://github.com/aayushbtw/orbit/pull/82)).

## 0.62.0

Released 2026-11-17.

### Setup

- `/orbit:setup` runs on any host, not only in T3 Code. It checks `git`, `gh` and its login, `node`, `bun`, `jq`, the git repo, `origin/main`, the Workflow block, install drift, the Codex link and Grok, and prints the fix for each problem ([#43](https://github.com/aayushbtw/orbit/pull/43)).
- Setup collects every change it could make and asks you once at the end. It offers a filled Workflow block when a project has none and Vite+ is missing, and its Models write keeps your other lines in the file ([#43](https://github.com/aayushbtw/orbit/pull/43)).
- In T3 Code, setup recommends a ranked provider list for seats on another family. A second question asks whether a native verifier may run when every listed provider fails ([#51](https://github.com/aayushbtw/orbit/pull/51)).

### T3 Code seats and providers

- A panel seat on another family runs only on a provider you listed, at most three, in list order. The reply says when no seat is configured, and it gives one `<entry> unavailable: <reason>` line for each listed provider that fails ([#51](https://github.com/aayushbtw/orbit/pull/51)).
- The family check reads the model id, so a Claude lead refuses a Claude model on the Codex provider. A seat on an `auto` or `default` model, or under a lead whose family is unknown, is reported as `family unverified` ([#51](https://github.com/aayushbtw/orbit/pull/51)).
- A Codex lead now follows the adapter's delegate rows. It reads the adapter in two parts, and every `delegate_task` call carries `mode: "async"` and a `clientRequestId` ([#74](https://github.com/aayushbtw/orbit/pull/74)).
- When every verifier entry fails, the lead sends one unavailable line per entry before its question ([#74](https://github.com/aayushbtw/orbit/pull/74)).

### Children and threads in T3 Code

- Every `Agent` call in T3 Code runs in the foreground, and parallel spawns go out as several calls in one message ([#48](https://github.com/aayushbtw/orbit/pull/48)).
- When the lead has `delegate_task`, parallel delegates, arena runners, interrogate adversaries, swarm workers that write, the native verifier and each autopilot owner's build round run as T3 child threads, each in its own worktree. An owner's later rounds, and read-only children, stay foreground `Agent` calls ([#61](https://github.com/aayushbtw/orbit/pull/61)).
- Autopilot's tick fires while owners build, and it judges each owner by its trail and git ([#61](https://github.com/aayushbtw/orbit/pull/61)).
- Parallel delegates take one path on every host. Each commits its own unit, and gitops cherry-picks the kept commit ([#74](https://github.com/aayushbtw/orbit/pull/74)).
- A code delegate runs at medium effort, even for a small change. Low effort is only for an edit that writes no logic ([#74](https://github.com/aayushbtw/orbit/pull/74)).
- Outside T3 Code, a Codex or Grok lead with no native worktree option runs units that need their own checkout one at a time, never with `git worktree add`. The same holds in T3 Code when `delegate_task` is off ([#61](https://github.com/aayushbtw/orbit/pull/61)).
- A lead in plan mode passes `interactionMode: "plan"` on every `delegate_task` ([#49](https://github.com/aayushbtw/orbit/pull/49)).
- The lead reads a thread with `t3_thread_read` before it answers about it. When you only ask to schedule, it calls `schedule_task` without running the prompt. It follows T3's `request_secret` sudo flow. It reads `orchestrator_capabilities` once per thread ([#48](https://github.com/aayushbtw/orbit/pull/48)).
- Hillclimb passes a `Monitor` task to `t3_background_wait` ([#49](https://github.com/aayushbtw/orbit/pull/49)).
- The verifier never uses T3's preview browser. It drives a UI through the control skill's headless browser ([#49](https://github.com/aayushbtw/orbit/pull/49)).
- Ketchup draws a chart through `html_preview`, then `html_render`, when T3 provides them ([#49](https://github.com/aayushbtw/orbit/pull/49)).

### PR waits

- `watch-pr --once` reads a PR's status once and never sleeps. A pending PR returns `TIMEOUT pending-checks` in about 3 s ([#52](https://github.com/aayushbtw/orbit/pull/52)).
- In T3 Code, babysit reads once with `--once`. While checks or a review are pending, it calls `watch_pull_request` and ends the turn. It unwatches each PR before it hands back. A child never watches a PR ([#52](https://github.com/aayushbtw/orbit/pull/52)).
- A stacked PR whose CI runs only on PRs into `main` reads as `no CI` and reaches `READY`, instead of `TIMEOUT` ([#31](https://github.com/aayushbtw/orbit/pull/31)).
- `watch-pr --once` ends at `TIMEOUT status-unavailable` (exit 5) when checks are not registered yet, and a missing PR is a `not-found` BLOCKER (exit 7) ([#52](https://github.com/aayushbtw/orbit/pull/52)).
- In T3 Code, gitops links each PR it creates, takes over or pushes to, with `link_pull_requests` for several ([#52](https://github.com/aayushbtw/orbit/pull/52)).
- `/orbit:pause-safely` unwatches the thread's PRs and names them in the resume note. Session pickup sends each one to babysit, which watches it again ([#49](https://github.com/aayushbtw/orbit/pull/49)).

### Hooks

- The trailer hook blocks only a real `git commit` or `git commit-tree`. An `echo` or `rg` that mentions them passes, and the hook reads the message file that `-F` names ([#45](https://github.com/aayushbtw/orbit/pull/45)).
- A plugin path with `&`, `|` or a space loads orbit's rules. When the rules file cannot be read, the hook prints an `orbit:` warning ([#45](https://github.com/aayushbtw/orbit/pull/45)).
- The rules load in three parts, so Claude Code's 10,000-character limit on hook output no longer cuts them ([#48](https://github.com/aayushbtw/orbit/pull/48)).

### Skills

- The vendored pstack skills move to `e1cc031`. Babysit, opening-a-pr and multi-phase-plan have shorter steps ([#47](https://github.com/aayushbtw/orbit/pull/47)).
- The reply links each file it cites or produces by its absolute path ([#48](https://github.com/aayushbtw/orbit/pull/48)).

### CI and tests

- CI runs the Check, the hook, worktree-audit, diagram drift, link, version and T3 grader tests on every push. A flow eval and live T3 lanes record each lead's result ([#40](https://github.com/aayushbtw/orbit/pull/40), [#44](https://github.com/aayushbtw/orbit/pull/44), [#46](https://github.com/aayushbtw/orbit/pull/46), [#73](https://github.com/aayushbtw/orbit/pull/73)).

### Breaking or behavior changes

- The `orchestrate` flow is removed. Program-scale work routes to `/orbit:figure-it-out`. A program already running under `orbit-orchestrate/` loses its playbook, and its `notes.md` stays on disk ([#67](https://github.com/aayushbtw/orbit/pull/67)).
- A seat on another family runs only on providers you list. Nothing falls back to native unasked, and with no `other-family` row you lose the seat that orbit picked for you before. A list that ends with `inherit` still runs the session-family seat for panels ([#51](https://github.com/aayushbtw/orbit/pull/51)).
- `/orbit:setup` recommends no to a native verifier fallback. With no, the lead asks you or holds the PR when every listed verifier fails ([#51](https://github.com/aayushbtw/orbit/pull/51)).
- A `verifier` row that reads `other-family` loses the automatic native verifier. The lead asks you instead, until you rerun `/orbit:setup` and answer yes ([#51](https://github.com/aayushbtw/orbit/pull/51)).
- In T3 Code with `delegate_task`, children that need their own checkout and each autopilot owner's build round run as T3 child threads ([#61](https://github.com/aayushbtw/orbit/pull/61)).
- In T3 Code with `delegate_task` off, owners run one at a time, and the autopilot tick cannot fire meanwhile ([#61](https://github.com/aayushbtw/orbit/pull/61)).
- gitops no longer waits up to 120 s. It reads PR status once with `watch-pr --once` ([#52](https://github.com/aayushbtw/orbit/pull/52)).
- "Wait on CI" now runs babysit in `drive` mode ([#52](https://github.com/aayushbtw/orbit/pull/52)).

### Known limits

- Grok as a lead is unproven. Its live runs stopped on the provider's usage quota in testing ([#73](https://github.com/aayushbtw/orbit/pull/73)).
- On the Claude and Codex leads, each live scenario has one graded passing run, so a result that passes only some of the time would not show ([#73](https://github.com/aayushbtw/orbit/pull/73)).
- Auto-update is off for third-party marketplaces, so orbit updates when you run `claude plugin update orbit@orbit` or turn auto-update on, as the [README](README.md#install) says.
