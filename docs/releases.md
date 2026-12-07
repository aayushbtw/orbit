# Releases

- A branch with a `feat` or `fix` commit that touches `plugin/` or `cli/src` adds a `cli/.changeset/*.md`, written for users. CI fails without one (`tests/changesets.sh`). Run `npx changeset add` in `cli/`. If users can't notice the change, eg a fix to an unreleased feature, run `npx changeset add --empty`. A breaking change starts with `**Breaking:**`, since Changesets groups notes by bump type.
- Before 1.0.0, a change to a rule or a flow that changes what orbit does for you is `minor`, and a fix is `patch`. From 1.0.0 on, a change of that kind is `major`.
- PRs never bump the version. Merging one that does publishes it.
- A release is `npm run release` in `cli/`: `changeset version` bumps `cli/package.json` and writes `cli/CHANGELOG.md`, then the script copies the version into `plugin/manifest.json` and updates `cli/package-lock.json`. Commit it as `chore(release): x.y.z` and push it to `main`.
- `.github/workflows/release.yml` runs when `cli/package.json` changes on `main`. It publishes any version not on npm through npm trusted publishing, then tags `v<version>` and creates the GitHub Release from that `cli/CHANGELOG.md` section. Nobody pushes tags by hand. Run it again with `gh workflow run release.yml`; it skips the steps already done.
- No release PR and no `changesets/action`: it opens a PR whenever pending changesets reach `main`, which slows things down before 1.0.
