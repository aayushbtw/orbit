---
name: architect
description: "Sketch two shapes for a change's types, signatures and module structure before code and pick one, or run /arena for a large or contested design. Use for /architect, or the architect step of a /playbook flow."
---

# Architect

Source: cursor/plugins, pstack (MIT).

Before writing code, reuse the flow's earlier trace or `/how` output, and spawn a trace for any system the change touches that those miss, briefed as **Trace briefs** in `../playbook/SKILL.md` says. Then sketch two different shapes for the change (types, signatures, module boundaries) and pick the one where each piece of state has one owner, each task has one way to do it, and callers need to know least. Redesign instead of patching if workarounds repeat. Keep the sketches in your reply, and send any stub code through the playbook's Delegate gate.

For a large or contested design, run `/arena` instead of sketching alone.
