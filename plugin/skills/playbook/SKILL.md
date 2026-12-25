---
name: playbook
description: Run the standard flow for a task type
argument-hint: investigate | bug | feature | refactor | prototype | perf | hillclimb | autopilot-full | autopilot-stack | multi-phase-plan | opening-a-pr | babysit | review | shipping
---
Task type: $ARGUMENTS

Find the task type in **Playbooks** below and read `playbooks/<file>.md` whole before you open any project file other than a plan, spec or issue file the goal names, never in the same turn, because its first steps say who reads the code. Follow only it, with Principles and Stack rules. That path and the paths in `playbooks/*.md` are relative to this skill's directory, the folder that holds this file. Check and Land come from the Workflow block in the project's AGENTS.md (or CLAUDE.md). Each playbook opens with its stance and ends with its **Reply:**, the content the task reports.

Bundled skills live at `../<name>/SKILL.md` from this file, so put this file's real path (`realpath`, inside `<orbit-plugin>/skills/playbook/`) in every `poteto-agent` prompt. A symlinked skill path would send the delegate's `../../rules-shared.md` outside orbit's plugin folder.

**Waivers.** A waiver the user gave the task (`no commit`, `no subagents`, `just testing`, `quick check`, `skip e2e`) stays active until the user lifts it. It outranks the default action of every nested playbook, gate, cleanup step and worktree continuation, **Ship by default** in Opening a PR included. Each waiver skips only its own actions:
- `no commit` skips gitops commits, the PR and Shipping.
- `just testing` or `quick check` skips the commit, the PR and Shipping. The Delegate gate still runs unless `no subagents` is also active.
- `no subagents` lets you edit directly, with no `poteto-agent` or `gitops` spawn, so you make gitops's commits and PR calls yourself per `../../agents/gitops.md`. It never lets you verify your own change. Shipping stops at the PR or branch, and the reply says no verifier ran.
- `skip e2e` skips the end-to-end run only.

A more specific instruction, in the same message or a later one, permits the action it names and lifts only that part of the waiver. "just testing, commit each unit, no PR" commits each unit, and still opens no PR and ships nothing. Carry every active waiver verbatim in the `t3_worktree_handoff` `continuationPrompt` and in every subagent or `delegate_task` brief.

**Trunk** is the project's default branch. Resolve it once per task, in this order, and stop at the first that resolves:
1. The `Trunk: <branch>` line in the project's Workflow block.
2. `git symbolic-ref --short refs/remotes/origin/HEAD`, which prints `origin/<trunk>`.
3. The branch that `git ls-remote --symref origin HEAD` names, for a clone where `origin/HEAD` is not set.
4. `main`.

Every `<trunk>` and `origin/<trunk>` in orbit names that branch. Land `main` stays the name of the Land mode that lands directly onto `<trunk>`.

**Verification skill** is the project's `verify-*` skill. Resolve it in this order, and stop at the first that resolves:
1. The `Verification skill: <path>` line in the project's Workflow block, pointing to the skill's `SKILL.md` or its directory. If that path is missing on disk, report the missing configured path in the reply instead of falling back silently.
2. `.agents/skills/verify-*/SKILL.md`, the provider-neutral shared project skills directory.
3. `.claude/skills/verify-*/SKILL.md`, which existing projects use.
4. A root-level `.*/skills/verify-*/SKILL.md` or `skills/verify-*/SKILL.md`. Never search `*/skills/verify-*` recursively, so `node_modules` and vendored trees are skipped.

Search the task worktree first, then the project root, because an untracked verification skill may exist only in the main checkout. When several candidates match at the same level, ask which one during maintenance, and pick the one that matches the changed surface during bug reproduction and Shipping. When none resolves, use `../control-ui/SKILL.md` (UI) or `../control-cli/SKILL.md` (CLI or TUI).

**Trace briefs.** When a step says to spawn the trace, send read-only `Agent` calls with `subagent_type: "general-purpose"`, not `poteto-agent`, and `run_in_background: false`, on the `judgment` model that `/how` uses (rules.md Workflow Defaults, Models). Send one call per independent question and per entry when that row lists several, in parallel in one message. Each brief starts with the `worker.md` line (rules.md Non-negotiables), gives the checkout's absolute path, says "read the code only, with no edits, builds, tests or probe scripts, and stop once each question has its answer", and asks for the conclusion, a `file:line` for every claim and only the lines that prove it. After the traces return, check `git status --short`, then open only the cited lines you rely on and those that settle a point where two traces disagree. Reuse a trace or `/how` report already in this thread, from an earlier flow too, and spawn only for what it misses. Code you read yourself is no reason to skip the spawn. Trace it yourself only when the answer sits in one file you can already name, a `no subagents` waiver is active, or you have neither a subagent tool nor `delegate_task`.

Every flow except `investigate`, `prototype`, `multi-phase-plan`, `opening-a-pr`, `babysit`, `review` and `shipping` has these gates. In `autopilot-full` and `autopilot-stack` the root writes no code, so only its owners run them, each through its own flow:
- **Worktree gate**, before the first edit: call `t3_worktree_handoff` with `branch` set to `<type>/<slug>`, `baseRef` set to `<trunk>` and `startFromOrigin: true`, as the host adapter's Worktree gate row says (rules.md Delegation, **Host tools.**), so parallel sessions never share a checkout. When its result's `startedFromOrigin` is false, run `git fetch origin` and `git rebase origin/<trunk>` in the new worktree before the first edit. `<type>` is the commit type of the change (`feat`, `fix`, `refactor`, `perf`), and Opening a PR opens the PR from that branch. hillclimb and figure-it-out runs take the commit type of what they change (`perf` for a perf metric, else `feat`, `fix` or `refactor`). Skip the gate when `t3_worktree_status` shows the thread already bound to a worktree on this task's branch, unless it is dirty with unrelated work or snarled. Don't skip it when the bound worktree is on another task's branch, as when a thread that opened one PR starts its next sequential PR. A bound thread cannot hand off again, because `t3_worktree_handoff` fails once the thread has a worktree. So in all three cases make the fresh worktree with `git worktree add <path> -b <type>/<new-slug> origin/<trunk>` after `git fetch origin`, and work there by absolute path, as the host adapter's Worktree gate row says. Never switch branches in place in a bound worktree, because T3 keeps the directory named for the earlier task and reports the new branch for the thread's settled children. Dirty with unrelated work: save the task's patch, make the fresh worktree, and apply the patch there. Snarled worktree: make the fresh worktree and redo minimally. Another task's branch: make the fresh worktree, which starts off `origin/<trunk>` like any fresh one. Shipping step 7 removes a task's leftover worktrees and branch once it lands, and `/worktree-cleanup` prunes abandoned ones. If `<type>/<slug>` already exists locally or on `origin`, pick a new slug. In the new worktree, install dependencies when the project has a lockfile (`vp install`). When it lacks a gitignored file the Check needs, such as `.env*`, copy that file in once from the project root by absolute path.
- **Delegate gate**: you plan, review and verify. A fresh `poteto-agent` writes the code, one verifiable unit per delegate. Brief each with this file's absolute path, the absolute worktree path, the file paths, every `Before code` entry from the project's Workflow block whose path holds one of those files, the named data shape, the behavior to reach or hold, and the check that proves it. Copy the entries verbatim. Each brief also carries this line verbatim, "You run on the user's machine, not a VM. Run the app headless or windowless when the project allows it, and never open a window that takes focus or plays sound unless the user agreed." A prose unit's brief also gives the absolute paths of `../unslop/SKILL.md` and `../technical-writing/SKILL.md`, for the delegate to read before it writes. Each delegate runs on its unit's work type, the row whose Use for fits the unit, from the project and user-wide tables in rules.md Workflow Defaults, Models. Before the first brief, list the work types with `orbit models list --json`, the rows whose `kind` is `work-type`, or read them from those tables when `orbit` is not on PATH. Match each unit against every row's Use for. For the row it fits, run `orbit models resolve code --work-type <name> --json` and spawn the delegate on the target and effort it returns. A unit that edits skill, rule, agent or playbook markdown, orbit's own or a project's agent instructions, is behavioral specification, not prose, because it changes what an agent does. It fits a prose work type such as `writing` only when that row's Use for names those files or the edit changes wording and no behavior, and otherwise it routes as code. Docs, READMEs, changelogs and PR text that describe behavior stay prose. A unit that fits two work types splits into one unit per type when each part verifies on its own, else it runs as the type of its hardest part. Row order breaks any tie that is left, so the first row that fits wins. A unit that turns out to fit another type is re-briefed under that type, and its try count starts over. With no work types, or none that fits the unit, a prose delegate (docs, written explanations) runs on the `judgment` model and code delegates tier by difficulty. Spawn the delegate for the hardest changes (cross-cutting design, gnarly concurrency, subtle algorithms) on the `judgment` model, whether the task needs judgment on vague intent or is a precisely specified sequence of steps to execute to the letter. Every other delegate, trivial mechanical edits included, goes to the `code` model. The brief and the unit's todo item say `Work type: <name>`, or `Role: judgment` or `Role: code` for a tiered unit. When work types are defined, a tiered unit's line adds `(no work type: <reason>)`, the one-line reason no row's Use for fits it, and your reply names each such unit, so the project can add a row. A unit that fits a work type whose target this run cannot reach, such as another provider when no child thread is allowed, runs on its role and gives that as its reason. Review its diff, confirm its changed paths match the brief, verify, run `/deslop` over its diff, then have gitops commit that unit by path with the `Cleanup:` line that Opening a PR's **Cleanup gates** names. This is mandatory unless an active `no subagents` waiver lets you edit directly or an active `no commit` waiver skips the commit (**Waivers**). The gain is review separation, not lines saved, so size never skips a first write. A fix round is a fresh delegate with the original brief, every later directive, your findings and the current diff, under the same work type or role. The exception is a small review-finding fix. You make that fix yourself, and gitops commits it by path. A fix is small when the finding names the exact change, it touches only files already in the diff, and it needs no new test or design choice. Every other fix round, and every first write, keeps the gate. Each delegate whose work on the unit fails your review or the check, or that crashes or returns nothing, is one failed try toward its work type's `after <n> failed tries`, so the unit's todo item also carries its try count. Each part of a split unit starts at zero tries. Opening a PR's cleanup fixes are yours to make. Units that share a file run one at a time, each committed before the next delegate starts. Two kinds of parallel delegates are the exception. Units the throughput checkpoint (feature step 3) marks independent, with disjoint files, run in parallel and count tries as above. Hillclimb, figure-it-out and arena fan-out run in parallel and count no tries. Both run under the Parallel cap (rules.md Workflow Defaults). Spawn each parallel delegate per the host adapter's Where a child runs section (rules.md Delegation, **Host tools.**), and brief it with that worktree, not the task's. The delegate commits its own unit by path in its checkout and reports the SHA, because only that child writes its worktree. You review each with `git show <sha>`, and gitops cherry-picks each unit or attempt you keep onto the task branch before you settle the child. A later fix runs in the task worktree. You make it yourself where this gate makes it yours, and every other fix runs as a native delegate, never in a new child thread unless the unit's Models row names another provider (the host adapter's A cell that names a provider).
- **Opening a PR gate**, the last step: run **Opening a PR** (`/playbook opening-a-pr`). A change never reaches a PR, or a branch ready to ship, without it. Every task runs its own `/playbook opening-a-pr` with the Skill tool, also inside a loop over many tasks. Its **Cleanup gates** run even when you track the list silently. An active waiver skips the parts of it that the waiver names (**Waivers**).

## Principles

Read the leaf skill in full for any principle you apply. Each entry names when it applies. Each leaf is the **principle-<title>** skill, with the title in kebab case, hyphens kept and other punctuation dropped, unless the entry gives its name.

**Core**

- **Laziness Protocol.** Refactoring, sizing a diff, or tempted to add abstractions, layers, or signal threading. Bias to deletion and the smallest change that solves the problem.
- **Foundational Thinking.** Before writing logic: core types and data structures, scaffold-vs-feature sequencing, what concurrent actors share.
- **Redesign from First Principles.** Integrating a new requirement into an existing design. Redesign as if it had been foundational from day one.
- **Attack the Premise.** Two or more fixes that share one premise have failed the same gate. Write the premise down and test it directly before you write another fix that assumes it.
- **Subtract Before You Add.** Sequencing an addition, refactor, or rewrite. Remove dead weight first, then build on the simpler base.
- **Minimize Reader Load.** Reviewing or shaping code that's hard to trace. Count layers and hidden state, collapse one-caller wrappers, shrink mutable scope.
- **Outcome-Oriented Execution.** Planned rewrites and migrations with explicit phase boundaries. Converge on the target architecture, don't preserve throwaway compatibility states.
- **Experience First.** Product, UX, or feature-scope tradeoffs. Choose user delight over implementation convenience.
- **Exhaust the Design Space.** A novel interaction or architectural decision with no precedent. Build 2-3 competing prototypes and compare before committing.
- **Build the Lever.** Any non-trivial work. Build the tool that does or proves it (codemod, script, generator), not by hand. The tool is the artifact a reviewer reruns.

**Architecture**

- **Model the Domain.** Writing stateful logic, or code that branches a lot or repeats a shape assumption across files. Encode the domain in a structure (state machine, typed model, table or registry, reducer, boundary, the right collection) instead of scattered conditionals.
- **Boundary Discipline.** Wiring validation, error handling, or framework adapters. Guards at system boundaries, trust internal types, keep business logic pure.
- **Type System Discipline.** Designing types or a signature in any typed language. Make illegal states unrepresentable, brand primitives, parse external data at boundaries.
- **Make Operations Idempotent.** Designing commands, lifecycle steps, or loops that run amid crashes and retries. Converge to the same end state.
- **Migrate Callers Then Delete Legacy APIs.** Introducing a new internal API while old callers exist. Migrate and delete in one wave.
- **Separate Before Serializing Shared State.** Concurrent actors might write the same file, branch, key, or object. Eliminate the sharing first.

**Verification**

- **Prove It Works.** After a task, before declaring done. Verify against the real artifact, not a proxy or "it compiles".
- **Fix Root Causes.** Debugging. Trace each symptom back to the first place the system went wrong and fix it there. A guard is a fix only when the state it handles is legitimate.
- **Sequence Work into Verifiable Units** (**principle-sequence-verifiable-units**). Multi-step work (sweeps, migrations, runs of similar edits) and how you stack commits and PRs. Break work into small units that each end in a check, verify each before the next, and order delivery so the sequence proves itself.
- **Test Behavior, Not Implementation.** Writing, changing, or keeping a test. Assert what the code's users can observe, so the test fails when that behavior breaks and keeps passing when only the internals change.
- **Explain the Number.** Apply before you measure, and before you trust, report, or act on a number you measured (a speedup, a regression, a throughput, a latency, or an eval result). Find what limits it, and rule out that it measured something other than the work you think.

**Delegation**

- **Guard the Context Window.** Context fills up: large outputs, long files, repeated reads, fan-out planning. Route bulk to subagents, keep summaries in the main thread.
- **Never Block on the Human.** Tempted to ask "should I do X?" on reversible work. Proceed, present the result, let the human course-correct.

**Meta**

- **Encode Lessons in Structure.** You catch yourself writing the same instruction a second time. Encode it as a lint, metadata flag, runtime check, or script instead of more text.

## Stack rules

Before editing or reviewing, read the project instructions for the paths in scope, including applicable AGENTS.md or CLAUDE.md files in those directories and their ancestors and .claude/rules files whose paths match. Read the Workflow block’s matching Before code entries. When reviewing, also read its matching Review also checks entries.

Before writing code that matches a line below, read its index, then open only the rule files that apply:
- `.ts` or `.tsx`: `../typescript-best-practices/SKILL.md`.

## Playbooks

- `investigate`, `playbooks/investigation.md`. Read-only question: how does X work, why was Y built this way, are we sure about Z, should we do X or Y.
- `bug`, `playbooks/bug-fix.md`. A reported defect to reproduce, root-cause, and fix with runtime evidence.
- `feature`, `playbooks/feature.md`. New or changed behavior, built from a named data shape.
- `refactor`, `playbooks/refactoring.md`. A behavior-preserving change to structure or shape (rename, extract, inline, dedupe, move).
- `prototype`, `playbooks/prototype.md`. A throwaway sketch to make a design or behavioral decision cheaply, or to settle an empirical fork by observing it instead of asking the human ("prototype", "mock it up", "try this layout", "sketch it to decide").
- `perf`, `playbooks/perf-issue.md`. A measured slowness to trace and improve against a baseline.
- `hillclimb`, `playbooks/hillclimb.md`. Sustained, scientific improvement of one metric against a target: loop hypotheses with before/after measurement, a decision log, and one commit per accepted win. Distinct from `perf`, which is a one-off fix.
- `autopilot-full`, `playbooks/autopilot-full.md`. A queue of independent PRs run to merged with full autonomy. The main thread delegates each build, swarm-verifies the patch and lands it ("autopilot this queue", "full autopilot", one-owner-per-PR programs).
- `autopilot-stack`, `playbooks/autopilot-stack.md`. `autopilot-full` without the merge. A queue of PRs built and verified with full autonomy, then handed to the operator to land. A PR stacks only on a PR it builds on ("autopilot-stack", "autopilot, don't merge", "stack them, don't ship", "build the stack, I'll land it").
- `multi-phase-plan`, `playbooks/multi-phase-plan.md`. Work that spans phases or stacked PRs.
- `opening-a-pr`, `playbooks/opening-a-pr.md`. Invoked at the end of every other playbook.
- `babysit`, `playbooks/babysit.md`. Driving a PR or a stack to merge-ready: conflicts, review threads, CI.
- `review`, `playbooks/review.md`. Judging an existing PR or branch, usually someone else's, for whether it is safe to merge ("review PR X", "is PR X safe to merge", "review and merge").
- `shipping`, `playbooks/shipping.md`. The half after Babysit. Independently verifying a green stack, then landing the contiguous verified run bottom-up.
