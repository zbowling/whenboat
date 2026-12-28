# Shared helpers for the release scripts. Source it; don't run it.
# shellcheck shell=bash

# Files Xcode writes into an app while signing take the shell's umask. With a
# private one (077) App Store Connect refuses the Mac app, so set the usual
# one. out_dir keeps the output folder itself private.
umask 022

die() { echo "error: $*" >&2; exit 1; }
say() { echo "== $*"; }

# load_release_env <worktree>: read RELEASE_ENV, or .private/release.env in
# the main checkout that owns this worktree (worktrees have no .private/).
# The values stay shell variables: only DEVELOPER_DIR and ANDROID_HOME are
# exported, so gh, Gradle and xcodebuild don't get the account ids in their
# environment. The file holds no passwords (those stay in keystore.properties).
load_release_env() {
  local wt=$1 common main f
  common=$(git -C "$wt" rev-parse --path-format=absolute --git-common-dir) || die "$wt is not a git checkout"
  main=$(dirname "$common")
  f=${RELEASE_ENV:-$main/.private/release.env}
  if [ -f "$f" ]; then
    # shellcheck disable=SC1090
    . "$f"
    if [ -n "${DEVELOPER_DIR:-}" ]; then export DEVELOPER_DIR; fi
    if [ -n "${ANDROID_HOME:-}" ]; then export ANDROID_HOME; fi
  else
    echo "note: no release env file at $f; using the environment as is" >&2
  fi
}

# out_dir <dir>: make the output folder private and keep it out of every git
# checkout. Its logs hold the API key id and issuer id (xcodebuild echoes its
# arguments) and the export holds the team and certificate names.
out_dir() {
  local d=$1 p=$1
  while [ ! -d "$p" ]; do p=$(dirname "$p"); done
  if git -C "$p" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    die "out-dir $d is inside a git checkout: use a scratch folder outside the repo"
  fi
  mkdir -p "$d"; d=$(cd "$d" && pwd)
  chmod 700 "$d"
  echo "$d"
}

# require_clean_pushed <worktree>: no local changes or untracked files (ignored
# files such as keystore.properties don't count), and HEAD is on origin/main
# or on a release branch on origin (release/<version>).
# ALLOW_UNPUSHED=1 skips the second check (not for store uploads).
require_clean_pushed() {
  local wt=$1
  [ -z "$(git -C "$wt" status --porcelain)" ] || die "$wt has uncommitted changes or untracked files"
  # --prune: a release branch deleted on origin no longer counts.
  git -C "$wt" fetch -q --prune origin '+refs/heads/main:refs/remotes/origin/main' \
    '+refs/heads/release/*:refs/remotes/origin/release/*' || die "git fetch origin failed"
  if [ "${ALLOW_UNPUSHED:-0}" != 1 ]; then
    [ -n "$(git -C "$wt" for-each-ref --contains HEAD refs/remotes/origin/main 'refs/remotes/origin/release/**')" ] \
      || die "HEAD $(git -C "$wt" rev-parse --short HEAD) is not on origin/main or an origin/release branch: push it first"
  fi
}

# wait_ci_green <worktree> <sha> <required workflow>...: wait until every
# GitHub Actions run on the commit has finished, the required workflows
# among them, and all succeeded. CI_IGNORE (space-separated workflow names,
# default: the scheduled ones, "ingest feed-smoke bundle-timetable", which
# test external feeds, not the commit) are left out. CI_WAIT_MIN caps the
# wait (default 90). The `apple` and `Android` workflows are path-filtered
# and run on the head commit of a push only, so a commit that isn't the head
# of a push touching apple/ (or android/) never gets that run. If a required
# one hasn't started within CI_MISSING_MIN (default 10) the script stops
# instead of waiting out the cap.
wait_ci_green() {
  local wt=$1 sha=$2; shift 2
  local ignore=" ${CI_IGNORE:-ingest feed-smoke bundle-timetable} " now0
  now0=$(date +%s)
  local deadline=$(( now0 + ${CI_WAIT_MIN:-90} * 60 )) missing_by=$(( now0 + ${CI_MISSING_MIN:-10} * 60 ))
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
    if [ "$failed" -gt 0 ]; then echo "$rows" >&2; die "CI is not green on $sha (a cancelled run, e.g. after a newer push, needs gh run rerun <id>)"; fi
    if [ "$pending" -eq 0 ] && [ -z "$missing" ]; then echo "$rows"; return 0; fi
    if [ -n "$missing" ] && [ "$(date +%s)" -ge "$missing_by" ]; then
      echo "$rows" >&2
      die "no run of$missing on $sha. apple and Android run only on the head of a push that touches their paths: release from the bump commit pushed as the last commit of its push, or start a run (gh workflow run apple.yml; Android has no manual trigger)"
    fi
    [ "$(date +%s)" -lt "$deadline" ] || { echo "$rows" >&2; die "CI on $sha not finished in time (pending $pending, missing:${missing:- none})"; }
    echo "waiting for CI on ${sha:0:9}: $pending running, missing:${missing:- none}" >&2
    sleep 30
  done
}

# The store screenshots' manifest (store-manifest.py): store_run_id names a
# run; store_commit the build it shot (`-dirty` with local changes, untracked
# files included: an untracked file the build picks up, a new Swift file, is
# a change; ignored ones, build output, aren't).
store_run_id() { echo "$(date +%Y%m%dT%H%M%S)-$$"; }
store_commit() {
  local c
  c=$(git -C "$1" rev-parse --short HEAD 2>/dev/null) || { echo unknown; return; }
  [ -z "$(git -C "$1" status --porcelain 2>/dev/null)" ] || c="$c-dirty"
  echo "$c"
}
# store_mark <file>: a marker stamped now (outside the checkout), for store_touched.
store_mark() { rm -f "$1"; : >"$1"; }
# store_touched <repo> <marker>: the first file in the checkout (tracked, or
# untracked and not ignored) written since the marker, or nothing. An edit
# made and undone while a scene was shot leaves the tree clean and HEAD put,
# but not its file's time.
store_touched() {
  (cd "$1" && find . -path ./.git -prune -o -type f -newer "$2" -print 2>/dev/null | sed 's|^\./||' \
    | git check-ignore --stdin --non-matching --verbose 2>/dev/null | awk -F'\t' '$1 == "::" { print $2; exit }') || true
}
# store_require_clean <repo> <commit>: a run starts only from a committed,
# clean tree (STORE_ALLOW_MIXED=1, a test run, starts anyway: its sets are
# marked NOT-FOR-UPLOAD).
store_require_clean() {
  case $2 in
    *-dirty | unknown)
      [ "${STORE_ALLOW_MIXED:-0}" = 1 ] && { echo "note: $2: a test run (STORE_ALLOW_MIXED=1)" >&2; return 0; }
      die "the tree has local changes ($2): commit them first (STORE_ALLOW_MIXED=1 for a test run)" ;;
  esac
}
# shot_commit <repo> <run's commit> [commit just before the shot] [marker made
# just before it]: the commit a scene is shot at, read right after its shot,
# not once at the run's start (bash reads a running script as it goes, so an
# edit or a commit partway through a run changes what the rest of it does).
# Sets SHOT_COMMIT, and SHOT_REFUSED to why the shot can't go in a set
# (`dirty-tree`: local changes; `commit-changed`: HEAD moved since the run
# started, or during the shot; `tree-touched`: a file in the checkout was
# written since the marker, an edit made and undone during the shot), else
# empty. With STORE_ALLOW_MIXED=1 nothing is refused; the shot is recorded
# at its real commit and `assemble` marks its set NOT-FOR-UPLOAD.
shot_commit() {
  SHOT_COMMIT=$(store_commit "$1")
  SHOT_REFUSED=""
  case $SHOT_COMMIT in *-dirty | unknown) SHOT_REFUSED=dirty-tree ;; esac
  if [ -z "$SHOT_REFUSED" ] && { [ "$SHOT_COMMIT" != "$2" ] || [ "${3:-$2}" != "$2" ]; }; then
    SHOT_REFUSED=commit-changed
  fi
  if [ -z "$SHOT_REFUSED" ] && [ -n "${4:-}" ] && [ -f "$4" ]; then
    local touched
    touched=$(store_touched "$1" "$4")
    if [ -n "$touched" ]; then
      echo "   $touched was written during the shot" >&2
      SHOT_REFUSED=tree-touched
    fi
  fi
  if [ -n "$SHOT_REFUSED" ] && [ "${STORE_ALLOW_MIXED:-0}" = 1 ]; then SHOT_REFUSED=""; fi
  return 0
}
# story_nn <scene> <story> <all scenes>: the scene's number in the default
# story (a run of some scenes keeps the set's numbers). A scene outside the
# story (`--scenes bike`) numbers after the story's: the story's length plus
# its place among <all scenes> (every scene the script knows, in a fixed
# order) not in the story, so it never shares a number with a story scene or
# another extra, whichever run shot it.
story_nn() {
  local i=0 s
  for s in ${2//,/ }; do
    i=$((i + 1))
    [ "$s" = "$1" ] && { printf %02d "$i"; return; }
  done
  for s in ${3//,/ }; do
    case ",$2," in *",$s,"*) continue ;; esac
    i=$((i + 1))
    [ "$s" = "$1" ] && { printf %02d "$i"; return; }
  done
  die "story_nn: unknown scene $1 (not in: $3)"
}

# assemble_sets <manifest command> <out>: the sets from the manifest; a set
# missing a story scene (a failure, or never shot; a documented gap is the
# only stand-in), of more than one run or commit, or a dirty one, fails unless
# STORE_ALLOW_MIXED=1 (a test run). Returns store-manifest.py's status.
assemble_sets() {
  if [ "${STORE_ALLOW_MIXED:-0}" = 1 ]; then $1 assemble --allow-mixed "$2"; else $1 assemble "$2"; fi
}
