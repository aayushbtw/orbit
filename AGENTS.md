## Workflow

- Check: `(cd cli && npm ci && npm run check && npm run build && npm test)`. The subshell runs the Orbit CLI's typecheck, build (which stages `plugin/` into `cli/dist/plugin/`), and tests.
- Land: pr, squash
- Release: Changesets, per `docs/releases.md`. Read it before committing a `feat` or `fix`, or releasing.
- CI: `.github/workflows/check.yml` runs the Check plus the check scripts in `tests/` on every push. `tests/refs.mjs` fails on an orbit skill, agent or path reference in `plugin/` that does not resolve.
- Evals: each costs a real session and is not part of Check. Run one when the change touches what it grades, a brief names it, or the user asks, never as a routine check. Before a release, run both routing evals, as `tests/routing/README.md` says.
  - Ship cleanup: `node tests/ship/cleanup.mjs` (`tests/ship/README.md`).
  - Routing: `node tests/routing/run.mjs`, and `node tests/routing/flows.mjs` for the flow `/start` picks (`tests/routing/README.md`).
  - T3 lane: `node tests/t3/lane.mjs --head <ref> --scenario <slug>` (`tests/t3/README.md`).
- Transcript audit: `node tests/audit/audit.mjs --projects <dirs> --since <date>` reads local files only (`tests/audit/README.md`).

## Maintaining orbit

- pstack (`cursor/plugins` at the `sha` in `skills.json`) is the reference. Copy its wording and names. Record each divergence in `docs/pstack-differences.md`.
- A local edit to a vendored skill gets a line in that skill's `edits` in `skills.json`. Otherwise `/update-skills` drops the edit.
- Only `plugin/` ships. Dev-only files (this file, `.agents/`, `.claude/`, `docs/`, `skills.json`, `templates/`, `tests/`) stay outside it.
- Explain a flow in the docs with a hand-drawn diagram, not mermaid. Add a scene to `docs/diagrams/render.mjs`, run `vpr build` there, and embed the light and dark SVGs with `<picture>`.
- Never bump `version` in a PR. A `feat` or `fix` to `plugin/` or `cli/src` adds a changeset instead, and `npm run release` in `cli/` moves `cli/package.json`, `cli/package-lock.json` and `plugin/manifest.json` together.
- The user tests orbit from the main checkout when `~/.config/orbit/current` points at it via `orbit link`. After an orbit change lands, gitops fast-forwards that checkout with `git -C /Users/aayush/Projects/orbit pull --ff-only` when it is on `main` and clean, and then you run `orbit hosts sync` when `~/.config/orbit/current` points at it. This overrides Shipping step 7's rule to leave that checkout alone. If the checkout is dirty or on another branch, report it in the reply. New sessions load the update.

## Mistakes made before

| Rule | Enforced by |
| --- | --- |
| A `feat` or `fix` to `plugin/` or `cli/src` adds a changeset on its branch | `tests/changesets.sh` in CI |
| `/start` routes a request to review a PR to the `review` flow, so the verdict comes from the verifier and never from the lead's own checks | The `review` row of `tests/routing/flows.json` for the route, run by hand before a release. Nothing enforces the steps inside the flow |
| Provider-specific lead rules (a row or clause that names one provider) stay out of plugin/; every rule keys on the lead's tool list | `tests/provider-names.mjs` in CI |
