# Steer with principles

Orbit ships 24 principles for the recurring judgment calls in software work. Each principle has a name that the lead cites in replies and that you can call out mid-task to change course.

## A principle is a named rule with a trigger

Each principle lives at `plugin/skills/principle-<name>/SKILL.md`, and the playbook skill holds a one-line index of all 24 sorted into five groups:

- **Core.** Ten principles on change size, sequencing, and redesigning from first principles.
- **Architecture.** Six principles on domain models, types, boundaries, idempotency, shared state, and deleting legacy APIs.
- **Verification.** Five principles on root causes, real-artifact proofs, unit sequencing, behavioral tests, and benchmarks.
- **Delegation.** Two principles on guarding the context window and not blocking on the user for reversible choices.
- **Meta.** One principle, encode lessons in structure, for rules that keep repeating.

## The lead reads a principle when its trigger fires

When a flow starts, the lead holds only the short index. Once a trigger fires, the lead opens that principle's skill and reads it in full. For example, if two fixes for a flaky test fail the same check, that triggers attack the premise. The lead reads the skill, writes down what both fixes assumed, and tests that assumption before writing a third fix.

Loading skills on demand keeps context open for the task. Code-writing subagents (`poteto-agent`) read the same index before they start, so every name means the same rule to the author and the reviewer.

## The PR names what shaped each decision

In a PR body's `## Tradeoffs`, or in the reply when no PR opens, the lead cites each principle that changed a choice and explains what it moved. It may cite only principles it read in that session.

```text
Subtract before you add. Deleted the unused `legacyFormat` branch in `export.ts` before adding JSON output, so the change extends one path.
```

This makes decisions auditable. If you disagree with a tradeoff, you can push back on the rule by name instead of relitigating the whole diff.

## Use a name to change course

When the lead heads the wrong way, name the principle and state the concrete change you want. The lead loads that skill if it has not yet, applies it, and cites it in the reply. These seven come up most often:

- **Subtract before you add.** Use this before an addition or refactor when dead code is still in the way.
  `apply subtract before you add. delete the unused CSV exporter and its feature flag first, then add JSON export.`
- **Laziness protocol.** Call this when a diff grows extra layers or speculative abstractions.
  `laziness protocol. inline the FormatterFactory for one formatter and keep the diff to the bug.`
- **Attack the premise.** Reach for this after two fixes built on the same assumption fail the same check.
  `attack the premise. two timeout bumps failed e2e. write down what both assumed and test that before a third try.`
- **Fix root causes.** Use this when a debugging patch hides a symptom with a defensive guard.
  `fix root causes. drop the null check and find why session.user is null after token refresh.`
- **Prove it works.** Invoke this when the lead treats a build or subagent report as proof.
  `prove it works. upload a real 50 MB file and show the stored object.`
- **Never block on the human.** Use this when the lead pauses to ask about a reversible call. Irreversible actions like force-pushes or deleting data still pause.
  `never block on the human. pick one of the names, finish the change, and explain your pick.`
- **Exhaust the design space.** Call this for a novel interaction or architecture with no local precedent.
  `exhaust the design space. build two or three drag-to-reorder prototypes and compare them before picking one.`

## Find the rest

All 24 principles are listed by group in [Principles](../usage.md#principles), with full rules under `plugin/skills/principle-*/`. TypeScript stack rules follow the same on-demand pattern, as [Build a change](./04-build-a-change.md#follow-the-stack-rules-for-typescript) describes.

You do not need to memorize the list. Watch the citations in replies to learn the triggers, then use the name whenever the lead misses one.

Next: [Make orbit fit your project](./08-make-it-fit.md)
