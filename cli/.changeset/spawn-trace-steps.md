---
"@aayushbtw/orbit": minor
---

Orbit now tells its lead to send subagents to trace the code in the investigate, bug, feature, refactor and perf flows, and to open only the lines they cite. Before, the lead read everything itself and filled its context. In tests on Opus 5.6, a session added 39k to 53k tokens to the lead by the end of the trace step, down from 59k to 110k. Those sessions cost 1.2 to 2.2 times as much. The lead can still skip the spawn now and then, and on a small task it saves little.
