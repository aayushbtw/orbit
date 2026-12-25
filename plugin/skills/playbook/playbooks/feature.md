### Feature

**You own the design. Plan, review, verify.** Delegate implementation. Stay in the lead.

1. Spawn the trace of the affected subsystem, don't run it yourself. Send one read-only `general-purpose` `Agent` call per independent question and `judgment` entry, as **Trace briefs** in `SKILL.md` says.
2. `/architect` for the shape.
3. Write the throughput checkpoint as four todo items. A dimension that genuinely does not apply (single file, no fan-out) keeps its item with `n/a: <reason>` rather than being dropped:
   - **Blocking first steps.** Gates run before fan-out.
   - **Independent workstreams.** Disjoint files, services, or layers parallelize. Shared writes serialize.
   - **Shared mutable state.** Default to splitting the target (the **separate-before-serializing-shared-state** principle skill). Serialize only for real invariants.
   - **Smallest safe decomposition.** If one worker is best, name why.
4. Delegate code-writing to a fresh `poteto-agent` per the Delegate gate, with a specific scope (file paths, named data shape and its organizing structure per model-the-domain, a state machine over scattered booleans, a table/registry over branching, a typed model over repeated shape assumptions, chosen before the delegate writes logic, and success criteria). Pick each subagent's reasoning level for the job, per the Delegation section of rules.md. When the implementation admits multiple valid shapes (error handling, abstraction layer, test structure), delegate via `/arena` instead so the runners surface the alternatives and the cross-judge guards the pick. Mandatory for every first write and every fix round the Delegate gate does not call small. No skip-with-reason escape, and laziness-protocol does not override it, because the gain is review separation, not lines saved. A subagent forbidden to spawn satisfies this by owning the diff directly with the same review separation. No "standing by" reply that waits on a nested agent. Surgical edits, re-ground against the source for upstream-derived files. Port shared-primitive improvements to all consumers and verify each. gitops commits each reviewed unit, per the gate.
5. Verify on the matching surface. "Inconclusive" or wrong-surface is not a pass. Flag it.
6. Rebase into small, ordered commits. gitops does it before Shipping, with fixup and autosquash on unpushed units, and never rewrites a pushed commit. Stack follow-ups.
   Use the **sequence-verifiable-units** principle skill, building, verifying, and committing each small unit before the next.
7. If the design is contested, `/interrogate` before shipping.
8. Run **Opening a PR**.

Code-coupled work (one feature, one migration) goes to a single owner with the checkpoint inline. That owner fans out internally after the blocking phase, one `poteto-agent` per unit under the Delegate gate. Parent-level fan-out is for slices that produce independent artifacts (audits, cross-subsystem investigations, competing experiments). Those write no code, so they run as read-only agents outside the Delegate gate. Rewrite the checkpoint at phase boundaries. Spawn a fresh owner rather than chaining interrupts.

**Reply:** what the user can now do, plus any open decision. Rejected alternatives and the principles behind each choice go in the PR body's `## Tradeoffs`, or in the reply when no PR opens.
