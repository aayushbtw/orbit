# Start a task

Work in orbit begins with `/start` followed by your goal. The lead picks a flow, writes its steps as a todo list, and works through that list.

## Give the goal, not the steps

Describe the outcome you want and any clues you have. Leave the step order to the lead.

```text
/start after login, users land on /home instead of the page they came from. the original URL is in the `next` query param.
```

Orbit's flows already set the step order and gates, such as a fresh worktree and a delegate for each unit of code. A bug fix reproduces the failure before anyone writes a fix. The lead asks a question only when the goal itself is unclear.

## The lead picks the flow

`/start` routes your goal to the playbook that matches the work.

| You ask for | Flow | Result |
| --- | --- | --- |
| An answer to a question | `investigate` | A cited answer. Nothing changes. |
| A fix for something broken | `bug` | A shipped fix |
| New or changed behavior | `feature` | A shipped change |
| A new structure with the same behavior | `refactor` | A shipped change |
| A measured slowness, fixed once | `perf` | A shipped change measured against a baseline |
| One metric moved toward a target over rounds | `hillclimb` | One commit per accepted win |
| A call between designs | `prototype` | A recommendation and throwaway sketch. Nothing ships. |
| Large, cross-cutting, or hands-off work no narrow flow fits | `/figure-it-out` | Self-designed phases with a decision log |
| "autopilot this queue" | `autopilot-full` | Each item merged by its own owner |
| "build the stack, I'll land it" | `autopilot-stack` | Verified PRs for you to land |
| A plan across phases or stacked PRs | `multi-phase-plan` | A plan waiting for your go |
| "babysit this", "get it green", or "check on PR 42" | `babysit` | A merge-ready PR. It never merges. |
| "review PR 42" or "is PR 42 safe to merge?" | `review` | A verdict from an independent verifier, with findings. It merges only if you ask. |
| Landing a green stack | `/ship` | Verified PRs landed bottom-up |

[Work while you're away](./06-hands-off.md) covers autopilot and `/figure-it-out`. [Prove it works, then ship](./05-prove-and-ship.md) covers Babysit and Shipping.

## The todo list is the playbook

After picking a flow, the lead opens a todo list in the host's task list. The first items are the playbook's steps and gates, copied verbatim, followed by task-specific items. Without a native task tool, the lead tracks the list internally and prints a checklist in chat only when the goal holds two or more separate tasks.

Skipped steps stay in the list as `skip: <reason>`. Steps you waive (`no subagents`, `skip e2e`, `no commit`, `just testing`, or `quick check`) stay as `skip: user waived`. Both `just testing` and `quick check` waive the commit, the PR, and shipping.

```text
[x] Worktree gate
[ ] Delegate gate
[ ] 1. Spawn the trace, then reproduce it on the matching surface
[ ] 2. Binary-search the cause
[ ] 3. Plan the fix
[ ] 4. Verify on the same surface
[ ] 5. Stage the failing repro before the fix
[ ] 6. Run Opening a PR
```

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../diagrams/docs-dark.svg">
  <img alt="Three swimlanes for you, the lead and subagents. You name the goal with /start. The lead picks the flow, a question stops at its answer, and a change gets a worktree off origin/&lt;trunk&gt; and reads the project guidance. For each unit, poteto-agent writes it, the lead reads and runs it, and gitops commits it. Then come interrogate on a contested design, deslop, comment-sicko and the PR or branch. If you said don't ship, the task stops and tells you to run /ship. Otherwise Babysit drives a PR to merge-ready under Land pr and a fresh verifier runs the change. On PASS, gitops lands it. On FAIL, nothing lands and the reply carries a repro. Dashed boxes run only when they apply." src="../diagrams/docs-light.svg">
</picture>

## A change ships by default

Every change flow runs Opening a PR, then Babysit and Shipping. A `prototype` is throwaway and ends at its reply. Before anything lands, Shipping spawns a fresh verifier to run the change as a user would. Only a `PASS` or `PASS+NOTES` verdict lands. Green CI and bot approvals do not replace a verdict.

To land the change yourself, add "don't ship" or "I'll land it" to your goal. The flow stops at Opening a PR and returns the PR link, or under `Land: main` the worktree path and branch. Orbit resolves `<trunk>` from `Trunk:` in your Workflow block, then `origin/HEAD`, then `main`. Run `/ship` when you are ready, and the verifier runs first. [Make orbit fit your project](./08-make-it-fit.md) explains the `Land` setting.

## Read the reply and steer

Every task ends with a short reply that states what happened and links the PR or landed commit. It also lists anything not done, skipped, failed, run on a fallback, or left behind. Planned steps go in the PR body, not the reply.

The lead stays in the current todo list until it ends. Say "continue" or "do it" to resume the list. Say "new task" to drop the current list and start a fresh one.

```text
new task. find out why the nightly export job skips accounts created after midnight UTC.
```

For the full command list, see [Every command](../usage.md#every-command).

Next: [Understand code before you change it](./02-understand-code.md)
