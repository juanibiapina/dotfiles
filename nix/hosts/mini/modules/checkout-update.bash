dir=$PWD
lock="$(git rev-parse --absolute-git-dir)/checkout-update.lock"

exec 9>"$lock"
if ! flock -w 600 9; then
  echo "checkout-update: timed out waiting for $lock" >&2
  exit 1
fi

check=$(but pull --check --json) || exit 1

check_shape='
  if (.upToDate | type) != "boolean"
    or (.hasWorktreeConflicts | type) != "boolean"
    or (.branchStatuses | type) != "array"
  then error("checkout-update: unexpected output of but pull --check --json")
  else . end'

up_to_date=$(jq -e -r "$check_shape | .upToDate | tostring" <<<"$check") || exit 1
if [ "$up_to_date" = true ]; then
  echo "checkout-update: $dir is up to date"
  exit 0
fi

conflicts=$(jq -e -r "$check_shape"' | [
    (.branchStatuses[] | select(.status == "conflicted") | .name | strings),
    (if .hasWorktreeConflicts then "uncommitted changes" else empty end)
  ] | join(", ")' <<<"$check") || exit 1
if [ -n "$conflicts" ]; then
  echo "checkout-update: not updating $dir: rebasing onto the target would conflict in: $conflicts" >&2
  exit 1
fi

result=$(but pull --json) || exit 1
status=$(jq -e -r '.status | strings' <<<"$result") || {
  echo "checkout-update: unexpected output of but pull --json" >&2
  exit 1
}

case "$status" in
  completed | up_to_date)
    jq -r --arg dir "$dir" '"checkout-update: rebased \($dir) onto \(.upstreamCommitsFound) new commits; branches: \([.branchesToUpdate[]?.name] | join(", ") | if . == "" then "none" else . end)"' <<<"$result"
    ;;
  completed_with_conflicts)
    conflicted=$(jq -r '[.conflicts[]?.branch] | join(", ")' <<<"$result")
    echo "checkout-update: $dir conflicted during the pull in: $conflicted" >&2
    exit 1
    ;;
  *)
    echo "checkout-update: but pull in $dir ended with status $status" >&2
    exit 1
    ;;
esac
