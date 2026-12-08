# Shared helpers for the release scripts. Source it; don't run it.
# shellcheck shell=bash

die() { echo "error: $*" >&2; exit 1; }
say() { echo "== $*"; }

# load_release_env <worktree>: read RELEASE_ENV, or .private/release.env in
# the main checkout that owns this worktree (worktrees have no .private/).
load_release_env() {
  local wt=$1 common main f
  common=$(git -C "$wt" rev-parse --path-format=absolute --git-common-dir) || die "$wt is not a git checkout"
  main=$(dirname "$common")
  f=${RELEASE_ENV:-$main/.private/release.env}
  if [ -f "$f" ]; then
    set -a
    # shellcheck disable=SC1090
    . "$f"
    set +a
  else
    echo "note: no release env file at $f; using the environment as is" >&2
  fi
}

# require_clean_pushed <worktree>: no local changes, and HEAD is on origin/main.
# ALLOW_UNPUSHED=1 skips the second check (not for store uploads).
require_clean_pushed() {
  local wt=$1
  [ -z "$(git -C "$wt" status --porcelain --untracked-files=no)" ] || die "$wt has uncommitted changes"
  git -C "$wt" fetch -q origin main || die "git fetch origin main failed"
  if [ "${ALLOW_UNPUSHED:-0}" != 1 ]; then
    git -C "$wt" merge-base --is-ancestor HEAD origin/main || die "HEAD $(git -C "$wt" rev-parse --short HEAD) is not on origin/main: push main first"
  fi
}

# wait_ci_green <worktree> <sha> <required workflow>...: wait until every
# GitHub Actions run on the commit has finished, the required workflows
# among them, and all succeeded. CI_IGNORE (space-separated workflow names,
# default "ingest") are left out; CI_WAIT_MIN caps the wait (default 90).
wait_ci_green() {
  local wt=$1 sha=$2; shift 2
  local ignore=" ${CI_IGNORE:-ingest} " deadline=$(( $(date +%s) + ${CI_WAIT_MIN:-90} * 60 ))
  command -v gh >/dev/null || die "gh (GitHub CLI) is needed to read CI status"
  while :; do
    local rows pending=0 failed=0 names=" "
    rows=$(cd "$wt" && gh run list --commit "$sha" --limit 50 --json name,status,conclusion \
      --jq '.[] | [.name, .status, (.conclusion // "")] | @tsv') || die "gh run list failed"
    while IFS=$'\t' read -r name status conclusion; do
      [ -n "$name" ] || continue
      case "$ignore" in *" $name "*) continue ;; esac
      names="$names$name "
      if [ "$status" != completed ]; then pending=$((pending + 1))
      elif [ "$conclusion" != success ] && [ "$conclusion" != skipped ]; then failed=$((failed + 1)); fi
    done <<< "$rows"
    local missing=""
    for w in "$@"; do case "$names" in *" $w "*) ;; *) missing="$missing $w" ;; esac; done
    if [ "$failed" -gt 0 ]; then echo "$rows" >&2; die "CI is not green on $sha"; fi
    if [ "$pending" -eq 0 ] && [ -z "$missing" ]; then echo "$rows"; return 0; fi
    [ "$(date +%s)" -lt "$deadline" ] || { echo "$rows" >&2; die "CI on $sha not finished in time (pending $pending, missing:${missing:- none})"; }
    echo "waiting for CI on ${sha:0:9}: $pending running, missing:${missing:- none}" >&2
    sleep 30
  done
}
