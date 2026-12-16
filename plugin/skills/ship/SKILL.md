---
name: ship
description: Land a change after an independent verifier passes it. Use when asked to land, ship or merge.
argument-hint: [notes]
---
Land the current change. Notes: $ARGUMENTS

When this session finished a `/playbook review` of this PR, skip Opening a PR, and follow Shipping's Land `pr` steps whatever the Land line says. If that review left a blocking finding open, name it and stop, unless the user named it and accepted it. Without such a review, if this session's todolist has no finished **Opening a PR** for this branch, run `/playbook opening-a-pr` with the Skill tool first. Then run `/playbook shipping` with the Skill tool and follow it.
