# Make orbit fit your project

Orbit defaults to a [Vite+](https://viteplus.dev) project that lands changes straight onto `<trunk>`. When your project differs, record the differences once in config files that the lead and its subagents load automatically.

## Write the differences in a Workflow block

Chat instructions last one session and reach subagents only if copied into their briefs. A `## Workflow` block in the project's `AGENTS.md` applies to every task. You can scaffold one with `orbit init` (add `--config` to also create `.orbit/config.json`) or start from [`plugin/skills/setup/workflow-block.md`](../../plugin/skills/setup/workflow-block.md).

Without a block, orbit uses these defaults:

- **Check.** `vpr check`, then `vpr build` and `vpr test` if those scripts exist.
- **Land.** `main`, which works in a branch off `origin/<trunk>` and fast-forwards `<trunk>` on ship.
- **Trunk.** Resolved from `origin/HEAD`, then `git ls-remote --symref origin HEAD`, then `main`.
- **Verification skill.** Searched in `.agents/skills/verify-*/`, then `.claude/skills/verify-*/`, then root-level `.*/skills/verify-*/` and `skills/verify-*/` folders. Falls back to `control-ui` or `control-cli`.
- **Review.** `/interrogate` runs before shipping when a design is contested.
- **Parallel.** At most 4 build, test, or run agents at once. Read-only agents do not count.
- **Models.** Every role inherits the session model, with prose and hardest code units tiered to `judgment` and other code units to `code`.

List only what differs from the defaults:

```md
## Workflow

- Check: `vpr check`, `vpr test`, then `vpr e2e`.
- Land: `pr`, rebase merge.
- Trunk: `develop`.
- Verification skill: `tools/verify-app/`.
- Before code: `src/db/: docs/migrations.md`; `src/ui/: docs/components.md`
- Review also checks: `docs/security.md`.

### Models

| Task | Use for | Model | Effort |
| --- | --- | --- | --- |
| `migrations` | Schema changes and data migrations under `src/db/` | claudeAgent/claude-opus-5-6 | high |
| `ui-copy` | Text and style edits inside one component | claudeAgent/claude-sonnet-5-6 | low |
| `code` | | claudeAgent/claude-sonnet-5-6 | |
```

`Before code` entries are copied verbatim into every matching code delegate's brief and passed to `/interrogate`. `Review also checks` is read during planning and diff reviews.

Every provider loads orbit the same way. `orbit setup` and `orbit hosts sync` write a marked block into each host's user-wide instructions file so the lead loads the `rules` skill before its first reply. Your own project instructions stay untouched, and the Workflow block adjusts only this repo.

## Route work by work type

Model routing checks three sources in order. Project `.orbit/config.json` comes first, then project `AGENTS.md` `### Models`, then the active user profile in `~/.config/orbit/config.json`. Manage user profiles and settings with `orbit models` and `orbit profile` (see [Orbit CLI](../cli.md)). An empty cell or missing row falls through to the next source, then to orbit's defaults.

A `### Models` table defines custom work types alongside orbit's built-in roles (`gitops`, `verifier`, `advisor`, `judgment`, `code`, `other-family`) and custom panel rows (`interrogate`, `arena`):

```md
### Models

| Task | Use for | Model | Effort |
| --- | --- | --- | --- |
| `shader-math` | Shader and camera math, render bugs | claudeAgent/claude-opus-5-6 | high, xhigh after 2 failed tries |
| `data-tuning` | Item and enemy data, input maps | claudeAgent/claude-sonnet-5-6 | low |
| `interrogate` | | judgment, codex/gpt-6.2-sol@high | |
| `arena` | | judgment, code, judge = other-family | |
```

- **Task** names a role, a panel slot, or a custom work type in kebab case.
- **Use for** describes what work matches the row. Row order breaks ties, so place narrow rows above broad ones.
- **Model** is `inherit` or a `<providerInstanceId>/<model>` target. On `judgment` it may also be a comma-separated list of models, where `<providerInstanceId>/<model>` entries may append `@<effort>`. Read-only steps run every listed model in parallel, and writing steps use the first. On `other-family` it is an ordered list of providers or targets tried in order for one seat. On `interrogate` and `arena` it is a comma-separated list of seats (`role`, `other-family`, or `<provider>/<model>[@effort]`), with `judge = <seat>` for arena's judge.
- **Effort** is `low`, `medium`, `high`, `xhigh`, `max`, or a value the target model supports. Leave it empty on `interrogate` and `arena`, where each seat takes `@<effort>`.

### See which row a spawn takes

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../diagrams/guide-models-dark.svg">
  <img alt="The lead asks three questions before each spawn, with a fallback when every answer is no. If the step picks its own model or effort, such as recall at low effort or the trail reviewer's tier, the spawn keeps it. Else, if the spawn names a role (gitops, verifier, advisor, judgment, code or other-family), it takes that role's row, where an empty cell falls through to the user file, else the default. Else, if a work type fits the poteto-agent unit, it takes that work type's row, which can step up after n failed tries. Else the lead tiers by difficulty, with the hardest change or prose on judgment and the rest on code, and when the project has work types the reply names the unit so you can add a row." src="../diagrams/guide-models-light.svg">
</picture>

1. Steps that set their own model or effort keep it, such as `/recall` fan-out or the `show-me-your-work` trail reviewer.
2. Spawns that name a role take that role's row. Panels always use their role or panel rows and never take a work type. `comment-sicko` takes no row and runs on `inherit`.
3. Any other `poteto-agent` unit takes the first work type whose `Use for` matches. If a unit fits two types, the lead splits it when each part verifies on its own, else runs it as the harder type.
4. Units that fit no work type tier by difficulty. Prose and the hardest code changes go to `judgment` (using the first entry when `judgment` is a list), and the rest go to `code`. When work types exist, the reply names unmatched units so you can add a row.

Rows apply to subagents only, not the lead's own thread model. Each brief and todo item records its resolved row as `Work type: <name>` or `Role: <role>`.

### Set an exact effort, with a step up

A filled Effort cell is passed as written, except on `judgment` where an entry's `@<effort>` overrides the row's Effort cell. When empty, `gitops`, `verifier`, `advisor`, and `comment-sicko` keep their agent file defaults, while other spawns pick `high` for judgment work, `medium` for code edits, and `low` only for edits with no logic.

Work-type Model and Effort cells can add `, <value> after <n> failed tries`. A failed try is a delegate that fails review or checks, crashes, or returns nothing. Parallel bakeoffs count no tries, and split units start at zero. If a spawn's model is unavailable or rate-limited, the lead retries once on the session model and notes the fallback in the reply. See [Run a row on another provider](../t3-code.md#run-a-row-on-another-provider) for cross-provider target routing.

### Give the panels a second family in T3 Code

Under the defaults, `judgment` and `code` both inherit the session model, so two-model panels lose diversity. Setting `code` to another model, or giving `judgment` a list of models, adds diversity. Setting `other-family` fills one seat on a different model family across five places, namely arena's judge, interrogate's second adversary, the `show-me-your-work` trail reviewer, the `autopilot-full` audit seat, and the verifier when its row asks for it.

```md
| `other-family` | | codex, gemini | |
```

`/setup` writes `other-family` to `~/.config/orbit/config.json` via `orbit models set`. It recommends the first three enabled providers in the order Codex, Muse, Gemini, then Grok. Each seat skips the lead's own family and tries at most three listed providers in order as fallbacks. Add a trailing `inherit` to fall back to the lead's family if all listed providers fail. Otherwise, the seat is skipped and reported.

The `verifier` row controls its own fallback. Setting `verifier` to `other-family` asks you (or holds the PR) when every listed provider fails, while `other-family, inherit` falls back to a native verifier without asking. See [Provider selection](../t3-code.md#provider-selection) for family-check rules.

## Put folder rules next to the code

Put folder-specific rules in an `AGENTS.md` inside that folder, such as `src/payments/AGENTS.md`. The lead reads matching ancestor files and `.claude/rules/` path rules before editing or reviewing. Use `Before code` in the root Workflow block when every code delegate under a path must load a file.

## Fix a repeated mistake with /correct

Chat corrections fade after one session. Run `/correct <mistake>` (or `/correct` with no argument to scan recent commits and reviews) to add a permanent guard at the highest level that works:

1. Architecture that removes the bad pattern.
2. A type or lint rule that fails with the replacement name.
3. A test that reproduces and blocks the mistake.
4. One line in the nearest `AGENTS.md`, for judgment calls only.

For the first three levels, the lead proves the guard fails against the bad code first. It tracks prose-only rules in a "Mistakes made before" table and promotes any repeat to code or tests.

## Learn from a session with /reflect and /automate-me

`/reflect` reads this thread's T3 activity and its child threads' activity, with local transcripts only as fallback when T3 activity tools are absent. It extracts durable lessons into Accepted skill edits, Rejected items, and `/correct` Backlog candidates, and waits for your approval before editing any skill in its source repo.

`/automate-me` mines this project's recent T3 activity in parallel slices, with local transcripts only as fallback. It asks a few clarifying questions and writes a personal `<handle>-mode` skill in `.claude/skills/` or `~/.claude/skills/`. Repeat runs mine only history since the skill last changed.

## Copy gitignored files into each worktree

A fresh worktree holds only tracked files. When your `Check` command needs a gitignored file such as `.env.local`, the lead copies it once from the project root by absolute path.

## Clean up old worktrees

When a change lands, Shipping removes verifier and owner worktrees and deletes fully landed branches. Dirty worktrees and the thread's bound worktree stay intact. Run `/worktree-cleanup` to audit abandoned worktrees, reclaim disk space, and optionally prune stale iOS simulators. It pauses for confirmation on active sessions or uncommitted tracked edits and preserves branch refs.

## Keep orbit up to date

Run `orbit update` to upgrade to a newer release, as [Update](../usage.md#update) describes.

Back to the [guide index](./README.md)
