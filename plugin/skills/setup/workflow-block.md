Paste into the project's AGENTS.md. Do not create a CLAUDE.md.
List only what differs from the Workflow Defaults in orbit's rules; delete the lines that don't apply, or the whole block.

## Workflow

- Check: <only if not `vpr check` + build + test, eg `vpr e2e`, knip>.
- Land: `pr` (default is `main`, which lands directly onto trunk), plus the merge method if not squash.
- Trunk: <only to pin the default branch, eg `trunk`; without it orbit reads `origin/HEAD`, then `git ls-remote --symref origin HEAD`, then falls back to `main`>.
- Verification skill: <only to pin the project's verification skill, as the path to its `SKILL.md` or its directory, eg `tools/verify-app/`; without it orbit searches `.agents/skills/verify-*/`, then `.claude/skills/verify-*/`, then other root-level `.*/skills/verify-*/` and `skills/verify-*/`>.
- Before code: <guidance for writing code under a path, which code delegates and `/interrogate` load and never skip; one `<path>: <source>` entry per source, separated by `;`, where a source is a file to read or a command that prints a skill or its path, eg `src/server/: node_modules/effect/AGENTS.md`; `src/routes/: vpx @tanstack/intent@latest load @tanstack/react-start#react-start --path`>.
- Review also checks: <docs read before planning and at review only; scope one to a path with `src/server/: <source>`>.

### Models

<One row per work type, a kind of work your delegates do. Row order breaks a tie, so list narrow work types first. A row named `gitops`, `verifier`, `advisor`, `judgment` or `code` changes only that orbit role. On `judgment`, `<entry>, <entry>` runs read-only steps on every entry in parallel, and steps that write on the first. A row named `interrogate` or `arena` sets that panel's seats. An empty cell keeps the default. A cell may add `, <value> after <n> failed tries`. Delete the subsection to keep orbit's defaults.>

| Task | Use for | Model | Effort |
| --- | --- | --- | --- |
| <kebab-name> | <the work this row covers> | <`inherit`, or one `<providerInstanceId>/<model>`; on `judgment`, also a list of them, each target with an optional `@<effort>`> | <`low`, `medium`, `high`, `xhigh` or `max`, or a value the model lists> |
