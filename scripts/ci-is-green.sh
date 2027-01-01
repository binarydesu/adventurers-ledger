#!/usr/bin/env bash
# Stops with an error when the newest run of "CI" or of "All editions" for a commit is not a success. release.yml calls it
# before it makes a tag. It needs `gh` and the variables GITHUB_REPOSITORY and GITHUB_SHA, which GitHub sets.
set -euo pipefail

check() {
  local name=$1 file=$2 run
  run=$(gh api "repos/$GITHUB_REPOSITORY/actions/workflows/$file/runs?head_sha=$GITHUB_SHA&per_page=1" \
    --jq '.workflow_runs[0] | select(.) | "\(.conclusion // .status) \(.html_url)"')
  [ "${run%% *}" = success ] && return
  echo "::error::\"$name\" of the commit $GITHUB_SHA is not green (${run:-no run}). Start it with Actions > $name > Run workflow on a branch that has this commit, wait for success, and then start the release again."
  exit 1
}

check "CI" ci.yml
check "All editions" all-editions.yml
