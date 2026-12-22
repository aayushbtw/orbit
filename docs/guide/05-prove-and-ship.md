# Prove it works, then ship

A change is not done when it compiles or when its tests pass. Before a change lands, Shipping hands it to an agent that did not write the code, has it run the change like a user, and lands only what passes.

## Passing tests are not a verdict

The agent that wrote a change usually wrote its tests too, so both share the same assumptions. Green CI and an approving bot review are not verdicts either, because neither runs the change as a user would. Only a verdict from an independent verifier counts.

## From a built change to a landed one

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../diagrams/guide-ship-dark.svg">
  <img alt="A built change goes through Opening a PR. Under Land pr, the branch opens as a PR. Under Land main, the branch stays local. A dashed line right after that marks where a task stops when you said don't ship, and /ship resumes from there. Past the line, Babysit drives a PR to merge-ready, and both paths reach the advisor's diff review. A blocking finding gets a fix first. Then a fresh verifier runs the change. On PASS or PASS+NOTES the change lands. On FAIL nothing lands, and the reply carries a repro." src="../diagrams/guide-ship-light.svg">
</picture>

Every change ends in Opening a PR, which runs `/deslop` and `/no-comments` and formats the title and body. What happens next depends on the `Land` line in your project's Workflow block.

- **Land `pr`.** gitops pushes `<type>/<slug>` and opens a ready PR, never a draft. Babysit drives it to merge-ready.
- **Land `main`.** The branch stays local until Shipping fast-forwards `<trunk>` to it. Your project's `Check` command stands in for CI.

Without a `Land` line, orbit defaults to `main` and resolves `<trunk>` from your `Trunk` line, `origin/HEAD`, or `main`. See [Build a change](./04-build-a-change.md) for the commits before Opening a PR and [Make orbit fit your project](./08-make-it-fit.md) for the Workflow block.

## The advisor reviews the diff first

Before the verifier runs, the lead briefs the advisor with each PR's diff, the intent, and the project rules for the changed paths. The review runs on the `judgment` model and returns blocking findings for bugs, broken project rules, and missed cases. The lead checks each finding against the code, drops any that do not hold, and runs a fix round for each real one. Under Land `pr`, gitops pushes the fix and Babysit brings the PR back to merge-ready before the verifier spawns.

The review covers only the patch it read and reruns on the delta if the patch changes before landing. Because the advisor reads code and never runs it, its review never replaces the verifier.

## The verifier runs your change like a user

Shipping spawns one fresh `verifier` per PR in its own worktree. Its brief enforces its tool limits. It can run commands and write scratch scripts in `/tmp`, and it cannot edit repo files, commit, or push. It never uses T3's shared preview browser and drives UIs through a headless browser instead. If the verifier cannot prove its checkout is separate from the lead's checkout, the task worktree, and the project root, it falls back to a read-only `git archive` export under `/tmp` rather than moving HEAD.

When the `verifier` row is `other-family` or `other-family, inherit`, the verifier runs on a provider you listed in `/setup`. If every listed provider fails, the lead asks before running a native verifier, or holds the PR when no one can answer. Setting `other-family, inherit` allows the native fallback without asking.

The verifier receives the head SHA, the parent SHA, the intent, the changed paths, the verification skill, and any part of your `Check` command that CI does not run on the PR. It runs the change at the head, then runs the same user steps at the parent to compare the two outputs. It runs the `Check` parts once, at the head. If one fails there, it runs that part at the parent too, and a failure that the parent shares is a note, not a `FAIL`. Under Land `main` the lead runs `Check` itself before the push, so the verifier gets no part of it. A PR review is the exception. The lead does not run `Check` there, so the verifier gets the parts that CI did not run, whatever the Land line says.

The verifier returns one of four verdicts:

- `PASS`. The change matches its intent.
- `PASS+NOTES`. It passes, and the reply lists parts that could not run.
- `FAIL`. It broke, the run was inconclusive, or it drove the wrong flow. The reply includes the smallest repro.
- `BLOCKED`. The verifier could not run the change or prove a separate checkout. The PR holds until the block is cleared.

Under Land `pr`, gitops posts the verdict on the PR with the SHA and patch-id. Under Land `main`, the verdict goes in the reply.

## Give the verifier a way to drive your app

Without a project skill, the verifier falls back to orbit's `control-ui` or `control-cli` skill and builds a driver script on the spot. Run this once to save that work for every future change:

```text
/create-verification-skill
```

The lead inspects the repo, asks only what it cannot observe, and writes the skill to your configured `Verification skill` path, or to `.agents/skills/verify-<app>/` by default (using `.claude/skills/verify-<app>/` if the repo already keeps its skills there). Its `SKILL.md` defines **Launch**, **Doctor**, **Drive**, **Evidence**, **Cleanup**, and **Helpers**, alongside a `features/` map with one file per user-facing feature. The lead runs the new skill once end to end before handing it over.

When your app changes, run `/maintain-verification-skill` to update the map against live runs. It edits only the verification skill folder and reports broken features as bugs instead of rewriting them out of the map.

## Check a number before you report it

Measured speedups can mislead when requests fail fast or build flags differ. Before reporting or acting on a benchmark, the lead runs the `benchmark-checklist` skill and answers its seven questions with evidence. The PR body carries one primary number, and the raw runs go in a linked file.

## Babysit drives a PR to merge-ready

Opening a PR does not start Babysit automatically, so the lead can finish building a stack first. When a task ships by default, or when you ask on an open PR, Babysit declares a mode before reading the PR:

- `drive` loops until the PR is merge-ready ("babysit this", "get it green", "wait on CI").
- `threads-only` answers review comments and touches nothing else.
- `check` runs one status pass and reports back.

Babysit clears one PR at a time. It handles conflicts first, then review threads, then CI. It reports conflicts instead of rebasing or force-pushing, reruns a flake once, and commits only fixes for the diff's own failures. Under Land `main` there is no PR to watch, so it stops.

In `drive` mode, the lead reads the PR with `pull_request_read` and assigns `READY`, `BLOCKER`, `WAIT`, `COMPLETE`, or `CLOSED`. Failed checks go to `ci_logs`. While checks, reviews, or an external merge are pending, the lead calls `watch_pull_request` and ends its turn until T3 wakes the thread. The lead unwatches each PR before handing back. Subagents never watch PRs.

## Read bot reviews with suspicion

Automated reviewers catch real bugs and also file noise. Babysit triages each comment against the code as `fix`, `dismiss`, or `ask`. Real bugs get fixed in the lowest PR that owns the code, and noise gets a reply explaining why it does not apply. Findings about security, auth, billing, data, or migrations are never dismissed on the lead's own call.

## Shipping lands only the verified run

Shipping verifies each PR, then walks up from the lowest unmerged PR and stops at the first one without `PASS` or `PASS+NOTES`. Everything below that point is the verified run, and its top PR is the ceiling. Verified PRs above an unverified one wait.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../diagrams/guide-stack-dark.svg">
  <img alt="A stack of four PRs, PR 1 at the bottom. PR 1 passed and PR 2 passed with notes, so they form the run and land bottom-up, with PR 2 as the ceiling. PR 3 failed. PR 4 passed but waits, because it needs PR 3 under it." src="../diagrams/guide-stack-light.svg">
</picture>

Before trusting an older verdict after a rebase, Shipping compares `git patch-id` at the verdict SHA with the current head. It then merges bottom-up through `pull_request_merge` with method `squash` unless your `Land` line sets another method. After each merge, it reads the PR back to confirm the PR merged rather than queued. Under Land `main`, gitops rebases each branch onto `origin/<trunk>`, runs `Check`, and pushes `HEAD:<trunk>` one branch at a time with no force-push. Once a branch lands, Shipping removes the verifier and owner worktrees and any fully landed branches. Dirty worktrees stay intact, and the reply names them.

## Land later with /ship

Include "don't ship" or "I'll land it" in your prompt to stop at the PR or local branch. When you are ready to verify and land it, run `/ship`. For the full command list, see [Every command](../usage.md#every-command).

Next: [Work while you're away](./06-hands-off.md)
