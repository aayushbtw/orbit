---
"@aayushbtw/orbit": minor
---

The `judgment` role now accepts a comma-separated list of models in config, with an optional `@<effort>` on each target. Read-only steps (trace briefs, `/how`, Shipping's diff review, and the review flow's diff review) run every listed model in parallel and merge their results. Writing steps use the first entry. `/interrogate` and `/arena` also follow configured `interrogate` and `arena` Models rows, running one agent per seat at that seat's effort. In `/interrogate`, a seat that names `judgment` expands to one adversary per listed model, while `/arena` uses the first entry.
