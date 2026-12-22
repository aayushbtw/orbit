---
"@aayushbtw/orbit": minor
---

Orbit now spends less time on repeat checks. The lead and its subagents run the tests for what they changed once, and your project's Check once at the end. They rerun a passing check only after the code it covers changed. Bugs that are hard to reproduce and risky changes such as migrations still get as much checking as they need, and the verifier, benchmarks and Shipping run every check they did before.

An objection from another agent no longer stops the work by itself. Orbit checks the claim, acts on what holds, and dismisses the rest with a reason. A verifier's `FAIL` or `BLOCKED` still stops a landing.
