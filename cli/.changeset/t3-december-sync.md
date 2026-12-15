---
"@aayushbtw/orbit": minor
---

**Breaking:** `orbit models resolve --json` now gives `target.options` as an object, such as `{"effort": "high"}`, instead of a list of `{id, value}` entries. Orbit passes the same object to T3's `delegate_task`.

- When a command waits on you, such as a CLI sign-in, the thread now shows Input and alerts you.
- A scheduled check that finds nothing to report now aims to end without a reply, so T3 can settle the thread with no notification. In tests with child threads, Claude and Neon still sent one short line, so expect a notification for that line.
- When more agents run at once than the lead's own subagent tool allows, the extra ones run as T3 child threads in the same checkout. The limit of four agents that build, test or run the app still holds.
- Before the lead reports a model as not listed, it has T3 refresh the model catalogs once.
- `/setup` now recommends Grok through T3's Grok Build provider (`cursor`), because T3 retired the `grok` provider.
