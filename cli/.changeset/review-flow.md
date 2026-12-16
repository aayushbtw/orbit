---
"@aayushbtw/orbit": minor
---

`/start review PR 42` now runs a review flow of its own. Orbit reads the diff for slop and needless comments, waits for checks, has the advisor review the diff, and has a fresh verifier run the change. It calls a PR safe to merge only when that verifier passes it and no blocking finding is left. It posts, pushes and merges nothing unless you ask.
