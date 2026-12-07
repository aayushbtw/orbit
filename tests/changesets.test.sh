#!/usr/bin/env bash
set -euo pipefail

repo=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)
tmp=$(mktemp -d)
tmp=$(cd "$tmp" && pwd -P)
trap 'rm -rf "$tmp"' EXIT

export HOME="$tmp/home" GIT_CONFIG_NOSYSTEM=1
export GIT_AUTHOR_NAME=test GIT_AUTHOR_EMAIL=test@example.com GIT_COMMITTER_NAME=test GIT_COMMITTER_EMAIL=test@example.com
mkdir -p "$HOME"

r="$tmp/repo"
git init -q "$r"
git -C "$r" symbolic-ref HEAD refs/heads/main
mkdir -p "$r/tests" "$r/plugin" "$r/cli/src" "$r/cli/.changeset" "$r/docs"
cp "$repo/tests/changesets.sh" "$r/tests/changesets.sh"
printf 'tests/\n' > "$r/.git/info/exclude"
echo a > "$r/plugin/skill.md"; echo a > "$r/cli/src/cli.ts"; echo a > "$r/docs/x.md"; echo '{}' > "$r/cli/.changeset/config.json"
git -C "$r" add -A; git -C "$r" commit -q -m init

case_() {
	local name=$1 want=$2; shift 2
	git -C "$r" checkout -q -b "$name" main
	"$@"
	local code=0
	bash "$r/tests/changesets.sh" main >/dev/null 2>&1 || code=$?
	git -C "$r" checkout -q main
	[ "$code" = "$want" ] || { echo "FAIL: $name exited $code, want $want"; exit 1; }
}
commit() { git -C "$r" add -A; git -C "$r" commit -q -m "$1"; }

case_ fix-with-changeset 0 eval 'echo b > "$r/plugin/skill.md"; echo "---" > "$r/cli/.changeset/a.md"; commit "fix: x"'
case_ changeset-in-later-commit 0 eval 'echo b > "$r/cli/src/cli.ts"; commit "feat(cli): x"; echo "---" > "$r/cli/.changeset/b.md"; commit "docs: changeset"'
case_ fix-without-changeset 1 eval 'echo b > "$r/plugin/skill.md"; commit "fix(playbook): x"'
case_ breaking-feat-without 1 eval 'echo b > "$r/cli/src/cli.ts"; commit "feat!: x"'
case_ chore-to-plugin 0 eval 'echo b > "$r/plugin/skill.md"; commit "chore: x"'
case_ fix-outside-paths 0 eval 'echo b > "$r/docs/x.md"; commit "fix: docs"'

echo "ok: changesets.sh requires a changeset for a feat or fix to plugin/ or cli/src, anywhere on the branch, and skips other commits"
