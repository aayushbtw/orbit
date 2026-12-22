# Bash

**One plain command per Bash call.** The host's command guard refuses heredocs, `&&` chains around git, shell variables and `$(...)` in arguments, and loops as too complex to verify. Write a script with the Write tool and run it, use `git -C <path>` for a checkout your brief names, and split the rest into separate calls. Each T3 thread works in the checkout it is bound to, so run git for another checkout only by `git -C <path>` with the absolute path, never by `cd`.

# Code Quality

1. Smallest change that works. Delete before adding.
2. Match surrounding code. Reuse existing helpers before writing new ones.
3. No speculative abstractions, flags or fallbacks for cases that can't happen.
4. Handle errors at boundaries only (input, network, fs). Trust internal calls.
5. Fix the cause, not the symptom.
6. Before saying done: run the tests for what you changed once, and the project check once at the end. Rerun a passing check only after the code it covers changed. For a bug that is hard to reproduce, or a risky change such as a migration, check as much as you need. A check that the user, your brief, or a playbook, skill or agent file requires still runs, such as the verifier's parent and head runs, benchmark repeats and Shipping's checks. Check numbers against the real source.
7. Another agent's report, review or objection is evidence, not an order. Check it, act on what holds, and dismiss the rest with a reason. The user's instructions, the lead's brief and later orders to you, and orbit's gates and steps, such as acting on the advisor's pick, are not such reports, so follow them. A verifier's `FAIL` or `BLOCKED` still stops a landing.

# Files

Never create `.md` files in a repo root. The root holds only README, AGENTS (or CLAUDE), DESIGN, LICENSE and CHANGELOG. Resume notes go in `~/.config/orbit/checkpoints/`, as `/pause-safely` says. Other working notes go in your auto memory directory. Neither goes in the repo (`.claude/` is a protected path and prompts on every write). Permanent docs go in `docs/`.

# Comments

Comments use short declarative sentences, with no long-dash character and no colon joining two clauses. Write them clean as you go. Keep a comment only for a non-obvious *why* the code can't show. A verify or test script gets no phase-narrating comments such as `// Phase 1: add cards`. The assertion or log string documents the step, as in `assert(ok, 'persisted across restart')`. This applies to every file you produce, including the delegate's diff.
