---
"@aayushbtw/orbit": patch
---

When T3 refuses to move a thread into a new worktree, orbit creates the worktree itself under `~/.t3/worktrees` and continues the task. Shipping removes that fallback worktree after the change lands.
