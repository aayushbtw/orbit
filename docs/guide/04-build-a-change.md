# Build a change

Once the design is settled, the feature, bug, refactor, perf, hillclimb, and `/figure-it-out` flows pass through the gates below. [Start a task](./01-start-a-task.md#the-todo-list-is-the-playbook) shows the whole run in one diagram.

```text
/start add CSV export to the reports page. the JSON endpoint keeps its current response, and the parser lands before the UI.
```

## Give each change its own worktree

Before the first edit, the lead calls `t3_worktree_handoff` to move into a new worktree on `<type>/<slug>`, where `<type>` is `feat`, `fix`, `refactor`, or `perf`. It runs `vp install` when a lockfile exists and copies needed gitignored files from the project root ([Copy gitignored files into each worktree](./08-make-it-fit.md#copy-gitignored-files-into-each-worktree)).

The lead reuses a clean existing worktree and creates a fresh one if the current worktree holds unrelated work or is broken. Shipping removes temporary worktrees after landing, and `/worktree-cleanup` prunes abandoned ones.

## Read the project guidance

Before editing or reviewing, the lead reads `AGENTS.md` or `CLAUDE.md` files for the paths in scope and their ancestors, matching `.claude/rules/` files, `Before code` entries, and `Review also checks` sources.

For non-empirical forks, the lead briefs the advisor, acts on its pick, and tells you how to override it. Shipping also has the advisor review each PR diff ([Prove it works, then ship](./05-prove-and-ship.md#the-advisor-reviews-the-diff-first)).

## Keep the author and the reviewer apart

The delegate gate separates writing from review. The lead plans, reviews, and verifies. A fresh `poteto-agent` writes each unit.

Each brief carries the worktree path, file paths, named data shape, target behavior, check command, and verbatim `Before code` entries. `poteto-agent` reads `playbook/SKILL.md` and `rules-shared.md` in full. It skips `rules.md` because those rules belong to the lead. It writes the unit, runs its check, and reports changed paths without committing.

The lead reviews the diff, confirms changed paths match the brief, runs the check, and has `gitops` commit by path. Fix rounds go to a fresh delegate. There is one exception. When a review finding names the exact change in files already in the diff and needs no new test or design choice, the lead makes that small fix itself and `gitops` commits it.

Each delegate runs on the matching work type from your `Models` table ([Route work by work type](./08-make-it-fit.md#route-work-by-work-type)), or tiers by difficulty between `judgment` and `code` when no work type fits. Independent units with disjoint files, arena runners, and parallel hillclimb or figure-it-out attempts run in parallel up to the Parallel cap of 4 ([Make orbit fit your project](./08-make-it-fit.md#write-the-differences-in-a-workflow-block)). Each parallel delegate runs in its own worktree via `delegate_task` and commits there, and `gitops` cherry-picks kept commits onto the task branch.

Every delegate brief states that it runs on your machine, not a VM. Apps run headless or windowless when allowed and never take focus or play sound without consent.

## Build in small units with ordered commits

Before fanning out, the feature flow writes a four-item throughput checkpoint covering blockers, parallel workstreams, shared mutable state, and the smallest safe split.

Each unit ends in a check and a `type(scope): subject` commit from `gitops`. Fixes for an unpushed unit fold in with `--fixup` and `--autosquash` before Shipping. In bug fixes with a cheap local test path, the failing reproduction lands before the fix.

## Clean the diff before anyone reads it

Opening a PR runs three cleanup passes, and the lead makes those cleanup edits itself:

- **`/deslop`** removes AI code slop such as redundant checks on trusted paths, unnecessary `any` casts, and deep nesting.
- **`/no-comments`** spawns Comment Sicko to strip comments outside a short keep list, flag excused surprises, and offer to encode claimed constraints as types, checks, tests, or lints.
- **`/unslop`** strips AI writing tells from titles, PR bodies, commit messages, and docs after `/technical-writing`.

## Follow the stack rules for TypeScript

Before writing `.ts` or `.tsx` code, the lead and its delegates read the index in [`typescript-best-practices`](../../plugin/skills/typescript-best-practices/SKILL.md) and open the matching rules.

Those rules require discriminated unions on `kind`, branded primitives such as IDs, `unknown` for external data parsed into domain types, `never` checks in default arms, and no unvalidated `as` casts.

Next: [Prove it works, then ship](./05-prove-and-ship.md)
