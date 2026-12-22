---
"@aayushbtw/orbit": minor
---

Orbit now spends less time on repeat checks. The lead and its subagents run the tests for what they changed once, and your project's Check once at the end. They rerun a passing check only after the code it covers changed. Bugs that are hard to reproduce and risky changes such as migrations still get as much checking as they need. Benchmarks still repeat their runs, and the verifier still runs your change before and after.

An objection from another agent no longer stops the work by itself. Orbit checks the claim, acts on what holds, and dismisses the rest with a reason. A verifier's `FAIL` or `BLOCKED` still stops a landing.
