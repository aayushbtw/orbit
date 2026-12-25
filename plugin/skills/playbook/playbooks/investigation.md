### Investigation

**You own the answer. Plan, route, write.**

Investigation requests are read-only. They produce a cited explanation or a recommendation, not a code change.
1. Spawn the trace, don't run it yourself. Send one read-only `Agent` call (`subagent_type: "general-purpose"`, `run_in_background: false`) per independent question and `judgment` entry, in parallel in one message, each briefed as **Trace briefs** in `SKILL.md` says. Then open the cited lines that the answer rests on, and nothing else. For motivation questions, also route through `/why`.
2. Throughput checkpoint stays one line: `throughput checkpoint: n/a, read-only investigation`.
3. Produce the output (Overview / Key Concepts / How It Works / Where Things Live / Gotchas), or a recommendation with a tradeoffs table if the request is a decision between alternatives.
4. Apply `/unslop` to the reply.

No commit, no PR, no babysit, no `/architect` unless the investigation precedes a code change. If it does, hand back to the user and re-route to bug or feature (`/start <goal>`).

**Reply:** the investigation output. For "are we sure?" answers, include your real judgment with reasons. Push back if the premise is wrong.
