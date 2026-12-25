# Design before code

The first design a model picks is expensive to undo once code grows around it. These commands compare designs or test them before you build.

## Write the shape as types first

`/architect` settles types, signatures, and module boundaries before any implementation.

```text
/architect a retry policy for the upload client. callers should never see backoff or attempt counts.
```

First it sends subagents to trace the systems the change touches, and reuses any trace already in the thread. Then it sketches two shapes, or runs `/arena` for a large or contested design. Last it picks the shape whose callers need to know least. Orbit runs `/architect` automatically for code that crosses a function boundary and in step 2 of the feature flow.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../diagrams/guide-architect-dark.svg">
  <img alt="Architect's steps left to right. Trace covers every system the change touches. Sketch draws two different shapes. Pick keeps the one callers need to know least about, and the build follows it. A dashed arc from Trace to Build runs arena instead for a large or contested design. A dashed loop from Build back to Sketch redesigns when workarounds repeat." src="../diagrams/guide-architect-light.svg">
</picture>

## Hold a bakeoff with `/arena`

`/arena` runs parallel candidates on the same task, picks the strongest base, and folds the best parts of the losers into it.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../diagrams/guide-arena-dark.svg">
  <img alt="Arena's six phases in order. Frame writes one shared prompt and a rubric. Fan out sends that prompt to two or more parallel candidates, each in its own worktree, with a third only when needed. The lead scores every candidate, and a read-only judge on a different model scores them too when one is available. The lead picks a base, grafts one or two parts from each losing candidate into it, and verifies the result." src="../diagrams/guide-arena-light.svg">
</picture>

```text
/arena the file format for per-project overrides. 4 candidates, because it is hard to migrate later.
```

Arena runs six phases:

- **Frame.** Write one shared prompt and a rubric of 3 to 6 gradeable criteria. Candidates see only the task.
- **Fan out.** Follow a configured `arena` Models row, running one `poteto-agent` per seat at that seat's effort. With no `arena` row, run two candidates in parallel, one on `judgment` and one on `code`, each in its own worktree or scratch directory. A runner seat that names `judgment` uses the first entry when `judgment` is a list.
- **Cross-judge.** Follow the configured `arena` judge seat, using the first entry when it names `judgment`. With no configured judge, one read-only judge scores every candidate on `other-family`, or else the first entry in `judgment` and then `code` that differs from the lead's model. When every candidate matches the lead's model, arena skips the judge ([Give the panels a second family in T3 Code](./08-make-it-fit.md#give-the-panels-a-second-family-in-t3-code)). Configure custom panel rows with `orbit models set` or in `AGENTS.md`.
- **Pick.** The lead reads and scores every candidate against the rubric, compares with the judge, and picks the base easiest to extend without breaking invariants.
- **Graft.** Fold one or two strong parts from losing candidates into the base by hand, or through a fresh `poteto-agent` inside a flow. If candidates converge, skip grafting. If they diverge wildly, reframe and rerun.
- **Verify.** Verify the merged artifact like any other change.

Arena also runs inside `/architect` for large or contested designs and in the feature flow when code admits several valid shapes.

## Spread wide work with `/swarm`

`/swarm` splits a wide job across parallel workers or races them on one brief, and returns one table in chat.

```text
/swarm run the e2e suite at each of the last 6 commits on main. one worker per commit. report which commits fail.
```

Before spawning, swarm declares what done means and picks a shape. Partition gives each worker its own slice. Race sends identical briefs with `first pass`, `rank all`, or `best-of` declared up front. Mix combines both. Workers run on `code` and report `PASS`, `ISSUES`, or `BLOCKED` with evidence. Workers that write run in their own worktrees, while read-only workers run as foreground subagents sharing your checkout. Missing commits or methods trigger one respawn, then a recorded gap.

## Invite a hostile review with `/interrogate`

`/interrogate` sends adversaries to break a change in isolated worktrees. It follows a configured `interrogate` Models row, running one agent per seat at that seat's effort. With no `interrogate` row, it runs one seat on `judgment` and one on `code` (or on `other-family` when configured). Any seat that names `judgment` expands to one adversary per entry in a `judgment` list. Configure `other-family` or custom panel rows via `orbit models set` or `AGENTS.md`.

```text
/interrogate this branch. i think the new cache could serve one user's data to another.
```

A code delegate fixes known issues and failing checks first. Each adversary must prove every finding with a real run, such as a failing test or repro script. The lead reruns each command in that adversary's worktree, keeps failures that break the stated intent, merges shared root causes, and cleans up the worktrees.

The report has six parts:

- **Intent.** The lead's restatement of what the change is for.
- **Fixed first.** Known issues fixed before the audit with their commits, or why that step was skipped.
- **Findings.** Each verified finding with its command, output, intent impact, and adversaries, or "no verified findings".
- **Dropped.** Dropped finding counts per adversary and why each was dropped.
- **Panel.** Provider and model for each seat, or `single-model panel` when both seats used one model.
- **Kept.** Any worktree, branch, or scratch folder kept after cleanup, with the reason.

Interrogate never fixes its own findings. The feature flow runs it before shipping when a design is contested.

## Run the question instead of asking it

When a design fork can be observed by running code, such as layout at phone width or streaming throughput, the lead builds a throwaway prototype instead of asking you. Non-empirical forks go to the advisor first.

```text
/start prototype the settings page as a sidebar and as tabs. screenshot both at phone width.
```

The `prototype` flow names the decision, builds in a scratch directory with no tests or abstractions, puts variants behind one switcher, records screenshots or timings, and recommends one direction. It never runs Opening a PR and never ships.

For the full command list, see [the usage reference](../usage.md#understand-code).

Next: [Build a change](./04-build-a-change.md)
