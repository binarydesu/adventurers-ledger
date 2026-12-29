#!/usr/bin/env bash
# Stops with an error when the newest run of ci.yml for a commit is not a success. release.yml calls it before it makes
# a tag. It needs `gh` and the variables GITHUB_REPOSITORY and GITHUB_SHA, which GitHub sets.
set -euo pipefail

runs="repos/$GITHUB_REPOSITORY/actions/workflows/ci.yml/runs?head_sha=$GITHUB_SHA&per_page=1"
run=$(gh api "$runs" --jq '.workflow_runs[0] | select(.) | "\(.conclusion // .status) \(.html_url)"')
[ "${run%% *}" = success ] && exit 0
advice="Start it with Actions > CI > Run workflow on a branch that has this commit, wait for success, and then start the release again."
echo "::error::The CI of the commit $GITHUB_SHA is not green (${run:-no run}). $advice"
exit 1
