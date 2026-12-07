# Work while you're away

Orbit has flows that carry a whole queue of changes without you, a planner for multi-PR work, and a decision trail you can inspect when you return. Every flow keeps an independent verifier between the work and `<trunk>`, so nothing lands on an agent's own word.

## Run a queue with an autopilot

Give `/start` a list of independent changes and ask it to autopilot them.

```text
/start autopilot this queue: add retries to the webhook sender, cache the feature flag lookup, delete the unused legacy_sessions table
```

That routes to `autopilot-full`. The lead keeps the queue and starts one owner per ready item in its own worktree. Each owner runs `/start` on its item, opens a PR, and returns the head and proof. The lead babysits the PR and hands fixes back to the owner.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../diagrams/guide-autopilot-dark.svg">
  <img alt="The main thread delegates each item to an owner. The owners build and open PRs. Independent verifiers check the code-ready patches and route findings back to the owners. The main thread merges in autopilot-full and hands the verified PRs to you in autopilot-stack." src="../diagrams/guide-autopilot-light.svg">
</picture>

- **One writer per branch.** Owners log decisions in `$TMPDIR/orbit-autopilot/<slug>/` and commit each finished unit, so a replacement can pick up from the branch and trail.
- **Independent verification gates landing.** Each code-ready patch gets a live check and diff review. Once checks are green and the verdict covers the patch, the lead merges and reads the PR back.

The lead advances the queue as owners finish or PRs change, and a scheduled audit checks unattended trails for stalls. Items you reserve stop at merge-ready. Say stop to cancel running delegates.

## Stack it when you want to land it yourself

When you want to review the work before it merges, or when items build on each other, ask for a stack.

```text
/start build the stack, I'll land it: split the settings page into tabs, add a notifications tab, move billing into its own tab
```

That routes to `autopilot-stack`. It runs the same owners and verification as `autopilot-full`, then stops at verified and hands the PRs to you. Nothing is pushed after handoff without your go.

Independent PRs branch from `<trunk>`. A PR stacks only on a PR it builds on. Whenever the parent branch moves, the owner rebases the child PR onto it. If the restack leaves the patch-id unchanged, the PR keeps its verdict. Run `/ship` to land the stack in order, as [Prove it works, then ship](./05-prove-and-ship.md) describes.

## Plan work that spans many PRs

For a large change, ask for a plan before any code runs.

```text
/start multi-PR plan: move the job queue from Redis to Postgres without dropping in-flight jobs
```

`multi-phase-plan` writes the plan and implements nothing. If the change is small and obvious, it says so and stops. Otherwise it settles open questions with throwaway prototypes or an advisor brief before writing a checklist with one section per PR. Each section names the files, what to build, and the unit, live, and perf checks that prove it. PRs that change an interaction wait for your review before merging. On your go, the plan runs under `autopilot-full` or `autopilot-stack`.

## When no flow fits, orbit designs one

A large migration or unattended run goes to `/figure-it-out`, and `/start` routes it there too.

```text
/figure-it-out migrate every date helper in the web app from moment to date-fns. I'm stepping away until tonight.
```

Before editing code, the lead writes down what done means as a check that can fail, captures a baseline, and scopes the rigor. Each unit runs as an experiment that is kept if it moves the check and reverted if it does not. Results are `VERIFIED`, `NOT VERIFIED`, or `INCONCLUSIVE`, and inconclusive never passes. Phrases like "going to bed" or "run until done" tell the lead to keep going without pausing for a checkpoint.

## Check the run through its decision trail

Long, unattended, or multi-phase work records a decision trail with `show-me-your-work`, or you can start one with `/show-me-your-work`. The trail is an append-only TSV file with one row per decision, where wrong calls get superseded by later rows rather than edited away.

```text
ts	phase	decision	why	evidence	result
2026-05-24T09:40:00Z	harness	saved the output of every date helper before changing anything	so each result reads as old value against new value	scripts/snapshot.sh, baseline/	120 outputs saved
2026-05-24T11:15:00Z	format	moved formatDate to date-fns	smallest unit that the baseline can check	commit 7c21e0a	outputs identical, tests green
```

Each `evidence` cell points to a commit, PR, `file:line`, or screenshot. The file stays out of git unless a reviewer needs it, though `figure-it-out` runs usually commit theirs.

Before handing back, the lead audits the log against this thread's T3 activity and its child threads' activity. It falls back to local transcripts only when T3 activity tools are absent. A reviewer on another model then checks the trail for weak evidence and skipped steps. With providers listed in `/setup`, that reviewer runs on an `other-family` seat. Without a roster, it runs on the first of `judgment` and `code` that differs from the lead's model, and says so in the reply if both match the lead. The reply ends with an Attention section listing any flags. For a quick status mid-run, run `/ketchup`.

## Stop cleanly, pick up later

To stop mid-task, switch models, or go offline, run `/pause-safely`. The lead finishes or backs out of the current step, unwatches PRs when handing back, commits uncommitted edits as a `wip:` commit, and leaves the worktree in place. It writes a resume note under `~/.config/orbit/checkpoints/<project-slug>/resume-<slug>.md`, never in the repo, so concurrent sessions do not overwrite each other. Pausing takes no irreversible action, and phrases like "keep going" never pause.

In a new session, run `/session-pickup`. It reads the resume note in `~/.config/orbit/checkpoints/`, the prior thread's T3 activity, and the git log to reconstruct state without redoing finished work. For legacy notes without a thread id, it falls back to local transcripts. It routes the rest through `/start`, Opening a PR, or Babysit, and verifies inherited claims on the real artifact before shipping.

Next: [Steer with principles](./07-steer-with-principles.md)
