# The orbit guide

Orbit is a T3 Code skill and rule bundle installed with the `orbit` CLI for any T3 provider. You state a goal, and the lead picks a flow, builds the change in its own worktree, has a separate agent prove it, and lands it.

In this guide, the lead is the T3 Code session you talk to. Subagents keep their own names, such as `poteto-agent`, `verifier`, and `gitops`. Orbit is the bundle of skills, playbooks, and rules.

Read these chapters in order the first time. Each chapter also stands on its own.

1. [Start a task](./01-start-a-task.md). Give `/start` a goal, see how it picks a flow, and read the reply.
2. [Understand code before you change it](./02-understand-code.md). Investigate, `/how`, `/why`, `/recall`, and `/ketchup`.
3. [Design before code](./03-design-first.md). `/architect`, `/arena`, `/swarm`, `/interrogate`, and throwaway prototypes.
4. [Build a change](./04-build-a-change.md). Worktrees, project guidance, separate author and reviewer roles, and cleanup.
5. [Prove it works, then ship](./05-prove-and-ship.md). The verifier, verification skills, Babysit, and Shipping.
6. [Work while you're away](./06-hands-off.md). Autopilot queues, multi-PR plans, decision trails, and pausing.
7. [Steer with principles](./07-steer-with-principles.md). Use a principle's name to change course mid-task.
8. [Make orbit fit your project](./08-make-it-fit.md). The Workflow block, work types, folder rules, and guards for repeated mistakes.

For a command lookup, see the [usage reference](../usage.md).

## The short version

Name the outcome and how you will verify it. Leave the steps to the lead.

```text
/start the invite email links expire after 1 hour, but the settings page says 24. make them match the page and prove an old link still opens.
```

The lead classifies that goal as a bug, reproduces it, fixes it in a worktree, and spawns a fresh verifier to open an old link before anything lands. The final reply states what landed and lists anything skipped or left behind.

Next: [Start a task](./01-start-a-task.md)
