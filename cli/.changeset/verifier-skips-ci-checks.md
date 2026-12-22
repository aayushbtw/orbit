---
"@aayushbtw/orbit": minor
---

The verifier no longer repeats checks that CI already passed on your PR. It still runs your change like a user, before and after. On a PR, it also runs any part of your project's Check that CI does not cover. If that part already fails without your change, the verdict notes it and does not fail your change. The verifier runs a paid eval only when your change touches what that eval grades.

Orbit's rules for the lead are shorter. Replies start with what changes for you, and each claim comes with its evidence or a label such as "guess".
