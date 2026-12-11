#!/usr/bin/env bash
# Each fresh runner uses the existing alert state. A failed fetch must never
# reset an outage, repeat an alert or overwrite a pending recovery.
set -euo pipefail
target=state
base=state
if [[ -n "${TEST_URL:-}" ]]; then
  # The first manual test inherits the existing test history. A separate
  # branch avoids racing a live state update after a notification.
  target=test-state
  ref=$(git ls-remote --heads origin refs/heads/test-state)
  if [[ -n "$ref" ]]; then base=test-state; fi
fi
git fetch --quiet origin "refs/heads/$base" --depth=1
git worktree add --quiet --detach state-branch FETCH_HEAD
export STATE_FILE=state-branch/state.json
if [[ -n "${TEST_URL:-}" ]]; then
  export CHECK_URL="$TEST_URL" STATE_FILE=state-branch/test-state.json LABEL='[TEST] ' MIN_GAP_MINUTES=0 FAST=1
else
  node -e "const state = require('./state-branch/state.json'); if (!['up','down'].includes(state.status)) process.exit(1)"
fi

# Record the actual probe start even when nothing in the alert state changes.
echo "probe started $(date -u +%FT%TZ)"
rc=0
node check.js || rc=$?
(
  cd state-branch
  git config user.name 'harmony-uptime'
  git config user.email 'harmony-uptime@users.noreply.github.com'
  git add -- "${STATE_FILE##*/}"
  if ! git diff --cached --quiet; then
    git commit -qm "state: $(date -u +%FT%TZ)"
    git push -q origin "HEAD:refs/heads/$target"
  fi
)
exit "$rc"
