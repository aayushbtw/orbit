#!/usr/bin/env bash
set -euo pipefail

base_ref=${1:?usage: changesets.sh <base-ref>}
repo=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)
merge_base=$(git -C "$repo" merge-base "$base_ref" HEAD)

needs=
for commit in $(git -C "$repo" rev-list --no-merges "$merge_base..HEAD"); do
	subject=$(git -C "$repo" log -1 --format=%s "$commit")
	[[ "$subject" =~ ^(feat|fix)(\(.*\))?!?: ]] || continue
	git -C "$repo" diff-tree --no-commit-id --name-only -r "$commit" -- plugin cli/src | grep -q . || continue
	needs="${commit:0:7} \"$subject\""
	break
done

if [ -z "$needs" ]; then
	echo "ok: no feat or fix to plugin/ or cli/src since $base_ref"
	exit 0
fi
if git -C "$repo" diff --name-only --diff-filter=A "$merge_base" HEAD -- cli/.changeset | grep -q '\.md$'; then
	echo "ok: branch adds a changeset"
	exit 0
fi
echo "FAIL: $needs changes plugin/ or cli/src, but the branch adds no cli/.changeset/*.md. Run \`npx changeset add\` in cli/, or \`npx changeset add --empty\` if users can't notice it."
exit 1
