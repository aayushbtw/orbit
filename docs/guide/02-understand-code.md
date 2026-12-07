# Understand code before you change it

Every tool on this page reads and never edits. Pick one by the question you need answered.

## Ask a question through `/start`

Give `/start` a question to run the read-only `investigate` flow.

```text
/start how does a job get from the queue to a worker, and what happens when the worker crashes mid-job?
```

`investigate` makes no commits and opens no PRs. It returns Overview, Key Concepts, How It Works, Where Things Live, and Gotchas, and it drops any section that does not apply. Option comparisons return a recommendation and a tradeoffs table instead.

You can also ask "are we sure?" questions. The lead gives its judgment with reasons and pushes back when the premise is wrong. Because `investigate` edits nothing, you can run it on any branch. Start a separate `/start <goal>` if the answer calls for a change.

## Learn how a subsystem works with `/how`

`/how` builds a working model of a subsystem rather than a line-by-line tour.

```text
/how the plugin loader
```

It spawns one read-only explainer so bulk file reads stay out of your session, and the lead checks `git status` after it returns. The lead also runs `/how` on its own when your question matches it.

## Learn why code is the way it is with `/why`

`/why` explains a threshold, defensive check, or regression from the record rather than the code alone.

```text
/why the 45 second timeout in src/sync/client.ts
```

It reads the commits and PR discussions that introduced and changed the code, plus connected trackers or chat when that trail is thin. The reply cites what authors wrote, marks inferences as inferences, and states what the record does not answer.

## Find where you left off with `/recall`

`/recall` rebuilds your recent context in this project before you start or resume work.

```text
/recall the billing webhook retries
```

By default it covers the last 7 days of T3 threads in the active project and states that scope before searching. Subagents read thread activity with `t3_thread_list` and `t3_thread_read`, so raw logs stay out of your session. Orbit falls back to local transcripts only when those tools are absent.

When the topic names a feature, file, or bug, `/recall` also searches git history, issue trackers, and error tracking in parallel. It then verifies every PR, branch, and ticket against live `git` state and T3's PR and issue tools. The reply gives a short capsule, one tagged line per thread such as `[open PR #N]` or `[reverted #N]`, recurring problems, and one next move. `/recall` runs only when you type it.

## Catch up on this chat with `/ketchup`

`/ketchup` summarizes what changed in the current chat since your last message.

```text
/ketchup
```

It opens with what waits on you, summarizes the work with screenshots or small diagrams when helpful, and lists decisions only you can make with the lead's pick, evidence, and risk. It is read-only and runs only when you type it.

To resume one specific paused chat, use `/session-pickup` instead of `/recall` ([Stop cleanly, pick up later](./06-hands-off.md#stop-cleanly-pick-up-later)). For the full table, see [Understand code](../usage.md#understand-code).

Next: [Design before code](./03-design-first.md)
